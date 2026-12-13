"""City Twin eMBB traffic steering with 1.25x target resource cost (PRD Section 16.5)."""

from __future__ import annotations

import math

from slicex.models.config import PhysicsConstants
from slicex.models.entities import BaseStation, SteeringAction
from slicex.models.slice_types import SliceId


def apply_embb_steering(
    tick: int,
    stations: dict[str, BaseStation],
    capacity_factors: dict[str, float],
    noisy_flags: dict[str, bool],
    demands: dict[str, dict[SliceId, float]],
    forecasts: dict[str, dict[SliceId, dict[str, float]]],
    physics: PhysicsConstants,
) -> tuple[dict[str, dict[SliceId, float]], list[SteeringAction], dict[str, float]]:
    """Move part of eMBB demand from forecast-overflow towers to neighbouring towers with headroom.

    - Never steers URLLC.
    - Charges 1.25 Mbps at target tower per 1.0 Mbps moved from source.
    Returns (adjusted_demands, steering_actions, steered_added_cost_by_target).
    """
    adjusted = {tid: dict(d) for tid, d in demands.items()}
    actions: list[SteeringAction] = []
    added_cost_by_target: dict[str, float] = {tid: 0.0 for tid in stations}

    if tick < physics.embb_steering_start_tick:
        return adjusted, actions, added_cost_by_target

    usable: dict[str, float] = {}
    forecast_load: dict[str, float] = {}
    for tid, st in stations.items():
        cf = capacity_factors.get(tid, st.capacity_factor)
        if cf <= 0.0:
            usable[tid] = 0.0
            forecast_load[tid] = 0.0
            continue
        cap = st.nominal_capacity_mbps * cf * (physics.noisy_neighbour_usable_factor if noisy_flags.get(tid, False) else 1.0)
        usable[tid] = cap
        fc = forecasts.get(tid, {})
        u_t = float(fc.get("URLLC", {}).get("p95", adjusted[tid]["URLLC"]))
        e_t = float(fc.get("eMBB", {}).get("p50", adjusted[tid]["eMBB"]))
        m_t = float(fc.get("mMTC", {}).get("p50", adjusted[tid]["mMTC"]))
        forecast_load[tid] = u_t + e_t + m_t

    headroom: dict[str, float] = {
        tid: usable[tid] - forecast_load[tid] for tid in stations
    }

    cost_factor = physics.embb_steering_cost_factor  # 1.25
    slice_embb_overflow = {
        tid: max(
            -headroom[tid],
            float(forecasts.get(tid, {}).get("eMBB", {}).get("p50", adjusted[tid]["eMBB"])) - usable[tid] * 0.70,
        )
        for tid in stations
    }
    overflow_towers = [tid for tid in stations if usable[tid] > 0.0 and slice_embb_overflow[tid] > 1.0]

    for src_id in overflow_towers:
        src_st = stations[src_id]
        src_embb = adjusted[src_id]["eMBB"]
        max_steerable = src_embb * physics.embb_steering_max_fraction
        needed_relief = min(max_steerable, max(0.0, slice_embb_overflow[src_id]))
        if needed_relief <= 0.5:
            continue

        # Candidate neighbouring towers with positive forecast headroom (keep 4 Mbps safety margin)
        candidates = []
        for dst_id, dst_st in stations.items():
            if dst_id == src_id or usable[dst_id] <= 0.0:
                continue
            avail = headroom[dst_id] - 4.0
            if avail > 2.0:
                dist = math.hypot(dst_st.x - src_st.x, dst_st.y - src_st.y)
                candidates.append((dist, dst_id))
        candidates.sort(key=lambda item: item[0])

        remaining_relief = needed_relief
        for _dist, dst_id in candidates:
            if remaining_relief <= 0.25:
                break
            dst_avail = headroom[dst_id] - 4.0
            if dst_avail <= 1.25:
                continue
            src_move = min(remaining_relief, dst_avail / cost_factor)
            if src_move <= 0.25:
                continue
            target_cost = src_move * cost_factor

            src_hr_before = headroom[src_id]
            dst_hr_before = headroom[dst_id]

            adjusted[src_id]["eMBB"] -= src_move
            adjusted[dst_id]["eMBB"] += target_cost
            added_cost_by_target[dst_id] += target_cost

            headroom[src_id] += src_move
            headroom[dst_id] -= target_cost
            remaining_relief -= src_move

            actions.append(
                SteeringAction(
                    tick=tick,
                    source_tower_id=src_id,
                    target_tower_id=dst_id,
                    steered_mbps=round(src_move, 4),
                    target_cost_mbps=round(target_cost, 4),
                    source_headroom_before_mbps=round(src_hr_before, 4),
                    source_headroom_after_mbps=round(headroom[src_id], 4),
                    target_headroom_before_mbps=round(dst_hr_before, 4),
                    target_headroom_after_mbps=round(headroom[dst_id], 4),
                    reason=(
                        f"Tower {src_id} forecast overflow ({-src_hr_before:.1f} Mbps); "
                        f"steered {src_move:.2f} Mbps eMBB to {dst_id} (1.25x cost = {target_cost:.2f} Mbps)."
                    ),
                )
            )

    return adjusted, actions, added_cost_by_target
