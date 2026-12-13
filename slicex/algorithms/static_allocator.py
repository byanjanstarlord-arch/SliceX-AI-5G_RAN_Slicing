"""Static slicing baseline allocator (25% URLLC / 60% eMBB / 15% mMTC)."""

from __future__ import annotations

from slicex.algorithms.base import AllocationContext, BaseAllocator
from slicex.models.entities import AllocationDecision
from slicex.models.slice_types import SLICE_ORDER, SliceId


class StaticAllocator(BaseAllocator):
    """Fixed static percentage partition independent of demand."""

    name = "static"

    def allocate(self, ctx: AllocationContext) -> AllocationDecision:
        cap = max(0.0, float(ctx.usable_capacity_mbps))
        alloc: dict[SliceId, float] = {
            s: round(cap * ctx.profiles[s].static_share, 6)
            for s in SLICE_ORDER
        }
        # Guard against floating-point overshoot over usable capacity
        total = sum(alloc.values())
        if total > cap and total > 0:
            scale = cap / total
            alloc = {s: alloc[s] * scale for s in SLICE_ORDER}

        return AllocationDecision(
            tower_id=ctx.tower_id,
            tick=ctx.tick,
            usable_capacity_mbps=round(cap, 6),
            targets_mbps={s: round(alloc[s], 4) for s in SLICE_ORDER},
            actual_demand_mbps={s: round(ctx.actual_demand_mbps.get(s, 0.0), 4) for s in SLICE_ORDER},
            previous_allocation_mbps={s: round(ctx.previous_allocation_mbps.get(s, 0.0), 4) for s in SLICE_ORDER},
            raw_lp_allocation_mbps=dict(alloc),
            final_allocation_mbps=dict(alloc),
            policy_name=self.name,
            risk_target_reasons={s: f"Fixed static share {ctx.profiles[s].static_share * 100:.0f}%" for s in SLICE_ORDER},
            lp_status="not_applicable",
            feasible=True,
            explanation=(
                f"Static split on {ctx.tower_id} ({cap:.1f} Mbps usable): "
                f"URLLC={alloc['URLLC']:.2f}, eMBB={alloc['eMBB']:.2f}, mMTC={alloc['mMTC']:.2f} Mbps."
            ),
        )
