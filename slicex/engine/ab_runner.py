"""DualLockstepABEngine and paired cell trace runner (PRD Sections 17 & 18)."""

from __future__ import annotations

import hashlib
import json
import math
import uuid
from datetime import datetime, timezone
from typing import Any, Literal

import numpy as np

from benchmarks.scenarios_x1_x10 import (
    MAP_H,
    MAP_W,
    CellScenarioSpec,
    build_cell_topology,
    builtin_x1_x10_scenarios,
    generate_initial_ues,
)
from slicex.ai import CellQuantileForecaster, extract_cell_tower_features
from slicex.city.ml.registry import ModelRegistry
from slicex.engine.metrics import aggregate_run_metrics
from slicex.engine.rng import SeededStreamManager
from slicex.engine.simulator import NetworkSliceSimulator, find_best_station
from slicex.models.config import PhysicsConstants, SimulationConfig
from slicex.models.entities import (
    UE,
    AllocatorName,
    BaseStation,
    LinkState,
)
from slicex.models.slice_types import SLICE_ORDER, SliceId, SliceProfile, default_slice_profiles
from slicex.models.units import mmtc_reports_to_mbps
from slicex.version import TELEMETRY_SCHEMA_VERSION


def _interpolate_route(waypoints: list[tuple[float, float]], progress: float) -> tuple[float, float]:
    """Return (x, y) along polyline waypoints for progress in [0, 1]."""
    if not waypoints:
        return (500.0, 400.0)
    if len(waypoints) == 1:
        return waypoints[0]
    p = max(0.0, min(1.0, float(progress)))
    segs: list[tuple[tuple[float, float], tuple[float, float], float]] = []
    total_len = 0.0
    for i in range(len(waypoints) - 1):
        a, b = waypoints[i], waypoints[i + 1]
        d = math.hypot(b[0] - a[0], b[1] - a[1])
        segs.append((a, b, d))
        total_len += d
    if total_len <= 1e-6:
        return waypoints[0]
    target_d = p * total_len
    acc = 0.0
    for a, b, d in segs:
        if acc + d >= target_d or d <= 1e-9:
            ratio = (target_d - acc) / max(1e-9, d)
            return (a[0] + ratio * (b[0] - a[0]), a[1] + ratio * (b[1] - a[1]))
        acc += d
    return waypoints[-1]


def _total_route_length(waypoints: list[tuple[float, float]]) -> float:
    return sum(
        math.hypot(waypoints[i + 1][0] - waypoints[i][0], waypoints[i + 1][1] - waypoints[i][1])
        for i in range(max(0, len(waypoints) - 1))
    )


def _derive_ambulance_link_state(delay_ms: float, loss_rate: float, serving_id: str | None) -> LinkState:
    if serving_id is None:
        return "UNCOVERED"
    if delay_ms <= 10.0 and loss_rate < 0.005:
        return "ALIVE"
    if delay_ms <= 25.0 and loss_rate < 0.15:
        return "DEGRADED"
    return "LOST"


class CellInputState:
    """Generates one seeded realization per tick to feed identically into Static, Dynamic, and SliceX AI."""

    def __init__(
        self,
        spec: CellScenarioSpec,
        seed: int,
        physics: PhysicsConstants,
        pre_reservation_enabled: bool = True,
    ) -> None:
        self.spec = spec
        self.seed = seed
        self.physics = physics
        self.pre_reservation_enabled = pre_reservation_enabled

        self.stations: list[BaseStation] = build_cell_topology(spec.num_gnbs, physics.nominal_tower_capacity_mbps)
        for st in self.stations:
            if st.station_id in spec.noisy_neighbour_gnbs:
                st.noisy_neighbour = True

        self.ues: list[UE] = generate_initial_ues(
            self.stations,
            spec.num_ues,
            seed=seed,
            ambulance_speed_mps=spec.ambulance_speed_mps,
            congested_target_gnb=spec.congested_target_gnb,
        )
        self._rng_mgr = SeededStreamManager(seed)
        self._mob_rng = self._rng_mgr.stream("cell_mobility")
        self._traf_rng = self._rng_mgr.stream("cell_traffic")
        self._route_len = max(1.0, _total_route_length(self.ues[0].route_waypoints))

        # Manual/live fault overrides
        self.manual_faults: dict[str, bool] = {
            "urllc_burst": False,
            "embb_surge": False,
            "mmtc_storm": False,
            "noisy_neighbour": False,
            "cascade_failure": False,
        }
        self.manual_ambulance_progress: float | None = None
        self.ambulance_auto_drive: bool = True

        # Initial attachment at tick 0 (fixes legacy SliceSim KDTree t=0 bug!)
        for ue in self.ues:
            best = find_best_station(ue.x, ue.y, self.stations)
            ue.serving_gnb_id = best.station_id if best else None

    def next_tick_inputs(self, tick: int) -> dict[str, Any]:
        """Advance mobility and generate ONE seeded demand & fault realization for tick."""
        dt = self.physics.cell_tick_duration_s

        # Apply scheduled tower failures
        for fail_t, gid in self.spec.fail_gnbs_schedule:
            if tick == fail_t:
                for st in self.stations:
                    if st.station_id == gid:
                        st.active = False
                        st.capacity_factor = 0.0

        # Check active scenario faults
        u_burst = self.manual_faults["urllc_burst"] or (
            self.spec.urllc_burst_ticks is not None
            and self.spec.urllc_burst_ticks[0] <= tick <= self.spec.urllc_burst_ticks[1]
        )
        e_surge = self.manual_faults["embb_surge"] or (
            self.spec.embb_surge_ticks is not None
            and self.spec.embb_surge_ticks[0] <= tick <= self.spec.embb_surge_ticks[1]
        )
        m_storm = self.manual_faults["mmtc_storm"] or (
            self.spec.mmtc_storm_ticks is not None
            and self.spec.mmtc_storm_ticks[0] <= tick <= self.spec.mmtc_storm_ticks[1]
        )
        if self.spec.surge_wave_period:
            phase = tick % self.spec.surge_wave_period
            if 4 <= phase <= 9:
                u_burst = True
                e_surge = True

        handover_events: list[dict[str, Any]] = []
        pre_reserved_by_tower: dict[str, float] = {}
        ambulance_next_id: str | None = None
        ambulance_stage = "steady"

        # 1. Move UEs & determine serving gNBs + handovers
        for ue in self.ues:
            prev_gnb = ue.serving_gnb_id
            if ue.device_type == "ambulance":
                if self.manual_ambulance_progress is not None:
                    ue.route_progress = self.manual_ambulance_progress
                    self.manual_ambulance_progress = None
                elif self.ambulance_auto_drive:
                    step_prog = (ue.mobility.speed_mps * dt) / self._route_len
                    ue.route_progress = (ue.route_progress + step_prog) % 1.0
                nx, ny = _interpolate_route(ue.route_waypoints, ue.route_progress)
                ue.x, ue.y = round(nx, 2), round(ny, 2)

                # Inspect upcoming waypoint (lookahead 3 ticks) for route pre-reservation
                lookahead_p = min(1.0, ue.route_progress + (3.0 * ue.mobility.speed_mps * dt) / self._route_len)
                lx, ly = _interpolate_route(ue.route_waypoints, lookahead_p)
                next_st = find_best_station(lx, ly, self.stations)
                if next_st and next_st.station_id != prev_gnb:
                    ambulance_next_id = next_st.station_id
                    ue.next_target_gnb_id = ambulance_next_id
                    ambulance_stage = "approaching_handover"
                    if self.pre_reservation_enabled:
                        pre_reserved_by_tower[ambulance_next_id] = self.physics.ambulance_pre_reserve_mbps
                else:
                    ue.next_target_gnb_id = None
            else:
                if ue.mobility.pattern == "random_walk" and ue.mobility.speed_mps > 0:
                    dx = float(self._mob_rng.normal(0.0, ue.mobility.step_std_m))
                    dy = float(self._mob_rng.normal(0.0, ue.mobility.step_std_m))
                    ue.x = round(float(np.clip(ue.x + dx, 15.0, MAP_W - 15.0)), 2)
                    ue.y = round(float(np.clip(ue.y + dy, 15.0, MAP_H - 15.0)), 2)

            best = find_best_station(ue.x, ue.y, self.stations)
            new_gnb = best.station_id if best else None
            ue.serving_gnb_id = new_gnb
            if prev_gnb != new_gnb and prev_gnb is not None and new_gnb is not None:
                is_amb = ue.device_type == "ambulance"
                if is_amb:
                    ambulance_stage = "handover_completed"
                    ho_ms = (
                        self.physics.handover_break_with_prereserve_ms
                        if self.pre_reservation_enabled
                        else self.physics.handover_break_without_prereserve_ms
                    )
                else:
                    ho_ms = 5.0
                handover_events.append(
                    {
                        "ue_id": ue.ue_id,
                        "source_tower_id": prev_gnb,
                        "target_tower_id": new_gnb,
                        "is_ambulance": is_amb,
                        "interruption_ms": ho_ms,
                        "pre_reserved": is_amb and self.pre_reservation_enabled,
                        "success": True,
                    }
                )

        # 2. Generate per-UE traffic demand & aggregate per tower
        demand_by_tower: dict[str, dict[SliceId, float]] = {
            st.station_id: {sl: 0.0 for sl in SLICE_ORDER} for st in self.stations
        }
        ue_counts_by_tower: dict[str, dict[SliceId, int]] = {
            st.station_id: {sl: 0 for sl in SLICE_ORDER} for st in self.stations
        }

        amb_serving_id = self.ues[0].serving_gnb_id
        for ue in self.ues:
            burst_hit = float(self._traf_rng.random()) < ue.traffic.burst_probability
            mult = ue.traffic.burst_multiplier if burst_hit else float(self._traf_rng.uniform(0.75, 1.2))
            dem = max(0.05, ue.traffic.mean_mbps * mult)
            ue.current_demand_mbps = round(dem, 4)
            if ue.serving_gnb_id and ue.serving_gnb_id in demand_by_tower:
                demand_by_tower[ue.serving_gnb_id][ue.slice_id] += dem
                ue_counts_by_tower[ue.serving_gnb_id][ue.slice_id] += 1

        # Apply scripted/manual slice faults on ambulance serving tower (or target congested cell)
        fault_target = self.spec.congested_target_gnb or amb_serving_id or self.stations[0].station_id
        if u_burst and amb_serving_id and amb_serving_id in demand_by_tower:
            extra_u = self.spec.urllc_burst_mbps if self.spec.urllc_burst_mbps > 0 else 28.0
            extra_u *= float(self._traf_rng.uniform(0.90, 1.25))
            demand_by_tower[amb_serving_id]["URLLC"] += extra_u
            self.ues[0].current_demand_mbps = round(self.ues[0].current_demand_mbps + extra_u, 4)

        if e_surge and fault_target in demand_by_tower:
            extra_e = self.spec.embb_surge_mbps if self.spec.embb_surge_mbps > 0 else 75.0
            extra_e *= float(self._traf_rng.uniform(0.90, 1.18))
            demand_by_tower[fault_target]["eMBB"] += extra_e
            # Ensure manual eMBB surge also hits the ambulance serving tower when different
            if self.manual_faults["embb_surge"] and amb_serving_id and amb_serving_id != fault_target and amb_serving_id in demand_by_tower:
                demand_by_tower[amb_serving_id]["eMBB"] += extra_e * 0.75

        if m_storm:
            n_iot = self.spec.mmtc_storm_devices if self.spec.mmtc_storm_devices > 0 else 10_000
            # Synchronized telemetry reporting wave (1.5 reports/s per storming cluster)
            storm_mbps = mmtc_reports_to_mbps(n_iot, 1.5, 4000.0) * float(self._traf_rng.uniform(0.92, 1.15))
            target_m = fault_target if fault_target in demand_by_tower else self.stations[0].station_id
            demand_by_tower[target_m]["mMTC"] += storm_mbps
            # Spread cluster storm load to a secondary tower so multi-cell slicing shifts visually
            if len(self.stations) >= 3:
                alt_tower = self.stations[min(5, len(self.stations) - 1)].station_id
                if alt_tower != target_m and alt_tower in demand_by_tower:
                    demand_by_tower[alt_tower]["mMTC"] += storm_mbps * 0.75

        rounded_demands = {
            sid: {sl: round(val, 6) for sl, val in d.items()} for sid, d in demand_by_tower.items()
        }

        return {
            "tick": tick,
            "simulated_time_s": round(tick * dt, 3),
            "stations_snapshot": [st.model_copy(deep=False) for st in self.stations],
            "ues_snapshot": [ue.model_copy(deep=False) for ue in self.ues],
            "demand_by_tower": rounded_demands,
            "ue_counts_by_tower": ue_counts_by_tower,
            "handover_events": handover_events,
            "pre_reserved_by_tower": pre_reserved_by_tower,
            "ambulance_serving_id": amb_serving_id,
            "ambulance_next_id": ambulance_next_id,
            "ambulance_stage": ambulance_stage,
            "active_faults": {
                "urllc_burst": u_burst,
                "embb_surge": e_surge,
                "mmtc_storm": m_storm,
                "noisy_neighbour": any(st.noisy_neighbour for st in self.stations),
                "killed_towers": [st.station_id for st in self.stations if not st.active],
            },
        }


class DualLockstepABEngine:
    """Runs Static, Dynamic, and SliceX AI side-by-side in lockstep on identical inputs."""

    def __init__(
        self,
        scenario_id: str = "X6",
        num_gnbs: Literal[3, 10, 20] = 10,
        seed: int = 42,
        config: SimulationConfig | None = None,
        profiles: dict[SliceId, SliceProfile] | None = None,
        forecaster: CellQuantileForecaster | None = None,
    ) -> None:
        self.session_id = f"lab-{uuid.uuid4().hex[:8]}"
        self.config = config or SimulationConfig()
        self.profiles = profiles or default_slice_profiles()
        self.seed = seed
        self.scenario_id = scenario_id
        self.num_gnbs: Literal[3, 10, 20] = num_gnbs

        if forecaster is None:
            reg = ModelRegistry()
            self.forecaster, _, _ = reg.load_cell_forecaster()
        else:
            self.forecaster = forecaster

        self.tick = 0
        self.running = False
        self.playback_interval_s = 0.9
        self.selected_allocator: AllocatorName = "slicex_ai"

        self._init_simulators()

    def _init_simulators(self) -> None:
        scenarios = builtin_x1_x10_scenarios(self.num_gnbs)
        self.spec = scenarios.get(self.scenario_id, scenarios["X1"]).model_copy(deep=True)
        pre_res = not self.config.ablations.no_route_prereservation
        self.input_gen = CellInputState(self.spec, self.seed, self.config.physics, pre_reservation_enabled=pre_res)

        base_stations = [st.model_copy(deep=True) for st in self.input_gen.stations]
        self.sims: dict[AllocatorName, NetworkSliceSimulator] = {
            "static": NetworkSliceSimulator("static", base_stations, self.profiles, self.config),
            "dynamic": NetworkSliceSimulator("dynamic", base_stations, self.profiles, self.config),
            "slicex_ai": NetworkSliceSimulator("slicex_ai", base_stations, self.profiles, self.config),
        }
        self.demand_history: dict[str, list[dict[SliceId, float]]] = {
            st.station_id: [] for st in base_stations
        }
        self.tick = 0
        self.latest_snapshot: dict[str, Any] | None = None

    def reset(
        self,
        scenario_id: str | None = None,
        num_gnbs: Literal[3, 10, 20] | None = None,
        seed: int | None = None,
        pre_reservation_enabled: bool | None = None,
    ) -> dict[str, Any]:
        if scenario_id is not None:
            self.scenario_id = scenario_id
        if num_gnbs is not None:
            self.num_gnbs = num_gnbs
        if seed is not None:
            self.seed = seed
        if pre_reservation_enabled is not None:
            self.config.ablations.no_route_prereservation = not pre_reservation_enabled
        self.running = False
        self._init_simulators()
        return self.step()

    def toggle_tower(self, station_id: str) -> dict[str, Any]:
        for st in self.input_gen.stations:
            if st.station_id == station_id:
                st.active = not st.active
                st.capacity_factor = 1.0 if st.active else 0.0
                return {"station_id": station_id, "active": st.active, "capacity_factor": st.capacity_factor}
        raise KeyError(f"Unknown station_id: {station_id}")

    def set_fault(self, fault_name: str, enabled: bool) -> dict[str, Any]:
        if fault_name == "noisy_neighbour":
            self.input_gen.manual_faults["noisy_neighbour"] = enabled
            for st in self.input_gen.stations[: max(2, len(self.input_gen.stations) // 2)]:
                st.noisy_neighbour = enabled
        elif fault_name == "cascade_failure":
            self.input_gen.manual_faults["cascade_failure"] = enabled
            for st in self.input_gen.stations[:2]:
                st.active = not enabled
                st.capacity_factor = 0.0 if enabled else 1.0
        elif fault_name == "scripted_x6":
            self.input_gen.manual_faults["urllc_burst"] = enabled
            self.input_gen.manual_faults["embb_surge"] = enabled
            self.input_gen.manual_faults["noisy_neighbour"] = enabled
            for st in self.input_gen.stations[:2]:
                st.noisy_neighbour = enabled
            if len(self.input_gen.stations) >= 3:
                self.input_gen.stations[2].active = not enabled
                self.input_gen.stations[2].capacity_factor = 0.0 if enabled else 1.0
        elif fault_name in self.input_gen.manual_faults:
            self.input_gen.manual_faults[fault_name] = enabled
        else:
            raise KeyError(f"Unknown fault: {fault_name}")
        return {"fault": fault_name, "enabled": enabled}

    def set_ambulance_progress(self, progress: float, auto_drive: bool | None = None) -> None:
        self.input_gen.manual_ambulance_progress = max(0.0, min(1.0, float(progress)))
        if auto_drive is not None:
            self.input_gen.ambulance_auto_drive = auto_drive

    def set_pre_reservation(self, enabled: bool) -> None:
        self.config.ablations.no_route_prereservation = not enabled
        self.input_gen.pre_reservation_enabled = enabled

    def step(self) -> dict[str, Any]:
        """Advance all 3 lockstep simulators by 1 tick on identical input realization."""
        inp = self.input_gen.next_tick_inputs(self.tick)
        stations_snap: list[BaseStation] = inp["stations_snapshot"]
        ues_snap: list[UE] = inp["ues_snapshot"]
        demand_by_tower: dict[str, dict[SliceId, float]] = inp["demand_by_tower"]
        ue_counts: dict[str, dict[SliceId, int]] = inp["ue_counts_by_tower"]

        # Build prior-tick cell-level quantile forecast ONCE for all towers
        tower_ids = [st.station_id for st in stations_snap]
        X_rows = []
        last_obs: dict[str, dict[SliceId, float]] = {}
        for st in stations_snap:
            vec, obs = extract_cell_tower_features(
                self.demand_history[st.station_id],
                ue_counts[st.station_id],
                st.capacity_factor,
                st.noisy_neighbour,
            )
            X_rows.append(vec)
            last_obs[st.station_id] = obs

        fc_batch = self.forecaster.predict_batch(
            tower_ids=tower_ids,
            X=np.vstack(X_rows),
            last_observed_by_tower=last_obs,
            force_fallback=self.config.ablations.rule_based_forecast,
        )

        # Synchronize station capacity/faults identically into all 3 simulators
        urllc_surge_towers = {
            tid
            for tid, d in last_obs.items()
            if inp["active_faults"]["urllc_burst"] or d.get("URLLC", 0.0) >= 16.0
        }

        outputs_by_alg: dict[str, Any] = {}
        for alg_name, sim in self.sims.items():
            for st_src in stations_snap:
                st_dst = sim.stations[st_src.station_id]
                st_dst.active = st_src.active
                st_dst.capacity_factor = st_src.capacity_factor
                st_dst.noisy_neighbour = st_src.noisy_neighbour

            step_out = sim.step(
                tick=self.tick,
                simulated_time_s=inp["simulated_time_s"],
                demand_by_tower=demand_by_tower,
                forecasts_by_tower=fc_batch.forecasts_by_tower,
                forecast_source=fc_batch.source,
                urllc_surge_towers=urllc_surge_towers,
                ues=ues_snap,
                handover_events=inp["handover_events"],
                pre_reserved_by_tower=inp["pre_reserved_by_tower"] if alg_name == "slicex_ai" else {},
                ambulance_meta={
                    "serving_station_id": inp["ambulance_serving_id"],
                    "next_station_id": inp["ambulance_next_id"],
                    "pre_reserved_mbps": inp["pre_reserved_by_tower"].get(inp["ambulance_next_id"] or "", 0.0),
                    "handover_stage": inp["ambulance_stage"],
                },
            )

            amb_sid = inp["ambulance_serving_id"]
            amb_q = next(
                (q for q in step_out.queue_states if q.tower_id == amb_sid and q.slice_id == "URLLC"),
                None,
            )
            amb_delay = amb_q.p95_delay_ms if amb_q else 999.0
            amb_loss = amb_q.packet_loss_rate if amb_q else 1.0
            amb_link = _derive_ambulance_link_state(amb_delay, amb_loss, amb_sid)

            outputs_by_alg[alg_name] = {
                "allocator": alg_name,
                "usable_capacities": step_out.usable_capacities,
                "decisions": [d.model_dump() for d in step_out.decisions],
                "queue_states": [q.model_dump() for q in step_out.queue_states],
                "isolation_leaks": [l.model_dump() for l in step_out.isolation_leaks],
                "events": [e.model_dump() for e in step_out.events],
                "ambulance": {
                    "ue_id": "UE-URLLC-1",
                    "serving_gnb_id": amb_sid,
                    "next_target_gnb_id": inp["ambulance_next_id"],
                    "handover_stage": inp["ambulance_stage"],
                    "pre_reserved_mbps": inp["pre_reserved_by_tower"].get(inp["ambulance_next_id"] or "", 0.0)
                    if alg_name == "slicex_ai"
                    else 0.0,
                    "urllc_p95_delay_ms": round(amb_delay, 3),
                    "urllc_loss_pct": round(amb_loss * 100.0, 3),
                    "link_state": amb_link,
                },
            }

        # Update prior demand history AFTER step completes
        for tid in tower_ids:
            self.demand_history[tid].append(demand_by_tower[tid])

        frame = {
            "schema_version": TELEMETRY_SCHEMA_VERSION,
            "session_id": self.session_id,
            "run_id": f"{self.session_id}-{self.scenario_id}",
            "scenario_id": self.scenario_id,
            "tick": self.tick,
            "simulated_time_s": inp["simulated_time_s"],
            "wall_clock_utc": datetime.now(timezone.utc).isoformat(),
            "selected_allocator": self.selected_allocator,
            "pre_reservation_enabled": self.input_gen.pre_reservation_enabled,
            "playback_interval_s": self.playback_interval_s,
            "running": self.running,
            "towers": [st.model_dump() for st in stations_snap],
            "ues": [ue.model_dump() for ue in ues_snap],
            "demand_by_tower": demand_by_tower,
            "forecasts": fc_batch.forecasts_by_tower,
            "forecast_source": fc_batch.source,
            "fault_state": inp["active_faults"],
            "handover_events": inp["handover_events"],
            "allocators": outputs_by_alg,
        }
        self.latest_snapshot = frame
        self.tick += 1
        return frame


def run_paired_cell_trace(
    spec: CellScenarioSpec,
    seed: int,
    config: SimulationConfig | None = None,
    profiles: dict[SliceId, SliceProfile] | None = None,
    allocators: list[AllocatorName] | None = None,
    forecaster: CellQuantileForecaster | None = None,
) -> dict[str, Any]:
    """Pre-generate one cell-level trace for (spec, seed) and replay identically across allocators."""
    cfg = config or SimulationConfig()
    profs = profiles or default_slice_profiles()
    algs: list[AllocatorName] = allocators or ["static", "dynamic", "slicex_ai"]
    phys = cfg.physics

    if forecaster is None:
        reg = ModelRegistry()
        forecaster, _, _ = reg.load_cell_forecaster()

    pre_res = not cfg.ablations.no_route_prereservation
    gen = CellInputState(spec, seed, phys, pre_reservation_enabled=pre_res)
    tick_inputs = [gen.next_tick_inputs(t) for t in range(spec.duration_ticks)]
    trace_hash = hashlib.sha256(
        json.dumps(
            [
                {
                    "t": ti["tick"],
                    "dem": ti["demand_by_tower"],
                    "caps": [(s.station_id, s.capacity_factor, s.noisy_neighbour) for s in ti["stations_snapshot"]],
                    "amb": ti["ambulance_serving_id"],
                }
                for ti in tick_inputs
            ],
            sort_keys=True,
        ).encode("utf-8")
    ).hexdigest()

    # Pre-compute cell forecasts in ONE vectorized batch across all (tick, tower) pairs
    tower_ids = [s.station_id for s in tick_inputs[0]["stations_snapshot"]]
    history: dict[str, list[dict[SliceId, float]]] = {tid: [] for tid in tower_ids}
    all_X: list[np.ndarray] = []
    flat_ids: list[str] = []
    flat_last: dict[str, dict[SliceId, float]] = {}

    for t_idx, ti in enumerate(tick_inputs):
        for st in ti["stations_snapshot"]:
            vec, obs = extract_cell_tower_features(
                history[st.station_id],
                ti["ue_counts_by_tower"][st.station_id],
                st.capacity_factor,
                st.noisy_neighbour,
            )
            key = f"{t_idx}:{st.station_id}"
            all_X.append(vec)
            flat_ids.append(key)
            flat_last[key] = obs
        for tid in tower_ids:
            history[tid].append(ti["demand_by_tower"][tid])

    fc_batch = forecaster.predict_batch(
        tower_ids=flat_ids,
        X=np.vstack(all_X),
        last_observed_by_tower=flat_last,
        force_fallback=cfg.ablations.rule_based_forecast,
    )
    forecasts_per_tick: list[tuple[dict[str, dict[SliceId, dict[str, float]]], str]] = [
        (
            {tid: fc_batch.forecasts_by_tower[f"{t_idx}:{tid}"] for tid in tower_ids},
            fc_batch.source,
        )
        for t_idx in range(len(tick_inputs))
    ]

    results: dict[str, Any] = {}
    init_stations = build_cell_topology(spec.num_gnbs, phys.nominal_tower_capacity_mbps)
    for st in init_stations:
        if st.station_id in spec.noisy_neighbour_gnbs:
            st.noisy_neighbour = True

    for alg in algs:
        sim = NetworkSliceSimulator(alg, init_stations, profs, cfg)
        tick_records: list[dict[str, Any]] = []
        for t_idx, ti in enumerate(tick_inputs):
            for st_src in ti["stations_snapshot"]:
                st_dst = sim.stations[st_src.station_id]
                st_dst.active = st_src.active
                st_dst.capacity_factor = st_src.capacity_factor
                st_dst.noisy_neighbour = st_src.noisy_neighbour

            fc_map, fc_src = forecasts_per_tick[t_idx]
            surge_towers = {
                tid
                for tid, obs in (
                    {tid: ti["demand_by_tower"][tid] for tid in tower_ids} if t_idx == 0 else {}
                ).items()
            }
            if t_idx > 0:
                prev_dem = tick_inputs[t_idx - 1]["demand_by_tower"]
                surge_towers = {
                    tid
                    for tid in tower_ids
                    if tick_inputs[t_idx - 1]["active_faults"]["urllc_burst"] or prev_dem[tid]["URLLC"] >= 16.0
                }

            step_out = sim.step(
                tick=t_idx,
                simulated_time_s=ti["simulated_time_s"],
                demand_by_tower=ti["demand_by_tower"],
                forecasts_by_tower=fc_map,
                forecast_source=fc_src,
                urllc_surge_towers=surge_towers,
                ues=ti["ues_snapshot"],
                handover_events=ti["handover_events"],
                pre_reserved_by_tower=ti["pre_reserved_by_tower"] if alg == "slicex_ai" else {},
            )

            amb_sid = ti["ambulance_serving_id"]
            amb_q = next(
                (q for q in step_out.queue_states if q.tower_id == amb_sid and q.slice_id == "URLLC"),
                None,
            )
            amb_ok = (
                amb_sid is not None
                and amb_q is not None
                and amb_q.p95_delay_ms <= phys.urllc_sla_max_delay_ms
                and amb_q.packet_loss_rate < phys.urllc_sla_max_loss_rate
            )

            tick_records.append(
                {
                    "tick": t_idx,
                    "queue_states": step_out.queue_states,
                    "decisions": step_out.decisions,
                    "usable_capacities": step_out.usable_capacities,
                    "handover_count": step_out.handover_count,
                    "handover_interruption_ms": step_out.handover_interruption_ms,
                    "ambulance_sla_ok": amb_ok,
                }
            )

        metrics = aggregate_run_metrics(
            tick_records=tick_records,
            profiles=profs,
            physics=phys,
            tick_duration_for_outage_s=phys.cell_tick_duration_s,
            run_id=f"{spec.scenario_id}-{alg}-s{seed}",
            data_origin="simulated_paired_cell_run",
            warmup_ticks=spec.warmup_ticks,
        )
        results[alg] = metrics

    return {
        "scenario_id": spec.scenario_id,
        "seed": seed,
        "trace_hash": trace_hash,
        "results": results,
    }
