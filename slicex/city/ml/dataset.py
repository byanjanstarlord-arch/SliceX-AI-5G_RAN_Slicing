"""Whole-trace synthetic dataset generation for City Twin ML training (PRD Section 14.5)."""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np

from slicex.city.ml.features import (
    extract_tower_forecaster_features,
    extract_zone_classifier_features,
)
from slicex.city.scenarios import builtin_city_scenarios
from slicex.city.traffic_model import ZoneTrafficModel
from slicex.city.twin import build_city_trace
from slicex.city.zones import default_city_stations, default_city_zones
from slicex.models.config import PhysicsConstants
from slicex.models.entities import Scenario, ScenarioEvent, TraceTick, Zone
from slicex.models.slice_types import SLICE_ORDER, SliceId


@dataclass
class ClassifierDataset:
    X: np.ndarray
    y: np.ndarray
    trace_ids: np.ndarray


@dataclass
class ForecasterDataset:
    X: np.ndarray
    y_delta: dict[SliceId, np.ndarray]
    y_abs: dict[SliceId, np.ndarray]
    y_delta_t5: dict[SliceId, np.ndarray]
    last_obs: dict[SliceId, np.ndarray]
    trace_ids: np.ndarray


def _random_perturbed_zones(rng: np.random.Generator) -> list[Zone]:
    zones = default_city_zones()
    perturbed: list[Zone] = []
    for z in zones:
        factor = float(rng.uniform(0.75, 1.25))  # +-25% zone size variation
        z_copy = z.model_copy(deep=True)
        z_copy.population = max(1000, int(round(z.population * factor)))
        z_copy.streams_4k = max(50, int(round(z.streams_4k * factor)))
        z_copy.iot_devices = max(200, int(round(z.iot_devices * factor)))
        perturbed.append(z_copy)
    return perturbed


def _make_random_event(
    event_type: str,
    zones: list[Zone],
    tower_ids: list[str],
    duration: int,
    rng: np.random.Generator,
    idx: int,
) -> ScenarioEvent:
    z = zones[int(rng.integers(0, len(zones)))]
    start = int(rng.integers(5, max(6, duration - 16)))
    ramp = int(rng.integers(1, 6))
    end = min(duration - 1, start + int(rng.integers(10, 30)))

    if event_type == "ambulance_burst":
        deltas = {"ambulances": float(rng.integers(2, 12))}
        return ScenarioEvent(
            event_id=f"tr-evt-{idx}",
            event_type="ambulance_burst",
            target_zone_id=z.zone_id,
            start_tick=start,
            ramp_ticks=ramp,
            end_tick=end,
            parameter_deltas=deltas,
        )
    if event_type == "streaming_burst":
        deltas = {"streams_4k": float(rng.integers(3000, 18000))}
        return ScenarioEvent(
            event_id=f"tr-evt-{idx}",
            event_type="streaming_burst",
            target_zone_id=z.zone_id,
            start_tick=start,
            ramp_ticks=ramp,
            end_tick=end,
            parameter_deltas=deltas,
        )
    if event_type == "iot_burst":
        deltas = {
            "iot_devices": float(rng.integers(15000, 90000)),
            "reports_per_s": float(rng.uniform(0.05, 0.4)),
        }
        return ScenarioEvent(
            event_id=f"tr-evt-{idx}",
            event_type="iot_burst",
            target_zone_id=z.zone_id,
            start_tick=start,
            ramp_ticks=ramp,
            end_tick=end,
            parameter_deltas=deltas,
        )
    if event_type == "population_surge":
        deltas = {
            "population": float(rng.integers(15000, 75000)),
            "active_share": float(rng.uniform(0.05, 0.25)),
            "streams_4k": float(rng.integers(1000, 5000)),
        }
        return ScenarioEvent(
            event_id=f"tr-evt-{idx}",
            event_type="population_surge",
            target_zone_id=z.zone_id,
            start_tick=start,
            ramp_ticks=ramp,
            end_tick=end,
            parameter_deltas=deltas,
        )
    if event_type == "tower_damage":
        tid = z.home_towers[int(rng.integers(0, len(z.home_towers)))]
        return ScenarioEvent(
            event_id=f"tr-evt-{idx}",
            event_type="tower_damage",
            target_tower_id=tid,
            target_zone_id=z.zone_id,
            start_tick=start,
            ramp_ticks=ramp,
            end_tick=end,
            parameter_deltas={"capacity_factor": float(rng.uniform(0.35, 0.75))},
        )
    # tower_failure
    tid = tower_ids[int(rng.integers(0, len(tower_ids)))]
    target_z = next((zn for zn in zones if tid in zn.home_towers), z)
    return ScenarioEvent(
        event_id=f"tr-evt-{idx}",
        event_type="tower_failure",
        target_tower_id=tid,
        target_zone_id=target_z.zone_id,
        start_tick=start,
        ramp_ticks=1,
        end_tick=end,
        parameter_deltas={"capacity_factor": 0.0},
    )


def build_trace_records(
    scenario: Scenario,
    zones: list[Zone],
    trace: list[TraceTick],
    trace_id: str,
    traffic_model: ZoneTrafficModel,
) -> tuple[list[tuple[np.ndarray, str, str]], list[tuple[np.ndarray, dict[SliceId, float], dict[SliceId, float], dict[SliceId, float], dict[SliceId, float], str]]]:
    """Convert one full trace into classifier rows & forecaster rows using strictly prior ticks."""
    stations = default_city_stations()
    clf_rows: list[tuple[np.ndarray, str, str]] = []
    fc_rows: list[tuple[np.ndarray, dict[SliceId, float], dict[SliceId, float], dict[SliceId, float], dict[SliceId, float], str]] = []

    n = len(trace)
    for t in range(1, n):
        prior = trace[:t]
        curr = trace[t]

        # Classifier rows per zone (label comes from prior-tick state or current event transition)
        for z in zones:
            x_clf = extract_zone_classifier_features(prior, z, traffic_model, curr.hour_of_day)
            # Predict the current active situation inferred from t-1 shape
            label = prior[-1].zone_snapshots[z.zone_id].true_event_label
            clf_rows.append((x_clf, str(label), trace_id))

        # Forecaster rows per tower (predicting tick t from prior[:t]; t+4 for 5-tick ahead)
        t5_idx = min(n - 1, t + 4)
        t5_tick = trace[t5_idx]
        for st in stations:
            x_fc, last_obs = extract_tower_forecaster_features(
                prior,
                st.station_id,
                zones,
                curr.hour_of_day,
                st.capacity_factor,
            )
            abs_target = {sl: curr.tower_demands[st.station_id][sl] for sl in SLICE_ORDER}
            delta_target = {
                sl: (abs_target[sl] - last_obs[sl]) / max(1.0, last_obs[sl])
                for sl in SLICE_ORDER
            }
            delta_t5 = {
                sl: (t5_tick.tower_demands[st.station_id][sl] - last_obs[sl]) / max(1.0, last_obs[sl])
                for sl in SLICE_ORDER
            }
            fc_rows.append((x_fc, delta_target, abs_target, delta_t5, last_obs, trace_id))

    return clf_rows, fc_rows


def generate_training_corpus(
    n_traces: int = 105,
    seed: int = 2026,
    ticks_per_trace: int = 58,
) -> tuple[ClassifierDataset, ForecasterDataset, list[str], ClassifierDataset, ForecasterDataset]:
    """Generate 105 randomized traces (normal, single, random pairs) + completely held-out Cyclone Day.

    Note: training combinations contain at most 2 overlapping events; Cyclone Day combines 4+ events
    and is strictly excluded from training/validation traces.
    """
    rng = np.random.default_rng(seed)
    physics = PhysicsConstants()
    traffic_model = ZoneTrafficModel(physics)
    stations = default_city_stations()
    tower_ids = [s.station_id for s in stations]

    event_types = [
        "ambulance_burst",
        "streaming_burst",
        "iot_burst",
        "population_surge",
        "tower_damage",
        "tower_failure",
    ]

    all_clf_x: list[np.ndarray] = []
    all_clf_y: list[str] = []
    all_clf_tid: list[str] = []

    all_fc_x: list[np.ndarray] = []
    all_fc_tid: list[str] = []
    fc_delta: dict[SliceId, list[float]] = {sl: [] for sl in SLICE_ORDER}
    fc_abs: dict[SliceId, list[float]] = {sl: [] for sl in SLICE_ORDER}
    fc_t5: dict[SliceId, list[float]] = {sl: [] for sl in SLICE_ORDER}
    fc_last: dict[SliceId, list[float]] = {sl: [] for sl in SLICE_ORDER}

    trace_ids: list[str] = []

    for i in range(n_traces):
        tid = f"trace_{i:03d}"
        trace_ids.append(tid)
        zones = _random_perturbed_zones(rng)
        duration = ticks_per_trace
        start_hour = int(rng.integers(0, 24))

        # Mix: ~15% normal, ~45% single-event, ~40% random pairs of 2 events
        roll = float(rng.random())
        events: list[ScenarioEvent] = []
        if roll < 0.15:
            pass
        elif roll < 0.60:
            et = event_types[int(rng.integers(0, len(event_types)))]
            events.append(_make_random_event(et, zones, tower_ids, duration, rng, 0))
        else:
            pair = rng.choice(event_types, size=2, replace=False)
            events.append(_make_random_event(str(pair[0]), zones, tower_ids, duration, rng, 0))
            events.append(_make_random_event(str(pair[1]), zones, tower_ids, duration, rng, 1))

        sc = Scenario(
            scenario_id=tid,
            name=tid,
            mode="city",
            version=1,
            description="Synthetic training trace",
            duration_ticks=duration,
            start_hour=start_hour,
            seed=seed + i + 1,
            events=events,
        )
        trace, _ = build_city_trace(sc, zones, stations, physics)
        c_rows, f_rows = build_trace_records(sc, zones, trace, tid, traffic_model)

        for x_c, y_c, tr_id in c_rows:
            all_clf_x.append(x_c)
            all_clf_y.append(y_c)
            all_clf_tid.append(tr_id)

        for x_f, d_tgt, a_tgt, t5_tgt, l_obs, tr_id in f_rows:
            all_fc_x.append(x_f)
            all_fc_tid.append(tr_id)
            for sl in SLICE_ORDER:
                fc_delta[sl].append(d_tgt[sl])
                fc_abs[sl].append(a_tgt[sl])
                fc_t5[sl].append(t5_tgt[sl])
                fc_last[sl].append(l_obs[sl])

    # Build completely held-out Cyclone Day evaluation set across 3 seeds
    cyclone = builtin_city_scenarios()["cyclone_day"]
    default_zones = default_city_zones()
    cyc_clf_x: list[np.ndarray] = []
    cyc_clf_y: list[str] = []
    cyc_clf_tid: list[str] = []
    cyc_fc_x: list[np.ndarray] = []
    cyc_fc_tid: list[str] = []
    cyc_delta: dict[SliceId, list[float]] = {sl: [] for sl in SLICE_ORDER}
    cyc_abs: dict[SliceId, list[float]] = {sl: [] for sl in SLICE_ORDER}
    cyc_t5: dict[SliceId, list[float]] = {sl: [] for sl in SLICE_ORDER}
    cyc_last: dict[SliceId, list[float]] = {sl: [] for sl in SLICE_ORDER}

    for s_offset in range(3):
        sc_cyc = cyclone.model_copy(deep=True)
        sc_cyc.seed = 42 + s_offset
        cyc_tid = f"heldout_cyclone_s{sc_cyc.seed}"
        trace_c, _ = build_city_trace(sc_cyc, default_zones, stations, physics)
        c_rows, f_rows = build_trace_records(sc_cyc, default_zones, trace_c, cyc_tid, traffic_model)
        for x_c, y_c, tr_id in c_rows:
            cyc_clf_x.append(x_c)
            cyc_clf_y.append(y_c)
            cyc_clf_tid.append(tr_id)
        for x_f, d_tgt, a_tgt, t5_tgt, l_obs, tr_id in f_rows:
            cyc_fc_x.append(x_f)
            cyc_fc_tid.append(tr_id)
            for sl in SLICE_ORDER:
                cyc_delta[sl].append(d_tgt[sl])
                cyc_abs[sl].append(a_tgt[sl])
                cyc_t5[sl].append(t5_tgt[sl])
                cyc_last[sl].append(l_obs[sl])

    clf_ds = ClassifierDataset(
        X=np.vstack(all_clf_x),
        y=np.asarray(all_clf_y, dtype=object),
        trace_ids=np.asarray(all_clf_tid, dtype=object),
    )
    fc_ds = ForecasterDataset(
        X=np.vstack(all_fc_x),
        y_delta={sl: np.asarray(fc_delta[sl], dtype=float) for sl in SLICE_ORDER},
        y_abs={sl: np.asarray(fc_abs[sl], dtype=float) for sl in SLICE_ORDER},
        y_delta_t5={sl: np.asarray(fc_t5[sl], dtype=float) for sl in SLICE_ORDER},
        last_obs={sl: np.asarray(fc_last[sl], dtype=float) for sl in SLICE_ORDER},
        trace_ids=np.asarray(all_fc_tid, dtype=object),
    )

    cyc_clf_ds = ClassifierDataset(
        X=np.vstack(cyc_clf_x),
        y=np.asarray(cyc_clf_y, dtype=object),
        trace_ids=np.asarray(cyc_clf_tid, dtype=object),
    )
    cyc_fc_ds = ForecasterDataset(
        X=np.vstack(cyc_fc_x),
        y_delta={sl: np.asarray(cyc_delta[sl], dtype=float) for sl in SLICE_ORDER},
        y_abs={sl: np.asarray(cyc_abs[sl], dtype=float) for sl in SLICE_ORDER},
        y_delta_t5={sl: np.asarray(cyc_t5[sl], dtype=float) for sl in SLICE_ORDER},
        last_obs={sl: np.asarray(cyc_last[sl], dtype=float) for sl in SLICE_ORDER},
        trace_ids=np.asarray(cyc_fc_tid, dtype=object),
    )
    return clf_ds, fc_ds, trace_ids, cyc_clf_ds, cyc_fc_ds
