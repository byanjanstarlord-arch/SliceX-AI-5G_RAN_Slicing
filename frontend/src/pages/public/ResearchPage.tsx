import React from "react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { ArrowRight, ArrowUpRight } from "lucide-react";
import { PublicEvidenceState } from "../../lib/publicData";
import { ResearchEvidenceSection } from "../../components/public/ResearchEvidenceSection";
import { ProvenanceBadge } from "../../components/shared/ProvenanceBadge";

interface ResearchPageProps {
  evidence: PublicEvidenceState;
  onNavigatePath: (path: string) => void;
}

export const ResearchPage: React.FC<ResearchPageProps> = ({ evidence, onNavigatePath }) => {
  const handleLink = (e: React.MouseEvent<HTMLAnchorElement>, path: string) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    onNavigatePath(path);
  };

  const cellPerTest: any[] = evidence.cellBenchmark?.per_test || [];
  const ablations: any[] = evidence.cellBenchmark?.ablations_x2_x5_x6 || [];
  const cityScenarios = evidence.cityBenchmark?.scenarios
    ? Object.entries(evidence.cityBenchmark.scenarios)
    : [];
  const ambSweep: any[] = evidence.cityStress?.ambulance_sweep || [];
  const dmgSweep: any[] = evidence.cityStress?.sum_hospital_damage_sweep || [];

  return (
    <div className="max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-8 py-14 sm:py-20 space-y-20">
      {/* Header */}
      <header className="max-w-3xl space-y-5">
        <div className="font-mono-num text-xs" style={{ color: "var(--text-muted)" }}>
          04 — Research &amp; benchmarks
        </div>
        <h1 className="font-display text-4xl sm:text-5xl font-medium leading-[1.06] tracking-[-0.03em]">
          Paired-Seed Benchmarks, Failure Sweeps &amp; Honest Trade-Offs.
        </h1>
        <p className="text-base sm:text-lg leading-relaxed" style={{ color: "var(--text-secondary)" }}>
          Every comparison pairs Static, Dynamic Reactive, and SliceX AI against identical seed
          arrivals, warmups, and queue conservation physics—and reports both gains and deliberate
          broadband donor costs.
        </p>
      </header>

      {/* Main Switchable Benchmark Evidence */}
      <ResearchEvidenceSection evidence={evidence} onNavigatePath={onNavigatePath} />

      {/* Fairness & Physics Self-Audit (Open 3-Col Hairline Rail) */}
      <section className="grid grid-cols-1 lg:grid-cols-3 hairline-t hairline-b divide-y lg:divide-y-0 lg:divide-x divide-[var(--border-hairline)]">
        <article className="py-7 lg:pr-8 space-y-2.5">
          <div className="font-mono-num text-xs" style={{ color: "var(--accent)" }}>
            Paired fairness enforcement
          </div>
          <h2 className="font-display text-xl font-medium">Identical arrivals &amp; warmups</h2>
          <p className="text-sm leading-relaxed" style={{ color: "var(--text-secondary)" }}>
            Automated tests verify shared arrival traces per seed, identical 4-tick warmups in the
            City Twin, and strict SimPy Mbit flow conservation across every evaluated cell tick.
          </p>
        </article>

        <article className="py-7 lg:px-8 space-y-2.5">
          <div className="font-mono-num text-xs" style={{ color: "var(--ok)" }}>
            Measured queue accounting
          </div>
          <h2 className="font-display text-xl font-medium">
            {evidence.cellBenchmark?.aggregate?.slicex_ai?.emergency_continuity_pct
              ? `Live X1–X10 continuity: ${evidence.cellBenchmark.aggregate.slicex_ai.emergency_continuity_pct.mean.toFixed(2)}%`
              : "Strict queue aging & flow conservation"}
          </h2>
          <p className="text-sm leading-relaxed" style={{ color: "var(--text-secondary)" }}>
            Cell queues enforce strict bit conservation (`start_backlog + arrivals == sent + dropped + end_backlog`) and deadline packet aging under matched traffic traces rather than optimistic throughput approximations.
          </p>
        </article>

        <article className="py-7 lg:pl-8 space-y-2.5">
          <div className="font-mono-num text-xs" style={{ color: "var(--embb)" }}>
            Explicit trade-off disclosure
          </div>
          <h2 className="font-display text-xl font-medium">eMBB yields bandwidth during crises</h2>
          <p className="text-sm leading-relaxed" style={{ color: "var(--text-secondary)" }}>
            {evidence.cellBenchmark?.aggregate?.slicex_ai?.embb_throughput_mbps
              ? `Protecting URLLC (w = 100) dynamically borrows donor eMBB headroom during bursts (${evidence.cellBenchmark.aggregate.slicex_ai.embb_throughput_mbps.mean.toFixed(1)} Mbps mean eMBB vs ${evidence.cellBenchmark.aggregate.dynamic.embb_throughput_mbps.mean.toFixed(1)} Mbps Dynamic across measured seeds).`
              : "Protecting URLLC (w = 100) borrows donor eMBB headroom strictly in priority order when demand temporarily exceeds tower limits."}
          </p>
        </article>
      </section>

      {/* City Twin 6-Scenario Table */}
      {cityScenarios.length > 0 && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-2xl sm:text-3xl font-medium">
                Reproduced City Twin 6-scenario suite ({evidence.cityBenchmark.num_seeds} paired seeds)
              </h2>
              <p className="text-xs mt-1 font-mono-num" style={{ color: "var(--text-muted)" }}>
                Artifact {evidence.cityBenchmark.benchmark_id}
              </p>
            </div>
            <ProvenanceBadge kind="multi_seed" customText={`MEASURED · ${evidence.cityBenchmark.num_seeds} SEEDS`} />
          </div>

          <div className="overflow-x-auto hairline-t hairline-b">
            <table className="w-full text-left text-xs font-mono-num border-collapse">
              <thead>
                <tr className="hairline-b" style={{ color: "var(--text-muted)" }}>
                  <th className="py-3 pr-4 font-sans font-medium">Scenario</th>
                  <th className="py-3 px-4 text-right font-medium">Static</th>
                  <th className="py-3 px-4 text-right font-medium">Dynamic</th>
                  <th className="py-3 px-4 text-right font-medium">SliceX AI</th>
                  <th className="py-3 px-4 text-right font-medium">No steering</th>
                  <th className="py-3 pl-4 text-right font-medium">Rule forecast</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-hairline)]">
                {cityScenarios.map(([sid, row]: [string, any]) => (
                  <tr key={sid}>
                    <td className="py-3.5 pr-4 font-sans font-medium">{row.scenario_name}</td>
                    <td className="py-3.5 px-4 text-right">
                      {row.variants.static.emergency_continuity_pct.mean.toFixed(2)}%
                    </td>
                    <td className="py-3.5 px-4 text-right">
                      {row.variants.dynamic.emergency_continuity_pct.mean.toFixed(2)}%
                    </td>
                    <td className="py-3.5 px-4 text-right font-medium" style={{ color: "var(--ok)" }}>
                      {row.variants.slicex_ai.emergency_continuity_pct.mean.toFixed(2)}%
                    </td>
                    <td className="py-3.5 px-4 text-right">
                      {row.variants.slicex_no_steering.emergency_continuity_pct.mean.toFixed(2)}%
                    </td>
                    <td className="py-3.5 pl-4 text-right">
                      {row.variants.slicex_rule_forecast.emergency_continuity_pct.mean.toFixed(2)}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Cell Lab X1-X10 Per-Test Breakdown & Ablations */}
      {cellPerTest.length > 0 && (
        <section className="grid grid-cols-1 xl:grid-cols-12 gap-10 items-start">
          <div className="xl:col-span-8 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-2xl sm:text-3xl font-medium">
                Cell-level X1–X10 results ({evidence.cellBenchmark.num_seeds} paired seeds)
              </h2>
              <ProvenanceBadge kind="multi_seed" customText={`${evidence.cellBenchmark.num_gnbs} gNBs`} />
            </div>

            <div className="overflow-x-auto hairline-t hairline-b">
              <table className="w-full text-left text-xs font-mono-num border-collapse">
                <thead>
                  <tr className="hairline-b" style={{ color: "var(--text-muted)" }}>
                    <th className="py-3 pr-3 font-sans font-medium">Test</th>
                    <th className="py-3 px-3 text-right font-medium">Static</th>
                    <th className="py-3 px-3 text-right font-medium">Dynamic</th>
                    <th className="py-3 px-3 text-right font-medium">SliceX AI</th>
                    <th className="py-3 px-3 text-right font-medium">AI P95 delay</th>
                    <th className="py-3 pl-3 text-right font-medium">Dyn P95 delay</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-hairline)]">
                  {cellPerTest.map((t: any) => (
                    <tr key={t.test_id}>
                      <td className="py-3 pr-3 font-sans font-medium">
                        {t.test_id} · {t.name}
                      </td>
                      <td className="py-3 px-3 text-right">
                        {t.summary.static.emergency_continuity_pct.mean.toFixed(2)}%
                      </td>
                      <td className="py-3 px-3 text-right">
                        {t.summary.dynamic.emergency_continuity_pct.mean.toFixed(2)}%
                      </td>
                      <td className="py-3 px-3 text-right font-medium" style={{ color: "var(--ok)" }}>
                        {t.summary.slicex_ai.emergency_continuity_pct.mean.toFixed(2)}%
                      </td>
                      <td className="py-3 px-3 text-right">
                        {t.summary.slicex_ai.urllc_p95_delay_ms?.mean?.toFixed(2) ?? "—"} ms
                      </td>
                      <td className="py-3 pl-3 text-right" style={{ color: "var(--text-muted)" }}>
                        {t.summary.dynamic.urllc_p95_delay_ms?.mean?.toFixed(2) ?? "—"} ms
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="xl:col-span-4 space-y-4">
            <h2 className="font-display text-2xl font-medium">X2 + X5 + X6 ablations</h2>
            <div className="overflow-x-auto hairline-t hairline-b">
              <table className="w-full text-left text-xs font-mono-num border-collapse">
                <thead>
                  <tr className="hairline-b" style={{ color: "var(--text-muted)" }}>
                    <th className="py-3 pr-3 font-sans font-medium">Variant</th>
                    <th className="py-3 px-3 text-right font-medium">Continuity</th>
                    <th className="py-3 pl-3 text-right font-medium">P95 delay</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-hairline)]">
                  {ablations.map((row: any) => (
                    <tr key={row.variant_id}>
                      <td className="py-3 pr-3 font-sans font-medium">{row.label}</td>
                      <td className="py-3 px-3 text-right">{row.continuity_pct.toFixed(2)}%</td>
                      <td className="py-3 pl-3 text-right">{row.p95_urllc_delay_ms.toFixed(2)} ms</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      )}

      {/* Stress Sweeps (Hairline Divided Charts, No Card Enclosures) */}
      {(ambSweep.length > 0 || dmgSweep.length > 0) && (
        <section className="grid grid-cols-1 lg:grid-cols-2 hairline-t hairline-b divide-y lg:divide-y-0 lg:divide-x divide-[var(--border-hairline)]">
          {ambSweep.length > 0 && (
            <div className="py-8 lg:pr-10 space-y-4">
              <div>
                <div className="font-mono-num text-xs" style={{ color: "var(--accent)" }}>
                  Breaking-point sweep · {evidence.cityStress.seeds_per_point} seeds/point
                </div>
                <h3 className="font-display text-xl font-medium mt-1">
                  Simultaneous ambulances vs continuity (%)
                </h3>
                <p className="text-xs mt-1" style={{ color: "var(--text-muted)" }}>
                  SliceX AI stays &gt;= 99% through 10 concurrent hospital ambulances before dropping
                  below 95% at 15 ambulances under physical tower saturation.
                </p>
              </div>
              <div className="h-[250px]">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={ambSweep}>
                    <CartesianGrid stroke="var(--border-hairline)" strokeDasharray="3 3" vertical={false} />
                    <XAxis dataKey="ambulances" tick={{ fill: "#7a8296", fontSize: 11 }} axisLine={false} tickLine={false} />
                    <YAxis domain={[40, 102]} tick={{ fill: "#7a8296", fontSize: 11 }} axisLine={false} tickLine={false} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "var(--bg-card)",
                        border: "1px solid var(--border-strong)",
                        color: "var(--text-primary)",
                        fontSize: "12px",
                      }}
                    />
                    <Line type="monotone" dataKey="static" stroke="#525b6e" strokeWidth={1.8} name="Static" />
                    <Line type="monotone" dataKey="dynamic" stroke="#d97706" strokeWidth={1.8} name="Dynamic" />
                    <Line type="monotone" dataKey="slicex_ai" stroke="#38bdf8" strokeWidth={2.4} name="SliceX AI" />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}

          {dmgSweep.length > 0 && (
            <div className="py-8 lg:pl-10 space-y-4">
              <div>
                <div className="font-mono-num text-xs" style={{ color: "var(--warn)" }}>
                  Tower degradation sweep · {evidence.cityStress.seeds_per_point} seeds/point
                </div>
                <h3 className="font-display text-xl font-medium mt-1">
                  SUM Hospital damage (%) vs continuity (%)
                </h3>
                <p className="text-xs mt-1" style={{ color: "var(--text-muted)" }}>
                  SliceX AI preserves higher emergency continuity under partial capacity loss and
                  triggers immediate eMBB offload under full damage.
                </p>
              </div>
              <div className="h-[250px]">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={dmgSweep}>
                    <CartesianGrid stroke="var(--border-hairline)" strokeDasharray="3 3" vertical={false} />
                    <XAxis dataKey="damage_pct" tick={{ fill: "#7a8296", fontSize: 11 }} axisLine={false} tickLine={false} />
                    <YAxis domain={[40, 75]} tick={{ fill: "#7a8296", fontSize: 11 }} axisLine={false} tickLine={false} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "var(--bg-card)",
                        border: "1px solid var(--border-strong)",
                        color: "var(--text-primary)",
                        fontSize: "12px",
                      }}
                    />
                    <Line type="monotone" dataKey="static" stroke="#525b6e" strokeWidth={1.8} name="Static" />
                    <Line type="monotone" dataKey="dynamic" stroke="#d97706" strokeWidth={1.8} name="Dynamic" />
                    <Line type="monotone" dataKey="slicex_ai" stroke="#38bdf8" strokeWidth={2.4} name="SliceX AI" />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}
        </section>
      )}

      {/* Next Step Navigation */}
      <footer className="hairline-t pt-10 flex flex-wrap items-center justify-between gap-6">
        <div>
          <div className="font-mono-num text-xs" style={{ color: "var(--text-muted)" }}>
            Final chapter
          </div>
          <div className="font-display text-2xl font-medium mt-1">
            Model boundaries, O-RAN architecture &amp; field validation roadmap
          </div>
        </div>
        <div className="flex flex-wrap gap-3">
          <a
            href="/model-boundaries"
            onClick={(e) => handleLink(e, "/model-boundaries")}
            className="btn-primary inline-flex items-center gap-2 px-5 h-11 text-sm"
          >
            Read model boundaries
            <ArrowRight size={15} strokeWidth={1.5} />
          </a>
          <a
            href="/app/evaluation"
            onClick={(e) => handleLink(e, "/app/evaluation")}
            className="btn-secondary inline-flex items-center gap-2 px-5 h-11 text-sm"
          >
            Re-run benchmarks in workbench
            <ArrowUpRight size={15} strokeWidth={1.5} />
          </a>
        </div>
      </footer>
    </div>
  );
};
