"""Documented rule-based fallback quantile forecaster (factors 1.0 / 1.10 / 1.175 / 1.25)."""

from __future__ import annotations

from slicex.models.slice_types import SLICE_ORDER, SliceId

FALLBACK_FACTORS: dict[str, float] = {
    "p50": 1.0,
    "p90": 1.10,
    "p95": 1.175,
    "p99": 1.25,
    "p50_t5": 1.0,
}


def predict_rule_based_quantiles(last_observed: dict[SliceId, float]) -> dict[SliceId, dict[str, float]]:
    """Compute fallback quantile ladder strictly labelled as non-ML fallback."""
    out: dict[SliceId, dict[str, float]] = {}
    for sl in SLICE_ORDER:
        val = max(0.0, float(last_observed.get(sl, 0.0)))
        out[sl] = {
            "p50": round(val * FALLBACK_FACTORS["p50"], 4),
            "p90": round(val * FALLBACK_FACTORS["p90"], 4),
            "p95": round(val * FALLBACK_FACTORS["p95"], 4),
            "p99": round(val * FALLBACK_FACTORS["p99"], 4),
            "p50_t5": round(val * FALLBACK_FACTORS["p50_t5"], 4),
        }
    return out
