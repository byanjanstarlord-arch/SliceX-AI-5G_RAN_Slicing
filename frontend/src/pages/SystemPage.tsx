import React, { useEffect, useState } from "react";
import { Cpu, RefreshCw } from "lucide-react";
import { api } from "../lib/api";
import { ProvenanceBadge } from "../components/shared/ProvenanceBadge";

export const SystemPage: React.FC = () => {
  const [status, setStatus] = useState<any>(null);
  const [models, setModels] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setError(null);
    try {
      const [st, md] = await Promise.all([api.getStatus(), api.getCityModels()]);
      setStatus(st);
      setModels(md);
    } catch (err: any) {
      setError(err?.message || "Backend system status unavailable");
    }
  };

  useEffect(() => {
    load();
  }, []);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Model Registry &amp; System Status</h1>
          <p className="text-xs mt-1" style={{ color: "var(--text-secondary)" }}>
            Runtime health, promoted ML artifact checksums, schema versions, and active background jobs.
          </p>
        </div>

        <button type="button" onClick={load} className="btn-secondary px-3 py-2 text-xs inline-flex items-center gap-1.5">
          <RefreshCw size={14} strokeWidth={1.5} />
          Refresh Status
        </button>
      </div>

      {error && (
        <div className="surface-card p-3.5 text-xs" style={{ borderColor: "var(--fail)", color: "var(--fail)" }}>
          {error}
        </div>
      )}

      {status && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 text-xs">
          <div className="surface-card p-4">
            <div style={{ color: "var(--text-muted)" }}>Runtime Health</div>
            <div className="font-mono-num text-lg font-semibold mt-1" style={{ color: "var(--ok)" }}>
              {status.status?.toUpperCase()}
            </div>
            <div className="font-mono-num mt-1" style={{ color: "var(--text-secondary)" }}>
              Engine {status.engine_version} · Schema {status.schema_version}
            </div>
          </div>

          <div className="surface-card p-4">
            <div style={{ color: "var(--text-muted)" }}>Active WebSocket Clients</div>
            <div className="font-mono-num text-lg font-semibold mt-1">{status.lab?.ws_clients ?? 0}</div>
            <div className="mt-1" style={{ color: "var(--text-secondary)" }}>
              Mode: {status.mode}
            </div>
          </div>

          <div className="surface-card p-4">
            <div style={{ color: "var(--text-muted)" }}>Cell Lab Session</div>
            <div className="font-mono-num text-lg font-semibold mt-1">{status.lab?.session_id}</div>
            <div className="font-mono-num mt-1" style={{ color: "var(--text-secondary)" }}>
              {status.lab?.scenario_id} · t={status.lab?.tick}
            </div>
          </div>

          <div className="surface-card p-4">
            <div style={{ color: "var(--text-muted)" }}>SQLite WAL Persistence</div>
            <div className="font-mono-num text-lg font-semibold mt-1" style={{ color: "var(--ok)" }}>
              {status.database_path_configured ? "READY" : "DISABLED"}
            </div>
            <div className="mt-1" style={{ color: "var(--text-secondary)" }}>
              Zero host path leakage
            </div>
          </div>
        </div>
      )}

      {/* Model Registry Manifest */}
      <div className="surface-card p-4 space-y-3">
        <h2 className="text-sm font-medium flex items-center gap-2">
          <Cpu size={15} strokeWidth={1.5} style={{ color: "var(--accent)" }} />
          Model Artifacts &amp; Promotion Status
        </h2>
        {models?.models ? (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="hairline-b text-left" style={{ color: "var(--text-muted)" }}>
                  <th className="py-1.5">Artifact Key</th>
                  <th className="py-1.5">Version</th>
                  <th className="py-1.5">Status</th>
                  <th className="py-1.5">SHA-256 Prefix</th>
                  <th className="py-1.5 text-right">Trained (UTC)</th>
                </tr>
              </thead>
              <tbody className="font-mono-num">
                {Object.entries(models.models).map(([k, m]: [string, any]) => (
                  <tr key={k} className="hairline-b">
                    <td className="py-2 font-medium">{k}</td>
                    <td className="py-2">{m.version}</td>
                    <td className="py-2">
                      <ProvenanceBadge kind={m.promotion_status === "promoted" ? "ml" : "fallback"} customText={m.promotion_status} />
                    </td>
                    <td className="py-2">{(m.checksum_sha256 || "").slice(0, 16)}</td>
                    <td className="py-2 text-right">{(m.trained_at_utc || "").slice(0, 19)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="text-xs" style={{ color: "var(--text-muted)" }}>
            Model registry unavailable.
          </div>
        )}
      </div>

      {/* Active & Recent Jobs */}
      {status?.active_jobs && (
        <div className="surface-card p-4 space-y-3">
          <h2 className="text-sm font-medium">Background Job Queue</h2>
          {status.active_jobs.length === 0 ? (
            <div className="text-xs" style={{ color: "var(--text-muted)" }}>
              No background simulation or benchmark jobs submitted in this session.
            </div>
          ) : (
            <div className="space-y-1.5 text-xs font-mono-num">
              {status.active_jobs.map((j: any) => (
                <div key={j.job_id} className="surface-raised p-2.5 flex items-center justify-between">
                  <span>
                    {j.job_id} · {j.job_type}
                  </span>
                  <span style={{ color: j.status === "completed" ? "var(--ok)" : j.status === "failed" ? "var(--fail)" : "var(--accent)" }}>
                    {j.status.toUpperCase()}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
