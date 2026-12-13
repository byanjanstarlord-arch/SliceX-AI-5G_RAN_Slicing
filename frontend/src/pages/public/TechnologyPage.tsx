import React from "react";
import { ArrowRight, ArrowUpRight } from "lucide-react";
import { PublicEvidenceState } from "../../lib/publicData";

interface TechnologyPageProps {
  evidence: PublicEvidenceState;
  onNavigatePath: (path: string) => void;
}

export const TechnologyPage: React.FC<TechnologyPageProps> = ({ evidence, onNavigatePath }) => {
  const handleLink = (e: React.MouseEvent<HTMLAnchorElement>, path: string) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    onNavigatePath(path);
  };

  const clfMeta = evidence.modelMetrics?.models?.city_event_classifier;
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

  const fcMeta = evidence.modelMetrics?.models?.city_quantile_forecaster;
  const fcVal = fcMeta?.evaluation_metrics?.heldout_val;
  const fcCyc = fcMeta?.evaluation_metrics?.heldout_cyclone;

  const formatPct = (v?: number) => (typeof v === "number" ? `${(v * 100).toFixed(2)}%` : "—");

  return (
    <div className="max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-8 py-14 sm:py-20 space-y-20">
      {/* Header */}
      <header className="max-w-3xl space-y-5">
        <div className="font-mono-num text-xs" style={{ color: "var(--text-muted)" }}>
          03 — Technical architecture
        </div>
        <h1 className="font-display text-4xl sm:text-5xl font-medium leading-[1.06] tracking-[-0.03em]">
          Detect. Forecast. Optimise. Protect.
        </h1>
        <p className="text-base sm:text-lg leading-relaxed" style={{ color: "var(--text-secondary)" }}>
          Every component in the SliceX AI control loop runs locally in-process over deterministic
          feature pipelines, quantile regression trees, HiGHS simplex optimization, and hard queueing
          bounds.
        </p>
      </header>

      {/* Stage 1: Random Forest Event Classifier */}
      <section className="space-y-8 hairline-t pt-10">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-end">
          <div className="lg:col-span-7 space-y-3">
            <div className="font-mono-num text-xs" style={{ color: "var(--accent)" }}>
              Stage 01 — Random Forest crisis classifier
            </div>
            <h2 className="font-display text-2xl sm:text-3xl font-medium">
              7-class event detection from causal tower telemetry
            </h2>
            <p className="text-sm leading-relaxed" style={{ color: "var(--text-secondary)" }}>
              Trained on disjoint traces (whole-trace train/val split, held-out Cyclone Day scenario)
              using 13 strictly causal features: ratios against normal time-of-day demand, 3-tick
              derivatives, slice mix shares, serving tower share, capacity factor, and cyclical hour
              encoding.
            </p>
          </div>

          <div className="lg:col-span-5 grid grid-cols-3 hairline-t hairline-b divide-x divide-[var(--border-hairline)] font-mono-num text-xs">
            <div className="py-3 pr-3">
              <div className="font-sans" style={{ color: "var(--text-muted)" }}>Trees</div>
              <div className="text-lg font-medium mt-0.5">300 balanced</div>
            </div>
            <div className="py-3 px-3">
              <div className="font-sans" style={{ color: "var(--text-muted)" }}>Held-out val</div>
              <div className="text-lg font-medium mt-0.5" style={{ color: "var(--ok)" }}>
                {formatPct(clfEval?.heldout_val_accuracy)}
              </div>
            </div>
            <div className="py-3 pl-3">
              <div className="font-sans" style={{ color: "var(--text-muted)" }}>Cyclone Day</div>
              <div className="text-lg font-medium mt-0.5" style={{ color: "var(--accent)" }}>
                {formatPct(clfEval?.heldout_cyclone_accuracy)}
              </div>
            </div>
          </div>
        </div>

        {clsReport && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10">
            <div className="lg:col-span-6 overflow-x-auto">
              <div className="text-xs font-medium mb-3" style={{ color: "var(--text-secondary)" }}>
                Held-out Cyclone Day classification report
              </div>
              <table className="w-full text-xs font-mono-num">
                <thead>
                  <tr className="hairline-b text-left" style={{ color: "var(--text-muted)" }}>
                    <th className="py-2 pr-3 font-medium">Class</th>
                    <th className="py-2 text-right font-medium">Precision</th>
                    <th className="py-2 text-right font-medium">Recall</th>
                    <th className="py-2 text-right font-medium">F1</th>
                    <th className="py-2 text-right font-medium">Support</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-hairline)]">
                  {cmLabels.map((lbl) => {
                    const row = clsReport[lbl];
                    if (!row) return null;
                    return (
                      <tr key={lbl}>
                        <td className="py-2.5 pr-3 font-sans font-medium">{lbl}</td>
                        <td className="py-2.5 text-right">{(row.precision * 100).toFixed(1)}%</td>
                        <td className="py-2.5 text-right">{(row.recall * 100).toFixed(1)}%</td>
                        <td className="py-2.5 text-right">{(row["f1-score"] * 100).toFixed(1)}%</td>
                        <td className="py-2.5 text-right">{row.support}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {cm && (
              <div className="lg:col-span-6 overflow-x-auto">
                <div className="text-xs font-medium mb-3" style={{ color: "var(--text-secondary)" }}>
                  Confusion matrix (rows = true label, columns = predicted)
                </div>
                <table className="w-full text-[11px] font-mono-num border-collapse">
                  <thead>
                    <tr className="hairline-b" style={{ color: "var(--text-muted)" }}>
                      <th className="p-2 text-left font-medium">True \ Pred</th>
                      {cmLabels.map((l) => (
                        <th key={l} className="p-2 text-right font-medium">{l.slice(0, 6)}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-hairline)]">
                    {cm.map((row, rIdx) => (
                      <tr key={cmLabels[rIdx] || rIdx}>
                        <td className="p-2 font-sans font-medium" style={{ color: "var(--text-secondary)" }}>
                          {(cmLabels[rIdx] || "").slice(0, 11)}
                        </td>
                        {row.map((val, cIdx) => (
                          <td
                            key={cIdx}
                            className="p-2 text-right"
                            style={{
                              backgroundColor:
                                rIdx === cIdx && val > 0
                                  ? "rgba(76, 195, 138, 0.14)"
                                  : val > 0
                                    ? "rgba(245, 158, 11, 0.14)"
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
      </section>

      {/* Stage 2: XGBoost Quantile Forecaster */}
      <section className="space-y-8 hairline-t pt-10">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-end">
          <div className="lg:col-span-8 space-y-3">
            <div className="font-mono-num text-xs" style={{ color: "var(--accent)" }}>
              Stage 02 — XGBoost quantile forecaster
            </div>
            <h2 className="font-display text-2xl sm:text-3xl font-medium">
              Scale-invariant delta forecasting across P50, P90, P95, and P99
            </h2>
            <p className="text-sm leading-relaxed" style={{ color: "var(--text-secondary)" }}>
              Rather than predicting a single average next-tick traffic number, XGBoost (
              <span className="font-mono-num">350 trees · max_depth = 6 · 33 causal features</span>)
              learns next-tick multiplicative changes over recent demand across median (P50), high
              (P90), and extreme tail (P99) quantiles using quantile pinball loss, with P95 derived
              smoothly from the P90–P99 envelope.
            </p>
          </div>
          <div className="lg:col-span-4 grid grid-cols-2 hairline-t hairline-b divide-x divide-[var(--border-hairline)] text-xs font-mono-num">
            <div className="py-3 pr-3">
              <div className="font-sans" style={{ color: "var(--text-muted)" }}>Training rows</div>
              <div className="text-lg font-medium mt-0.5">
                {fcMeta?.training_rows?.toLocaleString() ?? "47,880"}
              </div>
            </div>
            <div className="py-3 pl-3">
              <div className="font-sans" style={{ color: "var(--text-muted)" }}>Rule fallback</div>
              <div className="text-lg font-medium mt-0.5">1.0 / 1.1 / 1.18 / 1.25x</div>
            </div>
          </div>
        </div>

        {(fcVal || fcCyc) && (
          <div className="overflow-x-auto hairline-t hairline-b">
            <table className="w-full text-xs font-mono-num">
              <thead>
                <tr className="hairline-b text-left" style={{ color: "var(--text-muted)" }}>
                  <th className="py-3 pr-4 font-medium">Split · Slice</th>
                  <th className="py-3 text-right font-medium">P50 MAE</th>
                  <th className="py-3 text-right font-medium">Naive last MAE</th>
                  <th className="py-3 text-right font-medium">Pinball (P50 / P90 / P99)</th>
                  <th className="py-3 text-right font-medium">Empirical coverage (P50 / P90 / P95 / P99)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-hairline)]">
                {[
                  { split: "Held-out Val", data: fcVal },
                  { split: "Held-out Cyclone", data: fcCyc },
                ].flatMap(({ split, data }) =>
                  data
                    ? ["URLLC", "eMBB", "mMTC"].map((s) => {
                        const row = data[s];
                        if (!row) return null;
                        return (
                          <tr key={`${split}-${s}`}>
                            <td className="py-3 pr-4 font-sans font-medium">
                              {split} · {s}
                            </td>
                            <td className="py-3 text-right">{row.p50_mae_mbps?.toFixed(4)} Mbps</td>
                            <td className="py-3 text-right" style={{ color: "var(--text-muted)" }}>
                              {row.last_value_mae_mbps?.toFixed(4)} Mbps
                            </td>
                            <td className="py-3 text-right">
                              {row.pinball_p50?.toFixed(4)} / {row.pinball_p90?.toFixed(4)} / {row.pinball_p99?.toFixed(4)}
                            </td>
                            <td className="py-3 text-right" style={{ color: "var(--ok)" }}>
                              {(row.coverage_p50 * 100).toFixed(1)}% / {(row.coverage_p90 * 100).toFixed(1)}% / {(row.coverage_p95 * 100).toFixed(1)}% / {(row.coverage_p99 * 100).toFixed(1)}%
                            </td>
                          </tr>
                        );
                      })
                    : []
                )}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Stage 3 & Stage 4: LP + Safety + Queue Physics */}
      <section className="grid grid-cols-1 lg:grid-cols-2 hairline-t hairline-b divide-y lg:divide-y-0 lg:divide-x divide-[var(--border-hairline)]">
        <div className="py-8 lg:pr-10 space-y-4">
          <div className="font-mono-num text-xs" style={{ color: "var(--accent)" }}>
            Stage 03 — HiGHS linear programming solver
          </div>
          <h2 className="font-display text-2xl font-medium">
            15-variable simplex optimization per tower
          </h2>
          <p className="text-sm leading-relaxed" style={{ color: "var(--text-secondary)" }}>
            At each decision cycle, <span className="font-mono-num">scipy.optimize.linprog</span>{" "}
            (HiGHS backend) solves continuous slice bandwidth targets{" "}
            <span className="font-mono-num">a_s</span> using target demand{" "}
            <span className="font-mono-num">d_s</span> (P99/P95 tail-selected for URLLC during crisis
            or P90 &gt; 19 Mbps; P50 for broadband/IoT):
          </p>
          <pre
            className="p-4 rounded-lg text-xs font-mono-num overflow-x-auto leading-relaxed"
            style={{ backgroundColor: "var(--bg-deepest)", border: "1px solid var(--border-hairline)" }}
          >
{`minimize  sum_s [ w_s * u_s + lambda_surplus * e_s + lambda_churn * (c+_s + c-_s) ]
subject to:
  sum_s a_s <= usable_capacity
  a_s + u_s - e_s = d_s                  (shortfall u_s, surplus e_s >= 0)
  a_s - a_prev,s = c+_s - c-_s           (L1 allocation churn)
  floor_s <= a_s <= max_s                (w_URLLC=100, w_eMBB=10, w_mMTC=4)
  lambda_surplus = 0.5,  lambda_churn = 0.25`}
          </pre>
        </div>

        <div className="py-8 lg:pl-10 space-y-4">
          <div className="font-mono-num text-xs" style={{ color: "var(--ok)" }}>
            Stage 04 — Deterministic M/M/1 safety &amp; SimPy queues
          </div>
          <h2 className="font-display text-2xl font-medium">
            Queueing delay inversion &amp; conservation verification
          </h2>
          <p className="text-sm leading-relaxed" style={{ color: "var(--text-secondary)" }}>
            Before committing LP quotas, the Safety Controller enforces an analytical M/M/1 delay
            budget bound on top of the configured <span className="font-mono-num">20 Mbps</span> floor,
            reclaiming bandwidth deterministically from <span className="font-mono-num">mMTC</span>{" "}
            then <span className="font-mono-num">eMBB</span> above their floors:
          </p>
          <pre
            className="p-4 rounded-lg text-xs font-mono-num overflow-x-auto leading-relaxed"
            style={{ backgroundColor: "var(--bg-deepest)", border: "1px solid var(--border-hairline)" }}
          >
{`Delay Budget: D_max = 10 ms  (d_prop = 1.2 ms => d_queue_budget = 8.8 ms)
M/M/1 Floor:  a_safe >= lambda_urllc + L_pkt / (1e6 * d_queue_budget) + sigma_tail
Packet Size:  1,500 bytes (12,000 bits) -> headroom ~= 1.36 Mbps + tail margin

Cell Lab Conservation (20 ms SimPy FIFO Subframes, 25 subframes / 0.5s tick):
  start_backlog + arrivals == sent + dropped + end_backlog  (verified <= 1e-6 Mbit)`}
          </pre>
        </div>
      </section>

      {/* Next Step Navigation */}
      <footer className="hairline-t pt-10 flex flex-wrap items-center justify-between gap-6">
        <div>
          <div className="font-mono-num text-xs" style={{ color: "var(--text-muted)" }}>
            Next chapter
          </div>
          <div className="font-display text-2xl font-medium mt-1">
            Multi-seed benchmarks, stress sweeps &amp; ablations
          </div>
        </div>
        <div className="flex flex-wrap gap-3">
          <a
            href="/research"
            onClick={(e) => handleLink(e, "/research")}
            className="btn-primary inline-flex items-center gap-2 px-5 h-11 text-sm"
          >
            Inspect research &amp; benchmarks
            <ArrowRight size={15} strokeWidth={1.5} />
          </a>
          <a
            href="/app/judge-mode"
            onClick={(e) => handleLink(e, "/app/judge-mode")}
            className="btn-secondary inline-flex items-center gap-2 px-5 h-11 text-sm"
          >
            Inspect live decisions in Judge Mode
            <ArrowUpRight size={15} strokeWidth={1.5} />
          </a>
        </div>
      </footer>
    </div>
  );
};
