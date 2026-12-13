import React from "react";
import { ArrowRight, ArrowUpRight } from "lucide-react";
import { SharedCapacityProblemDiagram } from "../../components/public/SharedCapacityProblemDiagram";
import { BHUBANESWAR_ZONES_FACT, SLICE_PROFILES_FACT } from "../../lib/publicData";

interface ProblemPageProps {
  onNavigatePath: (path: string) => void;
}

export const ProblemPage: React.FC<ProblemPageProps> = ({ onNavigatePath }) => {
  const handleLink = (e: React.MouseEvent<HTMLAnchorElement>, path: string) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    onNavigatePath(path);
  };

  return (
    <div className="max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-8 py-14 sm:py-20 space-y-20">
      {/* Editorial Header */}
      <header className="max-w-3xl space-y-5">
        <div className="font-mono-num text-xs" style={{ color: "var(--text-muted)" }}>
          01 — Problem analysis
        </div>
        <h1 className="font-display text-4xl sm:text-5xl font-medium leading-[1.06] tracking-[-0.03em]">
          Why Shared 5G Towers Break Down Under Peak Urban Stress.
        </h1>
        <p className="text-base sm:text-lg leading-relaxed" style={{ color: "var(--text-secondary)" }}>
          On a single 100 Mbps gNB tower, ambulance telemetry, thousands of video streams, and tens
          of thousands of municipal sensors compete for finite radio capacity with incompatible delay
          and reliability budgets.
        </p>
      </header>

      {/* Interactive Contention Visual */}
      <section className="space-y-4">
        <div className="space-y-1">
          <h2 className="font-display text-2xl sm:text-3xl font-medium">
            Four stages of shared-capacity collapse
          </h2>
          <p className="text-sm" style={{ color: "var(--text-secondary)" }}>
            Step through how normal traffic turns into emergency starvation when fixed splits or
            1-tick reactive adjustments meet sudden demand spikes and infrastructure damage.
          </p>
        </div>
        <SharedCapacityProblemDiagram />
      </section>

      {/* Three Competing Failure Mechanisms (Hairline Rail, No Boxes) */}
      <section className="grid grid-cols-1 md:grid-cols-3 hairline-t hairline-b divide-y md:divide-y-0 md:divide-x divide-[var(--border-hairline)]">
        <article className="py-7 md:pr-8 space-y-3">
          <span className="font-mono-num text-xs" style={{ color: "var(--fail)" }}>
            01 · Static waste &amp; starvation
          </span>
          <h3 className="font-display text-xl font-medium">Rigid partitions trap capacity</h3>
          <p className="text-sm leading-relaxed" style={{ color: "var(--text-secondary)" }}>
            Fixed splits (<span className="font-mono-num">25% URLLC / 60% eMBB / 15% mMTC</span>)
            lock idle bandwidth into quiet slices while video surges saturate, yet cannot expand
            above 25 Mbps when ambulances converge on a hospital cell.
          </p>
        </article>

        <article className="py-7 md:px-8 space-y-3">
          <span className="font-mono-num text-xs" style={{ color: "var(--warn)" }}>
            02 · Reactive one-tick lag
          </span>
          <h3 className="font-display text-xl font-medium">Dynamic scheduling arrives late</h3>
          <p className="text-sm leading-relaxed" style={{ color: "var(--text-secondary)" }}>
            Reactive allocators observe last-tick traffic with exponential smoothing (
            <span className="font-mono-num">EMA alpha = 0.55</span>). When an emergency surge hits
            or tower capacity drops 40%, emergency packets violate deadlines before reallocation
            takes effect.
          </p>
        </article>

        <article className="py-7 md:pl-8 space-y-3">
          <span className="font-mono-num text-xs" style={{ color: "var(--urllc)" }}>
            03 · Noisy-neighbour bleed
          </span>
          <h3 className="font-display text-xl font-medium">Cross-slice interference erosion</h3>
          <p className="text-sm leading-relaxed" style={{ color: "var(--text-secondary)" }}>
            Heavy eMBB traffic degrades shared air-interface reliability. In the Cell Lab, each Mbps
            of eMBB above 4 Mbps injects a <span className="font-mono-num">0.012 Mbit/tick</span>{" "}
            leak (capped at <span className="font-mono-num">0.85 Mbit/tick</span>) at{" "}
            <span className="font-mono-num">86%</span> isolation.
          </p>
        </article>
      </section>

      {/* Heterogeneous QoS Matrix */}
      <section className="space-y-4">
        <div className="space-y-1">
          <h2 className="font-display text-2xl sm:text-3xl font-medium">
            Incompatible slice contracts on one physical tower
          </h2>
          <p className="text-sm" style={{ color: "var(--text-secondary)" }}>
            Parameters from the implemented SliceX AI slice configuration and Cell Lab SimPy queue
            baselines.
          </p>
        </div>

        <div className="overflow-x-auto hairline-t hairline-b">
          <table className="w-full text-left text-xs sm:text-sm border-collapse">
            <thead>
              <tr
                className="hairline-b font-mono-num text-xs"
                style={{ color: "var(--text-muted)" }}
              >
                <th className="py-3.5 pr-4 font-medium">Slice</th>
                <th className="py-3.5 px-4 font-medium">SST / 5QI / ARP</th>
                <th className="py-3.5 px-4 font-medium">Target / Max delay</th>
                <th className="py-3.5 px-4 font-medium">Reliability</th>
                <th className="py-3.5 px-4 font-medium">Floor / Max cap</th>
                <th className="py-3.5 px-4 font-medium">Base prop / Buffer</th>
                <th className="py-3.5 pl-4 font-medium">Simulated traffic class</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-hairline)]">
              {SLICE_PROFILES_FACT.map((s) => (
                <tr key={s.id}>
                  <td className="py-4 pr-4 font-medium">
                    <span className="inline-flex items-center gap-2">
                      <span className="w-2 h-2 rounded-full" style={{ backgroundColor: s.color }} />
                      {s.name}
                    </span>
                  </td>
                  <td className="py-4 px-4 font-mono-num">
                    SST {s.sst} · 5QI {s.fiveQi} · P{s.priority}
                  </td>
                  <td className="py-4 px-4 font-mono-num">
                    {s.targetDelayMs} ms / {s.maxDelayMs} ms
                  </td>
                  <td className="py-4 px-4 font-mono-num">{s.reliability}</td>
                  <td className="py-4 px-4 font-mono-num">
                    {s.minMbps} / {s.maxMbps} Mbps
                  </td>
                  <td className="py-4 px-4 font-mono-num">
                    {s.propMs} ms / {s.bufferMbit} Mbit
                  </td>
                  <td className="py-4 pl-4 text-xs" style={{ color: "var(--text-secondary)" }}>
                    {s.example}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Synthetic City Pressure Zones */}
      <section className="space-y-6">
        <div className="flex flex-wrap items-baseline justify-between gap-4">
          <div>
            <h2 className="font-display text-2xl sm:text-3xl font-medium">
              Bhubaneswar synthetic stress zones (Cyclone Day profile)
            </h2>
            <p className="text-sm mt-1" style={{ color: "var(--text-secondary)" }}>
              4K video stream volumes scale by /1,000 in the demand model to reflect aggregate cell
              load against 100 Mbps nominal tower capacity.
            </p>
          </div>
          <span className="font-mono-num text-xs" style={{ color: "var(--warn)" }}>
            Synthetic default parameters
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 hairline-t hairline-b divide-y md:divide-x divide-[var(--border-hairline)]">
          {BHUBANESWAR_ZONES_FACT.map((z) => (
            <div key={z.zone_id} className="p-5 sm:p-6 space-y-3">
              <div>
                <div className="text-base font-medium">{z.name}</div>
                <div className="text-xs font-mono-num mt-0.5" style={{ color: "var(--accent)" }}>
                  {z.towers.join(" · ")}
                </div>
              </div>
              <dl className="grid grid-cols-2 gap-y-2 gap-x-4 pt-2 text-xs font-mono-num">
                <div>
                  <dt className="font-sans" style={{ color: "var(--text-muted)" }}>Synthetic pop</dt>
                  <dd className="font-medium mt-0.5">{z.pop}</dd>
                </div>
                <div>
                  <dt className="font-sans" style={{ color: "var(--text-muted)" }}>4K streams</dt>
                  <dd className="font-medium mt-0.5">{z.streams}</dd>
                </div>
                <div>
                  <dt className="font-sans" style={{ color: "var(--text-muted)" }}>IoT sensors</dt>
                  <dd className="font-medium mt-0.5">{z.iot}</dd>
                </div>
                <div>
                  <dt className="font-sans" style={{ color: "var(--text-muted)" }}>Ambulances</dt>
                  <dd className="font-medium mt-0.5">{z.amb}</dd>
                </div>
              </dl>
            </div>
          ))}
        </div>
      </section>

      {/* Next Step Navigation */}
      <footer className="hairline-t pt-10 flex flex-wrap items-center justify-between gap-6">
        <div>
          <div className="font-mono-num text-xs" style={{ color: "var(--text-muted)" }}>
            Next chapter
          </div>
          <div className="font-display text-2xl font-medium mt-1">
            How predictive RAN slicing resolves shared contention
          </div>
        </div>
        <div className="flex flex-wrap gap-3">
          <a
            href="/solution"
            onClick={(e) => handleLink(e, "/solution")}
            className="btn-primary inline-flex items-center gap-2 px-5 h-11 text-sm"
          >
            Read the solution
            <ArrowRight size={15} strokeWidth={1.5} />
          </a>
          <a
            href="/app/judge-mode"
            onClick={(e) => handleLink(e, "/app/judge-mode")}
            className="btn-secondary inline-flex items-center gap-2 px-5 h-11 text-sm"
          >
            Inspect live contention in Judge Mode
            <ArrowUpRight size={15} strokeWidth={1.5} />
          </a>
        </div>
      </footer>
    </div>
  );
};
