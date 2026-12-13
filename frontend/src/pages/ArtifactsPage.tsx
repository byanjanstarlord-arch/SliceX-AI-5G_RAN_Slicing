import React, { useEffect, useState } from "react";
import { FileText, RefreshCw } from "lucide-react";
import { api } from "../lib/api";
import { ProvenanceBadge } from "../components/shared/ProvenanceBadge";
import { ALLOCATOR_LABELS } from "../lib/sliceTokens";
import { AllocatorName } from "../types/slicex";

export const ArtifactsPage: React.FC = () => {
  const [runs, setRuns] = useState<any[]>([]);
  const [benchmarks, setBenchmarks] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const hist = await api.getHistory();
      setRuns(hist.runs || []);
      setBenchmarks(hist.benchmarks || []);
    } catch (err: any) {
      setError(err?.message || "Failed to load persisted run history (backend required)");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Reports &amp; Persisted Run History</h1>
          <p className="text-xs mt-1" style={{ color: "var(--text-secondary)" }}>
            SQLite WAL run ledger storing trace hashes, seeds, provenance manifests, benchmark outputs, and downloadable PDF/CSV evidence reports.
          </p>
        </div>

        <button type="button" onClick={load} className="btn-secondary px-3 py-2 text-xs inline-flex items-center gap-1.5">
          <RefreshCw size={14} strokeWidth={1.5} />
          Refresh Ledger
        </button>
      </div>

      {error && (
        <div className="surface-card p-3.5 text-xs" style={{ borderColor: "var(--fail)", color: "var(--fail)" }}>
          {error}
        </div>
      )}

      {/* Benchmark Artifacts */}
      <div className="surface-card p-4 space-y-3">
        <h2 className="text-sm font-medium flex items-center gap-2">
          <FileText size={15} strokeWidth={1.5} style={{ color: "var(--accent)" }} />
          Recorded Benchmark Artifacts
        </h2>
        {loading ? (
          <div className="text-xs" style={{ color: "var(--text-muted)" }}>
            Querying SQLite artifacts...
          </div>
        ) : benchmarks.length === 0 ? (
          <div className="surface-raised p-4 text-xs" style={{ color: "var(--text-muted)" }}>
            No persisted multi-seed benchmarks in database yet. Run a benchmark from the Benchmark Centre or CLI.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="hairline-b text-left" style={{ color: "var(--text-muted)" }}>
                  <th className="py-1.5">Benchmark ID</th>
                  <th className="py-1.5">Suite</th>
                  <th className="py-1.5">Seeds</th>
                  <th className="py-1.5">JSON / CSV Artifact Path</th>
                  <th className="py-1.5 text-right">Created (UTC)</th>
                </tr>
              </thead>
              <tbody className="font-mono-num">
                {benchmarks.map((b: any) => (
                  <tr key={b.benchmark_id} className="hairline-b">
                    <td className="py-2">{b.benchmark_id}</td>
                    <td className="py-2">{b.suite}</td>
                    <td className="py-2">{Array.isArray(b.seeds) ? `${b.seeds.length} seeds` : b.seeds}</td>
                    <td className="py-2" style={{ color: "var(--text-secondary)" }}>
                      {b.json_path}
                    </td>
                    <td className="py-2 text-right">{(b.created_utc || "").slice(0, 19)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Simulation Runs Table */}
      <div className="surface-card p-4 space-y-3">
        <h2 className="text-sm font-medium">Simulation Runs</h2>
        {runs.length === 0 ? (
          <div className="surface-raised p-4 text-xs" style={{ color: "var(--text-muted)" }}>
            No persisted simulation runs found yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="hairline-b text-left" style={{ color: "var(--text-muted)" }}>
                  <th className="py-1.5">Run ID</th>
                  <th className="py-1.5">Scenario</th>
                  <th className="py-1.5">Allocator</th>
                  <th className="py-1.5">Trace Hash</th>
                  <th className="py-1.5 text-right">Continuity</th>
                  <th className="py-1.5 text-right">URLLC P95</th>
                  <th className="py-1.5 text-right">Provenance</th>
                </tr>
              </thead>
              <tbody className="font-mono-num">
                {runs.map((r: any) => (
                  <tr key={r.run_id} className="hairline-b">
                    <td className="py-2">{r.run_id}</td>
                    <td className="py-2">
                      {r.scenario_id} (v{r.scenario_version} · s{r.seed})
                    </td>
                    <td className="py-2 font-sans">{ALLOCATOR_LABELS[r.allocator as AllocatorName] || r.allocator}</td>
                    <td className="py-2">{(r.trace_hash || "").slice(0, 10)}</td>
                    <td className="py-2 text-right">
                      {r.metrics?.emergency_continuity_pct !== undefined ? `${Number(r.metrics.emergency_continuity_pct).toFixed(1)}%` : "—"}
                    </td>
                    <td className="py-2 text-right">
                      {r.metrics?.urllc_p95_delay_ms !== undefined ? `${Number(r.metrics.urllc_p95_delay_ms).toFixed(2)} ms` : "—"}
                    </td>
                    <td className="py-2 text-right">
                      <ProvenanceBadge kind={r.data_origin?.includes("multi") ? "multi_seed" : "single_run"} customText={r.data_origin} />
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
