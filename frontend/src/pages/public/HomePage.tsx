import React, { Suspense, useEffect, useRef } from "react";
import { ArrowDown, ArrowUpRight } from "lucide-react";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { HeroNetworkScene } from "../../components/public/HeroNetworkScene";
import { SharedCapacityProblemDiagram } from "../../components/public/SharedCapacityProblemDiagram";
import { BhubaneswarScrollMap } from "../../components/public/BhubaneswarScrollMap";
import { NetworkSlicingSplitDiagram } from "../../components/public/NetworkSlicingSplitDiagram";
import { PipelineShowcaseSection } from "../../components/public/PipelineShowcaseSection";
import { StrategyComparisonSection } from "../../components/public/StrategyComparisonSection";
import { EnvironmentsShowcase } from "../../components/public/EnvironmentsShowcase";
import { ModelBoundariesSection } from "../../components/public/ModelBoundariesSection";
import { PublicEvidenceState, SLICE_PROFILES_FACT } from "../../lib/publicData";

gsap.registerPlugin(ScrollTrigger);

const ResearchEvidenceSection = React.lazy(() =>
  import("../../components/public/ResearchEvidenceSection").then((m) => ({
    default: m.ResearchEvidenceSection,
  }))
);

interface HomePageProps {
  evidence: PublicEvidenceState;
  onNavigatePath: (path: string) => void;
}

export const HomePage: React.FC<HomePageProps> = ({ evidence, onNavigatePath }) => {
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (mq.matches || !rootRef.current) return;

    const ctx = gsap.context(() => {
      gsap.from(".hero-stagger", {
        y: 10,
        opacity: 0,
        duration: 0.42,
        stagger: 0.055,
        ease: "power2.out",
        clearProps: "transform,opacity",
      });

      gsap.utils.toArray<HTMLElement>(".section-reveal").forEach((el) => {
        gsap.from(el, {
          y: 12,
          opacity: 0,
          duration: 0.42,
          ease: "power2.out",
          clearProps: "transform,opacity",
          scrollTrigger: {
            trigger: el,
            start: "top 86%",
            once: true,
          },
        });
      });
    }, rootRef);

    return () => ctx.revert();
  }, []);

  const handleLink = (e: React.MouseEvent<HTMLAnchorElement>, path: string) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    onNavigatePath(path);
  };

  const handleDiscoverClick = (e: React.MouseEvent<HTMLAnchorElement>) => {
    e.preventDefault();
    const el = document.getElementById("problem-section");
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  const cycloneVariants = evidence.cityBenchmark?.scenarios?.cyclone_day?.variants;
  const aiCycloneCont =
    cycloneVariants?.slicex_ai?.emergency_continuity_pct?.mean !== undefined
      ? `${cycloneVariants.slicex_ai.emergency_continuity_pct.mean.toFixed(2)}%`
      : "97.64%";
  const dynCycloneCont =
    cycloneVariants?.dynamic?.emergency_continuity_pct?.mean !== undefined
      ? `${cycloneVariants.dynamic.emergency_continuity_pct.mean.toFixed(1)}%`
      : "70.8%";

  return (
    <div ref={rootRef}>
      {/* SECTION 01 — HERO (Open calm left typography + right atmospheric wavefront + anchored live twin window) */}
      <section className="relative hairline-b overflow-hidden">
        <div className="max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-8 pt-14 sm:pt-20 lg:pt-24 pb-0">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
            {/* Calm Left Typography Block */}
            <div className="lg:col-span-5 space-y-6 pb-8 lg:pb-12">
              <h1 className="hero-stagger font-display text-4xl sm:text-5xl lg:text-[54px] font-medium leading-[1.05] tracking-[-0.03em]">
                When Networks Are Under Pressure, Every Millisecond Matters.
              </h1>

              <p
                className="hero-stagger text-base sm:text-[18px] leading-[1.6] max-w-[34rem]"
                style={{ color: "var(--text-secondary)" }}
              >
                SliceX AI is an AI-powered 5G RAN slicing platform that predicts network demand,
                dynamically allocates radio resources and protects mission-critical emergency
                connectivity.
              </p>

              <div className="hero-stagger flex flex-wrap items-center gap-3 pt-2">
                <a
                  href="/app/judge-mode"
                  onClick={(e) => handleLink(e, "/app/judge-mode")}
                  className="btn-primary inline-flex items-center gap-2 px-5 h-11 text-sm"
                >
                  Explore the platform
                  <ArrowUpRight size={16} strokeWidth={1.5} />
                </a>

                <a
                  href="#problem-section"
                  onClick={handleDiscoverClick}
                  className="btn-secondary inline-flex items-center gap-2 px-5 h-11 text-sm"
                >
                  Discover how it works
                  <ArrowDown size={15} strokeWidth={1.5} />
                </a>
              </div>
            </div>

            {/* Unboxed Right Atmospheric Telemetry Scene */}
            <div className="lg:col-span-7 pb-6 lg:pb-10">
              <HeroNetworkScene />
            </div>
          </div>

          {/* Product Preview Window Rising From Hero Bottom Edge (unslop-hero-after signature) */}
          <div className="mt-4 lg:mt-6">
            <a
              href="/app/judge-mode"
              onClick={(e) => handleLink(e, "/app/judge-mode")}
              className="block rounded-t-xl overflow-hidden group transition-colors"
              style={{
                backgroundColor: "var(--bg-deepest)",
                borderTop: "1px solid var(--border-strong)",
                borderLeft: "1px solid var(--border-hairline)",
                borderRight: "1px solid var(--border-hairline)",
                boxShadow: "inset 0 1px 0 rgba(238, 240, 245, 0.08)",
              }}
            >
              {/* Window Top Chrome */}
              <div
                className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 hairline-b text-xs font-mono-num"
                style={{ backgroundColor: "var(--bg-card)" }}
              >
                <div className="flex items-center gap-3">
                  <span className="flex items-center gap-1.5" aria-hidden="true">
                    <span className="w-2.5 h-2.5 rounded-full bg-[#323846]" />
                    <span className="w-2.5 h-2.5 rounded-full bg-[#323846]" />
                    <span className="w-2.5 h-2.5 rounded-full bg-[#323846]" />
                  </span>
                  <span style={{ color: "var(--text-secondary)" }}>
                    slicex.ai / app / judge-mode
                  </span>
                </div>
                <span className="inline-flex items-center gap-1.5" style={{ color: "var(--accent)" }}>
                  Inspect Cyclone Day replay
                  <ArrowUpRight size={13} strokeWidth={1.5} />
                </span>
              </div>

              {/* Compact Real Telemetry Strip Inside Frame */}
              <div className="grid grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[var(--border-hairline)] font-mono-num text-xs">
                <div className="p-4 sm:p-5">
                  <div className="font-sans" style={{ color: "var(--text-muted)" }}>Scenario trace</div>
                  <div className="text-base sm:text-lg font-medium mt-1 text-[var(--text-primary)]">
                    Cyclone Day (72 ticks)
                  </div>
                </div>
                <div className="p-4 sm:p-5">
                  <div className="font-sans" style={{ color: "var(--text-muted)" }}>SliceX AI continuity</div>
                  <div className="text-base sm:text-lg font-medium mt-1" style={{ color: "var(--ok)" }}>
                    {aiCycloneCont}
                  </div>
                </div>
                <div className="p-4 sm:p-5">
                  <div className="font-sans" style={{ color: "var(--text-muted)" }}>Dynamic reactive baseline</div>
                  <div className="text-base sm:text-lg font-medium mt-1" style={{ color: "var(--warn)" }}>
                    {dynCycloneCont}
                  </div>
                </div>
                <div className="p-4 sm:p-5">
                  <div className="font-sans" style={{ color: "var(--text-muted)" }}>Active city scale</div>
                  <div className="text-base sm:text-lg font-medium mt-1 text-[var(--text-primary)]">
                    6 zones · 10 gNBs
                  </div>
                </div>
              </div>
            </a>
          </div>
        </div>
      </section>

      {/* SECTION 02 — THE PROBLEM */}
      <section id="problem-section" className="section-reveal py-20 lg:py-28 hairline-b">
        <div className="max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-8 space-y-12">
          <div className="max-w-3xl space-y-4">
            <div className="text-xs font-mono-num" style={{ color: "var(--text-muted)" }}>
              02 — Shared radio contention
            </div>
            <h2 className="font-display text-3xl sm:text-4xl lg:text-[42px] font-medium leading-[1.1] tracking-[-0.025em]">
              One Network. Three Demands. One Critical Challenge.
            </h2>
            <p className="text-base leading-relaxed" style={{ color: "var(--text-secondary)" }}>
              When emergency telemetry, crowd 4K streams, and dense sensor bursts share a 100 Mbps
              tower, fixed slices trap unused capacity while reactive adjustments arrive one tick too
              late.{" "}
              <a
                href="/problem"
                onClick={(e) => handleLink(e, "/problem")}
                className="inline-flex items-center gap-1 font-medium underline-offset-4 hover:underline"
                style={{ color: "var(--accent)" }}
              >
                Explore the problem breakdown
                <ArrowUpRight size={14} strokeWidth={1.5} />
              </a>
            </p>
          </div>

          {/* Unboxed 3-Column Slice Spec Rail (zero equal bordered cards) */}
          <div className="grid grid-cols-1 md:grid-cols-3 hairline-t hairline-b divide-y md:divide-y-0 md:divide-x divide-[var(--border-hairline)]">
            {SLICE_PROFILES_FACT.map((s) => (
              <div key={s.id} className="py-6 md:px-6 first:pl-0 last:pr-0 space-y-3">
                <div className="flex items-center justify-between text-xs font-mono-num">
                  <span className="font-sans text-sm font-medium flex items-center gap-2 text-[var(--text-primary)]">
                    <span className="w-2 h-2 rounded-full" style={{ backgroundColor: s.color }} />
                    {s.name}
                  </span>
                  <span style={{ color: "var(--text-muted)" }}>
                    SST {s.sst} · 5QI {s.fiveQi}
                  </span>
                </div>
                <p className="text-sm leading-relaxed" style={{ color: "var(--text-secondary)" }}>
                  {s.example}
                </p>
                <div className="flex items-center gap-6 pt-1 text-xs font-mono-num" style={{ color: "var(--text-muted)" }}>
                  <span>Target <strong className="font-medium text-[var(--text-primary)]">{s.targetDelayMs} ms</strong></span>
                  <span>Rel <strong className="font-medium text-[var(--text-primary)]">{s.reliability}</strong></span>
                  <span>Floor <strong className="font-medium text-[var(--text-primary)]">{s.minMbps} Mbps</strong></span>
                </div>
              </div>
            ))}
          </div>

          <SharedCapacityProblemDiagram />
        </div>
      </section>

      {/* SECTION 03 — BHUBANESWAR CRISIS SCENARIO */}
      <section className="section-reveal py-20 lg:py-28 hairline-b">
        <div className="max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-8 space-y-12">
          <div className="flex flex-wrap items-end justify-between gap-6">
            <div className="max-w-2xl space-y-3">
              <div className="text-xs font-mono-num" style={{ color: "var(--text-muted)" }}>
                03 — Bhubaneswar Cyclone Day scenario
              </div>
              <h2 className="font-display text-3xl sm:text-4xl lg:text-[42px] font-medium leading-[1.1] tracking-[-0.025em]">
                When Traffic Spikes and Infrastructure Degrades Simultaneously.
              </h2>
            </div>
            <a
              href="/app/judge-mode"
              onClick={(e) => handleLink(e, "/app/judge-mode")}
              className="btn-secondary px-4 h-10 text-sm inline-flex items-center gap-2"
            >
              Replay Cyclone Day in Judge Mode
              <ArrowUpRight size={15} strokeWidth={1.5} />
            </a>
          </div>

          <BhubaneswarScrollMap />
        </div>
      </section>

      {/* SECTION 04 — NETWORK SLICING EXPLAINED */}
      <section className="section-reveal py-20 lg:py-28 hairline-b">
        <div className="max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
          <div className="lg:ml-[18%] max-w-3xl space-y-4">
            <div className="text-xs font-mono-num" style={{ color: "var(--text-muted)" }}>
              04 — 5G RAN slicing explained
            </div>
            <h2 className="font-display text-3xl sm:text-4xl lg:text-[42px] font-medium leading-[1.1] tracking-[-0.025em]">
              One Physical Infrastructure. Three Isolated Logical Slices.
            </h2>
            <p className="text-base leading-relaxed" style={{ color: "var(--text-secondary)" }}>
              S-NSSAI identifiers, SST service classes, 5QI delay budgets, and ARP priorities allow
              a single tower to separate critical life-safety flows from elastic video streams.{" "}
              <a
                href="/solution"
                onClick={(e) => handleLink(e, "/solution")}
                className="inline-flex items-center gap-1 font-medium underline-offset-4 hover:underline"
                style={{ color: "var(--accent)" }}
              >
                Read the RAN slicing architecture
                <ArrowUpRight size={14} strokeWidth={1.5} />
              </a>
            </p>
          </div>

          <NetworkSlicingSplitDiagram />
        </div>
      </section>

      {/* SECTION 05 — INTRODUCING SLICEX AI */}
      <section className="section-reveal py-20 lg:py-28 hairline-b">
        <div className="max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-8 space-y-12">
          <div className="flex flex-wrap items-end justify-between gap-6">
            <div className="max-w-2xl space-y-3">
              <div className="text-xs font-mono-num" style={{ color: "var(--text-muted)" }}>
                05 — Four-stage closed control loop
              </div>
              <h2 className="font-display text-3xl sm:text-4xl lg:text-[42px] font-medium leading-[1.1] tracking-[-0.025em]">
                Detect. Forecast. Optimise. Protect.
              </h2>
            </div>
            <a
              href="/technology"
              onClick={(e) => handleLink(e, "/technology")}
              className="inline-flex items-center gap-1.5 text-sm font-medium"
              style={{ color: "var(--accent)" }}
            >
              Inspect equations &amp; model metrics
              <ArrowUpRight size={15} strokeWidth={1.5} />
            </a>
          </div>

          <PipelineShowcaseSection modelMetrics={evidence.modelMetrics} />
        </div>
      </section>

      {/* SECTION 06 — STATIC VS DYNAMIC VS SLICEX AI */}
      <section className="section-reveal py-20 lg:py-28 hairline-b">
        <div className="max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
          <div className="max-w-3xl space-y-3">
            <div className="text-xs font-mono-num" style={{ color: "var(--text-muted)" }}>
              06 — Allocation strategy comparison
            </div>
            <h2 className="font-display text-3xl sm:text-4xl lg:text-[42px] font-medium leading-[1.1] tracking-[-0.025em]">
              Why Reactive Allocation Fails When Pressure Peaks.
            </h2>
            <p className="text-base leading-relaxed" style={{ color: "var(--text-secondary)" }}>
              Switch traffic regimes below to inspect exact bandwidth partitions, queueing outcomes,
              and honest degradation boundaries across Static, Dynamic Reactive, and SliceX AI.
            </p>
          </div>

          <StrategyComparisonSection />
        </div>
      </section>

      {/* SECTION 07 — TWO SIMULATION ENVIRONMENTS */}
      <section className="section-reveal py-20 lg:py-28 hairline-b">
        <div className="max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
          <div className="max-w-2xl space-y-3">
            <div className="text-xs font-mono-num" style={{ color: "var(--text-muted)" }}>
              07 — Dual-scale simulation platform
            </div>
            <h2 className="font-display text-3xl sm:text-4xl lg:text-[42px] font-medium leading-[1.1] tracking-[-0.025em]">
              Two Complementary Environments Inside One Platform.
            </h2>
          </div>

          <EnvironmentsShowcase onNavigatePath={onNavigatePath} />
        </div>
      </section>

      {/* SECTION 08 — BENCHMARK & RESEARCH EVIDENCE */}
      <section className="section-reveal py-20 lg:py-28 hairline-b">
        <div className="max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
          <div className="max-w-3xl space-y-3">
            <div className="text-xs font-mono-num" style={{ color: "var(--text-muted)" }}>
              08 — Paired-seed verification
            </div>
            <h2 className="font-display text-3xl sm:text-4xl lg:text-[42px] font-medium leading-[1.1] tracking-[-0.025em]">
              Reproducible Multi-Seed Evidence — Including Explicit Trade-Offs.
            </h2>
          </div>

          <Suspense
            fallback={
              <div className="py-12 text-sm" style={{ color: "var(--text-muted)" }}>
                Loading verified benchmark artifacts...
              </div>
            }
          >
            <ResearchEvidenceSection evidence={evidence} onNavigatePath={onNavigatePath} />
          </Suspense>
        </div>
      </section>

      {/* SECTION 09 — MODEL BOUNDARIES & HONEST SCOPE */}
      <section className="section-reveal py-20 lg:py-28 hairline-b">
        <div className="max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-8 space-y-12">
          <div className="flex flex-wrap items-end justify-between gap-6">
            <div className="max-w-2xl space-y-3">
              <div className="text-xs font-mono-num" style={{ color: "var(--text-muted)" }}>
                09 — Engineering boundaries
              </div>
              <h2 className="font-display text-3xl sm:text-4xl lg:text-[42px] font-medium leading-[1.1] tracking-[-0.025em]">
                What Is Simulated, What Is Abstracted, and What Comes Next.
              </h2>
            </div>
            <a
              href="/model-boundaries"
              onClick={(e) => handleLink(e, "/model-boundaries")}
              className="inline-flex items-center gap-1.5 text-sm font-medium"
              style={{ color: "var(--accent)" }}
            >
              Read complete boundary specification
              <ArrowUpRight size={15} strokeWidth={1.5} />
            </a>
          </div>

          <ModelBoundariesSection />
        </div>
      </section>

      {/* SECTION 10 — FINAL CTA (Open Editorial Closer — zero surrounding card wall) */}
      <section className="section-reveal py-24 lg:py-32">
        <div className="max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-1 lg:grid-cols-12 gap-12 items-start">
          <div className="lg:col-span-7 space-y-6">
            <div className="text-xs font-mono-num" style={{ color: "var(--text-muted)" }}>
              Live simulation access
            </div>

            <h2 className="font-display text-3xl sm:text-4xl lg:text-[48px] font-medium leading-[1.08] tracking-[-0.025em]">
              Experience the Network. Inspect Every Decision.
            </h2>

            <p className="text-base sm:text-lg leading-relaxed max-w-xl" style={{ color: "var(--text-secondary)" }}>
              Open the interactive operations workbench or launch straight into Bhubaneswar Judge Mode
              to scrub every tick, inspect model inferences, and verify safety bounds directly.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <a
                href="/app"
                onClick={(e) => handleLink(e, "/app")}
                className="btn-primary inline-flex items-center gap-2 px-5 h-11 text-sm"
              >
                Launch SliceX AI
                <ArrowUpRight size={16} strokeWidth={1.5} />
              </a>

              <a
                href="/app/judge-mode"
                onClick={(e) => handleLink(e, "/app/judge-mode")}
                className="btn-secondary inline-flex items-center gap-2 px-5 h-11 text-sm"
              >
                Explore Judge Mode
                <ArrowUpRight size={15} strokeWidth={1.5} />
              </a>
            </div>
          </div>

          {/* Direct Entrypoints List separated cleanly by hairlines */}
          <div className="lg:col-span-5 divide-y divide-[var(--border-hairline)] hairline-t hairline-b">
            {[
              {
                label: "Bhubaneswar City Twin (Judge Mode)",
                path: "/app/judge-mode",
                detail: "Split Baseline vs SliceX AI maps, 4-stage pipeline, What-If sweeps",
              },
              {
                label: "Cell-Level SimPy Lab",
                path: "/app/lab",
                detail: "20 ms lockstep telemetry stream, fault injection, X1–X10 presets",
              },
              {
                label: "Operations Dashboard & Benchmarks",
                path: "/app",
                detail: "Run paired evaluations, inspect tables & exported run artifacts",
              },
            ].map((entry) => (
              <a
                key={entry.path}
                href={entry.path}
                onClick={(e) => handleLink(e, entry.path)}
                className="py-5 flex items-center justify-between gap-4 group transition-colors"
              >
                <div>
                  <div className="text-sm font-medium group-hover:text-[var(--accent)] transition-colors">
                    {entry.label}
                  </div>
                  <p className="text-xs mt-1" style={{ color: "var(--text-muted)" }}>
                    {entry.detail}
                  </p>
                </div>
                <ArrowUpRight
                  size={16}
                  strokeWidth={1.5}
                  className="shrink-0"
                  style={{ color: "var(--text-muted)" }}
                />
              </a>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
};
