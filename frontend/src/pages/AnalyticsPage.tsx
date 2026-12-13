import React, { useEffect, useState } from "react";
import { BarChart3, Play } from "lucide-react";
import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { api } from "../lib/api";
import { ProvenanceBadge } from "../components/shared/ProvenanceBadge";

export const AnalyticsPage: React.FC = () => {
  const [models, setModels] = useState<any>(null);
  const [stress, setStress] = useState<any>(null);
  const [catalog, setCatalog] = useState<Record<string, any>>({});
  const [runningStress, setRunningStress] = useState(false);
  const [offline, setOffline] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    try {
      const [md, st, cat] = await Promise.all([api.getCityModels(), api.getCityStress(), api.getMetricCatalog()]);
      setModels(md);
      setStress(st);
      setCatalog(cat.metrics || {});
      setOffline(false);
    } catch {
      try {
        const demo = await api.loadOfflineJudgeDemo();
        setModels(demo.models);
        setStress(demo.benchmarks?.city_stress || null);
        setOffline(true);
      } catch (err: any) {
        setError(err?.message || "Failed to load analytics");
      }
    }
  };

  useEffect(() => {
    load();
  }, []);

  const triggerStressSweep = async () => {
    setRunningStress(true);
    setError(null);
    try {
      const job = await api.runCityStress(2);
      for (let i = 0; i < 180; i++) {
        await new Promise((r) => setTimeout(r, 800));
        const st = await api.getCityJob(job.job_id);
        if (st.status === "completed") {
          await load();
          break;
        }
        if (st.status === "failed") throw new Error(st.error || "Stress sweep failed");
      }
    } catch (err: any) {
      setError(err?.message || "Stress sweep error");
    } finally {
      setRunningStress(false);
    }
  };

  const clf = models?.models?.city_event_classifier;
  const fc = models?.models?.city_quantile_forecaster;
  const cellFc = models?.models?.cell_quantile_forecaster;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <h1 className="text-2xl font-semibold tracking-tight">Network &amp; AI Model Analytics</h1>
            <ProvenanceBadge kind={offline ? "offline_copy" : "ml"} customText={offline ? "OFFLINE COPY" : "MODEL & SWEEP TELEMETRY"} />
          </div>
          <p className="text-xs mt-1" style={{ color: "var(--text-secondary)" }}>
            Random Forest event-classification evaluation, XGBoost quantile calibration coverage, ambulance/damage breaking-point sweeps, and formal metric catalog.
          </p>
        </div>

        <button
          type="button"
          disabled={offline || runningStress}
          onClick={triggerStressSweep}
          className="btn-accent px-3.5 py-2 text-xs inline-flex items-center gap-1.5"
        >
          <Play size={14} strokeWidth={1.5} />
          {runningStress ? "Running Stress Sweep..." : "Run Live Stress Sweep (2 seeds)"}
        </button>
      </div>

      {error && (
        <div className="surface-card p-3 text-xs" style={{ borderColor: "var(--fail)", color: "var(--fail)" }}>
          {error}
        </div>
      )}

      {/* ML Model Performance Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="surface-card p-4 space-y-2.5">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-medium">RF Event Classifier</h2>
            <ProvenanceBadge kind={clf?.promotion_status === "promoted" ? "ml" : "fallback"} customText={clf?.promotion_status || "UNKNOWN"} />
          </div>
          {clf ? (
            <div className="grid grid-cols-2 gap-2 text-xs font-mono-num">
              <div className="surface-raised p-2">
                <div className="text-[10px] font-sans" style={{ color: "var(--text-muted)" }}>Held-Out Val Accuracy</div>
                <div className="text-base font-semibold">{((clf.evaluation_metrics?.heldout_val_accuracy || 0) * 100).toFixed(2)}%</div>
              </div>
              <div className="surface-raised p-2">
                <div className="text-[10px] font-sans" style={{ color: "var(--text-muted)" }}>Cyclone Day Acc</div>
                <div className="text-base font-semibold">{((clf.evaluation_metrics?.heldout_cyclone_accuracy || 0) * 100).toFixed(2)}%</div>
              </div>
              <div className="surface-raised p-2">
                <div className="text-[10px] font-sans" style={{ color: "var(--text-muted)" }}>Cyclone Macro F1</div>
                <div>{((clf.evaluation_metrics?.heldout_cyclone_classification_report?.["macro avg"]?.["f1-score"] || 0) * 100).toFixed(2)}%</div>
              </div>
              <div className="surface-raised p-2">
                <div className="text-[10px] font-sans" style={{ color: "var(--text-muted)" }}>Features</div>
                <div>{clf.feature_names?.length || 13} causal</div>
              </div>
            </div>
          ) : (
            <div className="text-xs" style={{ color: "var(--text-muted)" }}>Not available</div>
          )}
        </div>

        <div className="surface-card p-4 space-y-2.5">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-medium">City XGBoost Quantile Forecaster</h2>
            <ProvenanceBadge kind={fc?.promotion_status === "promoted" ? "ml" : "fallback"} customText={fc?.promotion_status || "UNKNOWN"} />
          </div>
          {fc ? (
            <div className="grid grid-cols-2 gap-2 text-xs font-mono-num">
              <div className="surface-raised p-2">
                <div className="text-[10px] font-sans" style={{ color: "var(--text-muted)" }}>URLLC P99 Coverage</div>
                <div className="text-base font-semibold">{((fc.evaluation_metrics?.heldout_cyclone?.URLLC?.coverage_p99 || 0) * 100).toFixed(1)}%</div>
              </div>
              <div className="surface-raised p-2">
                <div className="text-[10px] font-sans" style={{ color: "var(--text-muted)" }}>URLLC P50 MAE</div>
                <div className="text-base font-semibold">{(fc.evaluation_metrics?.heldout_cyclone?.URLLC?.p50_mae_mbps || 0).toFixed(2)} Mbps</div>
              </div>
              <div className="surface-raised p-2">
                <div className="text-[10px] font-sans" style={{ color: "var(--text-muted)" }}>eMBB P99 Coverage</div>
                <div>{((fc.evaluation_metrics?.heldout_cyclone?.eMBB?.coverage_p99 || 0) * 100).toFixed(1)}%</div>
              </div>
              <div className="surface-raised p-2">
                <div className="text-[10px] font-sans" style={{ color: "var(--text-muted)" }}>mMTC P99 Coverage</div>
                <div>{((fc.evaluation_metrics?.heldout_cyclone?.mMTC?.coverage_p99 || 0) * 100).toFixed(1)}%</div>
              </div>
            </div>
          ) : (
            <div className="text-xs" style={{ color: "var(--text-muted)" }}>Not available</div>
          )}
        </div>

        <div className="surface-card p-4 space-y-2.5">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-medium">Cell-Lab Quantile Forecaster</h2>
            <ProvenanceBadge kind={cellFc?.promotion_status === "promoted" ? "ml" : "fallback"} customText={cellFc?.promotion_status || "UNKNOWN"} />
          </div>
          {cellFc ? (
            <div className="text-xs space-y-1.5 font-mono-num">
              <div className="surface-raised p-2 flex justify-between">
                <span className="font-sans" style={{ color: "var(--text-muted)" }}>Target Transform</span>
                <span>Scale-invariant delta</span>
              </div>
              <div className="surface-raised p-2 flex justify-between">
                <span className="font-sans" style={{ color: "var(--text-muted)" }}>URLLC P99 Coverage</span>
                <span>{((cellFc.evaluation_metrics?.URLLC?.coverage_p99 || 0) * 100).toFixed(1)}%</span>
              </div>
              <div className="surface-raised p-2 flex justify-between">
                <span className="font-sans" style={{ color: "var(--text-muted)" }}>URLLC P50 MAE</span>
                <span>{(cellFc.evaluation_metrics?.URLLC?.p50_mae_mbps || 0).toFixed(2)} Mbps</span>
              </div>
            </div>
          ) : (
            <div className="text-xs" style={{ color: "var(--text-muted)" }}>Not available</div>
          )}
        </div>
      </div>

      {/* Stress Sweep Charts */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <div className="surface-card p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-medium flex items-center gap-2">
              <BarChart3 size={15} strokeWidth={1.5} style={{ color: "var(--accent)" }} />
              Ambulance Count Stress Sweep (5..40)
            </h2>
            <ProvenanceBadge
              kind={stress?.ambulance_sweep ? "multi_seed" : "reference"}
              customText={stress?.ambulance_sweep ? `MEASURED (${stress.seeds_per_point} SEEDS)` : "NOT YET RUN"}
            />
          </div>
          {stress?.ambulance_sweep ? (
            <div className="h-[250px]">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={stress.ambulance_sweep} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                  <CartesianGrid stroke="rgba(161,161,166,0.12)" strokeDasharray="3 3" />
                  <XAxis dataKey="ambulances" tick={{ fill: "#85858b", fontSize: 11 }} />
                  <YAxis domain={[0, 105]} tick={{ fill: "#85858b", fontSize: 11 }} unit="%" />
                  <Tooltip contentStyle={{ backgroundColor: "var(--bg-card)", border: "1px solid var(--border-strong)", borderRadius: "8px", fontSize: "12px" }} />
                  <ReferenceLine y={95} stroke="#4cc38a" strokeDasharray="3 3" />
                  <Line type="monotone" dataKey="static" stroke="#a1a1a6" strokeWidth={1.5} name="Static" />
                  <Line type="monotone" dataKey="dynamic" stroke="#f59e0b" strokeWidth={1.8} name="Dynamic" />
                  <Line type="monotone" dataKey="slicex_ai" stroke="#38bdf8" strokeWidth={2.4} name="SliceX AI" />
                </LineChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="surface-raised p-6 text-xs text-center" style={{ color: "var(--text-muted)" }}>
              Click &quot;Run Live Stress Sweep&quot; above to generate local multi-seed breaking-point curves.
            </div>
          )}
        </div>

        <div className="surface-card p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-medium">SUM Hospital Tower Damage Sweep (20%..100%)</h2>
            <ProvenanceBadge
              kind={stress?.sum_hospital_damage_sweep ? "multi_seed" : "configured"}
              customText={stress?.sum_hospital_damage_sweep ? `MEASURED (${stress.seeds_per_point} SEEDS)` : "NOT YET RUN"}
            />
          </div>
          {stress?.sum_hospital_damage_sweep ? (
            <div className="h-[250px]">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={stress.sum_hospital_damage_sweep} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                  <CartesianGrid stroke="rgba(161,161,166,0.12)" strokeDasharray="3 3" />
                  <XAxis dataKey="damage_pct" tick={{ fill: "#85858b", fontSize: 11 }} unit="%" />
                  <YAxis domain={[0, 105]} tick={{ fill: "#85858b", fontSize: 11 }} unit="%" />
                  <Tooltip contentStyle={{ backgroundColor: "var(--bg-card)", border: "1px solid var(--border-strong)", borderRadius: "8px", fontSize: "12px" }} />
                  <ReferenceLine y={95} stroke="#4cc38a" strokeDasharray="3 3" />
                  <Line type="monotone" dataKey="static" stroke="#a1a1a6" strokeWidth={1.5} name="Static" />
                  <Line type="monotone" dataKey="dynamic" stroke="#f59e0b" strokeWidth={1.8} name="Dynamic" />
                  <Line type="monotone" dataKey="slicex_ai" stroke="#38bdf8" strokeWidth={2.4} name="SliceX AI" />
                </LineChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="surface-raised p-6 text-xs text-center" style={{ color: "var(--text-muted)" }}>
              No local SUM Hospital tower damage sweep recorded yet.
            </div>
          )}
        </div>
      </div>

      {/* Metric Definitions Catalog */}
      <div className="surface-card p-4 space-y-3">
        <h2 className="text-sm font-medium">Formal Metric Definitions &amp; Units Catalog</h2>
        {Object.keys(catalog).length === 0 ? (
          <div className="text-xs" style={{ color: "var(--text-muted)" }}>
            Metric catalog loaded from live API when backend is connected.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="hairline-b text-left" style={{ color: "var(--text-muted)" }}>
                  <th className="py-1.5">Metric Key</th>
                  <th className="py-1.5">Display Name</th>
                  <th className="py-1.5">Unit</th>
                  <th className="py-1.5">Definition &amp; Formula</th>
                </tr>
              </thead>
              <tbody>
                {Object.entries(catalog).map(([key, m]: [string, any]) => (
                  <tr key={key} className="hairline-b">
                    <td className="py-2 font-mono-num">{key}</td>
                    <td className="py-2 font-medium">{m.display_name}</td>
                    <td className="py-2 font-mono-num">{m.unit}</td>
                    <td className="py-2" style={{ color: "var(--text-secondary)" }}>
                      {m.formula || m.description}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
