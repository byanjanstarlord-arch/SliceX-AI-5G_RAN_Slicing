"""SliceX AI allocator combining Quantile Risk Targets -> HiGHS LP -> Safety Controller."""

from __future__ import annotations

from slicex.algorithms.base import AllocationContext, BaseAllocator, compute_effective_bounds
from slicex.algorithms.lp_allocator import solve_tower_lp
from slicex.algorithms.safety_controller import apply_safety_controller
from slicex.models.entities import AllocationDecision
from slicex.models.slice_types import SLICE_ORDER, SliceId


class SliceXAIAllocator(BaseAllocator):
    """Predictive quantile-targeted LP optimizer protected by deterministic safety controller."""

    name = "slicex_ai"

    def __init__(self) -> None:
        self._last_safe_by_tower: dict[str, dict[SliceId, float]] = {}

    def reset(self) -> None:
        self._last_safe_by_tower.clear()

    def allocate(self, ctx: AllocationContext) -> AllocationDecision:
        cap = max(0.0, float(ctx.usable_capacity_mbps))
        abl = ctx.config.ablations
        eff_min, eff_max, min_shortfall = compute_effective_bounds(cap, ctx.profiles)

        targets: dict[SliceId, float] = {}
        reasons: dict[SliceId, str] = {}

        if abl.no_forecast:
            for s in SLICE_ORDER:
                val = max(0.0, ctx.last_observed_demand_mbps.get(s, 0.0))
                targets[s] = val
                reasons[s] = f"Ablation(no_forecast): last observed {val:.2f} Mbps"
        elif abl.median_only_forecast:
            for s in SLICE_ORDER:
                fc = ctx.forecasts.get(s, {})
                val = max(0.0, float(fc.get("p50", ctx.last_observed_demand_mbps.get(s, 0.0))))
                targets[s] = val
                reasons[s] = f"Ablation(median_only): P50={val:.2f} Mbps ({ctx.forecast_source})"
        else:
            urllc_fc = ctx.forecasts.get("URLLC", {})
            p90_u = float(urllc_fc.get("p90", ctx.last_observed_demand_mbps.get("URLLC", 0.0)))
            p95_u = float(urllc_fc.get("p95", p90_u))
            p99_u = float(urllc_fc.get("p99", p95_u))
            if ctx.urllc_surge_flagged or p90_u >= ctx.config.lp.urllc_p90_surge_threshold_mbps:
                targets["URLLC"] = max(0.0, p99_u)
                reasons["URLLC"] = (
                    f"P99={p99_u:.2f} Mbps selected (surge_flag={ctx.urllc_surge_flagged}, "
                    f"P90={p90_u:.2f} >= {ctx.config.lp.urllc_p90_surge_threshold_mbps}, {ctx.forecast_source})"
                )
            else:
                targets["URLLC"] = max(0.0, p95_u)
                reasons["URLLC"] = f"P95={p95_u:.2f} Mbps selected (calm regime, {ctx.forecast_source})"

            for s in ("eMBB", "mMTC"):
                fc = ctx.forecasts.get(s, {})
                backlog_mbit = max(0.0, float(ctx.current_backlog_mbit.get(s, 0.0)))
                base_q = "p90" if backlog_mbit > 0.5 else "p50"
                val = max(0.0, float(fc.get(base_q, fc.get("p50", ctx.last_observed_demand_mbps.get(s, 0.0)))))
                drain = (backlog_mbit / max(1e-6, ctx.tick_duration_s)) * ctx.config.lp.backlog_drain_factor
                targets[s] = val + drain
                reasons[s] = (
                    f"{base_q.upper()}={val:.2f} + drain={drain:.2f} Mbps ({ctx.forecast_source})"
                    if drain > 1e-3
                    else f"{base_q.upper()}={val:.2f} Mbps ({ctx.forecast_source})"
                )

        pre_reserve = 0.0 if abl.no_route_prereservation else max(0.0, ctx.pre_reserved_urllc_mbps)
        if pre_reserve > 0.0:
            targets["URLLC"] = max(targets["URLLC"], pre_reserve)
            reasons["URLLC"] += f" + route pre-reserve {pre_reserve:.1f} Mbps"

        last_safe = self._last_safe_by_tower.get(ctx.tower_id)
        lp_res = solve_tower_lp(
            usable_capacity_mbps=cap,
            targets_mbps=targets,
            previous_allocation_mbps=ctx.previous_allocation_mbps,
            eff_min=eff_min,
            eff_max=eff_max,
            lp_config=ctx.config.lp,
            ablations=abl,
            last_safe_allocation=last_safe,
        )

        safety_res = apply_safety_controller(
            tower_id=ctx.tower_id,
            tick=ctx.tick,
            usable_capacity_mbps=cap,
            lp_allocation=lp_res.allocation,
            urllc_target_mbps=targets["URLLC"],
            urllc_backlog_mbit=ctx.current_backlog_mbit.get("URLLC", 0.0),
            pre_reserved_urllc_mbps=pre_reserve,
            eff_min=eff_min,
            eff_max=eff_max,
            profiles=ctx.profiles,
            tick_duration_s=ctx.tick_duration_s,
            config=ctx.config,
            last_safe_allocation=last_safe,
        )

        if cap > 0.0 and safety_res.feasible:
            self._last_safe_by_tower[ctx.tower_id] = dict(safety_res.final_allocation)

        fallback_used = lp_res.fallback_used or safety_res.fallback_used
        fallback_reason = lp_res.fallback_reason or safety_res.fallback_reason
        feasible = safety_res.feasible and (min_shortfall <= 1e-6)
        infeasible_reason = safety_res.infeasible_reason
        if min_shortfall > 1e-6 and infeasible_reason is None:
            infeasible_reason = f"Tower usable capacity ({cap:.2f} Mbps) below sum of slice minimums."

        final_alloc = safety_res.final_allocation
        explanation_parts = [
            (
                f"SliceX AI ({ctx.tower_id}, {cap:.1f} Mbps usable): "
                f"targets U={targets['URLLC']:.2f}, E={targets['eMBB']:.2f}, M={targets['mMTC']:.2f} -> "
                f"final U={final_alloc['URLLC']:.2f}, E={final_alloc['eMBB']:.2f}, M={final_alloc['mMTC']:.2f} Mbps "
                f"(LP {lp_res.status_label} in {lp_res.solve_time_ms:.2f} ms, floor={safety_res.required_floor_mbps:.2f} Mbps)."
            )
        ]
        if safety_res.override is not None:
            explanation_parts.append(safety_res.override.explanation)
        if fallback_used and fallback_reason:
            explanation_parts.append(f"Fallback: {fallback_reason}")

        return AllocationDecision(
            tower_id=ctx.tower_id,
            tick=ctx.tick,
            usable_capacity_mbps=round(cap, 6),
            targets_mbps={s: round(targets[s], 4) for s in SLICE_ORDER},
            actual_demand_mbps={s: round(ctx.actual_demand_mbps.get(s, 0.0), 4) for s in SLICE_ORDER},
            previous_allocation_mbps={s: round(ctx.previous_allocation_mbps.get(s, 0.0), 4) for s in SLICE_ORDER},
            raw_lp_allocation_mbps={s: round(lp_res.allocation[s], 6) for s in SLICE_ORDER},
            final_allocation_mbps=final_alloc,
            policy_name=self.name,
            risk_target_reasons=reasons,
            lp_status=lp_res.status_label,
            lp_objective_value=round(lp_res.objective_value, 4) if lp_res.objective_value is not None else None,
            lp_objective_terms=lp_res.objective_terms,
            lp_slack=lp_res.slack,
            lp_solve_time_ms=lp_res.solve_time_ms,
            safety_override=safety_res.override,
            required_floor_mbps=safety_res.required_floor_mbps,
            fallback_used=fallback_used,
            fallback_reason=fallback_reason,
            feasible=feasible,
            infeasible_reason=infeasible_reason,
            explanation=" ".join(explanation_parts),
        )
