import React, { useState } from "react";
import { ChevronDown, ChevronUp, Cpu, Network, Radar, Shield, ShieldCheck, TrendingUp } from "lucide-react";
import { CityRunResult, DecisionRecord } from "../../types/slicex";
import { ProvenanceBadge } from "../shared/ProvenanceBadge";

interface ModelPerformancePanelProps {
  modelStatus: {
    classifier_version: string;
    classifier_fallback: boolean;
    forecaster_version: string;
    forecaster_fallback: boolean;
    warnings: string[];
  };
  modelMetrics?: Record<string, any> | null;
  aiRun: CityRunResult | null;
  assumptions?: any;
  onJumpToTick?: (tick: number, towerId?: string) => void;
}

type SectionKey = "rf" | "xgb" | "highs" | "safety" | "oran";

export const ModelPerformancePanel: React.FC<ModelPerformancePanelProps> = ({
  modelStatus,
  modelMetrics,
  aiRun,
  assumptions,
  onJumpToTick,
}) => {
  const [openSection, setOpenSection] = useState<SectionKey | null>("rf");

  const clfMeta = modelMetrics?.models?.city_event_classifier;
  const fcMeta = modelMetrics?.models?.city_quantile_forecaster;

  const clfEval = clfMeta?.evaluation_metrics;
  const cm: number[][] | undefined = clfEval?.heldout_cyclone_confusion_matrix;
  const cmLabels: string[] = clfEval?.heldout_cyclone_labels || [
    "normal",
    "emergency",
    "streaming_burst",
    "iot_burst",
    "population_surge",
    "tower_failure",
    "combined",
  ];
  const clsReport: Record<string, any> | undefined = clfEval?.heldout_cyclone_classification_report;

  const fcVal = fcMeta?.evaluation_metrics?.heldout_val;
  const fcCyc = fcMeta?.evaluation_metrics?.heldout_cyclone;

  const records: DecisionRecord[] = aiRun?.decision_records ?? [];
  const safetyInterventions = records.filter((r) => r.safety_action?.triggered);
  const lpStatusCounts = records.reduce<Record<string, number>>((acc, r) => {
    const st = r.lp_allocation?.lp_status || "unknown";
    acc[st] = (acc[st] || 0) + 1;
    return acc;
  }, {});
  const feasibleCount = records.filter((r) => r.safety_action?.feasible !== false).length;

  const toggle = (k: SectionKey) => setOpenSection((prev) => (prev === k ? null : k));

  return (
    <div className="space-y-3">
      <div className="surface-card p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold flex items-center gap-2">
            <ShieldCheck size={16} strokeWidth={1.6} style={{ color: "var(--accent)" }} />
            Model Performance, Optimization Formulation, Safety &amp; O-RAN Architecture
          </h3>
          <p className="text-xs mt-0.5" style={{ color: "var(--text-muted)" }}>
            Technical inspection centre covering trained model metrics, HiGHS solver formulation, safety overrides, and proposed O-RAN mapping.
          </p>
        </div>
        <ProvenanceBadge kind="configured" customText="TRL 4 PROTOTYPE" />
      </div>

      {/* A. Random Forest Model */}
      <div className="surface-card overflow-hidden">
        <button
          type="button"
          onClick={() => toggle("rf")}
          className="w-full p-4 flex items-center justify-between gap-3 text-left cursor-pointer"
        >
          <div className="flex items-center gap-2.5">
            <Radar size={16} style={{ color: "#f59e0b" }} />
            <div>
              <div className="text-sm font-medium">A. Random Forest Event Classifier</div>
              <div className="text-xs font-mono-num" style={{ color: "var(--text-muted)" }}>
                Version: {modelStatus.classifier_version} · 300 Trees (balanced) · 7 Event Classes · 13 Causal Features
              </div>
            </div>
          </div>
          {openSection === "rf" ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
        </button>

        {openSection === "rf" && (
          <div className="p-4 pt-0 space-y-4 border-t" style={{ borderColor: "var(--border-hairline)" }}>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-3 text-xs font-mono-num">
              <div className="surface-raised p-2.5">
                <div className="text-[10px] font-sans" style={{ color: "var(--text-muted)" }}>Model Version</div>
                <div className="font-semibold mt-0.5">{clfMeta?.version ?? modelStatus.classifier_version}</div>
              </div>
              <div className="surface-raised p-2.5">
                <div className="text-[10px] font-sans" style={{ color: "var(--text-muted)" }}>Training / Corpus Rows</div>
                <div className="font-semibold mt-0.5">
                  {clfMeta?.training_rows?.toLocaleString() ?? "28,728"} / {clfEval?.dataset_total_rows?.toLocaleString() ?? "35,910"} ({clfEval?.dataset_traces ?? 105} traces)
                </div>
              </div>
              <div className="surface-raised p-2.5">
                <div className="text-[10px] font-sans" style={{ color: "var(--text-muted)" }}>Held-Out Val Accuracy</div>
                <div className="font-semibold mt-0.5" style={{ color: "var(--ok)" }}>
                  {clfEval?.heldout_val_accuracy !== undefined
                    ? `${(clfEval.heldout_val_accuracy * 100).toFixed(2)}%`
                    : "Train to populate"}
                </div>
              </div>
              <div className="surface-raised p-2.5">
                <div className="text-[10px] font-sans" style={{ color: "var(--text-muted)" }}>Held-Out Cyclone Accuracy</div>
                <div className="font-semibold mt-0.5" style={{ color: "var(--accent)" }}>
                  {clfEval?.heldout_cyclone_accuracy !== undefined
                    ? `${(clfEval.heldout_cyclone_accuracy * 100).toFixed(2)}%`
                    : "Train to populate"}
                </div>
              </div>
            </div>

            {clsReport && (
              <div className="overflow-x-auto">
                <div className="text-xs font-medium mb-1.5" style={{ color: "var(--text-secondary)" }}>
                  Per-Class Precision, Recall &amp; F1 (Held-Out Cyclone Day)
                </div>
                <table className="w-full text-xs font-mono-num">
                  <thead>
                    <tr className="hairline-b text-left" style={{ color: "var(--text-muted)" }}>
                      <th className="py-1.5">Class</th>
                      <th className="py-1.5 text-right">Precision</th>
                      <th className="py-1.5 text-right">Recall</th>
                      <th className="py-1.5 text-right">F1 Score</th>
                      <th className="py-1.5 text-right">Support</th>
                    </tr>
                  </thead>
                  <tbody>
                    {cmLabels.map((lbl) => {
                      const row = clsReport[lbl];
                      if (!row) return null;
                      return (
                        <tr key={lbl} className="hairline-b">
                          <td className="py-1.5 font-sans font-medium">{lbl}</td>
                          <td className="py-1.5 text-right">{(row.precision * 100).toFixed(1)}%</td>
                          <td className="py-1.5 text-right">{(row.recall * 100).toFixed(1)}%</td>
                          <td className="py-1.5 text-right">{(row["f1-score"] * 100).toFixed(1)}%</td>
                          <td className="py-1.5 text-right">{row.support}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {cm && (
              <div className="overflow-x-auto">
                <div className="text-xs font-medium mb-1.5" style={{ color: "var(--text-secondary)" }}>
                  Confusion Matrix (Rows = True Label, Columns = Predicted Label)
                </div>
                <table className="text-[11px] font-mono-num border-collapse">
                  <thead>
                    <tr>
                      <th className="p-1.5 text-left" style={{ color: "var(--text-muted)" }}>True \ Pred</th>
                      {cmLabels.map((l) => (
                        <th key={l} className="p-1.5 text-right" style={{ color: "var(--text-muted)" }}>
                          {l.slice(0, 7)}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {cm.map((row, rIdx) => (
                      <tr key={cmLabels[rIdx]} className="hairline-b">
                        <td className="p-1.5 font-medium">{cmLabels[rIdx]}</td>
                        {row.map((val, cIdx) => (
                          <td
                            key={cIdx}
                            className="p-1.5 text-right"
                            style={{
                              backgroundColor:
                                rIdx === cIdx && val > 0
                                  ? "rgba(76,195,138,0.16)"
                                  : val > 0
                                    ? "rgba(245,158,11,0.16)"
                                    : undefined,
                              color: val > 0 ? "var(--text-primary)" : "var(--text-muted)",
                            }}
                          >
                            {val}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>

      {/* B. XGBoost Forecaster */}
      <div className="surface-card overflow-hidden">
        <button
          type="button"
          onClick={() => toggle("xgb")}
          className="w-full p-4 flex items-center justify-between gap-3 text-left cursor-pointer"
        >
          <div className="flex items-center gap-2.5">
            <TrendingUp size={16} style={{ color: "#38bdf8" }} />
            <div>
              <div className="text-sm font-medium">B. XGBoost Quantile Demand Forecaster</div>
              <div className="text-xs font-mono-num" style={{ color: "var(--text-muted)" }}>
                Version: {modelStatus.forecaster_version} · 350 Estimators · Depth 6 · 33 Features · P50 / P90 / P95 / P99
              </div>
            </div>
          </div>
          {openSection === "xgb" ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
        </button>

        {openSection === "xgb" && (
          <div className="p-4 pt-0 space-y-3 border-t" style={{ borderColor: "var(--border-hairline)" }}>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-3 text-xs font-mono-num">
              <div className="surface-raised p-2.5">
                <div className="text-[10px] font-sans" style={{ color: "var(--text-muted)" }}>Estimators / Max Depth</div>
                <div className="font-semibold mt-0.5">350 trees · max_depth=6</div>
              </div>
              <div className="surface-raised p-2.5">
                <div className="text-[10px] font-sans" style={{ color: "var(--text-muted)" }}>Features / Target</div>
                <div className="font-semibold mt-0.5">33 causal · scale-invariant delta</div>
              </div>
              <div className="surface-raised p-2.5">
                <div className="text-[10px] font-sans" style={{ color: "var(--text-muted)" }}>Training Rows</div>
                <div className="font-semibold mt-0.5">{fcMeta?.training_rows?.toLocaleString() ?? "47,880"}</div>
              </div>
              <div className="surface-raised p-2.5">
                <div className="text-[10px] font-sans" style={{ color: "var(--text-muted)" }}>Rule Fallback Ladder</div>
                <div className="font-semibold mt-0.5">1.0 / 1.10 / 1.175 / 1.25&times; last</div>
              </div>
            </div>

            {(fcVal || fcCyc) && (
              <div className="overflow-x-auto">
                <div className="text-xs font-medium mb-1.5" style={{ color: "var(--text-secondary)" }}>
                  Quantile Pinball Loss, Calibration Coverage &amp; MAE vs Naive Last-Value Baseline
                </div>
                <table className="w-full text-xs font-mono-num">
                  <thead>
                    <tr className="hairline-b text-left" style={{ color: "var(--text-muted)" }}>
                      <th className="py-1.5">Split / Slice</th>
                      <th className="py-1.5 text-right">P50 MAE</th>
                      <th className="py-1.5 text-right">Naive MAE</th>
                      <th className="py-1.5 text-right">Pinball P50 / P90 / P99</th>
                      <th className="py-1.5 text-right">Cov P50 / P90 / P95 / P99</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[
                      { split: "Val (Whole-Trace)", obj: fcVal },
                      { split: "Held-Out Cyclone", obj: fcCyc },
                    ].map(
                      ({ split, obj }) =>
                        obj &&
                        (["URLLC", "eMBB", "mMTC"] as const).map((sl) => {
                          const row = obj[sl];
                          if (!row) return null;
                          return (
                            <tr key={`${split}-${sl}`} className="hairline-b">
                              <td className="py-1.5 font-sans">
                                {split} · <strong>{sl}</strong>
                              </td>
                              <td className="py-1.5 text-right font-semibold" style={{ color: "var(--ok)" }}>
                                {row.p50_mae_mbps} Mbps
                              </td>
                              <td className="py-1.5 text-right" style={{ color: "var(--text-muted)" }}>
                                {row.last_value_mae_mbps} Mbps
                              </td>
                              <td className="py-1.5 text-right">
                                {row.pinball_p50} / {row.pinball_p90} / {row.pinball_p99}
                              </td>
                              <td className="py-1.5 text-right">
                                {(row.coverage_p50 * 100).toFixed(1)}% / {(row.coverage_p90 * 100).toFixed(1)}% / {(row.coverage_p95 * 100).toFixed(1)}% / {(row.coverage_p99 * 100).toFixed(1)}%
                              </td>
                            </tr>
                          );
                        })
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>

      {/* C. HiGHS Optimizer */}
      <div className="surface-card overflow-hidden">
        <button
          type="button"
          onClick={() => toggle("highs")}
          className="w-full p-4 flex items-center justify-between gap-3 text-left cursor-pointer"
        >
          <div className="flex items-center gap-2.5">
            <Cpu size={16} style={{ color: "#a855f7" }} />
            <div>
              <div className="text-sm font-medium">C. HiGHS Linear Programming Optimizer</div>
              <div className="text-xs font-mono-num" style={{ color: "var(--text-muted)" }}>
                15 Decision Variables · Constrained per-tower allocation · Mean solve: {aiRun?.metrics?.lp_solve_time_mean_ms ?? 0} ms
              </div>
            </div>
          </div>
          {openSection === "highs" ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
        </button>

        {openSection === "highs" && (
          <div className="p-4 pt-0 space-y-3 border-t text-xs" style={{ borderColor: "var(--border-hairline)" }}>
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 pt-3">
              <div className="surface-raised p-3 space-y-1.5">
                <div className="font-medium">Formulation</div>
                <div className="font-mono-num text-[11px]" style={{ color: "var(--text-secondary)" }}>
                  min &Sigma;<sub>i</sub> (w<sub>i</sub>&middot;u<sub>i</sub> + &lambda;<sub>s</sub>&middot;s<sub>i</sub> + &lambda;<sub>c</sub>&middot;(dp<sub>i</sub> + dm<sub>i</sub>))
                </div>
                <ul className="list-disc pl-4 space-y-1" style={{ color: "var(--text-secondary)" }}>
                  <li>15 variables: 3 allocations (b<sub>i</sub>), 3 shortfall slacks (u<sub>i</sub>), 3 surplus slacks (s<sub>i</sub>), 6 churn slacks (dp<sub>i</sub>, dm<sub>i</sub>).</li>
                  <li>Weights: w<sub>URLLC</sub>=100, w<sub>eMBB</sub>=10, w<sub>mMTC</sub>=4, &lambda;<sub>surplus</sub>=0.5, &lambda;<sub>churn</sub>=0.25.</li>
                  <li>Constraints: eff_min<sub>i</sub> &le; b<sub>i</sub> &le; eff_max<sub>i</sub>, &Sigma; b<sub>i</sub> &le; usable_capacity, slack &amp; churn equalities.</li>
                </ul>
              </div>

              <div className="surface-raised p-3 space-y-2">
                <div className="font-medium">Active Run Solver Telemetry</div>
                <div className="grid grid-cols-2 gap-2 font-mono-num">
                  <div>
                    <div className="text-[10px] font-sans" style={{ color: "var(--text-muted)" }}>Mean / P95 Solve Time</div>
                    <div className="font-semibold">
                      {aiRun?.metrics?.lp_solve_time_mean_ms ?? 0} / {aiRun?.metrics?.lp_solve_time_p95_ms ?? 0} ms
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] font-sans" style={{ color: "var(--text-muted)" }}>Feasible Decision Rate</div>
                    <div className="font-semibold" style={{ color: "var(--ok)" }}>
                      {records.length > 0 ? `${feasibleCount}/${records.length} (${((feasibleCount / records.length) * 100).toFixed(1)}%)` : "N/A"}
                    </div>
                  </div>
                </div>
                <div className="text-[11px] font-mono-num" style={{ color: "var(--text-muted)" }}>
                  Solver statuses in inspected records:{" "}
                  {Object.entries(lpStatusCounts)
                    .map(([k, v]) => `${k}: ${v}`)
                    .join(" · ") || "None"}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* D. Safety Controller */}
      <div className="surface-card overflow-hidden">
        <button
          type="button"
          onClick={() => toggle("safety")}
          className="w-full p-4 flex items-center justify-between gap-3 text-left cursor-pointer"
        >
          <div className="flex items-center gap-2.5">
            <Shield size={16} style={{ color: "#4cc38a" }} />
            <div>
              <div className="text-sm font-medium">D. Deterministic Safety Controller</div>
              <div className="text-xs font-mono-num" style={{ color: "var(--text-muted)" }}>
                M/M/1 Emergency Floor · Donor Order: eMBB then mMTC · Overrides in run: {aiRun?.metrics?.safety_override_count ?? safetyInterventions.length}
              </div>
            </div>
          </div>
          {openSection === "safety" ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
        </button>

        {openSection === "safety" && (
          <div className="p-4 pt-0 space-y-3 border-t text-xs" style={{ borderColor: "var(--border-hairline)" }}>
            <div className="surface-raised p-3 mt-3 space-y-1">
              <div className="font-medium">Safety Floor &amp; Donor Reclamation Chain</div>
              <div className="font-mono-num text-[11px]" style={{ color: "var(--text-secondary)" }}>
                required_floor = clamp(target_urllc + pkt_mbit / target_queue_s + 1.15 &times; backlog_drain + pre_reserve, eff_min, eff_max)
              </div>
              <div style={{ color: "var(--text-muted)" }}>
                Reclaims unused tower headroom first, then eMBB down to its 30 Mbps floor, then mMTC down to its 10 Mbps floor. Enforces &Sigma; alloc &le; usable capacity.
              </div>
            </div>

            <div className="space-y-1.5 max-h-[220px] overflow-y-auto">
              <div className="font-medium" style={{ color: "var(--text-secondary)" }}>
                Intervention History in Current Run ({safetyInterventions.length} recorded tower-ticks)
              </div>
              {safetyInterventions.length === 0 ? (
                <div className="surface-raised p-2.5" style={{ color: "var(--text-muted)" }}>
                  No safety overrides triggered — HiGHS LP satisfied the M/M/1 safety floor at every tick.
                </div>
              ) : (
                safetyInterventions.slice(0, 20).map((rec) => (
                  <button
                    key={rec.decision_id}
                    type="button"
                    onClick={() => onJumpToTick?.(rec.tick, rec.tower_id)}
                    className="w-full text-left surface-raised p-2.5 flex items-center justify-between gap-2 cursor-pointer hover:border-sky-400/40"
                  >
                    <span className="truncate font-mono-num">
                      T+{rec.tick}m · {rec.tower_id} · Floor {Number(rec.safety_action.required_floor_mbps ?? 0).toFixed(1)} Mbps (Shifted E:{Number(rec.safety_action.shifted_from_embb_mbps ?? 0).toFixed(1)}M, M:{Number(rec.safety_action.shifted_from_mmtc_mbps ?? 0).toFixed(1)}M)
                    </span>
                    <span style={{ color: rec.safety_action.feasible !== false ? "var(--ok)" : "var(--fail)" }} className="shrink-0 font-mono-num">
                      {rec.safety_action.feasible !== false ? "SATISFIED" : "INFEASIBLE"}
                    </span>
                  </button>
                ))
              )}
            </div>
          </div>
        )}
      </div>

      {/* E. O-RAN Architecture */}
      <div className="surface-card overflow-hidden">
        <button
          type="button"
          onClick={() => toggle("oran")}
          className="w-full p-4 flex items-center justify-between gap-3 text-left cursor-pointer"
        >
          <div className="flex items-center gap-2.5">
            <Network size={16} style={{ color: "#38bdf8" }} />
            <div>
              <div className="text-sm font-medium">E. Proposed O-RAN Architecture Mapping &amp; TRL 4 Scope</div>
              <div className="text-xs" style={{ color: "var(--text-muted)" }}>
                Logical Non-RT RIC / Near-RT RIC mapping (conceptual only — not connected to live RIC hardware)
              </div>
            </div>
          </div>
          {openSection === "oran" ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
        </button>

        {openSection === "oran" && (
          <div className="p-4 pt-0 space-y-3 border-t text-xs" style={{ borderColor: "var(--border-hairline)" }}>
            <div className="mt-3 p-2.5 rounded-lg flex items-center justify-between gap-2" style={{ backgroundColor: "rgba(245,158,11,0.12)", border: "1px solid rgba(245,158,11,0.35)", color: "#f59e0b" }}>
              <span className="font-semibold">
                PROPOSED ARCHITECTURE MAPPING — NOT AN ACTUAL HARDWARE O-RAN RIC INTEGRATION
              </span>
              <span className="font-mono-num text-[11px]">TRL 4 Software Prototype</span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-5 gap-2 items-center text-center font-mono-num">
              <div className="surface-raised p-3 rounded-lg">
                <div className="text-[10px] uppercase" style={{ color: "var(--text-muted)" }}>Non-RT RIC</div>
                <div className="font-semibold mt-0.5">rApp</div>
                <div className="text-[10px] font-sans mt-1" style={{ color: "var(--text-secondary)" }}>
                  XGBoost &amp; RF model training, quantile calibration, slice SLA policy intent
                </div>
              </div>
              <div className="text-xs font-semibold" style={{ color: "var(--accent)" }}>
                — A1 Interface →
                <div className="text-[10px] font-sans font-normal" style={{ color: "var(--text-muted)" }}>Risk target policies (P95/P99)</div>
              </div>
              <div className="surface-raised p-3 rounded-lg">
                <div className="text-[10px] uppercase" style={{ color: "var(--text-muted)" }}>Near-RT RIC</div>
                <div className="font-semibold mt-0.5">xApp</div>
                <div className="text-[10px] font-sans mt-1" style={{ color: "var(--text-secondary)" }}>
                  RF Event Detection, HiGHS LP Optimizer, Safety Controller, eMBB Steering
                </div>
              </div>
              <div className="text-xs font-semibold" style={{ color: "var(--accent)" }}>
                — E2 Interface →
                <div className="text-[10px] font-sans font-normal" style={{ color: "var(--text-muted)" }}>Slice quotas &amp; KPM telemetry</div>
              </div>
              <div className="surface-raised p-3 rounded-lg">
                <div className="text-[10px] uppercase" style={{ color: "var(--text-muted)" }}>O-CU / O-DU</div>
                <div className="font-semibold mt-0.5">gNB Sites</div>
                <div className="text-[10px] font-sans mt-1" style={{ color: "var(--text-secondary)" }}>
                  Simulated 20 ms subframe FIFO queues (SimPy) across 10 gNBs
                </div>
              </div>
            </div>

            <div className="surface-raised p-3 space-y-1.5">
              <div className="font-medium">TRL 4 Scientific Scope &amp; Model Boundaries</div>
              <ul className="space-y-1 list-disc pl-4" style={{ color: "var(--text-secondary)" }}>
                {(assumptions?.boundaries || [
                  "Software discrete-event simulation (SimPy 20 ms subframe FIFO queues, 1,500 B packets); not a 3GPP PHY/MAC/HARQ radio stack.",
                  "Bhubaneswar 6-zone, 10-gNB map (1000 x 800 m) is schematic and NOT TO SCALE; zone traffic profiles are synthetic.",
                  "eMBB city demand formula includes explicit /1000 scaling so 100 Mbps gNB cells see realistic utilization gradients.",
                  "Noisy-neighbour interference assumes 86% tower capacity factor and 0.012 Mbit/Mbps isolation leak (capped at 0.85 Mbit/tick) equally across all three allocators.",
                  "O-RAN Near-RT RIC xApp / Non-RT RIC rApp architecture is a conceptual mapping rather than a live E2/A1 hardware integration.",
                ]).map((b: string, i: number) => (
                  <li key={i}>{b}</li>
                ))}
              </ul>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
