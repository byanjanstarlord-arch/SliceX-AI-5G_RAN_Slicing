import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cpu,
  Radar,
  Shield,
  TrendingUp,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { BaseStation, CityTowerTick, CityZone, DecisionRecord, SliceId } from "../../types/slicex";
import { SLICE_META } from "../../lib/sliceTokens";
import { SliceBadge } from "../shared/SliceBadge";

type StageId = "detect" | "forecast" | "optimise" | "protect";

const EVENT_CLASS_LABELS: Record<string, string> = {
  normal: "Normal",
  emergency: "Emergency",
  streaming_burst: "Streaming Burst",
  iot_burst: "IoT Burst",
  population_surge: "Population Surge",
  tower_failure: "Tower Failure",
  combined: "Combined Event",
};

const ALL_EVENT_CLASSES = [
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

function formatLpStatus(status?: string): { label: string; tone: string } {
  const s = (status || "").toLowerCase();
  if (s === "optimal") return { label: "Optimal", tone: "var(--ok)" };
  if (s === "tower_offline") return { label: "Tower Offline", tone: "var(--fail)" };
  if (s.includes("infeasible")) return { label: "Infeasible", tone: "var(--fail)" };
  return { label: status ? `Fallback (${status})` : "Fallback", tone: "var(--warn)" };
}

interface AIPipelineStripProps {
  record: DecisionRecord | null;
  tickRecords?: DecisionRecord[];
  onSelectRecord?: (rec: DecisionRecord) => void;
  towerTick?: CityTowerTick | null;
  zones?: CityZone[];
  stations?: BaseStation[];
  currentTick: number;
  totalTicks: number;
  presentationMode?: boolean;
}

export const AIPipelineStrip: React.FC<AIPipelineStripProps> = ({
  record,
  tickRecords = [],
  onSelectRecord,
  towerTick,
  zones = [],
  stations = [],
  currentTick,
  totalTicks,
  presentationMode = false,
}) => {
  const [expandedStage, setExpandedStage] = useState<StageId | null>(null);
  const [forecastSlice, setForecastSlice] = useState<SliceId>("URLLC");

  const zoneName = useMemo(() => {
    if (!record) return "";
    return zones.find((z) => z.zone_id === record.zone_id)?.name ?? record.zone_id;
  }, [zones, record]);

  const stationName = useMemo(() => {
    if (!record) return "";
    return stations.find((s) => s.station_id === record.tower_id)?.name ?? record.tower_id;
  }, [stations, record]);

  const usableCap = useMemo(() => {
    if (towerTick) return towerTick.usable_capacity_mbps;
    if (record?.usable_capacity_mbps !== undefined && record.usable_capacity_mbps > 0) {
      return record.usable_capacity_mbps;
    }
    const alloc = record?.final_allocation;
    if (!alloc) return 0;
    return (alloc.URLLC ?? 0) + (alloc.eMBB ?? 0) + (alloc.mMTC ?? 0);
  }, [towerTick, record]);

  const requiredFloor = useMemo(() => {
    if (record?.safety_action?.required_floor_mbps !== undefined) {
      return Number(record.safety_action.required_floor_mbps);
    }
    if (towerTick?.required_floor_mbps !== undefined && towerTick.required_floor_mbps > 0) {
      return towerTick.required_floor_mbps;
    }
    const parsed = extractFloorFromExplanation(record?.explanation);
    if (parsed !== null) return parsed;
    return 20.0;
  }, [record, towerTick]);

  const probData = useMemo(() => {
    if (!record) return [];
    const probs = record.event_detected.probabilities || {};
    return ALL_EVENT_CLASSES.map((cls) => ({
      key: cls,
      name: EVENT_CLASS_LABELS[cls] || cls,
      probabilityPct: Number(((probs[cls] ?? 0) * 100).toFixed(2)),
      isDetected: record.event_detected.label === cls,
    }));
  }, [record]);

  if (!record) {
    return (
      <div className="surface-card p-4 text-xs" style={{ color: "var(--text-muted)" }}>
        AI Decision Pipeline (Detect → Forecast → Optimise → Protect) will appear once simulation trace telemetry loads for the current tick.
      </div>
    );
  }

  const toggleStage = (st: StageId) => {
    setExpandedStage((prev) => (prev === st ? null : st));
  };

  const detectedLabel = EVENT_CLASS_LABELS[record.event_detected.label] || record.event_detected.label;
  const confPct = (record.event_detected.confidence * 100).toFixed(1);
  const urllcFc = record.forecast?.quantiles?.URLLC || {};
  const urllcTarget = record.risk_target?.targets_mbps?.URLLC ?? 0;
  const urllcReason = record.risk_target?.reasons?.URLLC ?? "";
  const emergencyRiskElevated =
    record.event_detected.label === "emergency" ||
    record.event_detected.label === "combined" ||
    (urllcFc.p90 ?? 0) >= 19.0 ||
    urllcReason.includes("P99");

  const lpInfo = formatLpStatus(record.lp_allocation?.lp_status);
  const lpRaw = record.lp_allocation?.raw_allocation_mbps || { URLLC: 0, eMBB: 0, mMTC: 0 };
  const finalAlloc = record.final_allocation || { URLLC: 0, eMBB: 0, mMTC: 0 };
  const prevAlloc = record.previous_allocation || { URLLC: 0, eMBB: 0, mMTC: 0 };
  const totalFinal = (finalAlloc.URLLC ?? 0) + (finalAlloc.eMBB ?? 0) + (finalAlloc.mMTC ?? 0);
  const capacityVerified = totalFinal <= usableCap + 1e-3;
  const safetyTriggered = Boolean(record.safety_action?.triggered);
  const safetyFeasible =
    record.safety_action?.feasible !== undefined ? Boolean(record.safety_action.feasible) : true;

  const activeFc = record.forecast?.quantiles?.[forecastSlice] || {};
  const activeTarget = record.risk_target?.targets_mbps?.[forecastSlice] ?? 0;
  const activeReason = record.risk_target?.reasons?.[forecastSlice] ?? "";
  const selectedQuantileTag =
    forecastSlice === "URLLC"
      ? activeReason.includes("P99")
        ? "P99"
        : activeReason.includes("P95")
          ? "P95"
          : "P50"
      : "P50";

  const stages: Array<{
    id: StageId;
    num: string;
    title: string;
    tag: string;
    accent: string;
    icon: React.ComponentType<{ size?: number; strokeWidth?: number }>;
    badgeText: string;
    badgeTone: string;
    subline: string;
  }> = [
    {
      id: "detect",
      num: "Stage 1",
      title: "DETECT",
      tag: "RF",
      accent: "#f59e0b",
      icon: Radar,
      badgeText: `${detectedLabel.toUpperCase()} · ${confPct}%`,
      badgeTone:
        record.event_detected.label === "emergency" || record.event_detected.label === "tower_failure"
          ? "var(--fail)"
          : record.event_detected.label === "normal"
            ? "var(--ok)"
            : "var(--warn)",
      subline: `${zoneName.split(" (")[0]} · ${record.event_detected.is_fallback ? "Fallback" : record.event_detected.model_version}`,
    },
    {
      id: "forecast",
      num: "Stage 2",
      title: "FORECAST",
      tag: "XGB",
      accent: "#38bdf8",
      icon: TrendingUp,
      badgeText: `${selectedQuantileTag === "P99" || urllcReason.includes("P99") ? "P99" : "P95"}: ${urllcTarget.toFixed(1)} Mbps`,
      badgeTone: emergencyRiskElevated ? "#38bdf8" : "var(--text-primary)",
      subline: `Risk: ${emergencyRiskElevated ? "Elevated" : "Calm"} · ${record.forecast?.source === "ml" ? "XGBoost" : "Fallback"}`,
    },
    {
      id: "optimise",
      num: "Stage 3",
      title: "OPTIMISE",
      tag: "HiGHS",
      accent: "#a855f7",
      icon: Cpu,
      badgeText: `${lpInfo.label} · ${(record.lp_allocation?.solve_time_ms ?? 0).toFixed(2)} ms`,
      badgeTone: lpInfo.tone,
      subline: `U:${lpRaw.URLLC.toFixed(1)} · E:${lpRaw.eMBB.toFixed(1)} · M:${lpRaw.mMTC.toFixed(1)} Mbps`,
    },
    {
      id: "protect",
      num: "Stage 4",
      title: "PROTECT",
      tag: "SAFETY",
      accent: "#4cc38a",
      icon: Shield,
      badgeText: !safetyFeasible
        ? "INFEASIBLE"
        : safetyTriggered
          ? "INTERVENED"
          : "SATISFIED",
      badgeTone: !safetyFeasible ? "var(--fail)" : safetyTriggered ? "var(--warn)" : "var(--ok)",
      subline: `Floor ${requiredFloor.toFixed(1)} Mbps → Final U ${finalAlloc.URLLC.toFixed(1)} Mbps`,
    },
  ];

  return (
    <div className="surface-card p-3.5 space-y-3">
      {/* Top context strip */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-xs font-semibold tracking-wide uppercase" style={{ color: "var(--accent)" }}>
            Inspectable AI Decision Pipeline
          </span>
          <span className="text-xs font-mono-num" style={{ color: "var(--text-secondary)" }}>
            Tick {currentTick}/{Math.max(0, totalTicks - 1)} ({record.simulated_time}) · {stationName} ({record.tower_id})
          </span>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {tickRecords.length > 1 && onSelectRecord && (
            <select
              value={record.decision_id}
              onChange={(e) => {
                const found = tickRecords.find((r) => r.decision_id === e.target.value);
                if (found) onSelectRecord(found);
              }}
              aria-label="Inspect decision record for tower"
              className="px-2 py-1 text-xs rounded surface-raised border font-mono-num"
              style={{ borderColor: "var(--border-strong)", color: "var(--text-primary)" }}
            >
              {tickRecords.map((r) => (
                <option key={r.decision_id} value={r.decision_id}>
                  {r.tower_id} ({EVENT_CLASS_LABELS[r.event_detected.label] || r.event_detected.label})
                </option>
              ))}
            </select>
          )}
          <span className="text-[11px]" style={{ color: "var(--text-muted)" }}>
            Click any stage to inspect live model math
          </span>
        </div>
      </div>

      {/* 4 Interactive Stage Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-2.5">
        {stages.map((st, idx) => {
          const Icon = st.icon;
          const isOpen = expandedStage === st.id;
          return (
            <button
              key={st.id}
              type="button"
              onClick={() => toggleStage(st.id)}
              aria-expanded={isOpen}
              className={`text-left rounded-lg p-3 transition-all cursor-pointer relative ${
                presentationMode ? "py-3.5" : ""
              }`}
              style={{
                backgroundColor: isOpen ? "var(--bg-raised)" : "var(--bg-deepest)",
                border: isOpen ? `1px solid ${st.accent}` : "1px solid var(--border-hairline)",
                borderTop: `3px solid ${st.accent}`,
              }}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <Icon size={14} strokeWidth={1.7} />
                  <span className="text-[11px] font-mono-num" style={{ color: "var(--text-muted)" }}>
                    {st.num}
                  </span>
                  <span className="text-xs font-semibold tracking-wide">{st.title}</span>
                  <span
                    className="font-mono-num text-[10px] px-1.5 py-0.5 rounded"
                    style={{
                      backgroundColor: "var(--bg-card)",
                      color: st.accent,
                      border: "1px solid var(--border-hairline)",
                    }}
                  >
                    {st.tag}
                  </span>
                </div>
                <div className="flex items-center gap-1">
                  {idx < 3 && (
                    <span className="hidden xl:inline text-[10px] font-mono-num" style={{ color: "var(--text-muted)" }}>
                      →
                    </span>
                  )}
                  {isOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                </div>
              </div>

              <div className="mt-2 font-mono-num text-xs font-semibold truncate" style={{ color: st.badgeTone }}>
                {st.badgeText}
              </div>
              <div className="mt-0.5 text-[11px] font-mono-num truncate" style={{ color: "var(--text-muted)" }}>
                {st.subline}
              </div>
            </button>
          );
        })}
      </div>

      {/* Expanded Stage Inspector Panel */}
      {expandedStage === "detect" && (
        <div className="surface-raised p-4 space-y-3 border" style={{ borderColor: "rgba(245,158,11,0.35)" }}>
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 hairline-b">
            <div>
              <div className="text-xs font-semibold uppercase tracking-wide" style={{ color: "#f59e0b" }}>
                Stage 1 — EVENT DETECTION (Random Forest Classifier)
              </div>
              <div className="text-xs mt-0.5" style={{ color: "var(--text-secondary)" }}>
                Classifies zone state from 13 causal prior-tick (&le; T+{Math.max(0, currentTick - 1)}) relative traffic shape features.
              </div>
            </div>
            <button
              type="button"
              onClick={() => setExpandedStage(null)}
              className="btn-secondary px-2.5 py-1 text-[11px]"
            >
              Collapse
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-xs">
            <div className="surface-card p-2.5">
              <div className="text-[10px]" style={{ color: "var(--text-muted)" }}>Detected Event</div>
              <div className="font-mono-num font-semibold mt-0.5">{detectedLabel.toUpperCase()}</div>
            </div>
            <div className="surface-card p-2.5">
              <div className="text-[10px]" style={{ color: "var(--text-muted)" }}>Affected Zone</div>
              <div className="font-medium mt-0.5 truncate" title={zoneName}>{zoneName}</div>
            </div>
            <div className="surface-card p-2.5">
              <div className="text-[10px]" style={{ color: "var(--text-muted)" }}>Classifier</div>
              <div className="font-mono-num mt-0.5">
                {record.event_detected.is_fallback ? "Rule Fallback" : "Random Forest"}
              </div>
            </div>
            <div className="surface-card p-2.5">
              <div className="text-[10px]" style={{ color: "var(--text-muted)" }}>Model Version</div>
              <div className="font-mono-num mt-0.5">{record.event_detected.model_version}</div>
            </div>
            <div className="surface-card p-2.5">
              <div className="text-[10px]" style={{ color: "var(--text-muted)" }}>Confidence</div>
              <div className="font-mono-num font-semibold mt-0.5">{confPct}%</div>
            </div>
            <div className="surface-card p-2.5">
              <div className="text-[10px]" style={{ color: "var(--text-muted)" }}>Status</div>
              <div className="font-mono-num mt-0.5" style={{ color: record.event_detected.label === "normal" ? "var(--ok)" : "var(--warn)" }}>
                {detectedLabel} detected ({record.event_detected.inference_duration_ms.toFixed(2)} ms)
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-center">
            <div className="h-[210px] surface-card p-2.5">
              <div className="text-[11px] font-medium mb-1" style={{ color: "var(--text-muted)" }}>
                7-Class Probability Distribution (Actual RF Output)
              </div>
              <ResponsiveContainer width="100%" height="90%">
                <BarChart data={probData} layout="vertical" margin={{ top: 4, right: 20, left: 20, bottom: 4 }}>
                  <CartesianGrid stroke="rgba(161,161,166,0.12)" strokeDasharray="3 3" horizontal={false} />
                  <XAxis type="number" domain={[0, 100]} unit="%" tick={{ fill: "#85858b", fontSize: 10 }} />
                  <YAxis type="category" dataKey="name" width={110} tick={{ fill: "#a1a1a6", fontSize: 10.5 }} />
                  <Tooltip
                    formatter={(val: any) => [`${Number(val).toFixed(2)}%`, "Probability"]}
                    contentStyle={{
                      backgroundColor: "var(--bg-card)",
                      border: "1px solid var(--border-strong)",
                      borderRadius: "8px",
                      fontSize: "11px",
                    }}
                  />
                  <Bar dataKey="probabilityPct" radius={[0, 4, 4, 0]}>
                    {probData.map((entry) => (
                      <Cell
                        key={entry.key}
                        fill={entry.isDetected ? "#f59e0b" : "rgba(161,161,166,0.35)"}
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>

            <div className="surface-card p-3 space-y-1.5 text-xs">
              <div className="text-[11px] font-medium mb-1" style={{ color: "var(--text-muted)" }}>
                Exact Class Probabilities
              </div>
              {probData.map((row) => (
                <div key={row.key} className="flex items-center justify-between gap-2 font-mono-num">
                  <span style={{ color: row.isDetected ? "var(--text-primary)" : "var(--text-secondary)", fontWeight: row.isDetected ? 600 : 400 }}>
                    {row.name}
                  </span>
                  <div className="flex items-center gap-2">
                    <div className="w-28 h-2 rounded-full overflow-hidden" style={{ backgroundColor: "var(--bg-raised)" }}>
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${Math.min(100, Math.max(0, row.probabilityPct))}%`,
                          backgroundColor: row.isDetected ? "#f59e0b" : "#64748b",
                        }}
                      />
                    </div>
                    <span className="w-14 text-right">{row.probabilityPct.toFixed(1)}%</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {expandedStage === "forecast" && (
        <div className="surface-raised p-4 space-y-3 border" style={{ borderColor: "rgba(56,189,248,0.35)" }}>
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 hairline-b">
            <div>
              <div className="text-xs font-semibold uppercase tracking-wide" style={{ color: "#38bdf8" }}>
                Stage 2 — DEMAND FORECAST (XGBoost Quantile Regressor)
              </div>
              <div className="text-xs mt-0.5" style={{ color: "var(--text-secondary)" }}>
                Predicts next-tick demand distribution across P50, P90, P95, and P99 quantiles from 33 prior-tick features.
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              {(["URLLC", "eMBB", "mMTC"] as const).map((sl) => (
                <button
                  key={sl}
                  type="button"
                  onClick={() => setForecastSlice(sl)}
                  className="px-2.5 py-1 text-xs rounded cursor-pointer"
                  style={{
                    backgroundColor: forecastSlice === sl ? "var(--bg-card)" : "transparent",
                    border: forecastSlice === sl ? `1px solid ${SLICE_META[sl].color}` : "1px solid var(--border-hairline)",
                    color: forecastSlice === sl ? SLICE_META[sl].color : "var(--text-secondary)",
                  }}
                >
                  {sl}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setExpandedStage(null)}
                className="btn-secondary px-2.5 py-1 text-[11px] ml-2"
              >
                Collapse
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
            <div className="surface-card p-2.5">
              <div className="text-[10px]" style={{ color: "var(--text-muted)" }}>Affected Tower</div>
              <div className="font-mono-num font-semibold mt-0.5">{record.tower_id}</div>
            </div>
            <div className="surface-card p-2.5">
              <div className="text-[10px]" style={{ color: "var(--text-muted)" }}>Slice</div>
              <div className="mt-0.5"><SliceBadge sliceId={forecastSlice} showMeta /></div>
            </div>
            <div className="surface-card p-2.5">
              <div className="text-[10px]" style={{ color: "var(--text-muted)" }}>Forecast Horizon</div>
              <div className="font-mono-num mt-0.5">Next Tick (T+{currentTick + 1} min)</div>
            </div>
            <div className="surface-card p-2.5">
              <div className="text-[10px]" style={{ color: "var(--text-muted)" }}>Emergency Risk</div>
              <div className="font-mono-num font-semibold mt-0.5" style={{ color: emergencyRiskElevated ? "var(--warn)" : "var(--ok)" }}>
                {emergencyRiskElevated ? "Elevated" : "Normal"}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-xs font-mono-num">
            <div className="surface-card p-3">
              <div className="text-[10px] font-sans" style={{ color: "var(--text-muted)" }}>P50 (Median)</div>
              <div className="text-base font-semibold mt-0.5">{(activeFc.p50 ?? 0).toFixed(2)} Mbps</div>
            </div>
            <div className="surface-card p-3">
              <div className="text-[10px] font-sans" style={{ color: "var(--text-muted)" }}>P90 (High Demand)</div>
              <div className="text-base font-semibold mt-0.5">{(activeFc.p90 ?? 0).toFixed(2)} Mbps</div>
            </div>
            <div className="surface-card p-3">
              <div className="text-[10px] font-sans" style={{ color: "var(--text-muted)" }}>P95 (XGB alpha=0.95)</div>
              <div className="text-base font-semibold mt-0.5">{(activeFc.p95 ?? 0).toFixed(2)} Mbps</div>
            </div>
            <div className="surface-card p-3">
              <div className="text-[10px] font-sans" style={{ color: "var(--text-muted)" }}>P99 (Tail Extreme)</div>
              <div className="text-base font-semibold mt-0.5" style={{ color: "#38bdf8" }}>
                {(activeFc.p99 ?? 0).toFixed(2)} Mbps
              </div>
            </div>
            <div className="surface-card p-3">
              <div className="text-[10px] font-sans" style={{ color: "var(--text-muted)" }}>Selected Planning Target</div>
              <div className="text-base font-semibold mt-0.5" style={{ color: "var(--accent)" }}>
                {selectedQuantileTag}: {activeTarget.toFixed(2)} Mbps
              </div>
            </div>
          </div>

          <div className="surface-card p-3 text-xs space-y-1">
            <div className="font-medium" style={{ color: "var(--text-primary)" }}>
              Why {selectedQuantileTag} was selected for {forecastSlice} planning:
            </div>
            <div className="font-mono-num text-[11px]" style={{ color: "var(--text-secondary)" }}>
              {activeReason || `${selectedQuantileTag} selected by SliceX AI risk policy (${record.forecast?.source}).`}
            </div>
            <div className="text-[11px]" style={{ color: "var(--text-muted)" }}>
              Model policy: XGBoost natively outputs P50, P90, P95, and P99 quantiles. URLLC uses P99 when an RF emergency/surge flag or P90 &ge; 19 Mbps triggers, and P95 in calm periods; eMBB and mMTC plan at P50.
            </div>
          </div>
        </div>
      )}

      {expandedStage === "optimise" && (
        <div className="surface-raised p-4 space-y-3 border" style={{ borderColor: "rgba(168,85,247,0.35)" }}>
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 hairline-b">
            <div>
              <div className="text-xs font-semibold uppercase tracking-wide" style={{ color: "#a855f7" }}>
                Stage 3 — RESOURCE OPTIMIZATION (HiGHS Linear Program)
              </div>
              <div className="text-xs mt-0.5" style={{ color: "var(--text-secondary)" }}>
                15-variable constrained LP minimizing weighted shortfall, surplus waste, and allocation churn under usable tower capacity.
              </div>
            </div>
            <button
              type="button"
              onClick={() => setExpandedStage(null)}
              className="btn-secondary px-2.5 py-1 text-[11px]"
            >
              Collapse
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
            <div className="surface-card p-2.5">
              <div className="text-[10px]" style={{ color: "var(--text-muted)" }}>Solver</div>
              <div className="font-mono-num font-semibold mt-0.5">HiGHS (linprog)</div>
            </div>
            <div className="surface-card p-2.5">
              <div className="text-[10px]" style={{ color: "var(--text-muted)" }}>Available Capacity</div>
              <div className="font-mono-num font-semibold mt-0.5">{usableCap.toFixed(2)} Mbps</div>
            </div>
            <div className="surface-card p-2.5">
              <div className="text-[10px]" style={{ color: "var(--text-muted)" }}>LP Status</div>
              <div className="font-mono-num font-semibold mt-0.5" style={{ color: lpInfo.tone }}>
                {lpInfo.label} ({(record.lp_allocation?.solve_time_ms ?? 0).toFixed(2)} ms)
              </div>
            </div>
            <div className="surface-card p-2.5">
              <div className="text-[10px]" style={{ color: "var(--text-muted)" }}>Objective Value</div>
              <div className="font-mono-num font-semibold mt-0.5">
                {record.lp_allocation?.objective_value !== null && record.lp_allocation?.objective_value !== undefined
                  ? record.lp_allocation.objective_value.toFixed(3)
                  : "N/A (Fallback)"}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
            <div className="lg:col-span-2 surface-card p-3 overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="hairline-b text-left" style={{ color: "var(--text-muted)" }}>
                    <th className="py-1.5">Slice</th>
                    <th className="py-1.5 text-right">Previous Alloc</th>
                    <th className="py-1.5 text-right">Risk Target</th>
                    <th className="py-1.5 text-right">New LP Alloc</th>
                    <th className="py-1.5 text-right">Shortfall Slack</th>
                    <th className="py-1.5 text-right">Surplus Slack</th>
                  </tr>
                </thead>
                <tbody className="font-mono-num">
                  {(["URLLC", "eMBB", "mMTC"] as const).map((sl) => (
                    <tr key={sl} className="hairline-b">
                      <td className="py-2"><SliceBadge sliceId={sl} /></td>
                      <td className="py-2 text-right">{(prevAlloc[sl] ?? 0).toFixed(2)} Mbps</td>
                      <td className="py-2 text-right">{(record.risk_target?.targets_mbps?.[sl] ?? 0).toFixed(2)} Mbps</td>
                      <td className="py-2 text-right font-semibold">{(lpRaw[sl] ?? 0).toFixed(2)} Mbps</td>
                      <td className="py-2 text-right">{(record.lp_allocation?.slack?.shortfall?.[sl] ?? 0).toFixed(2)}</td>
                      <td className="py-2 text-right">{(record.lp_allocation?.slack?.surplus?.[sl] ?? 0).toFixed(2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="surface-card p-3 space-y-2 text-xs">
              <div className="font-medium" style={{ color: "var(--text-muted)" }}>
                LP Objective Components
              </div>
              <div className="space-y-1.5 font-mono-num">
                <div className="flex justify-between">
                  <span style={{ color: "var(--text-secondary)" }}>Demand shortfall penalty</span>
                  <span>{(record.lp_allocation?.objective_terms?.shortfall ?? 0).toFixed(3)}</span>
                </div>
                <div className="flex justify-between">
                  <span style={{ color: "var(--text-secondary)" }}>Resource surplus penalty</span>
                  <span>{(record.lp_allocation?.objective_terms?.surplus ?? 0).toFixed(3)}</span>
                </div>
                <div className="flex justify-between">
                  <span style={{ color: "var(--text-secondary)" }}>Allocation churn penalty</span>
                  <span>{(record.lp_allocation?.objective_terms?.churn ?? 0).toFixed(3)}</span>
                </div>
              </div>
              <div className="text-[11px] pt-1 hairline-t" style={{ color: "var(--text-muted)" }}>
                Shortfall weights: URLLC=100, eMBB=10, mMTC=4. Surplus &lambda;=0.5, Churn &lambda;=0.25.
              </div>
            </div>
          </div>
        </div>
      )}

      {expandedStage === "protect" && (
        <div className="surface-raised p-4 space-y-3 border" style={{ borderColor: "rgba(76,195,138,0.35)" }}>
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 hairline-b">
            <div>
              <div className="text-xs font-semibold uppercase tracking-wide" style={{ color: "#4cc38a" }}>
                Stage 4 — SAFETY CONTROLLER (Deterministic M/M/1 Floor &amp; Donor Guard)
              </div>
              <div className="text-xs mt-0.5" style={{ color: "var(--text-secondary)" }}>
                Enforces dynamic emergency floor (forecast + delay headroom + 1.15&times; backlog drain) and verifies capacity invariants.
              </div>
            </div>
            <button
              type="button"
              onClick={() => setExpandedStage(null)}
              className="btn-secondary px-2.5 py-1 text-[11px]"
            >
              Collapse
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-xs font-mono-num">
            <div className="surface-card p-2.5">
              <div className="text-[10px] font-sans" style={{ color: "var(--text-muted)" }}>Required URLLC Floor</div>
              <div className="text-base font-semibold mt-0.5" style={{ color: "var(--accent)" }}>
                {requiredFloor.toFixed(2)} Mbps
              </div>
            </div>
            <div className="surface-card p-2.5">
              <div className="text-[10px] font-sans" style={{ color: "var(--text-muted)" }}>Initial LP URLLC</div>
              <div className="text-base font-semibold mt-0.5">{lpRaw.URLLC.toFixed(2)} Mbps</div>
            </div>
            <div className="surface-card p-2.5">
              <div className="text-[10px] font-sans" style={{ color: "var(--text-muted)" }}>Final URLLC Alloc</div>
              <div className="text-base font-semibold mt-0.5" style={{ color: "var(--urllc)" }}>
                {finalAlloc.URLLC.toFixed(2)} Mbps
              </div>
            </div>
            <div className="surface-card p-2.5">
              <div className="text-[10px] font-sans" style={{ color: "var(--text-muted)" }}>Capacity Constraint</div>
              <div className="mt-0.5 font-semibold flex items-center gap-1" style={{ color: capacityVerified ? "var(--ok)" : "var(--fail)" }}>
                {capacityVerified ? <CheckCircle2 size={13} /> : <AlertTriangle size={13} />}
                {capacityVerified ? "Verified" : "Exceeded"}
              </div>
              <div className="text-[10px]" style={{ color: "var(--text-muted)" }}>
                {totalFinal.toFixed(1)} / {usableCap.toFixed(1)} Mbps
              </div>
            </div>
            <div className="surface-card p-2.5">
              <div className="text-[10px] font-sans" style={{ color: "var(--text-muted)" }}>Safety Status</div>
              <div className="mt-0.5 font-semibold" style={{ color: safetyFeasible ? "var(--ok)" : "var(--fail)" }}>
                {safetyFeasible ? "Satisfied" : "Infeasible"}
              </div>
            </div>
          </div>

          <div className="surface-card p-3 text-xs space-y-2">
            <div className="font-medium">Safety Intervention</div>
            {safetyTriggered ? (
              <div className="space-y-1.5">
                <div className="font-mono-num" style={{ color: "var(--warn)" }}>
                  Override triggered: Deficit {Number(record.safety_action.deficit_mbps ?? 0).toFixed(2)} Mbps · Shifted{" "}
                  {Number(record.safety_action.shifted_from_embb_mbps ?? 0).toFixed(2)} Mbps from eMBB and{" "}
                  {Number(record.safety_action.shifted_from_mmtc_mbps ?? 0).toFixed(2)} Mbps from mMTC to URLLC.
                </div>
                <div style={{ color: "var(--text-secondary)" }}>{record.safety_action.explanation}</div>
              </div>
            ) : (
              <div style={{ color: "var(--text-secondary)" }}>
                No intervention required — HiGHS LP URLLC allocation ({lpRaw.URLLC.toFixed(2)} Mbps) satisfied the required safety floor ({requiredFloor.toFixed(2)} Mbps).
              </div>
            )}
            {!safetyFeasible && (
              <div className="font-mono-num" style={{ color: "var(--fail)" }}>
                Physical capacity limit reached: {record.safety_action?.infeasible_reason || "Available radio capacity insufficient to meet safety floor."}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
