import React, { useEffect, useMemo, useState } from "react";
import { Filter, GitBranch } from "lucide-react";
import { api } from "../lib/api";
import { CityComparison, DecisionRecord, Scenario } from "../types/slicex";
import { DecisionExplorerPanel } from "../components/judge/DecisionExplorerModal";
import { ProvenanceBadge } from "../components/shared/ProvenanceBadge";

export const DecisionsPage: React.FC = () => {
  const [scenarios, setScenarios] = useState<Scenario[]>([]);
  const [scenarioId, setScenarioId] = useState("cyclone_day");
  const [seed, setSeed] = useState(42);
  const [comparison, setComparison] = useState<CityComparison | null>(null);
  const [offlineMode, setOfflineMode] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [towerFilter, setTowerFilter] = useState<string>("ALL");
  const [eventFilter, setEventFilter] = useState<string>("ALL");
  const [safetyOnly, setSafetyOnly] = useState(false);
  const [searchText, setSearchText] = useState("");
  const [selected, setSelected] = useState<DecisionRecord | null>(null);

  const loadReplay = async (targetSc: string, targetSeed: number) => {
    setLoading(true);
    setError(null);
    try {
      const cmp = await api.compareCity({ scenario_id: targetSc, seed: targetSeed, allocators: ["slicex_ai"] });
      setComparison(cmp);
      setOfflineMode(false);
      const firstRec = cmp.runs.slicex_ai?.decision_records?.[0] ?? null;
      setSelected(firstRec);
    } catch (err: any) {
      try {
        const demo = await api.loadOfflineJudgeDemo();
        setComparison(demo.comparison);
        setOfflineMode(true);
        setSelected(demo.comparison.runs.slicex_ai?.decision_records?.[0] ?? null);
      } catch {
        setError(err?.message || "Failed to load decision audit records");
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    api
      .getCityScenarios()
      .then((res) => setScenarios([...(res.builtin || []), ...(res.saved || [])]))
      .catch(() => {});
    loadReplay("cyclone_day", 42);
  }, []);

  const records = useMemo(() => {
    return comparison?.runs?.slicex_ai?.decision_records || [];
  }, [comparison]);

  const towers = useMemo(() => Array.from(new Set(records.map((r) => r.tower_id))).sort(), [records]);
  const eventLabels = useMemo(() => Array.from(new Set(records.map((r) => r.event_detected.label))).sort(), [records]);

  const filtered = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return records.filter((r) => {
      if (towerFilter !== "ALL" && r.tower_id !== towerFilter) return false;
      if (eventFilter !== "ALL" && r.event_detected.label !== eventFilter) return false;
      if (safetyOnly && !r.safety_action?.triggered) return false;
      if (q) {
        const hay = `${r.decision_id} ${r.tower_id} ${r.zone_id} ${r.event_detected.label} ${r.explanation}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [records, towerFilter, eventFilter, safetyOnly, searchText]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <h1 className="text-2xl font-semibold tracking-tight">AI Decision Explorer</h1>
            <ProvenanceBadge kind={offlineMode ? "offline_copy" : "single_run"} />
          </div>
          <p className="text-xs mt-1" style={{ color: "var(--text-secondary)" }}>
            Inspect every causal decision record: Random Forest event classification, XGBoost quantile tail forecasts, HiGHS LP objective/slack, deterministic safety overrides, and outcome metrics.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <select
            value={scenarioId}
            disabled={offlineMode || loading}
            onChange={(e) => {
              setScenarioId(e.target.value);
              loadReplay(e.target.value, seed);
            }}
            className="px-2.5 py-1.5 rounded-lg surface-raised border"
            style={{ borderColor: "var(--border-strong)", color: "var(--text-primary)" }}
          >
            {(scenarios.length > 0 ? scenarios : [{ scenario_id: "cyclone_day", name: "Cyclone Day" }]).map((s) => (
              <option key={s.scenario_id} value={s.scenario_id}>
                {s.name}
              </option>
            ))}
          </select>
          <input
            type="number"
            value={seed}
            disabled={offlineMode || loading}
            onChange={(e) => setSeed(Number(e.target.value) || 0)}
            className="w-20 px-2.5 py-1.5 rounded-lg surface-raised border font-mono-num"
            style={{ borderColor: "var(--border-strong)", color: "var(--text-primary)" }}
          />
          <button
            type="button"
            disabled={offlineMode || loading}
            onClick={() => loadReplay(scenarioId, seed)}
            className="btn-secondary px-3 py-1.5"
          >
            Load Decisions
          </button>
        </div>
      </div>

      {error && (
        <div className="surface-card p-3 text-xs" style={{ borderColor: "var(--fail)", color: "var(--fail)" }}>
          {error}
        </div>
      )}

      {/* Filter Bar */}
      <div className="surface-card p-3.5 flex flex-wrap items-center gap-3 text-xs">
        <div className="flex items-center gap-1.5" style={{ color: "var(--text-muted)" }}>
          <Filter size={14} strokeWidth={1.5} />
          Filters:
        </div>

        <select
          value={towerFilter}
          onChange={(e) => setTowerFilter(e.target.value)}
          className="px-2.5 py-1.5 rounded surface-raised border font-mono-num"
          style={{ borderColor: "var(--border-hairline)", color: "var(--text-primary)" }}
        >
          <option value="ALL">All Towers ({towers.length})</option>
          {towers.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>

        <select
          value={eventFilter}
          onChange={(e) => setEventFilter(e.target.value)}
          className="px-2.5 py-1.5 rounded surface-raised border"
          style={{ borderColor: "var(--border-hairline)", color: "var(--text-primary)" }}
        >
          <option value="ALL">All Detected Events</option>
          {eventLabels.map((lbl) => (
            <option key={lbl} value={lbl}>
              {lbl}
            </option>
          ))}
        </select>

        <input
          type="text"
          value={searchText}
          onChange={(e) => setSearchText(e.target.value)}
          placeholder="Search id, zone, reason..."
          className="px-2.5 py-1.5 rounded surface-raised border min-w-[200px]"
          style={{ borderColor: "var(--border-hairline)", color: "var(--text-primary)" }}
        />

        <label className="inline-flex items-center gap-1.5 cursor-pointer">
          <input type="checkbox" checked={safetyOnly} onChange={(e) => setSafetyOnly(e.target.checked)} />
          Safety Override Triggered Only
        </label>

        <span className="ml-auto font-mono-num" style={{ color: "var(--text-muted)" }}>
          Showing {filtered.length} / {records.length}
        </span>
      </div>

      {loading ? (
        <div className="surface-card p-6 text-xs text-center" style={{ color: "var(--text-muted)" }}>
          Generating trace &amp; collecting decision audit trail...
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
          <div className="xl:col-span-5 surface-card p-3 space-y-1.5 max-h-[620px] overflow-y-auto">
            {filtered.length === 0 ? (
              <div className="p-4 text-xs text-center" style={{ color: "var(--text-muted)" }}>
                No decision records match the active filter criteria.
              </div>
            ) : (
              filtered.slice(0, 120).map((r) => {
                const active = selected?.decision_id === r.decision_id;
                return (
                  <button
                    key={r.decision_id}
                    type="button"
                    onClick={() => setSelected(r)}
                    className="w-full text-left p-2.5 rounded-lg text-xs cursor-pointer transition-colors"
                    style={{
                      backgroundColor: active ? "var(--bg-raised)" : "transparent",
                      border: active ? "1px solid var(--border-strong)" : "1px solid var(--border-hairline)",
                    }}
                  >
                    <div className="flex items-center justify-between gap-2 font-mono-num">
                      <span className="font-medium flex items-center gap-1.5">
                        <GitBranch size={13} strokeWidth={1.5} style={{ color: "var(--accent)" }} />
                        T+{r.tick}m · {r.tower_id}
                      </span>
                      <span style={{ color: r.outcome.sla_ok ? "var(--ok)" : "var(--fail)" }}>
                        {r.outcome.urllc_p95_delay_ms.toFixed(1)} ms
                      </span>
                    </div>
                    <div className="flex items-center justify-between mt-1 text-[11px]" style={{ color: "var(--text-muted)" }}>
                      <span>
                        {r.event_detected.label} ({(r.event_detected.confidence * 100).toFixed(0)}%)
                      </span>
                      <span style={{ color: r.safety_action.triggered ? "var(--warn)" : "var(--text-muted)" }}>
                        {r.safety_action.triggered ? "Safety Override" : "LP Bounds OK"}
                      </span>
                    </div>
                  </button>
                );
              })
            )}
          </div>

          <div className="xl:col-span-7">
            <DecisionExplorerPanel record={selected} />
          </div>
        </div>
      )}
    </div>
  );
};
