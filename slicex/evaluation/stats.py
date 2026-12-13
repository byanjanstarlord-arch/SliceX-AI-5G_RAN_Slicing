"""Statistical comparison helpers: 95% CI, paired Wilcoxon signed-rank, paired t-test, effect size."""

from __future__ import annotations

import math
from typing import Any

import numpy as np
from scipy import stats


def summarize_paired_samples(
    baseline: list[float],
    candidate: list[float],
    higher_is_better: bool = True,
) -> dict[str, Any]:
    """Compute mean, 95% CI, absolute delta, paired Wilcoxon, paired t-test, and Cohen's d."""
    a = np.asarray(baseline, dtype=float)
    b = np.asarray(candidate, dtype=float)
    if a.size != b.size or a.size == 0:
        raise ValueError("Paired sample lists must be equal length and non-empty")

    n = int(a.size)
    mean_a = float(np.mean(a))
    mean_b = float(np.mean(b))
    diff = b - a
    mean_diff = float(np.mean(diff))
    std_diff = float(np.std(diff, ddof=1)) if n > 1 else 0.0

    def _ci95(arr: np.ndarray) -> tuple[float, float]:
        m = float(np.mean(arr))
        if n < 2:
            return m, m
        se = float(np.std(arr, ddof=1)) / math.sqrt(n)
        if se <= 1e-12:
            return m, m
        lo, hi = stats.t.interval(0.95, df=n - 1, loc=m, scale=se)
        return float(lo), float(hi)

    ci_a = _ci95(a)
    ci_b = _ci95(b)

    if n < 2 or std_diff <= 1e-12 or np.allclose(diff, 0.0):
        w_stat, w_p = 0.0, 1.0
        t_stat, t_p = 0.0, 1.0
        d_eff = 0.0
    else:
        alternative = "greater" if higher_is_better else "less"
        try:
            w_res = stats.wilcoxon(b, a, zero_method="wilcox", alternative=alternative)
            w_stat, w_p = float(w_res.statistic), float(w_res.pvalue)
        except Exception:
            w_stat, w_p = 0.0, 1.0

        try:
            t_res = stats.ttest_rel(b, a, alternative=alternative)
            t_stat = float(t_res.statistic) if np.isfinite(t_res.statistic) else 0.0
            t_p = float(t_res.pvalue) if np.isfinite(t_res.pvalue) else 1.0
        except Exception:
            t_stat, t_p = 0.0, 1.0

        d_eff = (mean_diff / std_diff) if std_diff > 1e-12 else 0.0

    return {
        "n": n,
        "direction": "higher_is_better" if higher_is_better else "lower_is_better",
        "baseline_mean": round(mean_a, 4),
        "baseline_ci95": [round(ci_a[0], 4), round(ci_a[1], 4)],
        "candidate_mean": round(mean_b, 4),
        "candidate_ci95": [round(ci_b[0], 4), round(ci_b[1], 4)],
        "absolute_delta": round(mean_diff, 4),
        "wilcoxon_statistic": round(w_stat, 4),
        "wilcoxon_p_value": round(w_p, 6),
        "paired_t_statistic": round(t_stat, 4),
        "paired_t_p_value": round(t_p, 6),
        "cohens_d": round(d_eff, 4),
        "significant_p_lt_0_01": bool(w_p < 0.01),
    }


def compute_ci95(values: list[float]) -> dict[str, float]:
    arr = np.asarray(values, dtype=float)
    n = int(arr.size)
    if n == 0:
        return {"mean": 0.0, "std": 0.0, "ci95_low": 0.0, "ci95_high": 0.0}
    m = float(np.mean(arr))
    s = float(np.std(arr, ddof=1)) if n > 1 else 0.0
    if n < 2 or s <= 1e-12:
        return {"mean": round(m, 4), "std": round(s, 4), "ci95_low": round(m, 4), "ci95_high": round(m, 4)}
    lo, hi = stats.t.interval(0.95, df=n - 1, loc=m, scale=s / math.sqrt(n))
    return {"mean": round(m, 4), "std": round(s, 4), "ci95_low": round(float(lo), 4), "ci95_high": round(float(hi), 4)}
