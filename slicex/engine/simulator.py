"""Shared NetworkSliceSimulator executing the mandatory 8-step per-tick lifecycle (PRD Section 11)."""

from __future__ import annotations

import math
from dataclasses import dataclass
from typing import Any

from slicex.algorithms import AllocationContext, BaseAllocator, create_allocator
from slicex.engine.simpy_channel import SimPySliceQueue
from slicex.models.config import PhysicsConstants, SimulationConfig
from slicex.models.entities import (
    UE,
    AllocationDecision,
    AllocatorName,
    BaseStation,
    IsolationLeakRecord,
    QueueState,
    SimulationEvent,
)
from slicex.models.slice_types import SLICE_ORDER, SliceId, SliceProfile, default_slice_profiles


@dataclass
class StepOutput:
    tick: int
    simulated_time_s: float
    usable_capacities: dict[str, float]
    decisions: list[AllocationDecision]
    queue_states: list[QueueState]
    isolation_leaks: list[IsolationLeakRecord]
    events: list[SimulationEvent]
    handover_count: int
    handover_interruption_ms: float
    ambulance_station_id: str | None = None
    ambulance_next_station_id: str | None = None
    ambulance_pre_reserved_mbps: float = 0.0
    ambulance_handover_stage: str = "steady"


class NetworkSliceSimulator:
    """Single source-of-truth 5G RAN network engine shared by City Twin and Cell-Level Lab."""

    def __init__(
        self,
        allocator_name: AllocatorName,
        stations: list[BaseStation],
        profiles: dict[SliceId, SliceProfile] | None = None,
        config: SimulationConfig | None = None,
    ) -> None:
        self.allocator_name = allocator_name
        self.allocator: BaseAllocator = create_allocator(allocator_name)
        self.profiles = profiles or default_slice_profiles()
        self.config = config or SimulationConfig()
        self.physics: PhysicsConstants = self.config.physics

        self.stations: dict[str, BaseStation] = {s.station_id: s.model_copy(deep=True) for s in stations}
        self.queues: dict[tuple[str, SliceId], SimPySliceQueue] = {}
        self.last_observed_demand: dict[str, dict[SliceId, float]] = {}
        self.last_allocation: dict[str, dict[SliceId, float]] = {}
        self._init_station_state()

    def _init_station_state(self) -> None:
        for sid, st in self.stations.items():
            for sl in SLICE_ORDER:
                self.queues[(sid, sl)] = SimPySliceQueue(
                    tower_id=sid,
                    profile=self.profiles[sl],
                    physics=self.physics,
                    conservation_tolerance_mbit=self.config.conservation_tolerance_mbit,
                )
            self.last_observed_demand[sid] = {sl: 0.0 for sl in SLICE_ORDER}
            cap = st.usable_capacity_mbps(self.physics.noisy_neighbour_usable_factor)
            self.last_allocation[sid] = {
                sl: cap * self.profiles[sl].static_share for sl in SLICE_ORDER
            }

    def reset(self, stations: list[BaseStation] | None = None) -> None:
        if stations is not None:
            self.stations = {s.station_id: s.model_copy(deep=True) for s in stations}
        if hasattr(self.allocator, "reset"):
            self.allocator.reset()
        self._init_station_state()

    def step(
        self,
        tick: int,
        simulated_time_s: float,
        demand_by_tower: dict[str, dict[SliceId, float]],
        forecasts_by_tower: dict[str, dict[SliceId, dict[str, float]]] | None = None,
        forecast_source: str = "ml",
        urllc_surge_towers: set[str] | None = None,
        ues: list[UE] | None = None,
        handover_events: list[dict[str, Any]] | None = None,
        pre_reserved_by_tower: dict[str, float] | None = None,
        ambulance_meta: dict[str, Any] | None = None,
    ) -> StepOutput:
        """Execute the mandatory 8-step simulation tick identically for all allocators."""
        forecasts_by_tower = forecasts_by_tower or {}
        urllc_surge_towers = urllc_surge_towers or set()
        handover_events = handover_events or []
        pre_reserved_by_tower = pre_reserved_by_tower or {}
        ambulance_meta = ambulance_meta or {}

        events: list[SimulationEvent] = []
        decisions: list[AllocationDecision] = []
        queue_states: list[QueueState] = []
        isolation_leaks: list[IsolationLeakRecord] = []
        usable_capacities: dict[str, float] = {}

        # Step 1: Mobility / association accounting (when UEs supplied by Cell-Level Lab)
        handover_count = len(handover_events)
        total_ho_interruption_ms = 0.0
        ho_interruption_by_tower: dict[str, float] = {}

        for ho in handover_events:
            ho_ms = float(ho.get("interruption_ms", 0.0))
            total_ho_interruption_ms += ho_ms
            target_id = ho.get("target_tower_id")
            if target_id and ho.get("is_ambulance", False):
                ho_interruption_by_tower[target_id] = ho_interruption_by_tower.get(target_id, 0.0) + ho_ms
            events.append(
                SimulationEvent(
                    event_id=f"ho-{self.allocator_name}-t{tick}-{ho.get('ue_id', 'ue')}",
                    tick=tick,
                    simulated_time_s=simulated_time_s,
                    event_class="Mobility",
                    event_type="HANDOVER_COMPLETED" if ho.get("success", True) else "HANDOVER_FAILED",
                    entity_id=str(ho.get("ue_id", "unknown")),
                    payload=ho,
                    severity="warning" if ho.get("is_ambulance") else "info",
                )
            )

        # Update tower association lists if UEs supplied
        if ues is not None:
            assoc_map: dict[str, list[str]] = {sid: [] for sid in self.stations}
            for ue in ues:
                if ue.serving_gnb_id and ue.serving_gnb_id in assoc_map:
                    assoc_map[ue.serving_gnb_id].append(ue.ue_id)
            for sid, st in self.stations.items():
                st.current_associations = assoc_map[sid]

        # Step 2, 3, 4, 5, 6, 7 per tower
        for station_id, station in self.stations.items():
            # Step 2: Obtain current-tick demand
            tower_demand = {
                sl: max(0.0, float(demand_by_tower.get(station_id, {}).get(sl, 0.0)))
                for sl in SLICE_ORDER
            }

            # Step 3: Apply radio environment & capacity factors (86% on noisy neighbour)
            usable_cap = station.usable_capacity_mbps(self.physics.noisy_neighbour_usable_factor)
            usable_capacities[station_id] = round(usable_cap, 6)

            # Step 4: Retrieve batch quantile forecast (computed from prior tick only)
            tower_fc = forecasts_by_tower.get(station_id, {})

            # Step 5: Allocate resources using selected allocator
            backlog_mbit = {sl: self.queues[(station_id, sl)].backlog_mbit for sl in SLICE_ORDER}
            pre_res = pre_reserved_by_tower.get(station_id, 0.0)
            ctx = AllocationContext(
                tower_id=station_id,
                tick=tick,
                usable_capacity_mbps=usable_cap,
                nominal_capacity_mbps=station.nominal_capacity_mbps,
                profiles=self.profiles,
                previous_allocation_mbps=dict(self.last_allocation[station_id]),
                last_observed_demand_mbps=dict(self.last_observed_demand[station_id]),
                current_backlog_mbit=backlog_mbit,
                forecasts=tower_fc,
                forecast_source=forecast_source,
                actual_demand_mbps=tower_demand,
                urllc_surge_flagged=(station_id in urllc_surge_towers),
                pre_reserved_urllc_mbps=pre_res,
                tick_duration_s=self.physics.cell_tick_duration_s,
                config=self.config,
            )
            decision = self.allocator.allocate(ctx)
            decisions.append(decision)

            # Enforce strict capacity invariant across all allocators
            alloc_sum = sum(decision.final_allocation_mbps.values())
            if alloc_sum > usable_cap + 1e-4:
                raise RuntimeError(
                    f"Capacity invariant violated by {self.allocator_name} on {station_id} tick {tick}: "
                    f"sum={alloc_sum:.6f} > usable={usable_cap:.6f}"
                )

            events.append(
                SimulationEvent(
                    event_id=f"alloc-{self.allocator_name}-t{tick}-{station_id}",
                    tick=tick,
                    simulated_time_s=simulated_time_s,
                    event_class="Allocation",
                    event_type="ALLOCATION_COMPUTED",
                    entity_id=station_id,
                    payload={
                        "allocator": self.allocator_name,
                        "usable_mbps": usable_cap,
                        "allocation": decision.final_allocation_mbps,
                        "lp_status": decision.lp_status,
                    },
                )
            )
            if decision.safety_override is not None:
                events.append(
                    SimulationEvent(
                        event_id=f"safe-{self.allocator_name}-t{tick}-{station_id}",
                        tick=tick,
                        simulated_time_s=simulated_time_s,
                        event_class="Allocation",
                        event_type="SAFETY_OVERRIDE",
                        entity_id=station_id,
                        payload=decision.safety_override.model_dump(),
                        severity="warning" if decision.safety_override.feasible else "critical",
                    )
                )
            if decision.fallback_used:
                events.append(
                    SimulationEvent(
                        event_id=f"fb-{self.allocator_name}-t{tick}-{station_id}",
                        tick=tick,
                        simulated_time_s=simulated_time_s,
                        event_class="Allocation",
                        event_type="FALLBACK_USED",
                        entity_id=station_id,
                        payload={"reason": decision.fallback_reason},
                        severity="warning",
                    )
                )

            # Step 6: Isolation leak under noisy-neighbour interference (identical for all allocators)
            urllc_leak_mbit = 0.0
            if station.noisy_neighbour and usable_cap > 0.0:
                unserved_embb = max(0.0, tower_demand["eMBB"] - decision.final_allocation_mbps["eMBB"])
                unserved_mmtc = max(0.0, tower_demand["mMTC"] - decision.final_allocation_mbps["mMTC"])
                unserved_total = unserved_embb + unserved_mmtc
                if unserved_total > self.physics.isolation_leak_threshold_mbps:
                    overflow = unserved_total - self.physics.isolation_leak_threshold_mbps
                    raw_leak = overflow * self.physics.isolation_leak_rate_mbit_per_mbps
                    cap_reached = raw_leak >= self.physics.isolation_leak_cap_mbit_per_tick
                    urllc_leak_mbit = min(self.physics.isolation_leak_cap_mbit_per_tick, raw_leak)
                    isolation_leaks.append(
                        IsolationLeakRecord(
                            tower_id=station_id,
                            tick=tick,
                            unserved_embb_mmtc_mbps=round(unserved_total, 4),
                            triggering_overflow_mbps=round(overflow, 4),
                            leaked_mbit=round(urllc_leak_mbit, 6),
                            cap_reached=cap_reached,
                        )
                    )

            # Step 7: Run per-slice SimPy queues
            for sl in SLICE_ORDER:
                extra_mbit = urllc_leak_mbit if sl == "URLLC" else 0.0
                extra_ho_ms = ho_interruption_by_tower.get(station_id, 0.0) if sl == "URLLC" else 0.0
                qs = self.queues[(station_id, sl)].step_tick(
                    tick=tick,
                    demand_mbps=tower_demand[sl],
                    allocated_mbps=decision.final_allocation_mbps[sl],
                    extra_arrivals_mbit=extra_mbit,
                    extra_interruption_ms=extra_ho_ms,
                )
                queue_states.append(qs)
                if qs.dropped_buffer_mbit > 0:
                    events.append(
                        SimulationEvent(
                            event_id=f"qbuf-{self.allocator_name}-t{tick}-{station_id}-{sl}",
                            tick=tick,
                            simulated_time_s=simulated_time_s,
                            event_class="Queue",
                            event_type="PACKET_DROPPED_BUFFER",
                            entity_id=f"{station_id}:{sl}",
                            payload={"dropped_mbit": qs.dropped_buffer_mbit, "packets": qs.dropped_buffer_packets},
                            severity="critical" if sl == "URLLC" else "warning",
                        )
                    )
                if qs.dropped_deadline_mbit > 0:
                    events.append(
                        SimulationEvent(
                            event_id=f"qdl-{self.allocator_name}-t{tick}-{station_id}-{sl}",
                            tick=tick,
                            simulated_time_s=simulated_time_s,
                            event_class="Queue",
                            event_type="PACKET_DROPPED_DEADLINE",
                            entity_id=f"{station_id}:{sl}",
                            payload={"dropped_mbit": qs.dropped_deadline_mbit, "packets": qs.dropped_deadline_packets},
                            severity="critical" if sl == "URLLC" else "warning",
                        )
                    )

            # Step 8 state update for next tick (preserving 1-tick observation lag!)
            self.last_observed_demand[station_id] = dict(tower_demand)
            self.last_allocation[station_id] = dict(decision.final_allocation_mbps)
            station.previous_allocation = dict(decision.final_allocation_mbps)

        return StepOutput(
            tick=tick,
            simulated_time_s=simulated_time_s,
            usable_capacities=usable_capacities,
            decisions=decisions,
            queue_states=queue_states,
            isolation_leaks=isolation_leaks,
            events=events,
            handover_count=handover_count,
            handover_interruption_ms=total_ho_interruption_ms,
            ambulance_station_id=ambulance_meta.get("serving_station_id"),
            ambulance_next_station_id=ambulance_meta.get("next_station_id"),
            ambulance_pre_reserved_mbps=float(ambulance_meta.get("pre_reserved_mbps", 0.0)),
            ambulance_handover_stage=str(ambulance_meta.get("handover_stage", "steady")),
        )


def find_best_station(x: float, y: float, stations: list[BaseStation], max_dist_only_active: bool = True) -> BaseStation | None:
    """Attach UE to nearest active station within coverage radius."""
    best: BaseStation | None = None
    best_dist = float("inf")
    for st in stations:
        if max_dist_only_active and (not st.active or st.capacity_factor <= 0.0):
            continue
        d = math.hypot(st.x - x, st.y - y)
        if d <= st.coverage_radius_m and d < best_dist:
            best_dist = d
            best = st
    return best
