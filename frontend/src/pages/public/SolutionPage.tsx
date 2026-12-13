import React from "react";
import { ArrowRight, ArrowUpRight } from "lucide-react";
import { NetworkSlicingSplitDiagram } from "../../components/public/NetworkSlicingSplitDiagram";
import { StrategyComparisonSection } from "../../components/public/StrategyComparisonSection";

interface SolutionPageProps {
  onNavigatePath: (path: string) => void;
}

export const SolutionPage: React.FC<SolutionPageProps> = ({ onNavigatePath }) => {
  const handleLink = (e: React.MouseEvent<HTMLAnchorElement>, path: string) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    onNavigatePath(path);
  };

  return (
    <div className="max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-8 py-14 sm:py-20 space-y-20">
      {/* Header */}
      <header className="max-w-3xl space-y-5">
        <div className="font-mono-num text-xs" style={{ color: "var(--text-muted)" }}>
          02 — The solution
        </div>
        <h1 className="font-display text-4xl sm:text-5xl font-medium leading-[1.06] tracking-[-0.03em]">
          Predictive RAN Slicing With Hard Safety Enforcement.
        </h1>
        <p className="text-base sm:text-lg leading-relaxed" style={{ color: "var(--text-secondary)" }}>
          SliceX AI transforms gNB resource allocation from backward-looking guesswork into a
          four-stage closed control loop that forecasts tail demand, allocates capacity via Linear
          Programming, steers excess broadband load, and guarantees emergency floors mathematically.
        </p>
      </header>

      {/* RAN vs Core Scope Clarification (Open 2-Col Hairline Split) */}
      <section className="grid grid-cols-1 lg:grid-cols-12 hairline-t hairline-b divide-y lg:divide-y-0 lg:divide-x divide-[var(--border-hairline)]">
        <div className="lg:col-span-7 py-8 lg:pr-10 space-y-5">
          <div className="font-mono-num text-xs" style={{ color: "var(--accent)" }}>
            Standards grounding · RAN vs 5G Core
          </div>
          <h2 className="font-display text-2xl sm:text-3xl font-medium">
            Radio Access Network (RAN) slicing focus
          </h2>
          <p className="text-sm sm:text-base leading-relaxed" style={{ color: "var(--text-secondary)" }}>
            In 3GPP 5G architecture, network slicing spans both the Radio Access Network (gNB PRB
            and bandwidth scheduling) and the 5G Core (AMF, SMF, UPF, PCF, NSSF). SliceX AI operates
            explicitly at the <strong className="text-[var(--text-primary)] font-medium">RAN scheduling layer</strong>,
            modeling per-slice Mbps resource partitions identified by 3GPP slice headers while
            treating 5G Core signaling and admission control as out-of-scope external inputs.
          </p>
          <div className="grid grid-cols-2 sm:grid-cols-4 pt-4 hairline-t gap-4 text-xs font-mono-num">
            <div>
              <div style={{ color: "var(--text-muted)" }} className="font-sans">Identifier</div>
              <div className="font-medium text-sm mt-1">S-NSSAI</div>
              <div className="mt-0.5" style={{ color: "var(--text-secondary)" }}>SST + SD</div>
            </div>
            <div>
              <div style={{ color: "var(--text-muted)" }} className="font-sans">Service types</div>
              <div className="font-medium text-sm mt-1">SST 1 / 2 / 3</div>
              <div className="mt-0.5" style={{ color: "var(--text-secondary)" }}>eMBB / URLLC / mMTC</div>
            </div>
            <div>
              <div style={{ color: "var(--text-muted)" }} className="font-sans">QoS index</div>
              <div className="font-medium text-sm mt-1">5QI 82 / 6 / 9</div>
              <div className="mt-0.5" style={{ color: "var(--text-secondary)" }}>Delay budgets</div>
            </div>
            <div>
              <div style={{ color: "var(--text-muted)" }} className="font-sans">Preemption</div>
              <div className="font-medium text-sm mt-1">ARP P1 / P2 / P3</div>
              <div className="mt-0.5" style={{ color: "var(--text-secondary)" }}>Admission priority</div>
            </div>
          </div>
        </div>

        <div className="lg:col-span-5 py-8 lg:pl-10 space-y-5">
          <div className="font-mono-num text-xs" style={{ color: "var(--ok)" }}>
            Dual emergency protection
          </div>
          <h3 className="font-display text-2xl font-medium">
            Neighbour eMBB steering &amp; route pre-reservation
          </h3>
          <div className="divide-y divide-[var(--border-hairline)] hairline-t text-sm">
            <div className="py-4 space-y-1.5">
              <div className="font-medium">
                1. City Twin · Non-emergency eMBB steering
              </div>
              <p className="text-xs leading-relaxed" style={{ color: "var(--text-secondary)" }}>
                When a tower load factor exceeds <span className="font-mono-num">0.78</span>, the
                city steering engine offloads excess eMBB traffic onto adjacent healthy towers under{" "}
                <span className="font-mono-num">0.90</span> utilization within{" "}
                <span className="font-mono-num">1.25x</span> coverage radius. URLLC ambulance traffic
                is never steered away from its serving tower.
              </p>
            </div>
            <div className="py-4 space-y-1.5">
              <div className="font-medium">
                2. Cell Lab · Trajectory pre-reservation
              </div>
              <p className="text-xs leading-relaxed" style={{ color: "var(--text-secondary)" }}>
                In the mobile corridor lab, SliceX AI tracks ambulance position (moving at{" "}
                <span className="font-mono-num">15 m/s</span> across cells) and pre-allocates above{" "}
                <span className="font-mono-num">36 Mbps</span> URLLC headroom prior to arrival,
                keeping simulated handover delay near <span className="font-mono-num">2 ms</span>{" "}
                versus reactive lag (~<span className="font-mono-num">18 ms</span>).
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Split Visual */}
      <section className="space-y-4">
        <div className="space-y-1">
          <h2 className="font-display text-2xl sm:text-3xl font-medium">
            One physical gNB partitioned into three isolated logical paths
          </h2>
          <p className="text-sm" style={{ color: "var(--text-secondary)" }}>
            Scroll-scrubbed schematic showing physical radio infrastructure feeding isolated logical
            URLLC, eMBB, and mMTC queues.
          </p>
        </div>
        <NetworkSlicingSplitDiagram />
      </section>

      {/* Strategy Comparison */}
      <section className="space-y-6">
        <div className="space-y-1">
          <h2 className="font-display text-2xl sm:text-3xl font-medium">
            Static vs Dynamic Reactive vs SliceX AI across traffic regimes
          </h2>
          <p className="text-sm" style={{ color: "var(--text-secondary)" }}>
            SliceX AI trades modest eMBB compression during acute crises to eliminate URLLC SLA
            starvation before reactive algorithms recover.
          </p>
        </div>
        <StrategyComparisonSection />
      </section>

      {/* Next Step Navigation */}
      <footer className="hairline-t pt-10 flex flex-wrap items-center justify-between gap-6">
        <div>
          <div className="font-mono-num text-xs" style={{ color: "var(--text-muted)" }}>
            Next chapter
          </div>
          <div className="font-display text-2xl font-medium mt-1">
            Inside the ML models, HiGHS LP &amp; queue physics
          </div>
        </div>
        <div className="flex flex-wrap gap-3">
          <a
            href="/technology"
            onClick={(e) => handleLink(e, "/technology")}
            className="btn-primary inline-flex items-center gap-2 px-5 h-11 text-sm"
          >
            Explore technology deep dive
            <ArrowRight size={15} strokeWidth={1.5} />
          </a>
          <a
            href="/app/judge-mode"
            onClick={(e) => handleLink(e, "/app/judge-mode")}
            className="btn-secondary inline-flex items-center gap-2 px-5 h-11 text-sm"
          >
            Compare baseline vs AI in Judge Mode
            <ArrowUpRight size={15} strokeWidth={1.5} />
          </a>
        </div>
      </footer>
    </div>
  );
};
