import React from "react";
import { AlertTriangle, CheckCircle2, MinusCircle, X } from "lucide-react";
import { CityZone, DecisionRecord } from "../../types/slicex";

interface ZoneTickSummary {
  zone_id: string;
  tick: number;
  ambulances: number;
  worst_urllc_delay_ms: number;
  worst_urllc_loss_pct: number;
  sla_ok: boolean;
  detected_event: string;
  serving_towers: string[];
}

interface SlaInspectionPanelProps {
  zone: CityZone | null;
  zoneId: string;
  tick: number;
  aiZoneTick: ZoneTickSummary | null;
  baseZoneTick: ZoneTickSummary | null;
  aiDecision: DecisionRecord | null;
  baselineLabel: string;
  onClose: () => void;
}

export const SlaInspectionPanel: React.FC<SlaInspectionPanelProps> = ({
  zone,
  zoneId,
  tick,
  aiZoneTick,
  baseZoneTick,
  aiDecision,
  baselineLabel,
  onClose,
}) => {
  const hasEmergency = (aiZoneTick?.ambulances ?? 0) > 0;
  const aiOk = aiZoneTick?.sla_ok ?? true;
  const baseOk = baseZoneTick?.sla_ok ?? true;

  const getBreachReason = (zt: ZoneTickSummary | null, dec: DecisionRecord | null) => {
    if (!zt) return "No telemetry for selected tick.";
    if (zt.sla_ok) return "All serving towers maintained URLLC P95 delay <= 10.0 ms and packet loss < 0.5%.";
    const parts: string[] = [];
    if (zt.worst_urllc_delay_ms > 10.0) {
      parts.push(`URLLC P95 delay (${zt.worst_urllc_delay_ms.toFixed(2)} ms) exceeded 10.0 ms SLA`);
    }
    if (zt.worst_urllc_loss_pct >= 0.5) {
      parts.push(`packet loss (${zt.worst_urllc_loss_pct.toFixed(3)}%) reached >= 0.5% threshold`);
    }
    if (dec && dec.safety_action && dec.safety_action.feasible === false) {
      parts.push("available radio capacity was insufficient to satisfy the dynamic URLLC safety floor");
    } else if (zt.serving_towers.length === 0) {
      parts.push("no working serving tower remained within coverage");
    } else {
      parts.push("available radio allocation was insufficient under current demand/capacity degradation");
    }
    return parts.join("; ") + ".";
  };

  return (
    <div className="surface-card p-4 space-y-3 border" style={{ borderColor: hasEmergency ? (aiOk ? "rgba(76,195,138,0.45)" : "rgba(229,72,77,0.55)") : "var(--border-strong)" }}>
      <div className="flex flex-wrap items-start justify-between gap-3 pb-2.5 hairline-b">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-xs font-semibold uppercase tracking-wide" style={{ color: "var(--accent)" }}>
              EMERGENCY SLA INSPECTION
            </span>
            <span className="font-mono-num text-xs px-2 py-0.5 rounded surface-raised">
              Zone: {zone?.name ?? zoneId} · Tick {tick} (T+{tick}m)
            </span>
          </div>
          <div className="mt-1 flex items-center gap-3 text-xs font-mono-num">
            <span>
              Emergency Traffic:{" "}
              <strong style={{ color: hasEmergency ? "var(--urllc)" : "var(--text-muted)" }}>
                {hasEmergency ? `Active (${aiZoneTick?.ambulances.toFixed(0)} ambulances)` : "Inactive (0 ambulances)"}
              </strong>
            </span>
            <span style={{ color: "var(--text-muted)" }}>
              Serving Towers: {(aiZoneTick?.serving_towers ?? []).join(", ") || "None"}
            </span>
          </div>
        </div>
        <button type="button" onClick={onClose} className="p-1.5 btn-secondary" aria-label="Close SLA inspection">
          <X size={15} strokeWidth={1.5} />
        </button>
      </div>

      {!hasEmergency && (
        <div className="surface-raised p-2.5 text-xs flex items-center gap-2" style={{ color: "var(--text-secondary)" }}>
          <MinusCircle size={14} className="shrink-0" />
          <span>
            No active ambulances in this zone at T+{tick}m — this cell is <strong>outside the emergency continuity denominator</strong> and is never counted as an emergency SLA success.
          </span>
        </div>
      )}

      {/* Side-by-side AI vs Baseline SLA Comparison */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
        <div className="surface-raised p-3 space-y-2">
          <div className="flex items-center justify-between">
            <span className="font-semibold">Baseline — {baselineLabel}</span>
            <span className="font-mono-num font-semibold flex items-center gap-1" style={{ color: baseOk ? "var(--ok)" : "var(--fail)" }}>
              {baseOk ? <CheckCircle2 size={13} /> : <AlertTriangle size={13} />}
              {baseOk ? "SLA SATISFIED" : "SLA BREACHED"}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-2 font-mono-num">
            <div>
              <div className="text-[10px] font-sans" style={{ color: "var(--text-muted)" }}>URLLC P95 Delay (Max 10 ms)</div>
              <div className="text-sm font-semibold" style={{ color: (baseZoneTick?.worst_urllc_delay_ms ?? 0) <= 10 ? "var(--ok)" : "var(--fail)" }}>
                {(baseZoneTick?.worst_urllc_delay_ms ?? 0).toFixed(2)} ms
              </div>
            </div>
            <div>
              <div className="text-[10px] font-sans" style={{ color: "var(--text-muted)" }}>Packet Loss (Max 0.5%)</div>
              <div className="text-sm font-semibold" style={{ color: (baseZoneTick?.worst_urllc_loss_pct ?? 0) < 0.5 ? "var(--ok)" : "var(--fail)" }}>
                {(baseZoneTick?.worst_urllc_loss_pct ?? 0).toFixed(3)}%
              </div>
            </div>
          </div>
          <div className="text-[11px]" style={{ color: "var(--text-secondary)" }}>
            <strong>Reason:</strong> {getBreachReason(baseZoneTick, null)}
          </div>
        </div>

        <div className="surface-raised p-3 space-y-2">
          <div className="flex items-center justify-between">
            <span className="font-semibold" style={{ color: "var(--accent)" }}>SliceX AI</span>
            <span className="font-mono-num font-semibold flex items-center gap-1" style={{ color: aiOk ? "var(--ok)" : "var(--fail)" }}>
              {aiOk ? <CheckCircle2 size={13} /> : <AlertTriangle size={13} />}
              {aiOk ? "SLA SATISFIED" : "SLA BREACHED"}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-2 font-mono-num">
            <div>
              <div className="text-[10px] font-sans" style={{ color: "var(--text-muted)" }}>URLLC P95 Delay (Max 10 ms)</div>
              <div className="text-sm font-semibold" style={{ color: (aiZoneTick?.worst_urllc_delay_ms ?? 0) <= 10 ? "var(--ok)" : "var(--fail)" }}>
                {(aiZoneTick?.worst_urllc_delay_ms ?? 0).toFixed(2)} ms
              </div>
            </div>
            <div>
              <div className="text-[10px] font-sans" style={{ color: "var(--text-muted)" }}>Packet Loss (Max 0.5%)</div>
              <div className="text-sm font-semibold" style={{ color: (aiZoneTick?.worst_urllc_loss_pct ?? 0) < 0.5 ? "var(--ok)" : "var(--fail)" }}>
                {(aiZoneTick?.worst_urllc_loss_pct ?? 0).toFixed(3)}%
              </div>
            </div>
          </div>
          <div className="text-[11px]" style={{ color: "var(--text-secondary)" }}>
            <strong>Reason:</strong> {getBreachReason(aiZoneTick, aiDecision)}
          </div>
        </div>
      </div>

      {/* Relevant Safety Controller Decision */}
      {aiDecision && (
        <div className="surface-raised p-3 text-xs space-y-1">
          <div className="font-medium" style={{ color: "var(--text-muted)" }}>
            Safety-Controller Decision ({aiDecision.tower_id} at T+{tick}m)
          </div>
          <div className="font-mono-num" style={{ color: "var(--text-primary)" }}>
            RF Detector: {aiDecision.event_detected.label} ({(aiDecision.event_detected.confidence * 100).toFixed(1)}%) ·{" "}
            {aiDecision.safety_action.triggered
              ? `Safety Override: Floor ${Number(aiDecision.safety_action.required_floor_mbps ?? 0).toFixed(2)} Mbps (shifted eMBB ${Number(aiDecision.safety_action.shifted_from_embb_mbps ?? 0).toFixed(2)} Mbps, mMTC ${Number(aiDecision.safety_action.shifted_from_mmtc_mbps ?? 0).toFixed(2)} Mbps)`
              : "No safety override needed (LP URLLC satisfied floor)"}
          </div>
          <div className="text-[11px]" style={{ color: "var(--text-secondary)" }}>
            {aiDecision.explanation}
          </div>
        </div>
      )}
    </div>
  );
};
