"""Deterministic safety controller enforcing emergency URLLC floor & capacity invariants (PRD Section 16)."""

from __future__ import annotations

from dataclasses import dataclass

from slicex.models.config import SimulationConfig
from slicex.models.entities import SafetyOverrideRecord
from slicex.models.slice_types import SLICE_ORDER, SliceId, SliceProfile
from slicex.models.units import packet_size_mbit


@dataclass
class SafetyResult:
    final_allocation: dict[SliceId, float]
    required_floor_mbps: float
    override: SafetyOverrideRecord | None
    feasible: bool
    infeasible_reason: str | None
    fallback_used: bool
    fallback_reason: str | None


def apply_safety_controller(
    tower_id: str,
    tick: int,
    usable_capacity_mbps: float,
    lp_allocation: dict[SliceId, float],
    urllc_target_mbps: float,
    urllc_backlog_mbit: float,
    pre_reserved_urllc_mbps: float,
    eff_min: dict[SliceId, float],
    eff_max: dict[SliceId, float],
    profiles: dict[SliceId, SliceProfile],
    tick_duration_s: float,
    config: SimulationConfig,
    last_safe_allocation: dict[SliceId, float] | None = None,
) -> SafetyResult:
    """Apply deterministic rule-based protection floor after LP optimization."""
    cap = max(0.0, float(usable_capacity_mbps))
    alloc = {s: max(0.0, float(lp_allocation.get(s, 0.0))) for s in SLICE_ORDER}

    if cap <= 0.0:
        zeros = {s: 0.0 for s in SLICE_ORDER}
        return SafetyResult(
            final_allocation=zeros,
            required_floor_mbps=0.0,
            override=None,
            feasible=urllc_target_mbps <= 1e-6 and pre_reserved_urllc_mbps <= 1e-6,
            infeasible_reason="Tower capacity is 0 Mbps" if (urllc_target_mbps > 1e-6 or pre_reserved_urllc_mbps > 1e-6) else None,
            fallback_used=False,
            fallback_reason=None,
        )

    # Queueing-based M/M/1 URLLC floor: forecast + delay headroom + 1.15 * backlog drain + pre-reservation
    urllc_prof = profiles["URLLC"]
    pkt_mbit = packet_size_mbit(config.physics.packet_size_bytes)
    target_queue_s = max(0.001, (urllc_prof.target_delay_ms - urllc_prof.propagation_baseline_ms) / 1000.0)
    delay_headroom_mbps = pkt_mbit / target_queue_s
    backlog_drain_mbps = (max(0.0, urllc_backlog_mbit) / max(1e-6, tick_duration_s)) * config.lp.backlog_drain_factor

    raw_floor = urllc_target_mbps + delay_headroom_mbps + backlog_drain_mbps + max(0.0, pre_reserved_urllc_mbps)
    required_floor = min(eff_max["URLLC"], max(eff_min["URLLC"], raw_floor))

    # When safety controller is disabled for ablation, enforce only capacity & non-negativity
    if config.ablations.no_safety_controller:
        total = sum(alloc.values())
        if total > cap and total > 0:
            alloc = {s: alloc[s] * (cap / total) for s in SLICE_ORDER}
        return SafetyResult(
            final_allocation=alloc,
            required_floor_mbps=round(required_floor, 4),
            override=None,
            feasible=True,
            infeasible_reason=None,
            fallback_used=False,
            fallback_reason=None,
        )

    pre_alloc = dict(alloc)
    lp_urllc = alloc["URLLC"]

    override: SafetyOverrideRecord | None = None
    feasible = True
    infeasible_reason: str | None = None

    if lp_urllc < required_floor - 1e-6:
        deficit = required_floor - lp_urllc

        # First claim any unused headroom on the tower before borrowing from other slices
        unused = max(0.0, cap - sum(alloc.values()))
        from_unused = min(deficit, unused)
        alloc["URLLC"] += from_unused
        rem_deficit = deficit - from_unused

        # Donor 1: eMBB down to eff_min["eMBB"]
        avail_embb = max(0.0, alloc["eMBB"] - eff_min["eMBB"])
        shifted_embb = min(rem_deficit, avail_embb)
        alloc["eMBB"] -= shifted_embb
        alloc["URLLC"] += shifted_embb
        rem_deficit -= shifted_embb

        # Donor 2: mMTC down to eff_min["mMTC"]
        avail_mmtc = max(0.0, alloc["mMTC"] - eff_min["mMTC"])
        shifted_mmtc = min(rem_deficit, avail_mmtc)
        alloc["mMTC"] -= shifted_mmtc
        alloc["URLLC"] += shifted_mmtc
        rem_deficit -= shifted_mmtc

        if rem_deficit > 1e-4:
            feasible = False
            infeasible_reason = (
                f"Insufficient tower capacity ({cap:.2f} Mbps) to satisfy URLLC safety floor "
                f"{required_floor:.2f} Mbps; {rem_deficit:.2f} Mbps deficit remains after donor minimums."
            )

        # Build human-readable explanation strictly from actual numbers
        parts: list[str] = []
        if shifted_embb > 1e-4:
            parts.append(f"{shifted_embb:.2f} Mbps from eMBB")
        if shifted_mmtc > 1e-4:
            parts.append(f"{shifted_mmtc:.2f} Mbps from mMTC")
        if from_unused > 1e-4:
            parts.append(f"{from_unused:.2f} Mbps from spare capacity")
        donor_text = " and ".join(parts) if parts else "0.00 Mbps (no donor headroom available)"

        explanation = (
            f"Safety override on {tower_id} tick {tick}: shifted {donor_text} to URLLC "
            f"because required emergency floor ({required_floor:.2f} Mbps) exceeded LP allocation ({lp_urllc:.2f} Mbps)."
        )
        if not feasible:
            explanation += f" INFEASIBLE FLOOR: {rem_deficit:.2f} Mbps unmet."

        override = SafetyOverrideRecord(
            tower_id=tower_id,
            tick=tick,
            lp_urllc_mbps=round(lp_urllc, 4),
            required_floor_mbps=round(required_floor, 4),
            deficit_mbps=round(deficit, 4),
            shifted_from_embb_mbps=round(shifted_embb, 4),
            shifted_from_mmtc_mbps=round(shifted_mmtc, 4),
            pre_allocation={s: round(pre_alloc[s], 4) for s in SLICE_ORDER},
            post_allocation={s: round(alloc[s], 4) for s in SLICE_ORDER},
            remaining_deficit_mbps=round(rem_deficit, 4),
            feasible=feasible,
            reason=infeasible_reason or "URLLC floor enforcement",
            explanation=explanation,
        )

    # Final invariant enforcement: non-negative and total <= usable capacity
    fallback_used = False
    fallback_reason: str | None = None
    total = sum(alloc.values())
    if any(v < -1e-6 for v in alloc.values()) or total > cap + 1e-4:
        fallback_used = True
        fallback_reason = f"Safety post-check failed (sum={total:.4f}, cap={cap:.4f}); reverted to safe allocation."
        if last_safe_allocation is not None:
            cand = {s: max(eff_min[s], min(eff_max[s], float(last_safe_allocation.get(s, 0.0)))) for s in SLICE_ORDER}
            c_tot = sum(cand.values())
            if c_tot > cap and c_tot > 0:
                cand = {s: cand[s] * (cap / c_tot) for s in SLICE_ORDER}
            alloc = cand
        else:
            alloc = dict(eff_min)

    total = sum(alloc.values())
    if total > cap and total > 0:
        alloc = {s: alloc[s] * (cap / total) for s in SLICE_ORDER}

    return SafetyResult(
        final_allocation={s: round(alloc[s], 6) for s in SLICE_ORDER},
        required_floor_mbps=round(required_floor, 4),
        override=override,
        feasible=feasible,
        infeasible_reason=infeasible_reason,
        fallback_used=fallback_used,
        fallback_reason=fallback_reason,
    )
