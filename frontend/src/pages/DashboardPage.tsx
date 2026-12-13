import React, { useEffect, useState } from "react";
import { Activity, ArrowRight, CheckCircle2, Cpu, FlaskConical, MapPin, Radio, ShieldAlert } from "lucide-react";
import { api } from "../lib/api";
import { ProvenanceBadge } from "../components/shared/ProvenanceBadge";
import { SliceBadge } from "../components/shared/SliceBadge";
import { NavRoute } from "../components/layout/AppShell";
import { ALLOCATOR_LABELS } from "../lib/sliceTokens";

interface DashboardPageProps {
  onNavigate: (route: NavRoute, scenarioId?: string) => void;
  apiOnline: boolean;
}

export const DashboardPage: React.FC<DashboardPageProps> = ({ onNavigate, apiOnline }) => {
  const [status, setStatus] = useState<any>(null);
  const [models, setModels] = useState<any>(null);
  const [scenarios, setScenarios] = useState<any[]>([]);
  const [bench, setBench] = useState<any>(null);
  const [cityBench, setCityBench] = useState<any>(null);
  const [slices, setSlices] = useState<Record<string, any> | null>(null);
  const [history, setHistory] = useState<{ runs: any[]; benchmarks: any[] } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const [st, md, sc, bn, ctb, sl, hist] = await Promise.all([
          api.getStatus(),
          api.getCityModels(),
          api.getCityScenarios(),
          api.getLatestBenchmarks(),
          api.getCityBenchmark(),
          api.getSlices(),
          api.getHistory(),
        ]);
        if (cancelled) return;
        setStatus(st);
        setModels(md);
        setScenarios(sc.builtin || []);
        setBench(bn);
        setCityBench(ctb);
        setSlices(sl.profiles || null);
        setHistory(hist);
      } catch (err: any) {
        try {
          const demo = await api.loadOfflineJudgeDemo();
          if (cancelled) return;
          setModels(demo.models);
          setBench(demo.benchmarks?.cell_benchmark || null);
          setCityBench(demo.benchmarks?.city_benchmark || null);
          setScenarios([demo.comparison.scenario]);
        } catch {
          if (!cancelled) setError(err?.message || "Failed to load dashboard overview");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, []);

  const loopSteps = [
    {
      step: "01",
      title: "Detect",
      detail: "Random Forest classifies zone state over 13 prior-tick relative features (300 trees, balanced).",
    },
    {
      step: "02",
      title: "Forecast",
      detail: "XGBoost predicts P50, P90, P95, and P99 slice demand quantiles using 33 prior-tick features.",
    },
    {
      step: "03",
      title: "Optimise",
      detail: "HiGHS Linear Program minimizes worst URLLC deficit while trading surplus fairness against churn.",
    },
    {
      step: "04",
      title: "Protect",
      detail: "Deterministic M/M/1 safety floor + donor chain (eMBB then mMTC) guarantees emergency continuity.",
    },
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <h1 className="text-2xl font-semibold tracking-tight">Operations Dashboard</h1>
            <ProvenanceBadge kind={apiOnline ? "live" : "offline_copy"} />
          </div>
          <p className="text-sm mt-1 max-w-3xl" style={{ color: "var(--text-secondary)" }}>
            Reproducible 5G RAN slicing &amp; emergency connectivity platform comparing Static, Reactive Dynamic, and SliceX AI across the Bhubaneswar City Digital Twin and Cell-Level Network Lab.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button type="button" onClick={() => onNavigate("judge")} className="btn-accent px-3.5 py-2 text-xs inline-flex items-center gap-2">
            <MapPin size={15} strokeWidth={1.5} />
            Open Bhubaneswar Judge Mode
          </button>
          <button type="button" onClick={() => onNavigate("lab")} className="btn-secondary px-3.5 py-2 text-xs inline-flex items-center gap-2">
            <Radio size={15} strokeWidth={1.5} />
            Open Live Cell Lab
          </button>
        </div>
      </div>

      {error && (
        <div className="surface-card p-4 text-sm" style={{ borderColor: "var(--fail)", color: "var(--fail)" }}>
          {error}
        </div>
      )}

      {/* Closed-loop pipeline strip */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3.5">
        {loopSteps.map((s) => (
          <div key={s.step} className="surface-card p-4 flex flex-col gap-1.5">
            <div className="flex items-center justify-between">
              <span className="font-mono-num text-xs" style={{ color: "var(--accent)" }}>
                Stage {s.step}
              </span>
              <span className="text-xs font-medium" style={{ color: "var(--text-muted)" }}>
                t-1 → t causal
              </span>
            </div>
            <div className="text-base font-medium">{s.title}</div>
            <p className="text-xs leading-relaxed" style={{ color: "var(--text-secondary)" }}>
              {s.detail}
            </p>
          </div>
        ))}
      </div>

      {/* Live system summary + Model status */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="surface-card p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-medium flex items-center gap-2">
              <Activity size={16} strokeWidth={1.5} style={{ color: "var(--accent)" }} />
              Live Engine State
            </h2>
            <ProvenanceBadge kind={status ? "live" : "offline_copy"} />
          </div>
          {loading ? (
            <div className="text-xs" style={{ color: "var(--text-muted)" }}>
              Querying engine status...
            </div>
          ) : status ? (
            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <div className="surface-raised p-2.5">
                <div style={{ color: "var(--text-muted)" }}>Lab Scenario</div>
                <div className="font-mono-num text-sm font-medium mt-0.5">{status.lab?.scenario_id}</div>
              </div>
              <div className="surface-raised p-2.5">
                <div style={{ color: "var(--text-muted)" }}>Topology / Tick</div>
                <div className="font-mono-num text-sm font-medium mt-0.5">
                  {status.lab?.num_gnbs} gNBs · t={status.lab?.tick}
                </div>
              </div>
              <div className="surface-raised p-2.5">
                <div style={{ color: "var(--text-muted)" }}>Inspector Mode</div>
                <div className="font-mono-num text-xs font-medium mt-0.5">
                  {ALLOCATOR_LABELS[status.lab?.selected_allocator as keyof typeof ALLOCATOR_LABELS] || status.lab?.selected_allocator}
                </div>
              </div>
              <div className="surface-raised p-2.5">
                <div style={{ color: "var(--text-muted)" }}>Playback</div>
                <div className="font-mono-num text-sm font-medium mt-0.5">
                  {status.lab?.running ? "Running" : "Paused"} ({status.lab?.playback_interval_s}s)
                </div>
              </div>
            </div>
          ) : (
            <div className="text-xs" style={{ color: "var(--text-muted)" }}>
              Backend API unavailable; running from exported Cyclone Day offline artifacts.
            </div>
          )}
        </div>

        <div className="surface-card p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-medium flex items-center gap-2">
              <Cpu size={16} strokeWidth={1.5} style={{ color: "var(--accent)" }} />
              Trained ML Models &amp; Promotion
            </h2>
            <button type="button" onClick={() => onNavigate("system")} className="text-xs underline cursor-pointer" style={{ color: "var(--text-secondary)" }}>
              Inspect
            </button>
          </div>
          {models?.models ? (
            <div className="space-y-2.5 text-xs">
              {Object.entries(models.models).map(([name, m]: [string, any]) => {
                const ok = m.promotion_status === "promoted";
                return (
                  <div key={name} className="surface-raised p-2.5 flex items-center justify-between gap-2">
                    <div>
                      <div className="font-medium">{name}</div>
                      <div className="font-mono-num text-[11px]" style={{ color: "var(--text-muted)" }}>
                        {m.version} · {(m.trained_at_utc || "").slice(0, 10)}
                      </div>
                    </div>
                    <ProvenanceBadge kind={ok ? "ml" : "fallback"} customText={m.promotion_status} />
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="text-xs" style={{ color: "var(--text-muted)" }}>
              No model manifest found; rule-based fallbacks remain active.
            </div>
          )}
        </div>

        <div className="surface-card p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-medium flex items-center gap-2">
              <ShieldAlert size={16} strokeWidth={1.5} style={{ color: "var(--urllc)" }} />
              3GPP Slice Contract Summary
            </h2>
            <button type="button" onClick={() => onNavigate("slices")} className="text-xs underline cursor-pointer" style={{ color: "var(--text-secondary)" }}>
              Edit profiles
            </button>
          </div>
          <div className="space-y-2">
            {(["URLLC", "eMBB", "mMTC"] as const).map((sid) => {
              const p = slices?.[sid];
              return (
                <div key={sid} className="surface-raised p-2.5 flex items-center justify-between gap-2">
                  <SliceBadge sliceId={sid} showMeta />
                  <span className="font-mono-num text-xs whitespace-nowrap">
                    {p
                      ? `${sid === "URLLC" ? `≤ ${p.max_tolerable_delay_ms}ms` : `${p.target_delay_ms}ms`} · ${p.guaranteed_min_mbps}–${p.max_allocation_mbps}%`
                      : "Loading..."}
                  </span>
                </div>
              );
            })}
            {history && (
              <div className="pt-1 text-[11px] font-mono-num flex justify-between" style={{ color: "var(--text-muted)" }}>
                <span>Persisted ledger runs</span>
                <span>{history.runs.length} runs · {history.benchmarks.length} benchmarks</span>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Benchmark status + Reference comparison separation */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="surface-card p-4 space-y-3">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <h2 className="text-sm font-medium flex items-center gap-2">
              <FlaskConical size={16} strokeWidth={1.5} style={{ color: "var(--accent)" }} />
              Measured Multi-Seed Benchmark (This Build)
            </h2>
            <ProvenanceBadge kind={bench?.aggregate ? "multi_seed" : "configured"} customText={bench?.aggregate ? `MEASURED (${bench.num_seeds} SEEDS)` : "NOT YET RUN"} />
          </div>
          {bench?.aggregate ? (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="hairline-b text-left" style={{ color: "var(--text-muted)" }}>
                    <th className="py-1.5">Allocator</th>
                    <th className="py-1.5 text-right">Continuity</th>
                    <th className="py-1.5 text-right">URLLC P99</th>
                    <th className="py-1.5 text-right">Outage</th>
                    <th className="py-1.5 text-right">eMBB Tput</th>
                  </tr>
                </thead>
                <tbody className="font-mono-num">
                  {(["static", "dynamic", "slicex_ai"] as const).map((alg) => {
                    const a = bench.aggregate[alg];
                    return (
                      <tr key={alg} className="hairline-b">
                        <td className="py-2 font-medium">{ALLOCATOR_LABELS[alg]}</td>
                        <td className="py-2 text-right">{a.emergency_continuity_pct.mean.toFixed(2)}%</td>
                        <td className="py-2 text-right">{a.urllc_p99_delay_ms.mean.toFixed(2)} ms</td>
                        <td className="py-2 text-right">{a.longest_outage_s.mean.toFixed(2)} s</td>
                        <td className="py-2 text-right">{a.embb_throughput_mbps.mean.toFixed(1)} Mbps</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="surface-raised p-4 text-xs space-y-2" style={{ color: "var(--text-secondary)" }}>
              <p>No local multi-seed cell benchmark artifact has been recorded yet on this instance.</p>
              <button type="button" onClick={() => onNavigate("evaluation")} className="btn-primary px-3 py-1.5 text-xs">
                Go to Benchmark Centre
              </button>
            </div>
          )}
        </div>

        <div className="surface-card p-4 space-y-3">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <h2 className="text-sm font-medium">Measured City Twin Cyclone Day Benchmark (This Build)</h2>
            <ProvenanceBadge
              kind={cityBench?.scenarios?.cyclone_day ? "multi_seed" : "configured"}
              customText={cityBench?.scenarios?.cyclone_day ? `MEASURED (${cityBench.num_seeds} SEEDS)` : "NOT YET RUN"}
            />
          </div>
          {cityBench?.scenarios?.cyclone_day?.variants ? (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="hairline-b text-left" style={{ color: "var(--text-muted)" }}>
                    <th className="py-1.5">Allocator / Variant</th>
                    <th className="py-1.5 text-right">Continuity</th>
                    <th className="py-1.5 text-right">URLLC P95</th>
                    <th className="py-1.5 text-right">eMBB Served</th>
                    <th className="py-1.5 text-right">mMTC Deliv.</th>
                  </tr>
                </thead>
                <tbody className="font-mono-num">
                  {[
                    ["static", "Static (25/60/15)"],
                    ["dynamic", "Dynamic (Reactive)"],
                    ["slicex_ai", "SliceX AI (Full ML + LP + Safety)"],
                    ["slicex_no_steering", "Ablation: No eMBB Steering"],
                    ["slicex_rule_forecast", "Ablation: Rule Forecast"],
                  ]
                    .filter(([k]) => Boolean(cityBench.scenarios.cyclone_day.variants[k]))
                    .map(([k, label]) => {
                      const v = cityBench.scenarios.cyclone_day.variants[k];
                      return (
                        <tr key={k} className="hairline-b">
                          <td className="py-2 font-sans font-medium">{label}</td>
                          <td className="py-2 text-right">{v.emergency_continuity_pct.mean.toFixed(1)}%</td>
                          <td className="py-2 text-right">{v.urllc_p95_delay_ms.mean.toFixed(2)} ms</td>
                          <td className="py-2 text-right">{v.embb_demand_served_pct.mean.toFixed(1)}%</td>
                          <td className="py-2 text-right">{v.mmtc_delivered_pct.mean.toFixed(1)}%</td>
                        </tr>
                      );
                    })}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="surface-raised p-4 text-xs space-y-2" style={{ color: "var(--text-secondary)" }}>
              <p>No live multi-seed City Twin benchmark artifact recorded yet on this instance.</p>
              <button type="button" onClick={() => onNavigate("evaluation")} className="btn-primary px-3 py-1.5 text-xs">
                Execute City Benchmark
              </button>
            </div>
          )}
        </div>
      </div>

      {/* City scenario launcher */}
      <div className="surface-card p-4 space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-sm font-medium">Bhubaneswar Digital Twin Scenarios</h2>
            <p className="text-xs" style={{ color: "var(--text-muted)" }}>
              Launch any built-in city trace directly into synchronized Judge Mode replay.
            </p>
          </div>
          <button type="button" onClick={() => onNavigate("configure")} className="btn-secondary px-3 py-1.5 text-xs">
            Create custom scenario
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
          {scenarios.map((sc) => (
            <div key={sc.scenario_id} className="surface-raised p-3.5 flex flex-col justify-between gap-3">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-medium">{sc.name}</span>
                  <span className="font-mono-num text-[11px]" style={{ color: "var(--text-muted)" }}>
                    {sc.duration_ticks} ticks
                  </span>
                </div>
                <p className="text-xs mt-1 leading-relaxed" style={{ color: "var(--text-secondary)" }}>
                  {sc.description}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate("judge", sc.scenario_id)}
                className="btn-secondary w-full py-1.5 px-3 text-xs inline-flex items-center justify-center gap-1.5"
              >
                <CheckCircle2 size={14} strokeWidth={1.5} />
                Replay {sc.name}
                <ArrowRight size={13} strokeWidth={1.5} />
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
