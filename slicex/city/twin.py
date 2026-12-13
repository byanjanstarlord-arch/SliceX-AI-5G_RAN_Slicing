"""Immutable TraceTick builder for Bhubaneswar City Twin (PRD Sections 9.4 & 10.3)."""

from __future__ import annotations

import hashlib
import json
import math

from slicex.city.traffic_model import ZoneTrafficModel
from slicex.engine.rng import SeededStreamManager
from slicex.models.config import PhysicsConstants
from slicex.models.entities import (
    BaseStation,
    EventClass,
    ReassociationRecord,
    Scenario,
    ScenarioEvent,
    TraceTick,
    Zone,
    ZoneSnapshot,
)
from slicex.models.slice_types import SLICE_ORDER, SliceId


def _event_progress(evt: ScenarioEvent, tick: int) -> float:
    """Return ramp weight in [0, 1] for an event at tick."""
    if tick < evt.start_tick:
        return 0.0
    if evt.end_tick is not None and tick > evt.end_tick:
        return 0.0
    if evt.ramp_ticks <= 1:
        return 1.0
    return min(1.0, (tick - evt.start_tick + 1) / float(evt.ramp_ticks))


def _infer_true_zone_event(
    active_events: list[ScenarioEvent],
    zone_id: str,
    zone_home_towers: list[str],
) -> EventClass:
    """Transparent rule mapping active scenario perturbations to the 7 event classes."""
    relevant = [
        e
        for e in active_events
        if e.target_zone_id == zone_id or (e.target_tower_id in zone_home_towers)
    ]
    if not relevant:
        return "normal"
    kinds = {e.event_type for e in relevant}
    if len(kinds) >= 2:
        return "combined"
    only = next(iter(kinds))
    mapping: dict[str, EventClass] = {
        "ambulance_burst": "emergency",
        "streaming_burst": "streaming_burst",
        "iot_burst": "iot_burst",
        "population_surge": "population_surge",
        "tower_damage": "tower_failure",
        "tower_failure": "tower_failure",
        "noisy_neighbour": "tower_failure",
    }
    return mapping.get(only, "normal")


def build_city_trace(
    scenario: Scenario,
    zones: list[Zone],
    stations: list[BaseStation],
    physics: PhysicsConstants | None = None,
) -> tuple[list[TraceTick], str]:
    """Generate the immutable city trace once per (scenario, version, seed).

    Returns (trace_ticks, trace_hash_sha256).
    """
    phys = physics or PhysicsConstants()
    traffic_model = ZoneTrafficModel(phys)
    rng_mgr = SeededStreamManager(scenario.seed)
    burst_rng = rng_mgr.stream("city_ar1_burst")

    station_map: dict[str, BaseStation] = {s.station_id: s for s in stations}
    burst_state: dict[str, float] = {z.zone_id: 0.0 for z in zones}

    trace: list[TraceTick] = []

    for tick in range(scenario.duration_ticks):
        hour = (scenario.start_hour + (tick // 60)) % 24
        active_events: list[ScenarioEvent] = [
            evt for evt in scenario.events if _event_progress(evt, tick) > 0.0
        ]

        # 1. Compute per-tower capacity factors and noisy-neighbour flags
        tower_caps: dict[str, float] = {s.station_id: s.capacity_factor for s in stations}
        tower_noisy: dict[str, bool] = {s.station_id: s.noisy_neighbour for s in stations}

        for evt in active_events:
            prog = _event_progress(evt, tick)
            if evt.target_tower_id and evt.target_tower_id in tower_caps:
                if evt.event_type == "tower_failure":
                    target_cf = float(evt.parameter_deltas.get("capacity_factor", 0.0))
                    tower_caps[evt.target_tower_id] = max(0.0, 1.0 - prog * (1.0 - target_cf))
                elif evt.event_type == "tower_damage":
                    target_cf = float(evt.parameter_deltas.get("capacity_factor", 0.6))
                    tower_caps[evt.target_tower_id] = max(0.0, 1.0 - prog * (1.0 - target_cf))
                elif evt.event_type == "noisy_neighbour":
                    tower_noisy[evt.target_tower_id] = True

        working_towers = [sid for sid, cf in tower_caps.items() if cf > 0.0]

        # 2. Compute per-zone perturbed parameters & aggregate tower demands
        tower_demands: dict[str, dict[SliceId, float]] = {
            s.station_id: {sl: 0.0 for sl in SLICE_ORDER} for s in stations
        }
        zone_serving_towers: dict[str, list[str]] = {}
        zone_snapshots: dict[str, ZoneSnapshot] = {}
        reassociations: list[ReassociationRecord] = []
        emergency_declared = False

        for zone in zones:
            pop = float(zone.population)
            active_share = float(zone.active_share)
            streams_4k = float(zone.streams_4k)
            iot_devices = float(zone.iot_devices)
            reports_per_s = float(zone.reports_per_s)
            ambulances = float(zone.ambulances)

            for evt in active_events:
                if evt.target_zone_id != zone.zone_id:
                    continue
                prog = _event_progress(evt, tick)
                deltas = evt.parameter_deltas
                pop += deltas.get("population", 0.0) * prog
                active_share = min(1.0, active_share + deltas.get("active_share", 0.0) * prog)
                streams_4k += deltas.get("streams_4k", 0.0) * prog
                iot_devices += deltas.get("iot_devices", 0.0) * prog
                reports_per_s += deltas.get("reports_per_s", 0.0) * prog
                ambulances += deltas.get("ambulances", 0.0) * prog

            if ambulances > zone.ambulances or any(
                e.event_type == "ambulance_burst" for e in active_events
            ):
                emergency_declared = True

            new_state, burst_mult = traffic_model.next_ar1_burst(burst_state[zone.zone_id], burst_rng)
            burst_state[zone.zone_id] = new_state
            tod_factor = zone.tod_curve[hour]

            zone_demand = traffic_model.compute_demand(
                zone_type=zone.zone_type,
                population=pop,
                active_share=active_share,
                streams_4k=streams_4k,
                iot_devices=iot_devices,
                reports_per_s=reports_per_s,
                ambulances=ambulances,
                tod_factor=tod_factor,
                burst_multiplier=burst_mult,
            )

            # 3. Zone-to-tower split with complete-failure reassociation (PRD 10.3)
            home = list(zone.home_towers)
            n_home = max(1, len(home))
            base_share = 1.0 / n_home
            serving_set: list[str] = []

            for home_id in home:
                if tower_caps.get(home_id, 0.0) > 0.0:
                    # Working or partially damaged: users stay on this home tower!
                    serving_set.append(home_id)
                    for sl in SLICE_ORDER:
                        tower_demands[home_id][sl] += zone_demand[sl] * base_share
                else:
                    # Complete failure (0% capacity): reassign share to 2 nearest working towers
                    failed_st = station_map[home_id]
                    candidates = [
                        (math.hypot(station_map[wid].x - failed_st.x, station_map[wid].y - failed_st.y), wid)
                        for wid in working_towers
                        if wid != home_id
                    ]
                    candidates.sort(key=lambda item: item[0])
                    targets = [wid for _, wid in candidates[:2]]
                    if targets:
                        split_share = base_share / len(targets)
                        for tid in targets:
                            if tid not in serving_set:
                                serving_set.append(tid)
                            for sl in SLICE_ORDER:
                                tower_demands[tid][sl] += zone_demand[sl] * split_share
                        reassociations.append(
                            ReassociationRecord(
                                zone_id=zone.zone_id,
                                failed_tower_id=home_id,
                                target_towers=targets,
                                reassigned_share=round(base_share, 4),
                                unmet_share=0.0,
                            )
                        )
                    else:
                        reassociations.append(
                            ReassociationRecord(
                                zone_id=zone.zone_id,
                                failed_tower_id=home_id,
                                target_towers=[],
                                reassigned_share=0.0,
                                unmet_share=round(base_share, 4),
                            )
                        )

            zone_serving_towers[zone.zone_id] = serving_set
            true_label = _infer_true_zone_event(active_events, zone.zone_id, home)

            zone_snapshots[zone.zone_id] = ZoneSnapshot(
                zone_id=zone.zone_id,
                population=round(pop, 2),
                active_users=round(pop * active_share * tod_factor, 2),
                streams_4k=round(streams_4k, 2),
                iot_devices=round(iot_devices, 2),
                reports_per_s=round(reports_per_s, 4),
                ambulances=round(ambulances, 2),
                burst_multiplier=round(burst_mult, 4),
                tod_factor=round(tod_factor, 4),
                demand_mbps=zone_demand,
                serving_towers=serving_set,
                true_event_label=true_label,
            )

        rounded_demands = {
            sid: {sl: round(val, 6) for sl, val in d.items()} for sid, d in tower_demands.items()
        }

        trace.append(
            TraceTick(
                tick=tick,
                simulated_time_min=float(tick),
                hour_of_day=hour,
                tower_demands=rounded_demands,
                tower_capacity_factors={sid: round(cf, 4) for sid, cf in tower_caps.items()},
                tower_noisy_neighbour=tower_noisy,
                zone_serving_towers=zone_serving_towers,
                zone_snapshots=zone_snapshots,
                reassociations=reassociations,
                emergency_declared=emergency_declared,
            )
        )

    payload_str = json.dumps([t.model_dump() for t in trace], sort_keys=True)
    trace_hash = hashlib.sha256(payload_str.encode("utf-8")).hexdigest()
    return trace, trace_hash
