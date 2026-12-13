"""HiGHS Linear Programming optimizer for per-tower slice resource allocation (PRD Section 15)."""

from __future__ import annotations

import time
from dataclasses import dataclass

import numpy as np
from scipy.optimize import linprog

from slicex.models.config import AblationFlags, LPConfig
from slicex.models.slice_types import SLICE_ORDER, SliceId


@dataclass
class LPResult:
    success: bool
    status_label: str
    message: str
    allocation: dict[SliceId, float]
    objective_value: float | None
    objective_terms: dict[str, float]
    slack: dict[str, dict[SliceId, float]]
    solve_time_ms: float
    fallback_used: bool
    fallback_reason: str | None


def solve_tower_lp(
    usable_capacity_mbps: float,
    targets_mbps: dict[SliceId, float],
    previous_allocation_mbps: dict[SliceId, float],
    eff_min: dict[SliceId, float],
    eff_max: dict[SliceId, float],
    lp_config: LPConfig,
    ablations: AblationFlags,
    last_safe_allocation: dict[SliceId, float] | None = None,
) -> LPResult:
    """Solve the 15-variable constrained LP using scipy.optimize.linprog(method='highs').

    Variables x[0..14]:
      0..2  : b_0, b_1, b_2       (allocated Mbps per slice)
      3..5  : u_0, u_1, u_2       (shortfall slack >= target - b)
      6..8  : s_0, s_1, s_2       (surplus slack >= b - target)
      9..11 : dp_0, dp_1, dp_2    (positive churn)
      12..14: dm_0, dm_1, dm_2    (negative churn)
    """
    t0 = time.perf_counter()
    cap = max(0.0, float(usable_capacity_mbps))
    if cap <= 0.0:
        zeros = {s: 0.0 for s in SLICE_ORDER}
        return LPResult(
            success=True,
            status_label="tower_offline",
            message="Tower capacity is 0 Mbps",
            allocation=zeros,
            objective_value=0.0,
            objective_terms={"shortfall": 0.0, "surplus": 0.0, "churn": 0.0},
            slack={"shortfall": dict(zeros), "surplus": dict(zeros)},
            solve_time_ms=(time.perf_counter() - t0) * 1000.0,
            fallback_used=False,
            fallback_reason=None,
        )

    # Validate finite inputs before invoking HiGHS
    for s in SLICE_ORDER:
        vals = [targets_mbps[s], previous_allocation_mbps[s], eff_min[s], eff_max[s]]
        if not all(np.isfinite(vals)):
            return _fallback_result(
                cap, eff_min, eff_max, last_safe_allocation,
                "invalid_inputs", "Non-finite LP input detected", (time.perf_counter() - t0) * 1000.0
            )

    if ablations.equal_slice_weights:
        w = [10.0, 10.0, 10.0]
    else:
        w = [lp_config.w_urllc, lp_config.w_embb, lp_config.w_mmtc]

    c = np.zeros(15, dtype=float)
    for idx in range(3):
        c[3 + idx] = w[idx]
        c[6 + idx] = lp_config.lambda_surplus
        c[9 + idx] = lp_config.lambda_churn
        c[12 + idx] = lp_config.lambda_churn

    # Inequality constraints A_ub @ x <= b_ub (7 rows: 3 shortfall + 3 surplus + 1 capacity)
    A_ub = np.zeros((7, 15), dtype=float)
    b_ub = np.zeros(7, dtype=float)
    for i, s in enumerate(SLICE_ORDER):
        t_val = max(0.0, float(targets_mbps[s]))
        # -b_i - u_i <= -target_i
        A_ub[i, i] = -1.0
        A_ub[i, 3 + i] = -1.0
        b_ub[i] = -t_val
        # b_i - s_i <= target_i
        A_ub[3 + i, i] = 1.0
        A_ub[3 + i, 6 + i] = -1.0
        b_ub[3 + i] = t_val

    # sum(b_i) <= C
    A_ub[6, 0:3] = 1.0
    b_ub[6] = cap

    # Equality constraints A_eq @ x == b_eq (3 rows: b_i - dp_i + dm_i = b_prev_i)
    A_eq = np.zeros((3, 15), dtype=float)
    b_eq = np.zeros(3, dtype=float)
    for i, s in enumerate(SLICE_ORDER):
        A_eq[i, i] = 1.0
        A_eq[i, 9 + i] = -1.0
        A_eq[i, 12 + i] = 1.0
        b_eq[i] = max(0.0, float(previous_allocation_mbps[s]))

    bounds = []
    for s in SLICE_ORDER:
        lo = max(0.0, float(eff_min[s]))
        hi = max(lo, float(eff_max[s]))
        bounds.append((lo, hi))
    for _ in range(12):
        bounds.append((0.0, None))

    res = linprog(c=c, A_ub=A_ub, b_ub=b_ub, A_eq=A_eq, b_eq=b_eq, bounds=bounds, method="highs")
    elapsed_ms = (time.perf_counter() - t0) * 1000.0

    if not res.success or res.x is None or not np.all(np.isfinite(res.x)):
        return _fallback_result(
            cap, eff_min, eff_max, last_safe_allocation,
            "highs_failed", f"HiGHS solver status={res.status}: {res.message}", elapsed_ms
        )

    b_vals = np.clip(res.x[0:3], 0.0, cap)
    if float(np.sum(b_vals)) > cap + 1e-4:
        return _fallback_result(
            cap, eff_min, eff_max, last_safe_allocation,
            "capacity_violated", f"LP sum {np.sum(b_vals):.4f} exceeded usable capacity {cap:.4f}", elapsed_ms
        )

    # Enforce strict <= cap against numerical rounding
    if float(np.sum(b_vals)) > cap:
        b_vals = b_vals * (cap / float(np.sum(b_vals)))

    alloc = {s: float(b_vals[i]) for i, s in enumerate(SLICE_ORDER)}
    shortfall_slack = {s: max(0.0, float(res.x[3 + i])) for i, s in enumerate(SLICE_ORDER)}
    surplus_slack = {s: max(0.0, float(res.x[6 + i])) for i, s in enumerate(SLICE_ORDER)}
    churn_cost = float(sum(lp_config.lambda_churn * (res.x[9 + i] + res.x[12 + i]) for i in range(3)))
    shortfall_cost = float(sum(w[i] * res.x[3 + i] for i in range(3)))
    surplus_cost = float(sum(lp_config.lambda_surplus * res.x[6 + i] for i in range(3)))

    return LPResult(
        success=True,
        status_label="optimal",
        message=str(res.message),
        allocation=alloc,
        objective_value=float(res.fun),
        objective_terms={
            "shortfall": round(shortfall_cost, 4),
            "surplus": round(surplus_cost, 4),
            "churn": round(churn_cost, 4),
        },
        slack={"shortfall": shortfall_slack, "surplus": surplus_slack},
        solve_time_ms=round(elapsed_ms, 4),
        fallback_used=False,
        fallback_reason=None,
    )


def _fallback_result(
    cap: float,
    eff_min: dict[SliceId, float],
    eff_max: dict[SliceId, float],
    last_safe: dict[SliceId, float] | None,
    status_label: str,
    reason: str,
    elapsed_ms: float,
) -> LPResult:
    """Fall back to last safe feasible allocation or scaled minimums."""
    if last_safe is not None:
        candidate = {s: max(eff_min[s], min(eff_max[s], float(last_safe.get(s, 0.0)))) for s in SLICE_ORDER}
        tot = sum(candidate.values())
        if tot > cap and tot > 0:
            candidate = {s: candidate[s] * (cap / tot) for s in SLICE_ORDER}
    else:
        candidate = dict(eff_min)
        rem = max(0.0, cap - sum(candidate.values()))
        candidate["URLLC"] = min(eff_max["URLLC"], candidate["URLLC"] + rem * 0.5)
        rem = max(0.0, cap - sum(candidate.values()))
        candidate["eMBB"] = min(eff_max["eMBB"], candidate["eMBB"] + rem)

    zeros = {s: 0.0 for s in SLICE_ORDER}
    return LPResult(
        success=False,
        status_label=status_label,
        message=reason,
        allocation=candidate,
        objective_value=None,
        objective_terms={"shortfall": 0.0, "surplus": 0.0, "churn": 0.0},
        slack={"shortfall": dict(zeros), "surplus": dict(zeros)},
        solve_time_ms=round(elapsed_ms, 4),
        fallback_used=True,
        fallback_reason=reason,
    )
