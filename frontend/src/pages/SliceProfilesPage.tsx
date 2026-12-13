import React, { useEffect, useState } from "react";
import { RotateCcw, Save } from "lucide-react";
import { api } from "../lib/api";
import { SliceId, SliceProfile } from "../types/slicex";
import { SliceBadge } from "../components/shared/SliceBadge";
import { ProvenanceBadge } from "../components/shared/ProvenanceBadge";

export const SliceProfilesPage: React.FC = () => {
  const [profiles, setProfiles] = useState<Record<SliceId, SliceProfile> | null>(null);
  const [towerCap, setTowerCap] = useState(100);
  const [note, setNote] = useState("");
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setError(null);
    try {
      const res = await api.getSlices();
      setProfiles(res.profiles);
      setNote(res.note || "");
    } catch (err: any) {
      setError(err?.message || "Unable to fetch slice profiles");
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleSave = async () => {
    if (!profiles) return;
    setError(null);
    setStatusMsg(null);
    try {
      const res = await api.updateSlices(profiles, towerCap);
      setProfiles(res.profiles);
      setStatusMsg("Slice SLA contract validated and applied to engine.");
    } catch (err: any) {
      setError(err?.message || "Slice validation failed");
    }
  };

  const handleReset = async () => {
    setError(null);
    setStatusMsg(null);
    const res = await api.resetSlices();
    setProfiles(res.profiles);
    setStatusMsg("Restored default 3GPP slice SLA parameters.");
  };

  if (!profiles) {
    return (
      <div className="surface-card p-6 text-sm" style={{ color: error ? "var(--fail)" : "var(--text-secondary)" }}>
        {error || "Loading slice profiles..."}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <h1 className="text-2xl font-semibold tracking-tight">Slice Profiles &amp; Admission Control</h1>
            <ProvenanceBadge kind="configured" customText="PROJECT PARAMETERS (TRL 4)" />
          </div>
          <p className="text-xs mt-1 max-w-3xl" style={{ color: "var(--text-secondary)" }}>
            {note || "Project-selected simulation parameters. Project priority (1/2/3), 3GPP SST (2/1/3), 5QI (82/6/9), and ARP are modeled as distinct fields and validated for capacity feasibility."}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button type="button" onClick={handleReset} className="btn-secondary px-3 py-2 text-xs inline-flex items-center gap-1.5">
            <RotateCcw size={14} strokeWidth={1.5} />
            Reset Defaults
          </button>
          <button type="button" onClick={handleSave} className="btn-accent px-3.5 py-2 text-xs inline-flex items-center gap-1.5">
            <Save size={14} strokeWidth={1.5} />
            Validate &amp; Save
          </button>
        </div>
      </div>

      {error && (
        <div className="surface-card p-3.5 text-xs" style={{ borderColor: "var(--fail)", color: "var(--fail)" }}>
          {error}
        </div>
      )}
      {statusMsg && (
        <div className="surface-card p-3.5 text-xs" style={{ borderColor: "var(--ok)", color: "var(--ok)" }}>
          {statusMsg}
        </div>
      )}

      <div className="surface-card p-3.5 flex items-center gap-4 text-xs">
        <span style={{ color: "var(--text-muted)" }}>Admission Check Tower Capacity (Mbps):</span>
        <input
          type="number"
          value={towerCap}
          onChange={(e) => setTowerCap(Number(e.target.value) || 100)}
          className="w-24 px-2.5 py-1 rounded surface-raised border font-mono-num"
          style={{ borderColor: "var(--border-strong)", color: "var(--text-primary)" }}
        />
        <span className="font-mono-num" style={{ color: "var(--text-secondary)" }}>
          Sum of minimums:{" "}
          {(profiles.URLLC.guaranteed_min_mbps + profiles.eMBB.guaranteed_min_mbps + profiles.mMTC.guaranteed_min_mbps).toFixed(1)} Mbps ·
          Static sum:{" "}
          {((profiles.URLLC.static_share + profiles.eMBB.static_share + profiles.mMTC.static_share) * 100).toFixed(1)}%
        </span>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {(["URLLC", "eMBB", "mMTC"] as SliceId[]).map((sid) => {
          const p = profiles[sid];
          const updateField = (key: keyof SliceProfile, val: number) => {
            setProfiles({ ...profiles, [sid]: { ...p, [key]: val } });
          };
          return (
            <div key={sid} className="surface-card p-4 space-y-3">
              <div className="flex items-center justify-between pb-2 hairline-b">
                <SliceBadge sliceId={sid} />
                <span className="font-mono-num text-xs" style={{ color: "var(--text-muted)" }}>
                  Priority #{p.project_priority}
                </span>
              </div>

              {/* Explicit non-conflated 3GPP identifiers */}
              <div className="grid grid-cols-3 gap-2 text-xs font-mono-num">
                <div className="surface-raised p-2">
                  <div className="text-[10px]" style={{ color: "var(--text-muted)" }}>SST</div>
                  <div>{p.sst}</div>
                </div>
                <div className="surface-raised p-2">
                  <div className="text-[10px]" style={{ color: "var(--text-muted)" }}>5QI</div>
                  <div>{p.five_qi}</div>
                </div>
                <div className="surface-raised p-2">
                  <div className="text-[10px]" style={{ color: "var(--text-muted)" }}>ARP</div>
                  <div>{p.arp_priority}</div>
                </div>
              </div>

              <div className="space-y-2 text-xs">
                {(
                  [
                    ["guaranteed_min_mbps", "Guaranteed Min (Mbps)"],
                    ["max_allocation_mbps", "Max Allocation (Mbps)"],
                    ["static_share", "Static Share (0..1)"],
                    ["target_delay_ms", "Target Delay (ms)"],
                    ["max_tolerable_delay_ms", "Max Tolerable Delay (ms)"],
                    ["buffer_limit_mbit", "Buffer Limit (Mbit)"],
                  ] as const
                ).map(([field, label]) => (
                  <label key={field} className="flex items-center justify-between gap-2">
                    <span style={{ color: "var(--text-secondary)" }}>{label}</span>
                    <input
                      type="number"
                      step={field === "static_share" ? 0.05 : 1}
                      value={p[field] as number}
                      onChange={(e) => updateField(field, Number(e.target.value))}
                      className="w-24 px-2 py-1 text-right rounded surface-raised border font-mono-num"
                      style={{ borderColor: "var(--border-hairline)", color: "var(--text-primary)" }}
                    />
                  </label>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
