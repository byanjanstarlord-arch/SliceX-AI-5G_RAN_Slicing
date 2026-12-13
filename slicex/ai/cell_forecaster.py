"""Separate Cell-Level GradientBoosting quantile ladder forecaster (PRD Section 14.3)."""

from __future__ import annotations

import time
from dataclasses import dataclass

import numpy as np
from sklearn.ensemble import GradientBoostingRegressor

from slicex.models.slice_types import SLICE_ORDER, SliceId

CELL_FALLBACK_FACTORS: dict[str, float] = {
    "p50": 1.0,
    "p90": 1.10,
    "p95": 1.175,
    "p99": 1.25,
}

CELL_FEATURE_NAMES: list[str] = (
    [f"urllc_lag_{k}" for k in range(1, 7)]
    + [f"embb_lag_{k}" for k in range(1, 7)]
    + [f"mmtc_lag_{k}" for k in range(1, 7)]
    + [
        "urllc_trend3",
        "embb_trend3",
        "mmtc_trend3",
        "ue_count_urllc",
        "ue_count_embb",
        "ue_count_mmtc",
        "capacity_factor",
        "noisy_neighbour",
    ]
)


def extract_cell_tower_features(
    demand_history: list[dict[SliceId, float]],
    ue_counts: dict[SliceId, int],
    capacity_factor: float,
    noisy_neighbour: bool,
) -> tuple[np.ndarray, dict[SliceId, float]]:
    """Build 26 prior-tick features for one gNB in Cell-Level Lab."""
    if not demand_history:
        zeros = {sl: 0.0 for sl in SLICE_ORDER}
        vec = np.zeros(len(CELL_FEATURE_NAMES), dtype=float)
        vec[21] = ue_counts.get("URLLC", 0)
        vec[22] = ue_counts.get("eMBB", 0)
        vec[23] = ue_counts.get("mMTC", 0)
        vec[24] = capacity_factor
        vec[25] = 1.0 if noisy_neighbour else 0.0
        return vec, zeros

    window = demand_history[-6:]
    last = window[-1]
    lags: list[float] = []
    trends: list[float] = []
    for sl in SLICE_ORDER:
        series = [float(d.get(sl, 0.0)) for d in window]
        while len(series) < 6:
            series.insert(0, series[0])
        rev = list(reversed(series))
        lags.extend(rev)
        trends.append(rev[0] - rev[min(3, len(rev) - 1)])

    vec = np.array(
        lags
        + trends
        + [
            float(ue_counts.get("URLLC", 0)),
            float(ue_counts.get("eMBB", 0)),
            float(ue_counts.get("mMTC", 0)),
            float(capacity_factor),
            1.0 if noisy_neighbour else 0.0,
        ],
        dtype=float,
    )
    return vec, {sl: float(last.get(sl, 0.0)) for sl in SLICE_ORDER}


@dataclass
class CellForecastBatch:
    forecasts_by_tower: dict[str, dict[SliceId, dict[str, float]]]
    source: str
    model_version: str
    inference_duration_ms: float


class CellQuantileForecaster:
    """GradientBoosting quantile ladder forecaster dedicated to Cell-Level Lab & X1-X10."""

    def __init__(
        self,
        models: dict[tuple[SliceId, str], GradientBoostingRegressor] | None = None,
        model_version: str = "untrained",
    ) -> None:
        self.models = models or {}
        self.model_version = model_version
        self.feature_names = list(CELL_FEATURE_NAMES)

    @classmethod
    def create_regressor(cls, quantile: float, seed: int = 42) -> GradientBoostingRegressor:
        return GradientBoostingRegressor(
            loss="quantile",
            alpha=quantile,
            n_estimators=120,
            max_depth=4,
            learning_rate=0.06,
            subsample=0.85,
            random_state=seed,
        )

    def is_ready(self) -> bool:
        expected = {(sl, qk) for sl in SLICE_ORDER for qk in ("p50", "p90", "p95", "p99")}
        return expected.issubset(self.models.keys())

    def predict_batch(
        self,
        tower_ids: list[str],
        X: np.ndarray,
        last_observed_by_tower: dict[str, dict[SliceId, float]],
        force_fallback: bool = False,
    ) -> CellForecastBatch:
        t0 = time.perf_counter()
        if force_fallback or not self.is_ready():
            fc_map: dict[str, dict[SliceId, dict[str, float]]] = {}
            for tid in tower_ids:
                obs = last_observed_by_tower.get(tid, {})
                fc_map[tid] = {
                    sl: {
                        qk: round(max(0.0, float(obs.get(sl, 0.0))) * CELL_FALLBACK_FACTORS[qk], 4)
                        for qk in ("p50", "p90", "p95", "p99")
                    }
                    for sl in SLICE_ORDER
                }
            return CellForecastBatch(
                forecasts_by_tower=fc_map,
                source="fallback",
                model_version="cell_rule_fallback",
                inference_duration_ms=round((time.perf_counter() - t0) * 1000.0, 4),
            )

        raw: dict[tuple[SliceId, str], np.ndarray] = {}
        for sl in SLICE_ORDER:
            for qk in ("p50", "p90", "p95", "p99"):
                raw[(sl, qk)] = self.models[(sl, qk)].predict(X)

        fc_map = {}
        for idx, tid in enumerate(tower_ids):
            obs = last_observed_by_tower.get(tid, {})
            tower_fc: dict[SliceId, dict[str, float]] = {}
            for sl in SLICE_ORDER:
                base = max(0.0, float(obs.get(sl, 0.0)))
                vals = sorted(
                    [
                        max(0.0, base + float(raw[(sl, qk)][idx]))
                        for qk in ("p50", "p90", "p95", "p99")
                    ]
                )
                tower_fc[sl] = {
                    "p50": round(vals[0], 4),
                    "p90": round(vals[1], 4),
                    "p95": round(vals[2], 4),
                    "p99": round(vals[3], 4),
                }
            fc_map[tid] = tower_fc

        return CellForecastBatch(
            forecasts_by_tower=fc_map,
            source="ml",
            model_version=self.model_version,
            inference_duration_ms=round((time.perf_counter() - t0) * 1000.0, 4),
        )
