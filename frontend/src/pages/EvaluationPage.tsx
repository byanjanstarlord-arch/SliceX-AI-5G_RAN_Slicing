import React, { useEffect, useState } from "react";
import { Download, FlaskConical, Play } from "lucide-react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { api } from "../lib/api";
import { ProvenanceBadge } from "../components/shared/ProvenanceBadge";
import { ALLOCATOR_LABELS } from "../lib/sliceTokens";

export const EvaluationPage: React.FC = () => {
  const [cellBench, setCellBench] = useState<any>(null);
  const [cityBench, setCityBench] = useState<any>(null);
  const [history, setHistory] = useState<{ runs: any[]; benchmarks: any[] } | null>(null);

  const [cellSeeds, setCellSeeds] = useState(5);
  const [cellGnbs, setCellGnbs] = useState<3 | 10 | 20>(10);
  const [includeAblations, setIncludeAblations] = useState(true);
  const [citySeeds, setCitySeeds] = useState(3);

  const [runningJob, setRunningJob] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [offline, setOffline] = useState(false);

  const refresh = async () => {
    try {
      const [cb, ctb, hist] = await Promise.all([
        api.getLatestBenchmarks(),
        api.getCityBenchmark(),
        api.getHistory(),
      ]);
      setCellBench(cb);
      setCityBench(ctb);
      setHistory(hist);
      setOffline(false);
    } catch {
      try {
        const demo = await api.loadOfflineJudgeDemo();
        setCellBench(demo.benchmarks?.cell_benchmark || null);
        setCityBench(demo.benchmarks?.city_benchmark || null);
        setHistory(null);
        setOffline(true);
      } catch (err: any) {
        setError(err?.message || "Failed to load benchmark evidence");
      }
    }
  };

  useEffect(() => {
    refresh();
  }, []);

  const pollJob = async (jobId: string, label: string) => {
    setRunningJob(label);
    setError(null);
    try {
      for (let i = 0; i < 360; i++) {
        await new Promise((r) => setTimeout(r, 1000));
        const st = await api.getCityJob(jobId);
        if (st.status === "completed") {
          await refresh();
          setRunningJob(null);
          return;
        }
        if (st.status === "failed") {
          throw new Error(st.error || "Benchmark job failed");
        }
      }
      throw new Error("Benchmark job still running in background; refresh shortly.");
    } catch (err: any) {
      setError(err?.message || "Benchmark run error");
      setRunningJob(null);
    }
  };

  const triggerCellBenchmark = async () => {
    try {
      const job = await api.runBenchmarks({ seeds: cellSeeds, num_gnbs: cellGnbs, include_ablations: includeAblations });
      await pollJob(job.job_id, `Running Cell X1–X10 benchmark (${cellSeeds} seeds, ${cellGnbs} gNBs)...`);
    } catch (err: any) {
      setError(err?.message || "Could not start cell benchmark");
    }
  };

  const triggerCityBenchmark = async () => {
    try {
      const job = await api.runCityBenchmark(citySeeds);
      await pollJob(job.job_id, `Running Bhubaneswar City 6-scenario benchmark (${citySeeds} seeds)...`);
    } catch (err: any) {
      setError(err?.message || "Could not start city benchmark");
    }
  };

  const measuredCellReady = Boolean(cellBench?.aggregate);
  const measuredCityReady = Boolean(cityBench?.scenarios);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <h1 className="text-2xl font-semibold tracking-tight">Scientific Benchmark &amp; Ablation Centre</h1>
            <ProvenanceBadge kind={offline ? "offline_copy" : measuredCellReady ? "multi_seed" : "configured"} />
          </div>
          <p className="text-xs mt-1 max-w-3xl" style={{ color: "var(--text-secondary)" }}>
            Paired counterfactual X1–X10 Cell-Level benchmarks, 6-scenario City Twin evaluations, ablation studies, Wilcoxon signed-rank &amp; paired t-tests computed directly from live simulations on this runtime.
          </p>
        </div>

        {!offline && measuredCellReady && (
          <a href="/api/export/benchmark" className="btn-secondary px-3 py-2 text-xs inline-flex items-center gap-1.5">
            <Download size={14} strokeWidth={1.5} />
            Export Cell Benchmark CSV
          </a>
        )}
      </div>

      {error && (
        <div className="surface-card p-3.5 text-xs" style={{ borderColor: "var(--fail)", color: "var(--fail)" }}>
          {error}
        </div>
      )}

      {runningJob && (
        <div className="surface-card p-3.5 text-xs font-mono-num" style={{ borderColor: "var(--accent)", color: "var(--accent)" }}>
          {runningJob}
        </div>
      )}

      {/* Benchmark Launchers */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="surface-card p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-medium flex items-center gap-2">
              <FlaskConical size={16} strokeWidth={1.5} style={{ color: "var(--accent)" }} />
              Run Cell-Level X1–X10 Paired Benchmark
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <label className="inline-flex items-center gap-1.5">
              Seeds:
              <input
                type="number"
                min={1}
                max={30}
                value={cellSeeds}
                onChange={(e) => setCellSeeds(Math.max(1, Math.min(30, Number(e.target.value) || 5)))}
                className="w-16 px-2 py-1 rounded surface-raised border font-mono-num"
                style={{ borderColor: "var(--border-strong)", color: "var(--text-primary)" }}
              />
            </label>
            <label className="inline-flex items-center gap-1.5">
              Topology:
              <select
                value={cellGnbs}
                onChange={(e) => setCellGnbs(Number(e.target.value) as 3 | 10 | 20)}
                className="px-2 py-1 rounded surface-raised border font-mono-num"
                style={{ borderColor: "var(--border-strong)", color: "var(--text-primary)" }}
              >
                <option value={3}>3 gNBs</option>
                <option value={10}>10 gNBs</option>
                <option value={20}>20 gNBs</option>
              </select>
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input type="checkbox" checked={includeAblations} onChange={(e) => setIncludeAblations(e.target.checked)} />
              Include X2/X5/X6 ablations
            </label>
            <button
              type="button"
              disabled={offline || Boolean(runningJob)}
              onClick={triggerCellBenchmark}
              className="btn-accent px-3 py-1.5 ml-auto inline-flex items-center gap-1.5"
            >
              <Play size={13} strokeWidth={1.5} />
              Execute Cell Benchmark
            </button>
          </div>
        </div>

        <div className="surface-card p-4 space-y-3">
          <h2 className="text-sm font-medium">Run City Twin 6-Scenario Benchmark</h2>
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <label className="inline-flex items-center gap-1.5">
              Seeds per scenario:
              <input
                type="number"
                min={1}
                max={20}
                value={citySeeds}
                onChange={(e) => setCitySeeds(Math.max(1, Math.min(20, Number(e.target.value) || 3)))}
                className="w-16 px-2 py-1 rounded surface-raised border font-mono-num"
                style={{ borderColor: "var(--border-strong)", color: "var(--text-primary)" }}
              />
            </label>
            <button
              type="button"
              disabled={offline || Boolean(runningJob)}
              onClick={triggerCityBenchmark}
              className="btn-primary px-3 py-1.5 ml-auto inline-flex items-center gap-1.5"
            >
              <Play size={13} strokeWidth={1.5} />
              Execute City Benchmark
            </button>
          </div>
        </div>
      </div>

      {/* Measured Cell X1-X10 Results */}
      {measuredCellReady && (
        <div className="space-y-4">
          <div className="surface-card p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-medium">Measured Cell-Level X1–X10 Per-Test Continuity ({cellBench.num_seeds} seeds · {cellBench.num_gnbs} gNBs)</h2>
                <p className="text-xs" style={{ color: "var(--text-muted)" }}>
                  Significant improvements vs Dynamic (p &lt; 0.01): {cellBench.significant_tests_p_lt_0_01_vs_dynamic} / 10 · Non-significant / adverse exceptions:{" "}
                  {cellBench.non_significant_or_adverse_tests?.join(", ") || "None"} · Aggregate Wilcoxon p = {cellBench.aggregate_vs_dynamic?.wilcoxon_p_value}
                </p>
              </div>
              <ProvenanceBadge kind="multi_seed" customText={`MEASURED (${cellBench.num_seeds} SEEDS)`} />
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="hairline-b text-left" style={{ color: "var(--text-muted)" }}>
                    <th className="py-1.5">Test</th>
                    <th className="py-1.5">Scenario</th>
                    <th className="py-1.5 text-right">Static</th>
                    <th className="py-1.5 text-right">Dynamic</th>
                    <th className="py-1.5 text-right">SliceX AI (95% CI)</th>
                    <th className="py-1.5 text-right">Delta vs Dyn</th>
                    <th className="py-1.5 text-right">Wilcoxon p</th>
                  </tr>
                </thead>
                <tbody className="font-mono-num">
                  {cellBench.per_test.map((t: any) => {
                    const st = t.summary.static.emergency_continuity_pct;
                    const dy = t.summary.dynamic.emergency_continuity_pct;
                    const sx = t.summary.slicex_ai.emergency_continuity_pct;
                    const delta = t.paired_vs_dynamic.absolute_delta;
                    return (
                      <tr key={t.test_id} className="hairline-b">
                        <td className="py-2 font-semibold">{t.test_id}</td>
                        <td className="py-2 font-sans">{t.name}</td>
                        <td className="py-2 text-right">{st.mean.toFixed(2)}%</td>
                        <td className="py-2 text-right">{dy.mean.toFixed(2)}%</td>
                        <td className="py-2 text-right">
                          {sx.mean.toFixed(2)}% [{sx.ci95_low.toFixed(1)}, {sx.ci95_high.toFixed(1)}]
                        </td>
                        <td className="py-2 text-right" style={{ color: delta >= 0 ? "var(--ok)" : "var(--fail)" }}>
                          {delta >= 0 ? "+" : ""}
                          {delta.toFixed(2)}%
                        </td>
                        <td className="py-2 text-right">{t.paired_vs_dynamic.wilcoxon_p_value}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Ablations Chart & Table */}
          {cellBench.ablations_x2_x5_x6 && cellBench.ablations_x2_x5_x6.length > 0 && (
            <div className="surface-card p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-medium">Component Ablation Study (X2 + X5 + X6)</h2>
                  <p className="text-xs" style={{ color: "var(--text-muted)" }}>
                    Removing individual SliceX AI components reveals quantile P99 forecasting and safety floor sensitivity.
                  </p>
                </div>
                <ProvenanceBadge kind="multi_seed" customText="MEASURED ABLATIONS" />
              </div>

              <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 items-center">
                <div className="h-[240px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={cellBench.ablations_x2_x5_x6} layout="vertical" margin={{ top: 4, right: 20, left: 20, bottom: 4 }}>
                      <CartesianGrid stroke="rgba(161,161,166,0.12)" strokeDasharray="3 3" />
                      <XAxis type="number" domain={[0, 100]} tick={{ fill: "#85858b", fontSize: 11 }} unit="%" />
                      <YAxis type="category" dataKey="label" width={190} tick={{ fill: "#a1a1a6", fontSize: 11 }} />
                      <Tooltip contentStyle={{ backgroundColor: "var(--bg-card)", border: "1px solid var(--border-strong)", borderRadius: "8px", fontSize: "12px" }} />
                      <Bar dataKey="continuity_pct" fill="#38bdf8" name="Emergency Continuity %" />
                    </BarChart>
                  </ResponsiveContainer>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-xs font-mono-num">
                    <thead>
                      <tr className="hairline-b text-left" style={{ color: "var(--text-muted)" }}>
                        <th className="py-1.5">Variant</th>
                        <th className="py-1.5 text-right">Continuity</th>
                        <th className="py-1.5 text-right">URLLC P95 Delay</th>
                      </tr>
                    </thead>
                    <tbody>
                      {cellBench.ablations_x2_x5_x6.map((row: any) => (
                        <tr key={row.variant_id} className="hairline-b">
                          <td className="py-2 font-sans">{row.label}</td>
                          <td className="py-2 text-right">{row.continuity_pct.toFixed(2)}%</td>
                          <td className="py-2 text-right">{row.p95_urllc_delay_ms.toFixed(2)} ms</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Measured City Benchmark Table */}
      {measuredCityReady && (
        <div className="surface-card p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-medium">Measured City Twin 6-Scenario Comparison ({cityBench.num_seeds} seeds)</h2>
            <ProvenanceBadge kind="multi_seed" customText={`MEASURED (${cityBench.num_seeds} SEEDS)`} />
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs font-mono-num">
              <thead>
                <tr className="hairline-b text-left" style={{ color: "var(--text-muted)" }}>
                  <th className="py-1.5">Scenario</th>
                  <th className="py-1.5 text-right">Static</th>
                  <th className="py-1.5 text-right">Dynamic</th>
                  <th className="py-1.5 text-right">SliceX AI</th>
                  <th className="py-1.5 text-right">No Steering</th>
                  <th className="py-1.5 text-right">Rule Forecast</th>
                </tr>
              </thead>
              <tbody>
                {Object.entries(cityBench.scenarios).map(([sid, row]: [string, any]) => (
                  <tr key={sid} className="hairline-b">
                    <td className="py-2 font-sans">{row.scenario_name}</td>
                    <td className="py-2 text-right">{row.variants.static.emergency_continuity_pct.mean.toFixed(1)}%</td>
                    <td className="py-2 text-right">{row.variants.dynamic.emergency_continuity_pct.mean.toFixed(1)}%</td>
                    <td className="py-2 text-right font-semibold" style={{ color: "var(--ok)" }}>
                      {row.variants.slicex_ai.emergency_continuity_pct.mean.toFixed(1)}%
                    </td>
                    <td className="py-2 text-right">{row.variants.slicex_no_steering.emergency_continuity_pct.mean.toFixed(1)}%</td>
                    <td className="py-2 text-right">{row.variants.slicex_rule_forecast.emergency_continuity_pct.mean.toFixed(1)}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Live Persisted Benchmark & Run Ledger */}
      <div className="surface-card p-4 space-y-3">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div>
            <h2 className="text-sm font-medium">Persisted Benchmark &amp; Run Ledger (SQLite WAL)</h2>
            <p className="text-xs" style={{ color: "var(--text-muted)" }}>
              Every multi-seed benchmark and simulation replay recorded dynamically in the local database with deterministic seeds and trace hashes.
            </p>
          </div>
          <ProvenanceBadge kind="multi_seed" customText={`${history?.benchmarks?.length ?? 0} BENCHMARKS · ${history?.runs?.length ?? 0} RUNS`} />
        </div>

        {history?.benchmarks?.length ? (
          <div className="overflow-x-auto">
            <table className="w-full text-xs font-mono-num">
              <thead>
                <tr className="hairline-b text-left" style={{ color: "var(--text-muted)" }}>
                  <th className="py-1.5">Benchmark ID</th>
                  <th className="py-1.5">Suite</th>
                  <th className="py-1.5">Seeds</th>
                  <th className="py-1.5">Artifact Path</th>
                  <th className="py-1.5 text-right">Created (UTC)</th>
                </tr>
              </thead>
              <tbody>
                {history.benchmarks.map((b: any) => (
                  <tr key={b.benchmark_id} className="hairline-b">
                    <td className="py-1.5">{b.benchmark_id}</td>
                    <td className="py-1.5 font-sans">{b.suite}</td>
                    <td className="py-1.5">{Array.isArray(b.seeds) ? `${b.seeds.length} seeds` : b.seeds}</td>
                    <td className="py-1.5" style={{ color: "var(--text-secondary)" }}>{b.json_path}</td>
                    <td className="py-1.5 text-right">{(b.created_utc || "").slice(0, 19)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="surface-raised p-4 text-xs" style={{ color: "var(--text-muted)" }}>
            Trigger any Cell or City benchmark above to record new multi-seed artifacts into the SQLite ledger.
          </div>
        )}
      </div>
    </div>
  );
};
