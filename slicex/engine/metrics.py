"""Metric catalog, explicit formulas, and run aggregation (PRD Section 20)."""

from __future__ import annotations

from typing import Any

import numpy as np
from pydantic import BaseModel

from slicex.models.config import PhysicsConstants
from slicex.models.entities import AllocationDecision, QueueState
from slicex.models.slice_types import SLICE_ORDER, SliceId, SliceProfile


class MetricDefinition(BaseModel):
    key: str
    name: str
    formula: str
    unit: str
    direction: str
    sampling_interval: str
    aggregation_method: str
    caveat: str = ""


METRIC_CATALOG: dict[str, MetricDefinition] = {
    "emergency_continuity": MetricDefinition(
        key="emergency_continuity",
        name="Emergency Continuity",
        formula="successful_ambulance_ticks / total_ambulance_ticks (worst serving tower delay <= 10 ms and loss < 0.5%)",
        unit="%",
        direction="higher",
        sampling_interval="per tick",
        aggregation_method="ratio across post-warmup ticks with active ambulance demand",
    ),
    "longest_outage_s": MetricDefinition(
        key="longest_outage_s",
        name="Longest Ambulance Outage",
        formula="max consecutive failing ambulance ticks * tick_duration_s",
        unit="s",
        direction="lower",
        sampling_interval="per tick",
        aggregation_method="maximum consecutive failure streak",
    ),
    "urllc_mean_delay_ms": MetricDefinition(
        key="urllc_mean_delay_ms",
        name="URLLC Mean Delay",
        formula="mean(propagation_baseline + queue_wait + tx_time) over URLLC served traffic",
        unit="ms",
        direction="lower",
        sampling_interval="per tick",
        aggregation_method="mean across active URLLC towers/ticks",
        caveat="Modelled queue + transmission + propagation baseline, not measured physical RF latency",
    ),
    "urllc_p95_delay_ms": MetricDefinition(
        key="urllc_p95_delay_ms",
        name="URLLC P95 Delay",
        formula="95th percentile of URLLC modelled delay across ambulance/URLLC ticks",
        unit="ms",
        direction="lower",
        sampling_interval="per tick",
        aggregation_method="95th percentile",
    ),
    "urllc_p99_delay_ms": MetricDefinition(
        key="urllc_p99_delay_ms",
        name="URLLC P99 Delay",
        formula="99th percentile of URLLC modelled delay across ambulance/URLLC ticks",
        unit="ms",
        direction="lower",
        sampling_interval="per tick",
        aggregation_method="99th percentile",
    ),
    "urllc_packet_loss_pct": MetricDefinition(
        key="urllc_packet_loss_pct",
        name="URLLC Packet Loss",
        formula="100 * sum(dropped_buffer + dropped_deadline) / sum(arrivals + start_backlog)",
        unit="%",
        direction="lower",
        sampling_interval="per tick",
        aggregation_method="volume-weighted percentage",
    ),
    "embb_throughput_mbps": MetricDefinition(
        key="embb_throughput_mbps",
        name="eMBB Throughput",
        formula="mean(delivered eMBB Mbps across towers and ticks)",
        unit="Mbps",
        direction="higher",
        sampling_interval="per tick",
        aggregation_method="mean across ticks",
    ),
    "embb_demand_served_pct": MetricDefinition(
        key="embb_demand_served_pct",
        name="eMBB Demand Served",
        formula="100 * sum(served eMBB Mbit) / sum(offered eMBB Mbit)",
        unit="%",
        direction="higher",
        sampling_interval="per tick",
        aggregation_method="volume-weighted ratio",
    ),
    "mmtc_delivered_pct": MetricDefinition(
        key="mmtc_delivered_pct",
        name="mMTC Delivered",
        formula="100 * sum(served mMTC Mbit) / sum(offered mMTC Mbit)",
        unit="%",
        direction="higher",
        sampling_interval="per tick",
        aggregation_method="volume-weighted ratio",
    ),
    "overall_sla_compliance_pct": MetricDefinition(
        key="overall_sla_compliance_pct",
        name="Overall SLA Compliance",
        formula="100 * ticks_where_all_active_slices_meet_max_delay_and_loss / total_tower_ticks",
        unit="%",
        direction="higher",
        sampling_interval="per tower-tick",
        aggregation_method="joint SLA compliance share",
    ),
    "jain_fairness_index": MetricDefinition(
        key="jain_fairness_index",
        name="Jain Fairness Index",
        formula="(sum_i x_i)^2 / (n * sum_i x_i^2) where x_i is slice served-to-demand satisfaction ratio",
        unit="0-1 index",
        direction="higher",
        sampling_interval="per run",
        aggregation_method="computed across the 3 slices",
    ),
    "tower_utilization_pct": MetricDefinition(
        key="tower_utilization_pct",
        name="Tower Resource Utilization",
        formula="100 * sum(delivered Mbps) / sum(usable tower capacity Mbps)",
        unit="%",
        direction="context",
        sampling_interval="per tick",
        aggregation_method="mean across active towers",
    ),
    "unmet_demand_mbps": MetricDefinition(
        key="unmet_demand_mbps",
        name="Unmet Demand",
        formula="mean_per_tick(sum max(0, demand_mbps - delivered_mbps))",
        unit="Mbps",
        direction="lower",
        sampling_interval="per tick",
        aggregation_method="sum across towers averaged over ticks",
    ),
    "handover_count": MetricDefinition(
        key="handover_count",
        name="Handover Count",
        formula="count(serving_gnb_id transitions across UEs)",
        unit="count",
        direction="context",
        sampling_interval="per tick",
        aggregation_method="sum across run",
    ),
    "handover_interruption_ms": MetricDefinition(
        key="handover_interruption_ms",
        name="Handover Interruption",
        formula="sum(assumed break ms: 2 ms with pre-reservation vs 18 ms without)",
        unit="ms",
        direction="lower",
        sampling_interval="per handover",
        aggregation_method="cumulative / mean per handover",
        caveat="2 ms / 18 ms break durations are explicit model assumptions",
    ),
    "lp_solve_time_ms": MetricDefinition(
        key="lp_solve_time_ms",
        name="LP Solve Time",
        formula="mean wall-clock solve duration of HiGHS LP per tower",
        unit="ms",
        direction="lower",
        sampling_interval="per tower-tick",
        aggregation_method="mean and P95 across solves",
    ),
}


def compute_jain_fairness(values: list[float]) -> float:
    """Compute Jain's fairness index in [0, 1]."""
    arr = np.asarray([max(0.0, float(v)) for v in values], dtype=float)
    if arr.size == 0 or np.all(arr == 0.0):
        return 1.0
    denom = arr.size * float(np.sum(arr ** 2))
    if denom <= 0.0:
        return 1.0
    return float((np.sum(arr) ** 2) / denom)


def aggregate_run_metrics(
    tick_records: list[dict[str, Any]],
    profiles: dict[SliceId, SliceProfile],
    physics: PhysicsConstants,
    tick_duration_for_outage_s: float,
    run_id: str,
    data_origin: str,
    warmup_ticks: int = 0,
) -> dict[str, Any]:
    """Aggregate all PRD Section 20 metrics with explicit numerators/denominators."""
    active_records = [r for r in tick_records if r["tick"] >= warmup_ticks]
    if not active_records:
        active_records = tick_records

    urllc_delays: list[float] = []
    urllc_arrivals_mbit = 0.0
    urllc_dropped_mbit = 0.0
    urllc_backlog_start_mbit = 0.0

    slice_offered_mbit: dict[SliceId, float] = {s: 0.0 for s in SLICE_ORDER}
    slice_served_mbit: dict[SliceId, float] = {s: 0.0 for s in SLICE_ORDER}
    slice_delivered_mbps_sum: dict[SliceId, float] = {s: 0.0 for s in SLICE_ORDER}

    total_usable_cap_mbps = 0.0
    total_delivered_mbps = 0.0
    unmet_demand_per_tick: list[float] = []

    amb_total = 0
    amb_success = 0
    current_outage_streak = 0
    max_outage_streak = 0

    sla_joint_total = 0
    sla_joint_ok = 0

    lp_times: list[float] = []
    safety_overrides = 0
    handovers = 0
    handover_interruption_ms = 0.0

    for rec in active_records:
        tick_unmet = 0.0
        queues: list[QueueState] = rec["queue_states"]
        decisions: list[AllocationDecision] = rec["decisions"]
        usable_caps: dict[str, float] = rec["usable_capacities"]

        handovers += int(rec.get("handover_count", 0))
        handover_interruption_ms += float(rec.get("handover_interruption_ms", 0.0))

        for dec in decisions:
            total_usable_cap_mbps += float(usable_caps.get(dec.tower_id, 0.0))
            if dec.lp_solve_time_ms > 0:
                lp_times.append(dec.lp_solve_time_ms)
            if dec.safety_override is not None:
                safety_overrides += 1

        by_tower: dict[str, dict[SliceId, QueueState]] = {}
        for qs in queues:
            by_tower.setdefault(qs.tower_id, {})[qs.slice_id] = qs
            slice_offered_mbit[qs.slice_id] += qs.arrivals_mbit
            slice_served_mbit[qs.slice_id] += qs.served_mbit
            slice_delivered_mbps_sum[qs.slice_id] += qs.delivered_throughput_mbps
            total_delivered_mbps += qs.delivered_throughput_mbps

            if qs.slice_id == "URLLC":
                if qs.arrivals_mbit > 0 or qs.start_backlog_mbit > 0:
                    urllc_delays.append(qs.p95_delay_ms)
                urllc_arrivals_mbit += qs.arrivals_mbit
                urllc_backlog_start_mbit += qs.start_backlog_mbit
                urllc_dropped_mbit += qs.dropped_buffer_mbit + qs.dropped_deadline_mbit

        for dec in decisions:
            t_qs = by_tower.get(dec.tower_id, {})
            if usable_caps.get(dec.tower_id, 0.0) <= 0.0 and not t_qs:
                continue
            sla_joint_total += 1
            all_ok = True
            for sid in SLICE_ORDER:
                qs = t_qs.get(sid)
                if qs is None:
                    continue
                dem = dec.actual_demand_mbps.get(sid, 0.0)
                tick_unmet += max(0.0, dem - qs.delivered_throughput_mbps)
                if qs.arrivals_mbit > 0:
                    prof = profiles[sid]
                    max_loss = 1.0 - prof.target_reliability
                    if sid == "URLLC":
                        max_loss = min(max_loss, physics.urllc_sla_max_loss_rate)
                        delay_ok = qs.p95_delay_ms <= physics.urllc_sla_max_delay_ms
                    else:
                        delay_ok = qs.p95_delay_ms <= prof.max_tolerable_delay_ms
                    loss_ok = qs.packet_loss_rate <= max(max_loss, 0.01 if sid != "URLLC" else physics.urllc_sla_max_loss_rate)
                    if not (delay_ok and loss_ok):
                        all_ok = False
            if all_ok:
                sla_joint_ok += 1

        unmet_demand_per_tick.append(tick_unmet)

        # Emergency ambulance SLA evaluation (provided by runner on tick_record)
        if "ambulance_sla_ok" in rec and rec["ambulance_sla_ok"] is not None:
            amb_total += 1
            if rec["ambulance_sla_ok"]:
                amb_success += 1
                current_outage_streak = 0
            else:
                current_outage_streak += 1
                max_outage_streak = max(max_outage_streak, current_outage_streak)

    n_ticks = max(1, len(active_records))
    continuity_pct = (100.0 * amb_success / amb_total) if amb_total > 0 else 100.0
    urllc_loss_denom = urllc_arrivals_mbit + (active_records[0]["queue_states"][0].start_backlog_mbit if active_records and active_records[0]["queue_states"] else 0.0)
    urllc_loss_denom = max(urllc_arrivals_mbit, urllc_loss_denom)
    urllc_loss_pct = (100.0 * urllc_dropped_mbit / urllc_loss_denom) if urllc_loss_denom > 1e-12 else 0.0

    embb_served_pct = (
        (100.0 * slice_served_mbit["eMBB"] / slice_offered_mbit["eMBB"])
        if slice_offered_mbit["eMBB"] > 1e-12
        else 100.0
    )
    mmtc_delivered_pct = (
        (100.0 * slice_served_mbit["mMTC"] / slice_offered_mbit["mMTC"])
        if slice_offered_mbit["mMTC"] > 1e-12
        else 100.0
    )
    urllc_served_ratio = (
        (slice_served_mbit["URLLC"] / slice_offered_mbit["URLLC"])
        if slice_offered_mbit["URLLC"] > 1e-12
        else 1.0
    )

    jain = compute_jain_fairness(
        [min(1.0, urllc_served_ratio), min(1.0, embb_served_pct / 100.0), min(1.0, mmtc_delivered_pct / 100.0)]
    )

    urllc_arr = np.asarray(urllc_delays, dtype=float) if urllc_delays else np.asarray([profiles["URLLC"].propagation_baseline_ms])

    return {
        "run_id": run_id,
        "data_origin": data_origin,
        "warmup_ticks_excluded": warmup_ticks,
        "evaluated_ticks": len(active_records),
        "emergency_continuity_pct": round(continuity_pct, 2),
        "emergency_continuity_numerator": amb_success,
        "emergency_continuity_denominator": amb_total,
        "longest_outage_s": round(max_outage_streak * tick_duration_for_outage_s, 3),
        "urllc_mean_delay_ms": round(float(np.mean(urllc_arr)), 3),
        "urllc_p95_delay_ms": round(float(np.percentile(urllc_arr, 95)), 3),
        "urllc_p99_delay_ms": round(float(np.percentile(urllc_arr, 99)), 3),
        "urllc_packet_loss_pct": round(min(100.0, urllc_loss_pct), 3),
        "embb_throughput_mbps": round(slice_delivered_mbps_sum["eMBB"] / n_ticks, 3),
        "embb_demand_served_pct": round(min(100.0, embb_served_pct), 2),
        "mmtc_delivered_pct": round(min(100.0, mmtc_delivered_pct), 2),
        "overall_sla_compliance_pct": round((100.0 * sla_joint_ok / max(1, sla_joint_total)), 2),
        "overall_sla_numerator": sla_joint_ok,
        "overall_sla_denominator": sla_joint_total,
        "jain_fairness_index": round(jain, 4),
        "tower_utilization_pct": round(
            (100.0 * total_delivered_mbps / total_usable_cap_mbps) if total_usable_cap_mbps > 1e-12 else 0.0,
            2,
        ),
        "unmet_demand_mbps": round(float(np.mean(unmet_demand_per_tick)), 3),
        "handover_count": handovers,
        "handover_interruption_ms": round(handover_interruption_ms, 2),
        "lp_solve_time_mean_ms": round(float(np.mean(lp_times)), 4) if lp_times else 0.0,
        "lp_solve_time_p95_ms": round(float(np.percentile(lp_times, 95)), 4) if lp_times else 0.0,
        "safety_override_count": safety_overrides,
    }
