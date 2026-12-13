import React from "react";
import { AlertTriangle, CheckCircle2, X } from "lucide-react";
import { DecisionRecord } from "../../types/slicex";
import { SliceBadge } from "../shared/SliceBadge";

const EVENT_CLASSES = [
  "normal",
  "emergency",
  "streaming_burst",
  "iot_burst",
  "population_surge",
  "tower_failure",
  "combined",
];

function extractFloorFromExplanation(explanation?: string): number | null {
  if (!explanation) return null;
  const m = explanation.match(/floor=([0-9]+(?:\.[0-9]+)?)\s*Mbps/i);
  return m ? Number(m[1]) : null;
}

export const DecisionExplorerPanel: React.FC<{
  record: DecisionRecord | null;
  usableCapacityMbps?: number;
  onClose?: () => void;
}> = ({ record, usableCapacityMbps, onClose }) => {
  if (!record) {
    return (
      <div className="surface-card p-5 text-center text-sm" style={{ color: "var(--text-muted)" }}>
        Select a decision record or event from the timeline to inspect classifier probabilities, quantile targets, HiGHS LP slack, safety overrides, and resulting network performance.
      </div>
    );
  }

  const probs = record.event_detected.probabilities || {};
  const floorVal =
    record.safety_action?.required_floor_mbps !== undefined
      ? Number(record.safety_action.required_floor_mbps)
      : extractFloorFromExplanation(record.explanation) ?? 20.0;
  const capVal =
    usableCapacityMbps ??
    (record.usable_capacity_mbps && record.usable_capacity_mbps > 0
      ? record.usable_capacity_mbps
      : (record.final_allocation?.URLLC ?? 0) +
        (record.final_allocation?.eMBB ?? 0) +
        (record.final_allocation?.mMTC ?? 0));

  return (
    <div className="surface-card p-4 space-y-4">
      {/* Header & Question 1: What happened? */}
      <div className="flex items-start justify-between gap-3 pb-3 hairline-b">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2 flex-wrap">
            <span
              className="font-mono-num text-xs px-2 py-0.5 rounded"
              style={{ backgroundColor: "var(--bg-raised)", border: "1px solid var(--border-strong)" }}
            >
              {record.decision_id}
            </span>
            <span className="text-sm font-semibold">{record.tower_id}</span>
            <span className="font-mono-num text-xs" style={{ color: "var(--text-muted)" }}>
              {record.simulated_time} · Zone: {record.zone_id} · Usable Cap: {capVal.toFixed(1)} Mbps
            </span>
          </div>
          <div className="text-xs" style={{ color: "var(--text-secondary)" }}>
            <strong>What happened?</strong> {record.explanation}
          </div>
        </div>
        {onClose && (
          <button type="button" onClick={onClose} className="p-1.5 btn-secondary" aria-label="Close inspector">
            <X size={15} strokeWidth={1.5} />
          </button>
        )}
      </div>

      {/* 4 Pipeline Question Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {/* 1. Classifier */}
        <div className="surface-raised p-3 space-y-2">
          <div className="text-xs font-medium" style={{ color: "var(--text-muted)" }}>
            1. Event Detection (Random Forest) — What did the classifier detect?
          </div>
          <div className="flex items-center justify-between font-mono-num text-xs">
            <span className="text-sm font-semibold">
              {record.event_detected.label.toUpperCase()} ({(record.event_detected.confidence * 100).toFixed(1)}%)
            </span>
            <span style={{ color: "var(--text-muted)" }}>
              {record.event_detected.model_version} · {record.event_detected.inference_duration_ms.toFixed(2)} ms
            </span>
          </div>
          <div className="space-y-1 pt-1">
            {EVENT_CLASSES.map((cls) => {
              const pPct = (probs[cls] ?? 0) * 100;
              const isDet = record.event_detected.label === cls;
              return (
                <div key={cls} className="flex items-center gap-2 text-[11px] font-mono-num">
                  <span className="w-28 truncate" style={{ color: isDet ? "var(--text-primary)" : "var(--text-muted)", fontWeight: isDet ? 600 : 400 }}>
                    {cls}
                  </span>
                  <div className="flex-1 h-1.5 rounded-full overflow-hidden" style={{ backgroundColor: "var(--bg-card)" }}>
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${Math.min(100, Math.max(0, pPct))}%`,
                        backgroundColor: isDet ? "#f59e0b" : "#64748b",
                      }}
                    />
                  </div>
                  <span className="w-12 text-right">{pPct.toFixed(1)}%</span>
                </div>
              );
            })}
          </div>
        </div>

        {/* 2. Forecaster */}
        <div className="surface-raised p-3 space-y-2">
          <div className="text-xs font-medium" style={{ color: "var(--text-muted)" }}>
            2. Quantile Demand Forecast (XGBoost) — What did the forecaster predict?
          </div>
          <div className="font-mono-num text-xs">
            Source: <strong>{record.forecast?.source === "ml" ? "XGBoost Quantile" : "Rule Fallback"}</strong>
          </div>
          <div className="space-y-1.5 text-[11px] font-mono-num">
            {(["URLLC", "eMBB", "mMTC"] as const).map((sl) => {
              const q = record.forecast?.quantiles?.[sl] || {};
              return (
                <div key={sl} className="surface-card p-2 space-y-0.5">
                  <div className="flex items-center justify-between">
                    <SliceBadge sliceId={sl} />
                    <span>
                      P50:{(q.p50 ?? 0).toFixed(1)} · P90:{(q.p90 ?? 0).toFixed(1)} · P95:{(q.p95 ?? 0).toFixed(1)} · P99:{(q.p99 ?? 0).toFixed(1)} Mbps
                    </span>
                  </div>
                  <div className="text-[10px]" style={{ color: "var(--text-muted)" }}>
                    Target {(record.risk_target?.targets_mbps?.[sl] ?? 0).toFixed(2)} Mbps — {record.risk_target?.reasons?.[sl] ?? ""}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* 3. LP Optimization */}
        <div className="surface-raised p-3 space-y-2">
          <div className="text-xs font-medium" style={{ color: "var(--text-muted)" }}>
            3. LP Optimization (HiGHS) — What did the optimizer calculate?
          </div>
          <div className="text-sm font-mono-num font-semibold">
            Status: {record.lp_allocation.lp_status} · {record.lp_allocation.solve_time_ms.toFixed(2)} ms
          </div>
          <div className="grid grid-cols-3 gap-2 text-[11px] font-mono-num">
            <div className="surface-card p-2">
              <div style={{ color: "var(--text-muted)" }}>Shortfall Pen.</div>
              <div className="font-semibold">{(record.lp_allocation.objective_terms?.shortfall ?? 0).toFixed(3)}</div>
            </div>
            <div className="surface-card p-2">
              <div style={{ color: "var(--text-muted)" }}>Surplus Pen.</div>
              <div className="font-semibold">{(record.lp_allocation.objective_terms?.surplus ?? 0).toFixed(3)}</div>
            </div>
            <div className="surface-card p-2">
              <div style={{ color: "var(--text-muted)" }}>Churn Pen.</div>
              <div className="font-semibold">{(record.lp_allocation.objective_terms?.churn ?? 0).toFixed(3)}</div>
            </div>
          </div>
          <div className="text-[11px] font-mono-num" style={{ color: "var(--text-muted)" }}>
            Objective Value: {record.lp_allocation.objective_value !== null && record.lp_allocation.objective_value !== undefined ? record.lp_allocation.objective_value.toFixed(4) : "N/A"}
          </div>
        </div>

        {/* 4. Safety & Outcome */}
        <div className="surface-raised p-3 space-y-2">
          <div className="text-xs font-medium" style={{ color: "var(--text-muted)" }}>
            4. Safety Controller &amp; Network Performance Outcome
          </div>
          <div className="flex items-center justify-between font-mono-num text-sm font-semibold">
            <span className="flex items-center gap-1.5" style={{ color: record.outcome.sla_ok ? "var(--ok)" : "var(--fail)" }}>
              {record.outcome.sla_ok ? <CheckCircle2 size={14} /> : <AlertTriangle size={14} />}
              {record.outcome.sla_ok ? "SLA PASS" : "SLA BREACH"}
            </span>
            <span>
              {record.outcome.urllc_p95_delay_ms.toFixed(2)} ms · {record.outcome.urllc_loss_pct.toFixed(3)}% loss
            </span>
          </div>
          <div className="text-[11px] font-mono-num space-y-1" style={{ color: "var(--text-secondary)" }}>
            <div>
              Required URLLC Floor: <strong>{floorVal.toFixed(2)} Mbps</strong> · Intervention:{" "}
              <strong>{record.safety_action.triggered ? "YES" : "NO"}</strong>
            </div>
            {record.safety_action.triggered && (
              <div>
                Shifted {Number(record.safety_action.shifted_from_embb_mbps ?? 0).toFixed(2)} Mbps from eMBB,{" "}
                {Number(record.safety_action.shifted_from_mmtc_mbps ?? 0).toFixed(2)} Mbps from mMTC (Status:{" "}
                {record.safety_action.feasible !== false ? "Satisfied" : "Infeasible"}).
              </div>
            )}
            <div>
              Delivered: eMBB {record.outcome.embb_delivered_mbps.toFixed(1)} Mbps · mMTC {record.outcome.mmtc_delivered_mbps.toFixed(1)} Mbps
            </div>
            {record.steering_action && (
              <div style={{ color: "#38bdf8" }}>
                eMBB Steering: {Number(record.steering_action.steered_mbps).toFixed(2)} Mbps ({record.steering_action.source_tower_id} → {record.steering_action.target_tower_id})
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Slice Allocation Table */}
      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="hairline-b text-left" style={{ color: "var(--text-muted)" }}>
              <th className="py-1.5 pr-3">Slice</th>
              <th className="py-1.5 px-2 text-right">Prev Alloc</th>
              <th className="py-1.5 px-2 text-right">P50 / P90 / P95 / P99</th>
              <th className="py-1.5 px-2 text-right">Risk Target</th>
              <th className="py-1.5 px-2 text-right">Raw LP</th>
              <th className="py-1.5 pl-2 text-right">Final Alloc</th>
            </tr>
          </thead>
          <tbody className="font-mono-num">
            {(["URLLC", "eMBB", "mMTC"] as const).map((sl) => {
              const q = record.forecast?.quantiles?.[sl] || {};
              return (
                <tr key={sl} className="hairline-b">
                  <td className="py-2 pr-3"><SliceBadge sliceId={sl} /></td>
                  <td className="py-2 px-2 text-right">{(record.previous_allocation?.[sl] ?? 0).toFixed(2)} Mbps</td>
                  <td className="py-2 px-2 text-right">
                    {(q.p50 ?? 0).toFixed(1)} / {(q.p90 ?? 0).toFixed(1)} / {(q.p95 ?? 0).toFixed(1)} / {(q.p99 ?? 0).toFixed(1)}
                  </td>
                  <td className="py-2 px-2 text-right">{(record.risk_target?.targets_mbps?.[sl] ?? 0).toFixed(2)} Mbps</td>
                  <td className="py-2 px-2 text-right">{(record.lp_allocation?.raw_allocation_mbps?.[sl] ?? 0).toFixed(2)} Mbps</td>
                  <td className="py-2 pl-2 text-right font-semibold">{(record.final_allocation?.[sl] ?? 0).toFixed(2)} Mbps</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};
