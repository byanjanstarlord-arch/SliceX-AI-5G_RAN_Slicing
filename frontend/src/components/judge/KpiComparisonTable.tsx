import React from "react";
import { Info } from "lucide-react";
import { CityRunResult, CityTimelineTick } from "../../types/slicex";

interface KpiComparisonTableProps {
  aiRun: CityRunResult;
  baseRun: CityRunResult;
  staticRun?: CityRunResult | null;
  baselineLabel: string;
  currentAiTick: CityTimelineTick | null;
  currentBaseTick: CityTimelineTick | null;
  currentTick: number;
}

export const KpiComparisonTable: React.FC<KpiComparisonTableProps> = ({
  aiRun,
  baseRun,
  staticRun,
  baselineLabel,
  currentAiTick,
  currentBaseTick,
  currentTick,
}) => {
  const aiM = aiRun.metrics || {};
  const baseM = baseRun.metrics || {};
  const statM = staticRun?.metrics || null;

  const aiSteeredTotal =
    aiM.steered_embb_total_mbps !== undefined
      ? Number(aiM.steered_embb_total_mbps)
      : aiRun.steering_log.reduce((acc: number, s: any) => acc + Number(s.steered_mbps || 0), 0);

  const tickSteeredTotal = (currentAiTick?.steering_actions ?? []).reduce(
    (acc, s) => acc + Number(s.steered_mbps || 0),
    0
  );

  const aiContNum = aiM.emergency_continuity_numerator ?? 0;
  const aiContDen = aiM.emergency_continuity_denominator ?? 0;
  const baseContNum = baseM.emergency_continuity_numerator ?? 0;
  const baseContDen = baseM.emergency_continuity_denominator ?? 0;
  const evalTicks = aiM.evaluated_ticks ?? aiRun.timeline.length;

  const currentAiSlaText =
    currentAiTick?.ambulance_sla_ok === null || currentAiTick?.ambulance_sla_ok === undefined
      ? "NO ACTIVE AMBULANCE"
      : currentAiTick.ambulance_sla_ok
        ? "SLA SATISFIED"
        : "SLA BREACHED";

  const currentBaseSlaText =
    currentBaseTick?.ambulance_sla_ok === null || currentBaseTick?.ambulance_sla_ok === undefined
      ? "NO ACTIVE AMBULANCE"
      : currentBaseTick.ambulance_sla_ok
        ? "SLA SATISFIED"
        : "SLA BREACHED";

  const fmtPpDiff = (aiVal: number, baseVal: number, higherBetter: boolean) => {
    const diff = aiVal - baseVal;
    const sign = diff >= 0 ? "+" : "";
    const good = higherBetter ? diff >= -1e-6 : diff <= 1e-6;
    const neutral = Math.abs(diff) < 1e-4;
    return {
      text: `${sign}${diff.toFixed(2)} pp`,
      color: neutral ? "var(--text-secondary)" : good ? "var(--ok)" : "var(--fail)",
    };
  };

  const fmtAbsRelDiff = (aiVal: number, baseVal: number, unit: string, higherBetter: boolean, decimals = 2) => {
    const abs = aiVal - baseVal;
    const rel = Math.abs(baseVal) > 1e-9 ? (abs / baseVal) * 100 : null;
    const sign = abs >= 0 ? "+" : "";
    const good = higherBetter ? abs >= -1e-6 : abs <= 1e-6;
    const neutral = Math.abs(abs) < 1e-4;
    const relStr = rel !== null ? ` (${abs >= 0 ? "+" : ""}${rel.toFixed(1)}%)` : "";
    return {
      text: `${sign}${abs.toFixed(decimals)} ${unit}${relStr}`,
      color: neutral ? "var(--text-secondary)" : good ? "var(--ok)" : "var(--fail)",
    };
  };

  const rows: Array<{
    label: string;
    note?: string;
    baseDisplay: string;
    staticDisplay?: string;
    aiDisplay: string;
    diffText: string;
    diffColor: string;
  }> = [
    {
      label: "Emergency Continuity",
      note: `Run window T+0..T+${Math.max(0, evalTicks - 1)}m · ${aiContNum}/${aiContDen} amb-ticks`,
      baseDisplay: `${Number(baseM.emergency_continuity_pct ?? 0).toFixed(2)}% (${baseContNum}/${baseContDen})`,
      staticDisplay: statM
        ? `${Number(statM.emergency_continuity_pct ?? 0).toFixed(2)}% (${statM.emergency_continuity_numerator ?? 0}/${statM.emergency_continuity_denominator ?? 0})`
        : undefined,
      aiDisplay: `${Number(aiM.emergency_continuity_pct ?? 0).toFixed(2)}% (${aiContNum}/${aiContDen})`,
      ...(() => {
        const d = fmtPpDiff(Number(aiM.emergency_continuity_pct ?? 0), Number(baseM.emergency_continuity_pct ?? 0), true);
        return { diffText: d.text, diffColor: d.color };
      })(),
    },
    {
      label: "URLLC P95 Delay",
      note: "Emergency/URLLC ticks · SLA <= 10.0 ms",
      baseDisplay: `${Number(baseM.urllc_p95_delay_ms ?? 0).toFixed(2)} ms`,
      staticDisplay: statM ? `${Number(statM.urllc_p95_delay_ms ?? 0).toFixed(2)} ms` : undefined,
      aiDisplay: `${Number(aiM.urllc_p95_delay_ms ?? 0).toFixed(2)} ms`,
      ...(() => {
        const d = fmtAbsRelDiff(Number(aiM.urllc_p95_delay_ms ?? 0), Number(baseM.urllc_p95_delay_ms ?? 0), "ms", false, 2);
        return { diffText: d.text, diffColor: d.color };
      })(),
    },
    {
      label: "URLLC Packet Loss",
      note: "SLA < 0.500%",
      baseDisplay: `${Number(baseM.urllc_packet_loss_pct ?? 0).toFixed(3)}%`,
      staticDisplay: statM ? `${Number(statM.urllc_packet_loss_pct ?? 0).toFixed(3)}%` : undefined,
      aiDisplay: `${Number(aiM.urllc_packet_loss_pct ?? 0).toFixed(3)}%`,
      ...(() => {
        const d = fmtPpDiff(Number(aiM.urllc_packet_loss_pct ?? 0), Number(baseM.urllc_packet_loss_pct ?? 0), false);
        return { diffText: d.text, diffColor: d.color };
      })(),
    },
    {
      label: "eMBB Demand Served",
      note: "Donor slice trade-off (adjusted for 1.25x steering cost)",
      baseDisplay: `${Number(baseM.embb_demand_served_pct ?? 0).toFixed(2)}%`,
      staticDisplay: statM ? `${Number(statM.embb_demand_served_pct ?? 0).toFixed(2)}%` : undefined,
      aiDisplay: `${Number(aiM.embb_demand_served_pct ?? 0).toFixed(2)}%`,
      ...(() => {
        const d = fmtPpDiff(Number(aiM.embb_demand_served_pct ?? 0), Number(baseM.embb_demand_served_pct ?? 0), true);
        return { diffText: d.text, diffColor: d.color };
      })(),
    },
    {
      label: "mMTC Delivered",
      note: "Secondary donor slice",
      baseDisplay: `${Number(baseM.mmtc_delivered_pct ?? 0).toFixed(2)}%`,
      staticDisplay: statM ? `${Number(statM.mmtc_delivered_pct ?? 0).toFixed(2)}%` : undefined,
      aiDisplay: `${Number(aiM.mmtc_delivered_pct ?? 0).toFixed(2)}%`,
      ...(() => {
        const d = fmtPpDiff(Number(aiM.mmtc_delivered_pct ?? 0), Number(baseM.mmtc_delivered_pct ?? 0), true);
        return { diffText: d.text, diffColor: d.color };
      })(),
    },
    {
      label: "Longest Ambulance Outage",
      note: "Max consecutive breaching ambulance ticks",
      baseDisplay: `${Number(baseM.longest_outage_s ?? 0).toFixed(0)} s (${(Number(baseM.longest_outage_s ?? 0) / 60).toFixed(1)} min)`,
      staticDisplay: statM ? `${Number(statM.longest_outage_s ?? 0).toFixed(0)} s` : undefined,
      aiDisplay: `${Number(aiM.longest_outage_s ?? 0).toFixed(0)} s (${(Number(aiM.longest_outage_s ?? 0) / 60).toFixed(1)} min)`,
      ...(() => {
        const d = fmtAbsRelDiff(Number(aiM.longest_outage_s ?? 0), Number(baseM.longest_outage_s ?? 0), "s", false, 0);
        return { diffText: d.text, diffColor: d.color };
      })(),
    },
    {
      label: "Overall SLA Compliance",
      note: `All 3 slices across ${aiM.overall_sla_denominator ?? "?"} tower-ticks`,
      baseDisplay: `${Number(baseM.overall_sla_compliance_pct ?? 0).toFixed(2)}%`,
      staticDisplay: statM ? `${Number(statM.overall_sla_compliance_pct ?? 0).toFixed(2)}%` : undefined,
      aiDisplay: `${Number(aiM.overall_sla_compliance_pct ?? 0).toFixed(2)}%`,
      ...(() => {
        const d = fmtPpDiff(Number(aiM.overall_sla_compliance_pct ?? 0), Number(baseM.overall_sla_compliance_pct ?? 0), true);
        return { diffText: d.text, diffColor: d.color };
      })(),
    },
    {
      label: "Resource Utilization",
      note: "Delivered Mbps / Usable capacity",
      baseDisplay: `${Number(baseM.tower_utilization_pct ?? 0).toFixed(2)}%`,
      staticDisplay: statM ? `${Number(statM.tower_utilization_pct ?? 0).toFixed(2)}%` : undefined,
      aiDisplay: `${Number(aiM.tower_utilization_pct ?? 0).toFixed(2)}%`,
      ...(() => {
        const d = fmtPpDiff(Number(aiM.tower_utilization_pct ?? 0), Number(baseM.tower_utilization_pct ?? 0), true);
        return { diffText: d.text, diffColor: d.color };
      })(),
    },
    {
      label: "Jain Fairness Index",
      note: "Slice satisfaction balance (0–1)",
      baseDisplay: Number(baseM.jain_fairness_index ?? 0).toFixed(4),
      staticDisplay: statM ? Number(statM.jain_fairness_index ?? 0).toFixed(4) : undefined,
      aiDisplay: Number(aiM.jain_fairness_index ?? 0).toFixed(4),
      ...(() => {
        const d = fmtAbsRelDiff(Number(aiM.jain_fairness_index ?? 0), Number(baseM.jain_fairness_index ?? 0), "", true, 4);
        return { diffText: d.text, diffColor: d.color };
      })(),
    },
    {
      label: "Steered eMBB",
      note: `Run total (${aiRun.steering_log.length} actions) · Tick T+${currentTick}m: ${tickSteeredTotal.toFixed(1)} Mbps`,
      baseDisplay: "0.0 Mbps (N/A)",
      staticDisplay: statM ? "0.0 Mbps (N/A)" : undefined,
      aiDisplay: `${aiSteeredTotal.toFixed(1)} Mbps`,
      diffText: `+${aiSteeredTotal.toFixed(1)} Mbps (eMBB only)`,
      diffColor: "#38bdf8",
    },
  ];

  return (
    <div className="surface-card p-4 space-y-3">
      {/* Top Distinction Banner: Run-Level Continuity vs Current-Tick SLA Status */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 hairline-b">
        <div>
          <h2 className="text-sm font-semibold">Network Performance Comparison</h2>
          <p className="text-xs mt-0.5" style={{ color: "var(--text-muted)" }}>
            Emergency Continuity (SliceX AI):{" "}
            <span className="font-mono-num font-semibold" style={{ color: Number(aiM.emergency_continuity_pct ?? 0) >= 95 ? "var(--ok)" : "var(--warn)" }}>
              {Number(aiM.emergency_continuity_pct ?? 0).toFixed(2)}% ({aiContNum}/{aiContDen} ambulance-ticks)
            </span>{" "}
            over {evalTicks}-tick window. Percentage gaps are reported in percentage points (<span className="font-mono-num">pp</span>).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs font-mono-num">
          <div className="surface-raised px-2.5 py-1.5 flex items-center gap-2">
            <span style={{ color: "var(--text-muted)" }}>Tick T+{currentTick}m Status:</span>
            <span
              style={{
                color:
                  currentBaseTick?.ambulance_sla_ok === false
                    ? "var(--fail)"
                    : currentBaseTick?.ambulance_sla_ok === true
                      ? "var(--ok)"
                      : "var(--text-muted)",
              }}
            >
              {baselineLabel.split(" ")[0]}={currentBaseSlaText}
            </span>
            <span style={{ color: "var(--text-muted)" }}>|</span>
            <span
              style={{
                color:
                  currentAiTick?.ambulance_sla_ok === false
                    ? "var(--fail)"
                    : currentAiTick?.ambulance_sla_ok === true
                      ? "var(--ok)"
                      : "var(--text-muted)",
              }}
            >
              SliceX AI={currentAiSlaText}
            </span>
          </div>
        </div>
      </div>

      {/* Comparative Table */}
      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="hairline-b text-left" style={{ color: "var(--text-muted)" }}>
              <th className="py-2 pr-3">Metric</th>
              <th className="py-2 px-3 text-right">{baselineLabel}</th>
              {statM && baselineLabel.indexOf("Static") === -1 && (
                <th className="py-2 px-3 text-right">Static (25/60/15)</th>
              )}
              <th className="py-2 px-3 text-right font-semibold" style={{ color: "var(--accent)" }}>
                SliceX AI
              </th>
              <th className="py-2 pl-3 text-right">Difference (AI vs {baselineLabel.split(" ")[0]})</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.label} className="hairline-b hover:bg-white/[0.02]">
                <td className="py-2 pr-3">
                  <div className="font-medium">{row.label}</div>
                  {row.note && (
                    <div className="text-[10px]" style={{ color: "var(--text-muted)" }}>
                      {row.note}
                    </div>
                  )}
                </td>
                <td className="py-2 px-3 text-right font-mono-num">{row.baseDisplay}</td>
                {statM && baselineLabel.indexOf("Static") === -1 && (
                  <td className="py-2 px-3 text-right font-mono-num" style={{ color: "var(--text-secondary)" }}>
                    {row.staticDisplay ?? "—"}
                  </td>
                )}
                <td className="py-2 px-3 text-right font-mono-num font-semibold">{row.aiDisplay}</td>
                <td className="py-2 pl-3 text-right font-mono-num font-semibold" style={{ color: row.diffColor }}>
                  {row.diffText}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Explicit Metric Scope Footnote */}
      <div className="flex items-start gap-2 text-[11px] pt-1" style={{ color: "var(--text-muted)" }}>
        <Info size={14} className="shrink-0 mt-0.5" style={{ color: "var(--accent)" }} />
        <span>
          <strong>Run Continuity vs Selected Tick:</strong> Run-level emergency continuity summarizes all{" "}
          <span className="font-mono-num">{aiContDen}</span> ticks where at least one zone has active ambulances (outside ticks are excluded from the denominator). A run can report e.g. 73.6% run continuity while the currently selected tick shows an active SLA breach or pass.
        </span>
      </div>
    </div>
  );
};
