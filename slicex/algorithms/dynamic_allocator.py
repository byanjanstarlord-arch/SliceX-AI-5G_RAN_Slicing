"""Dynamic reactive allocator using previous-tick observed demand (PRD Section 13.3)."""

from __future__ import annotations

from slicex.algorithms.base import AllocationContext, BaseAllocator, compute_effective_bounds
from slicex.models.entities import AllocationDecision
from slicex.models.slice_types import SLICE_ORDER, SliceId


class DynamicAllocator(BaseAllocator):
    """Priority-aware reactive baseline operating on one-tick lagged demand."""

    name = "dynamic"

    def allocate(self, ctx: AllocationContext) -> AllocationDecision:
        cap = max(0.0, float(ctx.usable_capacity_mbps))
        if cap <= 0.0:
            zeros = {s: 0.0 for s in SLICE_ORDER}
            return AllocationDecision(
                tower_id=ctx.tower_id,
                tick=ctx.tick,
                usable_capacity_mbps=0.0,
                targets_mbps=dict(zeros),
                actual_demand_mbps={s: round(ctx.actual_demand_mbps.get(s, 0.0), 4) for s in SLICE_ORDER},
                previous_allocation_mbps={s: round(ctx.previous_allocation_mbps.get(s, 0.0), 4) for s in SLICE_ORDER},
                raw_lp_allocation_mbps=dict(zeros),
                final_allocation_mbps=dict(zeros),
                policy_name=self.name,
                feasible=True,
                explanation=f"Tower {ctx.tower_id} offline (0.0 Mbps usable).",
            )

        drain_factor = ctx.config.lp.backlog_drain_factor
        targets: dict[SliceId, float] = {}
        for s in SLICE_ORDER:
            lagged_dem = max(0.0, ctx.last_observed_demand_mbps.get(s, 0.0))
            backlog_rate = max(0.0, ctx.current_backlog_mbit.get(s, 0.0)) / max(1e-6, ctx.tick_duration_s)
            targets[s] = lagged_dem + backlog_rate * drain_factor

        eff_min, eff_max, min_shortfall = compute_effective_bounds(cap, ctx.profiles)
        alloc: dict[SliceId, float] = dict(eff_min)
        remaining = max(0.0, cap - sum(alloc.values()))

        # Step 3: Serve URLLC requirement first with 5% headroom up to configured max
        urllc_desired = min(eff_max["URLLC"], targets["URLLC"] * ctx.config.lp.dynamic_urllc_headroom)
        urllc_extra = min(remaining, max(0.0, urllc_desired - alloc["URLLC"]))
        alloc["URLLC"] += urllc_extra
        remaining -= urllc_extra

        # Step 4: Share remaining capacity between eMBB (1.8) and mMTC (1.0) by weighted unmet need
        if remaining > 1e-9:
            unmet_embb = max(0.0, targets["eMBB"] - alloc["eMBB"])
            unmet_mmtc = max(0.0, targets["mMTC"] - alloc["mMTC"])
            w_embb = unmet_embb * ctx.config.lp.dynamic_embb_weight
            w_mmtc = unmet_mmtc * ctx.config.lp.dynamic_mmtc_weight
            w_sum = w_embb + w_mmtc
            if w_sum <= 1e-9:
                # If neither slice has unmet demand above minimum, split residual by static preference weights
                w_embb = ctx.config.lp.dynamic_embb_weight
                w_mmtc = ctx.config.lp.dynamic_mmtc_weight
                w_sum = w_embb + w_mmtc

            embb_room = max(0.0, eff_max["eMBB"] - alloc["eMBB"])
            mmtc_room = max(0.0, eff_max["mMTC"] - alloc["mMTC"])

            add_embb = min(embb_room, remaining * (w_embb / w_sum))
            add_mmtc = min(mmtc_room, remaining * (w_mmtc / w_sum))
            alloc["eMBB"] += add_embb
            alloc["mMTC"] += add_mmtc
            remaining -= (add_embb + add_mmtc)

            # Reallocate any cap-clipped residual to the other slice if room exists
            if remaining > 1e-9:
                extra_embb = min(max(0.0, eff_max["eMBB"] - alloc["eMBB"]), remaining)
                alloc["eMBB"] += extra_embb
                remaining -= extra_embb
            if remaining > 1e-9:
                extra_mmtc = min(max(0.0, eff_max["mMTC"] - alloc["mMTC"]), remaining)
                alloc["mMTC"] += extra_mmtc
                remaining -= extra_mmtc

        alloc = {s: round(alloc[s], 6) for s in SLICE_ORDER}
        total = sum(alloc.values())
        if total > cap and total > 0:
            scale = cap / total
            alloc = {s: alloc[s] * scale for s in SLICE_ORDER}

        shortfall_note = (
            f" Minimum guarantees scaled down by {min_shortfall:.2f} Mbps due to reduced capacity."
            if min_shortfall > 1e-6
            else ""
        )
        return AllocationDecision(
            tower_id=ctx.tower_id,
            tick=ctx.tick,
            usable_capacity_mbps=round(cap, 6),
            targets_mbps={s: round(targets[s], 4) for s in SLICE_ORDER},
            actual_demand_mbps={s: round(ctx.actual_demand_mbps.get(s, 0.0), 4) for s in SLICE_ORDER},
            previous_allocation_mbps={s: round(ctx.previous_allocation_mbps.get(s, 0.0), 4) for s in SLICE_ORDER},
            raw_lp_allocation_mbps=dict(alloc),
            final_allocation_mbps=dict(alloc),
            policy_name=self.name,
            risk_target_reasons={
                s: f"Reactive t-1 demand ({ctx.last_observed_demand_mbps.get(s, 0.0):.2f}) + 1.15x backlog drain"
                for s in SLICE_ORDER
            },
            lp_status="not_applicable",
            feasible=min_shortfall <= 1e-6,
            infeasible_reason=shortfall_note.strip() or None,
            explanation=(
                f"Dynamic reactive split on {ctx.tower_id} ({cap:.1f} Mbps usable): "
                f"URLLC={alloc['URLLC']:.2f}, eMBB={alloc['eMBB']:.2f}, mMTC={alloc['mMTC']:.2f} Mbps.{shortfall_note}"
            ),
        )
