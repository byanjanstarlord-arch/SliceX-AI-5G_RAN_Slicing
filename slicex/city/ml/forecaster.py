"""City Twin XGBoost quantile demand forecaster (350 trees, depth 6, delta target, 33 features)."""

from __future__ import annotations

import time
from dataclasses import dataclass

import numpy as np
from xgboost import XGBRegressor

from slicex.city.ml.fallback import predict_rule_based_quantiles
from slicex.city.ml.features import FORECASTER_FEATURE_NAMES
from slicex.models.slice_types import SLICE_ORDER, SliceId

QUANTILES: dict[str, float] = {
    "p50": 0.50,
    "p90": 0.90,
    "p95": 0.95,
    "p99": 0.99,
    "p50_t5": 0.50,
}


@dataclass
class BatchForecastResult:
    forecasts_by_tower: dict[str, dict[SliceId, dict[str, float]]]
    source: str  # "ml" or "fallback"
    model_version: str
    inference_duration_ms: float


class CityDemandForecaster:
    """Batch XGBoost quantile regressor predicting change from last observed demand."""

    def __init__(
        self,
        models: dict[tuple[SliceId, str], XGBRegressor] | None = None,
        model_version: str = "untrained",
    ) -> None:
        self.models = models or {}
        self.model_version = model_version
        self.feature_names = list(FORECASTER_FEATURE_NAMES)

    @classmethod
    def create_regressor(cls, quantile_alpha: float, seed: int = 42) -> XGBRegressor:
        return XGBRegressor(
            objective="reg:quantileerror",
            quantile_alpha=quantile_alpha,
            n_estimators=350,
            max_depth=6,
            learning_rate=0.05,
            subsample=0.85,
            colsample_bytree=0.85,
            random_state=seed,
            n_jobs=1,
            tree_method="hist",
        )

    def is_ready(self) -> bool:
        expected_keys = {(sl, qk) for sl in SLICE_ORDER for qk in QUANTILES}
        return expected_keys.issubset(self.models.keys())

    def predict_batch(
        self,
        tower_ids: list[str],
        X: np.ndarray,
        last_observed_by_tower: dict[str, dict[SliceId, float]],
        force_fallback: bool = False,
    ) -> BatchForecastResult:
        """Predict next-tick P50/P90/P95/P99 + 5-tick-ahead P50 for all towers in one batch."""
        t0 = time.perf_counter()
        if force_fallback or not self.is_ready():
            fc_map = {
                tid: predict_rule_based_quantiles(last_observed_by_tower.get(tid, {}))
                for tid in tower_ids
            }
            return BatchForecastResult(
                forecasts_by_tower=fc_map,
                source="fallback",
                model_version="rule_fallback",
                inference_duration_ms=round((time.perf_counter() - t0) * 1000.0, 4),
            )

        if X.shape[1] != len(self.feature_names):
            raise ValueError(f"Expected {len(self.feature_names)} features, got {X.shape[1]}")

        raw_preds: dict[tuple[SliceId, str], np.ndarray] = {}
        X_f32 = np.ascontiguousarray(X, dtype=np.float32)
        for sl in SLICE_ORDER:
            for qk in QUANTILES:
                reg = self.models[(sl, qk)]
                raw_preds[(sl, qk)] = reg.get_booster().inplace_predict(X_f32)

        fc_map: dict[str, dict[SliceId, dict[str, float]]] = {}
        for idx, tid in enumerate(tower_ids):
            last_obs = last_observed_by_tower.get(tid, {})
            tower_fc: dict[SliceId, dict[str, float]] = {}
            for sl in SLICE_ORDER:
                base = max(0.0, float(last_obs.get(sl, 0.0)))
                scale = max(1.0, base)
                p50 = max(0.0, base + scale * float(raw_preds[(sl, "p50")][idx]))
                p90 = max(0.0, base + scale * float(raw_preds[(sl, "p90")][idx]))
                p95 = max(0.0, base + scale * float(raw_preds[(sl, "p95")][idx]))
                p99 = max(0.0, base + scale * float(raw_preds[(sl, "p99")][idx]))
                p50_t5 = max(0.0, base + scale * float(raw_preds[(sl, "p50_t5")][idx]))
                # Enforce quantile monotonicity across the ladder
                ordered = sorted([p50, p90, p95, p99])
                tower_fc[sl] = {
                    "p50": round(ordered[0], 4),
                    "p90": round(ordered[1], 4),
                    "p95": round(ordered[2], 4),
                    "p99": round(ordered[3], 4),
                    "p50_t5": round(p50_t5, 4),
                }
            fc_map[tid] = tower_fc

        return BatchForecastResult(
            forecasts_by_tower=fc_map,
            source="ml",
            model_version=self.model_version,
            inference_duration_ms=round((time.perf_counter() - t0) * 1000.0, 4),
        )
