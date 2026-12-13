"""Structured DecisionRecord generation strictly from simulated telemetry (PRD Section 21.3)."""

from __future__ import annotations

from typing import Any

from slicex.city.ml.event_classifier import ClassifierPrediction
from slicex.models.entities import (
    AllocationDecision,
    DecisionRecord,
    QueueState,
    SteeringAction,
)
from slicex.models.slice_types import SliceId


def build_decision_record(
    run_id: str,
    tick: int,
    zone_id: str,
    tower_id: str,
    clf_pred: ClassifierPrediction,
    tower_forecast: dict[SliceId, dict[str, float]],
    forecast_source: str,
    decision: AllocationDecision,
    tower_queues: dict[SliceId, QueueState],
    steering_actions: list[SteeringAction],
    sla_ok: bool,
) -> DecisionRecord:
    """Assemble an inspectable DecisionRecord strictly from real simulated values."""
    relevant_steering = [
        s.model_dump()
        for s in steering_actions
        if s.source_tower_id == tower_id or s.target_tower_id == tower_id
    ]
    urllc_q = tower_queues.get("URLLC")
    embb_q = tower_queues.get("eMBB")
    mmtc_q = tower_queues.get("mMTC")

    safety_payload: dict[str, Any]
    if decision.safety_override is not None:
        safety_payload = {
            "triggered": True,
            **decision.safety_override.model_dump(),
        }
    else:
        safety_payload = {
            "triggered": False,
            "required_floor_mbps": round(decision.required_floor_mbps, 4),
            "feasible": decision.feasible,
            "infeasible_reason": decision.infeasible_reason,
            "fallback_used": decision.fallback_used,
        }

    urllc_delay = urllc_q.p95_delay_ms if urllc_q else 0.0
    urllc_loss = (urllc_q.packet_loss_rate * 100.0) if urllc_q else 0.0

    steer_note = ""
    if relevant_steering:
        first_s = relevant_steering[0]
        steer_note = (
            f" eMBB steering: {first_s['steered_mbps']:.2f} Mbps from {first_s['source_tower_id']} "
            f"to {first_s['target_tower_id']} (cost {first_s['target_cost_mbps']:.2f} Mbps)."
        )

    explanation = (
        f"[Tick {tick:02d} | {tower_id}] Detector={clf_pred.label} ({clf_pred.confidence * 100:.1f}%). "
        f"URLLC target={decision.targets_mbps['URLLC']:.2f} Mbps ({decision.risk_target_reasons.get('URLLC', '')}). "
        f"{decision.explanation}{steer_note} "
        f"Outcome: URLLC P95 delay={urllc_delay:.2f} ms, loss={urllc_loss:.2f}%, SLA={'PASS' if sla_ok else 'FAIL'}."
    )

    return DecisionRecord(
        decision_id=f"{run_id}-t{tick:03d}-{tower_id}",
        tick=tick,
        simulated_time=f"T+{tick:02d} min",
        zone_id=zone_id,
        tower_id=tower_id,
        usable_capacity_mbps=round(decision.usable_capacity_mbps, 4),
        event_detected={
            "label": clf_pred.label,
            "confidence": clf_pred.confidence,
            "probabilities": clf_pred.probabilities,
            "model_version": clf_pred.model_version,
            "is_fallback": clf_pred.is_fallback,
            "inference_duration_ms": clf_pred.inference_duration_ms,
        },
        forecast={
            "source": forecast_source,
            "quantiles": tower_forecast,
        },
        risk_target={
            "targets_mbps": decision.targets_mbps,
            "reasons": decision.risk_target_reasons,
        },
        previous_allocation=decision.previous_allocation_mbps,
        lp_allocation={
            "raw_allocation_mbps": decision.raw_lp_allocation_mbps,
            "lp_status": decision.lp_status,
            "objective_value": decision.lp_objective_value,
            "objective_terms": decision.lp_objective_terms,
            "slack": decision.lp_slack,
            "solve_time_ms": decision.lp_solve_time_ms,
        },
        safety_action=safety_payload,
        final_allocation=decision.final_allocation_mbps,
        steering_action=relevant_steering[0] if relevant_steering else None,
        outcome={
            "urllc_p95_delay_ms": urllc_delay,
            "urllc_loss_pct": round(urllc_loss, 3),
            "embb_delivered_mbps": embb_q.delivered_throughput_mbps if embb_q else 0.0,
            "mmtc_delivered_mbps": mmtc_q.delivered_throughput_mbps if mmtc_q else 0.0,
            "sla_ok": sla_ok,
        },
        explanation=explanation,
    )
