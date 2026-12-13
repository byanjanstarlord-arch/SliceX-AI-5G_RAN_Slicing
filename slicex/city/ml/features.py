"""Prior-tick-only feature engineering for City Twin Event Classifier (13) and Demand Forecaster (33)."""

from __future__ import annotations

import math

import numpy as np

from slicex.city.traffic_model import ZoneTrafficModel
from slicex.models.entities import EventClass, TraceTick, Zone
from slicex.models.slice_types import SLICE_ORDER, SliceId

EVENT_CLASSES: tuple[EventClass, ...] = (
    "normal",
    "emergency",
    "streaming_burst",
    "iot_burst",
    "population_surge",
    "tower_failure",
    "combined",
)

CLASSIFIER_FEATURE_NAMES: list[str] = [
    "urllc_vs_tod_normal",
    "embb_vs_tod_normal",
    "mmtc_vs_tod_normal",
    "total_vs_tod_normal",
    "urllc_3tick_change",
    "embb_3tick_change",
    "mmtc_3tick_change",
    "urllc_mix_share",
    "embb_mix_share",
    "mmtc_mix_share",
    "mean_home_capacity_factor",
    "serving_tower_share",
    "hour_sin",
]

FORECASTER_FEATURE_NAMES: list[str] = (
    [f"urllc_lag_{k}" for k in range(1, 7)]
    + [f"embb_lag_{k}" for k in range(1, 7)]
    + [f"mmtc_lag_{k}" for k in range(1, 7)]
    + [
        "urllc_trend3",
        "urllc_mean6",
        "embb_trend3",
        "embb_mean6",
        "mmtc_trend3",
        "mmtc_mean6",
        "hour_sin",
        "hour_cos",
        "active_users_k",
        "streams_4k_k",
        "iot_report_load",
        "ambulances",
        "population_k",
        "capacity_factor",
        "emergency_flag",
    ]
)

assert len(CLASSIFIER_FEATURE_NAMES) == 13
assert len(FORECASTER_FEATURE_NAMES) == 33


def extract_zone_classifier_features(
    prior_ticks: list[TraceTick],
    zone: Zone,
    traffic_model: ZoneTrafficModel,
    target_hour: int,
) -> np.ndarray:
    """Extract 13 prior-tick-only relative traffic-shape features for one zone.

    Notice: never passes raw counts (population, ambulances, streams, devices).
    Uses prior_ticks[-1] (which is tick t-1 when predicting at tick t).
    """
    if not prior_ticks:
        normal = traffic_model.compute_normal_baseline(zone, target_hour)
        total_n = max(0.1, sum(normal.values()))
        return np.array(
            [
                1.0,
                1.0,
                1.0,
                1.0,
                0.0,
                0.0,
                0.0,
                normal["URLLC"] / total_n,
                normal["eMBB"] / total_n,
                normal["mMTC"] / total_n,
                1.0,
                1.0,
                math.sin(2.0 * math.pi * (target_hour % 24) / 24.0),
            ],
            dtype=float,
        )

    prev = prior_ticks[-1]
    prev_snap = prev.zone_snapshots[zone.zone_id]
    normal = traffic_model.compute_normal_baseline(zone, prev.hour_of_day)

    d_u = prev_snap.demand_mbps["URLLC"]
    d_e = prev_snap.demand_mbps["eMBB"]
    d_m = prev_snap.demand_mbps["mMTC"]
    d_tot = d_u + d_e + d_m

    n_u = max(0.05, normal["URLLC"])
    n_e = max(0.05, normal["eMBB"])
    n_m = max(0.05, normal["mMTC"])
    n_tot = max(0.10, n_u + n_e + n_m)

    t3_tick = prior_ticks[-4] if len(prior_ticks) >= 4 else prior_ticks[0]
    t3_snap = t3_tick.zone_snapshots[zone.zone_id]
    c_u = (d_u - t3_snap.demand_mbps["URLLC"]) / max(0.05, t3_snap.demand_mbps["URLLC"])
    c_e = (d_e - t3_snap.demand_mbps["eMBB"]) / max(0.05, t3_snap.demand_mbps["eMBB"])
    c_m = (d_m - t3_snap.demand_mbps["mMTC"]) / max(0.05, t3_snap.demand_mbps["mMTC"])

    denom_tot = max(0.05, d_tot)
    cap_vals = [prev.tower_capacity_factors.get(tid, 1.0) for tid in zone.home_towers]
    mean_cap = sum(cap_vals) / max(1, len(cap_vals))
    serving_share = len(prev_snap.serving_towers) / max(1, len(zone.home_towers))

    return np.array(
        [
            d_u / n_u,
            d_e / n_e,
            d_m / n_m,
            d_tot / n_tot,
            c_u,
            c_e,
            c_m,
            d_u / denom_tot,
            d_e / denom_tot,
            d_m / denom_tot,
            mean_cap,
            serving_share,
            math.sin(2.0 * math.pi * (prev.hour_of_day % 24) / 24.0),
        ],
        dtype=float,
    )


def extract_tower_forecaster_features(
    prior_ticks: list[TraceTick],
    tower_id: str,
    zones: list[Zone],
    fallback_hour: int,
    fallback_capacity_factor: float = 1.0,
) -> tuple[np.ndarray, dict[SliceId, float]]:
    """Extract 33 prior-tick-only features for one tower plus last observed demand dict."""
    if not prior_ticks:
        zeros = {sl: 0.0 for sl in SLICE_ORDER}
        vec = np.zeros(33, dtype=float)
        angle = 2.0 * math.pi * (fallback_hour % 24) / 24.0
        vec[24] = math.sin(angle)
        vec[25] = math.cos(angle)
        vec[31] = fallback_capacity_factor
        return vec, zeros

    window = prior_ticks[-6:]
    last_tick = window[-1]
    last_demand = {
        sl: float(last_tick.tower_demands.get(tower_id, {}).get(sl, 0.0))
        for sl in SLICE_ORDER
    }

    lags_and_stats: list[float] = []
    stats_list: list[float] = []
    for sl in SLICE_ORDER:
        series = [float(t.tower_demands.get(tower_id, {}).get(sl, 0.0)) for t in window]
        # Pad on left with earliest observed value if < 6 ticks exist
        while len(series) < 6:
            series.insert(0, series[0])
        # Most recent lag first: t-1, t-2, ..., t-6
        rev = list(reversed(series))
        lags_and_stats.extend(rev)
        trend3 = rev[0] - rev[min(3, len(rev) - 1)]
        mean6 = sum(rev) / 6.0
        stats_list.extend([trend3, mean6])

    hour = last_tick.hour_of_day
    angle = 2.0 * math.pi * (hour % 24) / 24.0

    # Aggregate prior-tick city context from zones served by this tower
    active_users = 0.0
    streams_4k = 0.0
    iot_load = 0.0
    ambulances = 0.0
    population = 0.0
    for zone in zones:
        snap = last_tick.zone_snapshots.get(zone.zone_id)
        if snap is None:
            continue
        if tower_id in snap.serving_towers:
            share = 1.0 / max(1, len(snap.serving_towers))
            active_users += snap.active_users * share
            streams_4k += snap.streams_4k * share
            iot_load += (snap.iot_devices * snap.reports_per_s / 1000.0) * share
            ambulances += snap.ambulances * share
            population += snap.population * share

    cap_factor = float(last_tick.tower_capacity_factors.get(tower_id, fallback_capacity_factor))
    emerg_flag = 1.0 if last_tick.emergency_declared else 0.0

    vec = np.array(
        lags_and_stats
        + stats_list
        + [
            math.sin(angle),
            math.cos(angle),
            active_users / 1000.0,
            streams_4k / 1000.0,
            iot_load,
            ambulances,
            population / 1000.0,
            cap_factor,
            emerg_flag,
        ],
        dtype=float,
    )
    assert vec.shape == (33,)
    return vec, last_demand
