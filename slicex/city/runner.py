"""City Twin orchestrator executing Static, Dynamic, and SliceX AI on identical TraceTicks."""

from __future__ import annotations

import uuid
from typing import Any

import numpy as np

from slicex.city.decisions import build_decision_record
from slicex.city.ml.event_classifier import CityEventClassifier
from slicex.city.ml.features import (
    extract_tower_forecaster_features,
    extract_zone_classifier_features,
)
from slicex.city.ml.forecaster import CityDemandForecaster
from slicex.city.ml.registry import ModelRegistry
from slicex.city.steering import apply_embb_steering
from slicex.city.traffic_model import ZoneTrafficModel
from slicex.city.twin import build_city_trace
from slicex.city.zones import default_city_stations, default_city_zones
from slicex.engine.metrics import aggregate_run_metrics
from slicex.engine.simulator import NetworkSliceSimulator
from slicex.models.config import SimulationConfig
from slicex.models.entities import (
    AllocatorName,
    BaseStation,
    DecisionRecord,
    QueueState,
    Scenario,
    SteeringAction,
    TraceTick,
    Zone,
)
from slicex.models.slice_types import SLICE_ORDER, SliceId, SliceProfile, default_slice_profiles


def precompute_city_ai_inputs(
    trace: list[TraceTick],
    zones: list[Zone],
    stations: list[BaseStation],
    classifier: CityEventClassifier,
    forecaster: CityDemandForecaster,
    physics: Any,
    force_fallback: bool = False,
) -> dict[str, Any]:
    """Batch-compute prior-tick classifier and forecaster outputs ONCE per immutable trace."""
    traffic_model = ZoneTrafficModel(physics)
    tower_ids = [s.station_id for s in stations]
    n_ticks = len(trace)
    n_zones = len(zones)

    clf_rows: list[np.ndarray] = []
    fc_rows: list[np.ndarray] = []
    last_obs_list: list[dict[str, dict[SliceId, float]]] = []

    for t_idx, trace_tick in enumerate(trace):
        prior = trace[:t_idx]
        for z in zones:
            clf_rows.append(extract_zone_classifier_features(prior, z, traffic_model, trace_tick.hour_of_day))
        t_last: dict[str, dict[SliceId, float]] = {}
        for tid in tower_ids:
            vec, last_obs = extract_tower_forecaster_features(
                prior,
                tid,
                zones,
                trace_tick.hour_of_day,
                trace_tick.tower_capacity_factors.get(tid, 1.0),
            )
            fc_rows.append(vec)
            t_last[tid] = last_obs
        last_obs_list.append(t_last)

    clf_preds_flat = classifier.predict_batch(np.vstack(clf_rows), emergency_declared_hint=False)
    clf_by_tick: list[dict[str, Any]] = []
    for t_idx in range(n_ticks):
        start = t_idx * n_zones
        clf_by_tick.append({zones[k].zone_id: clf_preds_flat[start + k] for k in range(n_zones)})

    # Single vectorized batch forecast across all (tick, tower) pairs
    flat_ids = [f"{t_idx}:{tid}" for t_idx in range(n_ticks) for tid in tower_ids]
    flat_last = {f"{t_idx}:{tid}": last_obs_list[t_idx][tid] for t_idx in range(n_ticks) for tid in tower_ids}
    batch_fc = forecaster.predict_batch(
        tower_ids=flat_ids,
        X=np.vstack(fc_rows),
        last_observed_by_tower=flat_last,
        force_fallback=force_fallback,
    )
    fc_by_tick: list[dict[str, dict[SliceId, dict[str, float]]]] = []
    for t_idx in range(n_ticks):
        fc_by_tick.append(
            {tid: batch_fc.forecasts_by_tower[f"{t_idx}:{tid}"] for tid in tower_ids}
        )

    return {
        "clf_by_tick": clf_by_tick,
        "fc_by_tick": fc_by_tick,
        "forecast_source": batch_fc.source,
    }


def run_city_on_trace(
    allocator_name: AllocatorName,
    scenario: Scenario,
    zones: list[Zone],
    stations: list[BaseStation],
    trace: list[TraceTick],
    trace_hash: str,
    profiles: dict[SliceId, SliceProfile] | None = None,
    config: SimulationConfig | None = None,
    classifier: CityEventClassifier | None = None,
    forecaster: CityDemandForecaster | None = None,
    run_id: str | None = None,
    data_origin: str = "simulated_single_run",
    precomputed_ai: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Execute one allocator across a pre-built immutable City Twin trace."""
    cfg = config or SimulationConfig()
    profs = profiles or default_slice_profiles()
    phys = cfg.physics
    traffic_model = ZoneTrafficModel(phys)

    if precomputed_ai is None:
        if classifier is None or forecaster is None:
            reg = ModelRegistry()
            if classifier is None:
                classifier, _, _ = reg.load_city_classifier()
            if forecaster is None:
                forecaster, _, _ = reg.load_city_forecaster()
        precomputed_ai = precompute_city_ai_inputs(
            trace=trace,
            zones=zones,
            stations=stations,
            classifier=classifier,
            forecaster=forecaster,
            physics=phys,
            force_fallback=cfg.ablations.rule_based_forecast,
        )

    rid = run_id or f"city-{scenario.scenario_id}-{allocator_name}-{uuid.uuid4().hex[:8]}"
    sim = NetworkSliceSimulator(allocator_name, stations, profs, cfg)
    tower_ids = [s.station_id for s in stations]
    station_to_zone = {tid: z.zone_id for z in zones for tid in z.home_towers}

    tick_records: list[dict[str, Any]] = []
    timeline: list[dict[str, Any]] = []
    decision_records: list[DecisionRecord] = []
    steering_log: list[dict[str, Any]] = []
    sla_heatmap: dict[str, list[dict[str, Any]]] = {z.zone_id: [] for z in zones}

    clf_correct = 0
    clf_total = 0
    forecast_hits_p99: dict[SliceId, list[bool]] = {sl: [] for sl in SLICE_ORDER}
    forecast_hits_p50: dict[SliceId, list[bool]] = {sl: [] for sl in SLICE_ORDER}

    for t_idx, trace_tick in enumerate(trace):
        prior = trace[:t_idx]

        # Step 1: Set tower capacity factors and noisy-neighbour flags from trace
        for sid, st in sim.stations.items():
            cf = trace_tick.tower_capacity_factors.get(sid, 1.0)
            st.capacity_factor = cf
            st.active = cf > 0.0
            st.noisy_neighbour = trace_tick.tower_noisy_neighbour.get(sid, False)

        # Step 2: Retrieve prior-tick Random Forest event classifications
        clf_by_zone = precomputed_ai["clf_by_tick"][t_idx]

        # Evaluate classifier vs prior-tick true label (when t >= 1)
        if t_idx >= 1:
            for z in zones:
                true_lbl = prior[-1].zone_snapshots[z.zone_id].true_event_label
                clf_total += 1
                if clf_by_zone[z.zone_id].label == true_lbl:
                    clf_correct += 1

        urllc_surge_towers: set[str] = set()
        if allocator_name == "slicex_ai":
            for z in zones:
                pred = clf_by_zone[z.zone_id]
                snap_prev = prior[-1].zone_snapshots[z.zone_id] if prior else None
                u_norm = traffic_model.compute_normal_baseline(z, trace_tick.hour_of_day)["URLLC"]
                urllc_elevated = snap_prev is not None and snap_prev.demand_mbps["URLLC"] > max(5.0, u_norm * 1.4)
                if pred.label == "emergency" or (pred.label == "combined" and urllc_elevated) or trace_tick.emergency_declared:
                    for tid in trace_tick.zone_serving_towers.get(z.zone_id, z.home_towers):
                        urllc_surge_towers.add(tid)
        elif trace_tick.emergency_declared:
            # Baselines receive only the core emergency signal
            for z in zones:
                if trace_tick.zone_snapshots[z.zone_id].ambulances > z.ambulances:
                    for tid in trace_tick.zone_serving_towers.get(z.zone_id, z.home_towers):
                        urllc_surge_towers.add(tid)

        # Step 3: Retrieve prior-tick batch quantile forecast
        forecasts_for_tick = precomputed_ai["fc_by_tick"][t_idx]
        forecast_source = precomputed_ai["forecast_source"]

        # Track quantile coverage vs actual demand before steering
        raw_demands = {tid: dict(trace_tick.tower_demands[tid]) for tid in tower_ids}
        if t_idx >= 1:
            for tid in tower_ids:
                for sl in SLICE_ORDER:
                    actual_v = raw_demands[tid][sl]
                    fc_sl = forecasts_for_tick[tid][sl]
                    forecast_hits_p99[sl].append(actual_v <= fc_sl["p99"])
                    forecast_hits_p50[sl].append(actual_v <= fc_sl["p50"])

        # Step 4: SliceX AI eMBB steering (City Twin only, after tick 3)
        steering_actions: list[SteeringAction] = []
        step_demands = raw_demands
        if allocator_name == "slicex_ai" and not cfg.ablations.no_embb_steering:
            step_demands, steering_actions, _added_cost_by_target = apply_embb_steering(
                tick=t_idx,
                stations=sim.stations,
                capacity_factors=trace_tick.tower_capacity_factors,
                noisy_flags=trace_tick.tower_noisy_neighbour,
                demands=raw_demands,
                forecasts=forecasts_for_tick,
                physics=phys,
            )
            for sa in steering_actions:
                steering_log.append(sa.model_dump())

        # Step 5: Step shared NetworkSliceSimulator
        step_out = sim.step(
            tick=t_idx,
            simulated_time_s=float(t_idx * 60),
            demand_by_tower=step_demands,
            forecasts_by_tower=forecasts_for_tick,
            forecast_source=forecast_source,
            urllc_surge_towers=urllc_surge_towers,
        )

        # Group queue states by tower
        q_by_tower: dict[str, dict[SliceId, QueueState]] = {}
        for qs in step_out.queue_states:
            q_by_tower.setdefault(qs.tower_id, {})[qs.slice_id] = qs
        dec_by_tower = {d.tower_id: d for d in step_out.decisions}

        # Step 6: Evaluate ambulance-zone emergency SLA + per-slice zone outage health
        ZONE_PRIMARY_SLICE: dict[str, SliceId] = {
            "iter_campus": "eMBB",
            "city_centre": "eMBB",
            "rasulgarh": "mMTC",
            "patia_infocity": "mMTC",
            "sum_hospital": "URLLC",
            "nh16_corridor": "URLLC",
        }
        zone_sla_results: dict[str, dict[str, Any]] = {}
        tick_amb_ok: bool | None = None
        any_amb_zone = False

        for z in zones:
            z_snap = trace_tick.zone_snapshots[z.zone_id]
            serving = trace_tick.zone_serving_towers.get(z.zone_id, [])
            if not serving:
                z_delay = 999.0
                z_loss = 1.0
                z_ok = False
            else:
                z_delay = max(
                    q_by_tower[tid]["URLLC"].p95_delay_ms for tid in serving if tid in q_by_tower
                )
                z_loss = max(
                    q_by_tower[tid]["URLLC"].packet_loss_rate for tid in serving if tid in q_by_tower
                )
                z_ok = (z_delay <= phys.urllc_sla_max_delay_ms) and (z_loss < phys.urllc_sla_max_loss_rate)

            has_amb = z_snap.ambulances > 0
            if has_amb:
                any_amb_zone = True
                if tick_amb_ok is None:
                    tick_amb_ok = z_ok
                else:
                    tick_amb_ok = tick_amb_ok and z_ok

            primary_slice = ZONE_PRIMARY_SLICE.get(z.zone_id, "URLLC")
            raw_towers = trace_tick.zone_serving_towers.get(z.zone_id, z.home_towers)
            if primary_slice == "eMBB":
                sl_dem = sum(raw_demands[tid]["eMBB"] for tid in raw_towers if tid in raw_demands)
                sl_step_dem = sum(step_demands[tid]["eMBB"] for tid in serving if tid in step_demands)
                sl_alloc = sum(dec_by_tower[tid].final_allocation_mbps["eMBB"] for tid in serving if tid in dec_by_tower)
                sl_steered = sum(sa.steered_mbps for sa in steering_actions if sa.source_tower_id in raw_towers)
                sl_unmet = max(0.0, sl_step_dem - sl_alloc)
                sl_served = min(sl_dem, sl_alloc + sl_steered)
                slice_outage = (not serving) or (sl_unmet > 22.0 and sl_served < sl_dem * 0.82)
                slice_active = slice_outage or sl_steered > 1.0 or z_snap.true_event_label in ("streaming_burst", "population_surge", "combined")
            elif primary_slice == "mMTC":
                sl_dem = sum(step_demands[tid]["mMTC"] for tid in serving if tid in step_demands)
                sl_alloc = sum(dec_by_tower[tid].final_allocation_mbps["mMTC"] for tid in serving if tid in dec_by_tower)
                sl_steered = 0.0
                sl_unmet = max(0.0, sl_dem - sl_alloc)
                slice_outage = (not serving) or (sl_unmet > 15.0 and sl_alloc < sl_dem * 0.80)
                slice_active = slice_outage or sl_dem >= 25.0 or z_snap.true_event_label in ("iot_burst", "population_surge", "combined")
            else:
                sl_dem = sum(step_demands[tid]["URLLC"] for tid in serving if tid in step_demands)
                sl_alloc = sum(dec_by_tower[tid].final_allocation_mbps["URLLC"] for tid in serving if tid in dec_by_tower)
                sl_steered = 0.0
                sl_unmet = max(0.0, sl_dem - sl_alloc)
                slice_outage = (not serving) or (has_amb and not z_ok)
                slice_active = has_amb or slice_outage

            zone_sla_results[z.zone_id] = {
                "zone_id": z.zone_id,
                "tick": t_idx,
                "ambulances": z_snap.ambulances,
                "worst_urllc_delay_ms": round(z_delay, 3),
                "worst_urllc_loss_pct": round(z_loss * 100.0, 3),
                "sla_ok": z_ok,
                "detected_event": clf_by_zone[z.zone_id].label,
                "true_event": z_snap.true_event_label,
                "serving_towers": serving,
                "primary_slice": primary_slice,
                "slice_demand_mbps": round(sl_dem, 2),
                "slice_allocated_mbps": round(sl_alloc, 2),
                "slice_steered_mbps": round(sl_steered, 2),
                "slice_unmet_mbps": round(sl_unmet, 2),
                "slice_outage": slice_outage,
                "slice_active": slice_active,
            }
            sla_heatmap[z.zone_id].append(
                {
                    "tick": t_idx,
                    "sla_ok": z_ok,
                    "delay_ms": round(z_delay, 3),
                    "loss_pct": round(z_loss * 100.0, 3),
                    "ambulances": z_snap.ambulances,
                    "detected_event": clf_by_zone[z.zone_id].label,
                }
            )

        tick_records.append(
            {
                "tick": t_idx,
                "queue_states": step_out.queue_states,
                "decisions": step_out.decisions,
                "usable_capacities": step_out.usable_capacities,
                "ambulance_sla_ok": tick_amb_ok if any_amb_zone else None,
            }
        )

        # Build per-tower snapshot for replay & Decision Explorer
        towers_tick_data: dict[str, Any] = {}
        for tid in tower_ids:
            dec = dec_by_tower[tid]
            tq = q_by_tower[tid]
            z_id = station_to_zone.get(tid, zones[0].zone_id)
            z_ok = zone_sla_results.get(z_id, {}).get("sla_ok", True)

            towers_tick_data[tid] = {
                "tower_id": tid,
                "usable_capacity_mbps": step_out.usable_capacities[tid],
                "capacity_factor": trace_tick.tower_capacity_factors.get(tid, 1.0),
                "raw_demand_mbps": raw_demands[tid],
                "effective_demand_mbps": step_demands[tid],
                "allocation_mbps": dec.final_allocation_mbps,
                "raw_lp_allocation_mbps": dec.raw_lp_allocation_mbps,
                "forecast": forecasts_for_tick[tid],
                "forecast_source": forecast_source,
                "urllc_p95_delay_ms": tq["URLLC"].p95_delay_ms,
                "urllc_loss_pct": round(tq["URLLC"].packet_loss_rate * 100.0, 3),
                "embb_delivered_mbps": tq["eMBB"].delivered_throughput_mbps,
                "mmtc_delivered_mbps": tq["mMTC"].delivered_throughput_mbps,
                "backlog_mbit": {sl: tq[sl].end_backlog_mbit for sl in SLICE_ORDER},
                "safety_override": dec.safety_override.model_dump() if dec.safety_override else None,
                "required_floor_mbps": round(dec.required_floor_mbps, 4),
                "feasible": dec.feasible,
            }

            # Record detailed DecisionRecord for notable events or ambulance-serving towers
            is_notable = (
                dec.safety_override is not None
                or any(s.source_tower_id == tid or s.target_tower_id == tid for s in steering_actions)
                or clf_by_zone[z_id].label != "normal"
                or not z_ok
                or tid in ("gnb-sum-hospital", "gnb-jagamohan-nagar", "gnb-rasulgarh", "gnb-iter-campus")
            )
            if is_notable:
                decision_records.append(
                    build_decision_record(
                        run_id=rid,
                        tick=t_idx,
                        zone_id=z_id,
                        tower_id=tid,
                        clf_pred=clf_by_zone[z_id],
                        tower_forecast=forecasts_for_tick[tid],
                        forecast_source=forecast_source,
                        decision=dec,
                        tower_queues=tq,
                        steering_actions=steering_actions,
                        sla_ok=z_ok,
                    )
                )

        timeline.append(
            {
                "tick": t_idx,
                "simulated_time": f"T+{t_idx:02d} min",
                "hour_of_day": trace_tick.hour_of_day,
                "emergency_declared": trace_tick.emergency_declared,
                "ambulance_sla_ok": tick_amb_ok,
                "reassociations": [r.model_dump() for r in trace_tick.reassociations],
                "steering_actions": [s.model_dump() for s in steering_actions],
                "zones": zone_sla_results,
                "towers": towers_tick_data,
            }
        )

    # Aggregate metrics (with city tick_duration_for_outage_s = 60.0 s = 1 min)
    metrics = aggregate_run_metrics(
        tick_records=tick_records,
        profiles=profs,
        physics=phys,
        tick_duration_for_outage_s=60.0,
        run_id=rid,
        data_origin=data_origin,
        warmup_ticks=0,
    )
    # Adjust eMBB demand served % cleanly against original unsteered offered demand when steering happened
    if allocator_name == "slicex_ai" and steering_log:
        orig_embb_offered_mbit = sum(
            trace_tick.tower_demands[tid]["eMBB"] * phys.cell_tick_duration_s
            for trace_tick in trace
            for tid in tower_ids
        )
        # User-equivalent delivered eMBB accounts for 1.25x steering overhead on steered portion
        total_steered_extra_mbit = sum(s["target_cost_mbps"] - s["steered_mbps"] for s in steering_log) * phys.cell_tick_duration_s
        raw_served_mbit = sum(
            qs.served_mbit for rec in tick_records for qs in rec["queue_states"] if qs.slice_id == "eMBB"
        )
        user_equiv_served = max(0.0, min(orig_embb_offered_mbit, raw_served_mbit - total_steered_extra_mbit * 0.8))
        if orig_embb_offered_mbit > 1e-9:
            metrics["embb_demand_served_pct"] = round(100.0 * user_equiv_served / orig_embb_offered_mbit, 2)

    metrics["event_classifier_accuracy"] = round(clf_correct / max(1, clf_total), 4)
    metrics["steered_embb_total_mbps"] = round(sum(float(s.get("steered_mbps", 0.0)) for s in steering_log), 4)
    metrics["steered_embb_cost_total_mbps"] = round(sum(float(s.get("target_cost_mbps", 0.0)) for s in steering_log), 4)
    metrics["steered_embb_action_count"] = len(steering_log)
    metrics["forecast_p99_coverage"] = {
        sl: round(float(np.mean(vals)), 4) if vals else 1.0
        for sl, vals in forecast_hits_p99.items()
    }
    metrics["forecast_p50_coverage"] = {
        sl: round(float(np.mean(vals)), 4) if vals else 1.0
        for sl, vals in forecast_hits_p50.items()
    }

    return {
        "run_id": rid,
        "allocator": allocator_name,
        "scenario_id": scenario.scenario_id,
        "scenario_name": scenario.name,
        "scenario_version": scenario.version,
        "seed": scenario.seed,
        "trace_hash": trace_hash,
        "data_origin": data_origin,
        "metrics": metrics,
        "timeline": timeline,
        "sla_heatmap": sla_heatmap,
        "steering_log": steering_log,
        "decision_records": [d.model_dump() for d in decision_records],
    }


def compare_city(
    scenario: Scenario,
    zones: list[Zone] | None = None,
    stations: list[BaseStation] | None = None,
    profiles: dict[SliceId, SliceProfile] | None = None,
    config: SimulationConfig | None = None,
    allocators: list[AllocatorName] | None = None,
    data_origin: str = "simulated_single_run",
) -> dict[str, Any]:
    """Build immutable City Twin trace once and replay across selected allocators."""
    z_list = zones or default_city_zones()
    s_list = stations or default_city_stations()
    cfg = config or SimulationConfig()
    profs = profiles or default_slice_profiles()
    algs: list[AllocatorName] = allocators or ["static", "dynamic", "slicex_ai"]

    trace, trace_hash = build_city_trace(scenario, z_list, s_list, cfg.physics)
    reg = ModelRegistry()
    classifier, clf_meta, clf_warn = reg.load_city_classifier()
    forecaster, fc_meta, fc_warn = reg.load_city_forecaster()
    pre_ai = precompute_city_ai_inputs(
        trace=trace,
        zones=z_list,
        stations=s_list,
        classifier=classifier,
        forecaster=forecaster,
        physics=cfg.physics,
        force_fallback=cfg.ablations.rule_based_forecast,
    )

    results: dict[str, Any] = {}
    for alg in algs:
        results[alg] = run_city_on_trace(
            allocator_name=alg,
            scenario=scenario,
            zones=z_list,
            stations=s_list,
            trace=trace,
            trace_hash=trace_hash,
            profiles=profs,
            config=cfg,
            classifier=classifier,
            forecaster=forecaster,
            data_origin=data_origin,
            precomputed_ai=pre_ai,
        )

    # Identify key event pause ticks for Judge Mode autoplay
    key_moments: list[dict[str, Any]] = []
    for evt in scenario.events:
        key_moments.append(
            {
                "tick": min(scenario.duration_ticks - 1, evt.start_tick + max(1, evt.ramp_ticks // 2)),
                "event_id": evt.event_id,
                "event_type": evt.event_type,
                "title": evt.description,
                "target_zone_id": evt.target_zone_id,
                "target_tower_id": evt.target_tower_id,
            }
        )
    key_moments.sort(key=lambda k: k["tick"])

    return {
        "comparison_id": f"cmp-{scenario.scenario_id}-s{scenario.seed}-{trace_hash[:8]}",
        "scenario": scenario.model_dump(),
        "zones": [z.model_dump() for z in z_list],
        "stations": [s.model_dump() for s in s_list],
        "trace_hash": trace_hash,
        "data_origin": data_origin,
        "key_moments": key_moments,
        "model_status": {
            "classifier_version": clf_meta.version if clf_meta else "rule_fallback",
            "classifier_fallback": clf_warn is not None,
            "forecaster_version": fc_meta.version if fc_meta else "rule_fallback",
            "forecaster_fallback": fc_warn is not None or cfg.ablations.rule_based_forecast,
            "warnings": [w for w in (clf_warn, fc_warn) if w],
        },
        "runs": results,
    }
