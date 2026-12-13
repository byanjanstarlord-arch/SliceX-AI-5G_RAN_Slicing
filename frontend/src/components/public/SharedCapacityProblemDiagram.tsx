import React, { useEffect, useRef, useState } from "react";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

gsap.registerPlugin(ScrollTrigger);

interface ScenarioStep {
  id: string;
  label: string;
  tag: string;
  capacityMbps: number;
  demand: { URLLC: number; eMBB: number; mMTC: number };
  alloc: { URLLC: number; eMBB: number; mMTC: number };
  headline: string;
  explanation: string;
  statusText: string;
  statusOk: boolean;
}

const STEPS: ScenarioStep[] = [
  {
    id: "calm",
    label: "1. Calm baseline",
    tag: "Normal load · 100 Mbps",
    capacityMbps: 100,
    demand: { URLLC: 10, eMBB: 44, mMTC: 8 },
    alloc: { URLLC: 25, eMBB: 60, mMTC: 15 },
    headline: "Three distinct slices sharing 100 Mbps under normal load",
    explanation:
      "Total demand (62 Mbps) fits well inside the 100 Mbps gNB capacity. Even fixed static splits (25 / 60 / 15) satisfy all SLAs when traffic stays calm.",
    statusText: "All slices within SLA",
    statusOk: true,
  },
  {
    id: "static_waste",
    label: "2. Static partitioning",
    tag: "Static 25/60/15 · Ambulance surge",
    capacityMbps: 100,
    demand: { URLLC: 38, eMBB: 35, mMTC: 10 },
    alloc: { URLLC: 25, eMBB: 60, mMTC: 15 },
    headline: "Static splits trap idle headroom while emergency URLLC starves",
    explanation:
      "URLLC demand climbs to 38 Mbps across converging ambulances, yet static 25% partitioning caps URLLC at 25 Mbps even while 25 Mbps of eMBB allocation goes unused.",
    statusText: "URLLC shortfall -13 Mbps · idle eMBB trapped",
    statusOk: false,
  },
  {
    id: "reactive_lag",
    label: "3. Reactive lag + damage",
    tag: "Dynamic (t-1) · 70 Mbps usable",
    capacityMbps: 70,
    demand: { URLLC: 34, eMBB: 45, mMTC: 14 },
    alloc: { URLLC: 18, eMBB: 40, mMTC: 12 },
    headline: "Reactive scheduling reacts one tick late under capacity loss",
    explanation:
      "Dynamic slicing sizes tick t from tick t-1 observed demand (18 Mbps URLLC). When an ambulance burst and 30% tower degradation strike together, queues breach before Dynamic reacts.",
    statusText: "One-tick lag · URLLC queue delay exceeds 10 ms",
    statusOk: false,
  },
  {
    id: "predictive_protect",
    label: "4. Predictive protection",
    tag: "SliceX AI · P99 + LP + Safety",
    capacityMbps: 70,
    demand: { URLLC: 34, eMBB: 45, mMTC: 14 },
    alloc: { URLLC: 36, eMBB: 24, mMTC: 10 },
    headline: "Tail forecast + HiGHS LP + Safety floor protect URLLC ahead of demand",
    explanation:
      "Using prior-tick features (<= t-1), XGBoost forecasts the URLLC P99 tail and the deterministic M/M/1 safety controller enforces a 36 Mbps floor by borrowing bounded eMBB margin.",
    statusText: "URLLC protected · deliberate eMBB donor compression",
    statusOk: true,
  },
];

export const SharedCapacityProblemDiagram: React.FC = () => {
  const [stepIdx, setStepIdx] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (mq.matches || !containerRef.current) return;

    const ctx = gsap.context(() => {
      ScrollTrigger.create({
        trigger: containerRef.current,
        start: "top 65%",
        end: "bottom 35%",
        onUpdate: (self) => {
          const idx = Math.min(STEPS.length - 1, Math.floor(self.progress * STEPS.length));
          setStepIdx(idx);
        },
      });
    }, containerRef);

    return () => ctx.revert();
  }, []);

  const step = STEPS[stepIdx];
  const maxAxis = 100;

  return (
    <div ref={containerRef} className="space-y-8">
      {/* Unboxed Underline Regime Tabs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 hairline-b">
        {STEPS.map((s, idx) => {
          const active = idx === stepIdx;
          return (
            <button
              key={s.id}
              type="button"
              onClick={() => setStepIdx(idx)}
              className="py-3.5 px-3 text-left transition-colors cursor-pointer relative"
              style={{
                borderBottom: active ? "2px solid var(--accent)" : "2px solid transparent",
                color: active ? "var(--text-primary)" : "var(--text-muted)",
              }}
            >
              <div className="font-mono-num text-xs" style={{ color: active ? "var(--accent)" : "var(--text-muted)" }}>
                {s.tag}
              </div>
              <div className="text-sm font-medium mt-0.5">{s.label}</div>
            </button>
          );
        })}
      </div>

      {/* Open Pipe Analysis Band */}
      <div className="space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1.5 max-w-2xl">
            <h3 className="font-display text-xl sm:text-2xl font-medium">{step.headline}</h3>
            <p className="text-sm leading-relaxed" style={{ color: "var(--text-secondary)" }}>
              {step.explanation}
            </p>
          </div>
          <div
            className="font-mono-num text-xs pt-1 flex items-center gap-2 shrink-0"
            style={{ color: step.statusOk ? "var(--ok)" : "var(--fail)" }}
          >
            <span
              className="w-2 h-2 rounded-full"
              style={{ backgroundColor: step.statusOk ? "var(--ok)" : "var(--fail)" }}
            />
            {step.statusText}
          </div>
        </div>

        {/* Usable Tower Capacity Bar */}
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs font-mono-num">
            <span style={{ color: "var(--text-secondary)" }}>Usable gNB radio capacity</span>
            <span>
              <span className="font-medium text-[var(--text-primary)]">{step.capacityMbps} Mbps</span> / 100 Mbps nominal
            </span>
          </div>
          <div
            className="relative h-8 rounded-md overflow-hidden"
            style={{ backgroundColor: "var(--bg-deepest)", border: "1px solid var(--border-hairline)" }}
          >
            <div
              className="h-full flex transition-[width] duration-300"
              style={{
                width: `${step.capacityMbps}%`,
                transitionTimingFunction: "var(--ease-instrument)",
              }}
            >
              <div
                style={{
                  width: `${(step.alloc.URLLC / step.capacityMbps) * 100}%`,
                  backgroundColor: "var(--urllc)",
                }}
                className="h-full flex items-center justify-center font-mono-num text-[11px] font-medium text-white transition-[width] duration-300"
              >
                URLLC {step.alloc.URLLC}M
              </div>
              <div
                style={{
                  width: `${(step.alloc.eMBB / step.capacityMbps) * 100}%`,
                  backgroundColor: "var(--embb)",
                }}
                className="h-full flex items-center justify-center font-mono-num text-[11px] font-medium text-white transition-[width] duration-300"
              >
                eMBB {step.alloc.eMBB}M
              </div>
              <div
                style={{
                  width: `${(step.alloc.mMTC / step.capacityMbps) * 100}%`,
                  backgroundColor: "var(--mmtc)",
                }}
                className="h-full flex items-center justify-center font-mono-num text-[11px] font-medium text-[#07140d] transition-[width] duration-300"
              >
                {step.alloc.mMTC}M
              </div>
            </div>
            {step.capacityMbps < 100 && (
              <div
                className="absolute inset-y-0 right-0 flex items-center justify-center font-mono-num text-xs"
                style={{
                  width: `${100 - step.capacityMbps}%`,
                  backgroundColor: "rgba(245, 158, 11, 0.12)",
                  borderLeft: "1px dashed var(--warn)",
                  color: "var(--warn)",
                }}
              >
                -{100 - step.capacityMbps} Mbps degraded
              </div>
            )}
          </div>
        </div>

        {/* Hairline 3-Column Demand vs Allocation */}
        <div className="grid grid-cols-1 md:grid-cols-3 hairline-t hairline-b divide-y md:divide-y-0 md:divide-x divide-[var(--border-hairline)]">
          {(
            [
              { key: "URLLC", color: "var(--urllc)" },
              { key: "eMBB", color: "var(--embb)" },
              { key: "mMTC", color: "var(--mmtc)" },
            ] as const
          ).map((sl) => {
            const dem = step.demand[sl.key];
            const al = step.alloc[sl.key];
            const deficit = Math.max(0, dem - al);
            return (
              <div key={sl.key} className="py-4 md:px-5 first:pl-0 last:pr-0 space-y-2">
                <div className="flex items-center justify-between text-xs font-mono-num">
                  <span className="font-sans font-medium flex items-center gap-2" style={{ color: "var(--text-primary)" }}>
                    <span className="w-2 h-2 rounded-full" style={{ backgroundColor: sl.color }} />
                    {sl.key}
                  </span>
                  <span style={{ color: "var(--text-secondary)" }}>
                    Demand {dem}M · Alloc {al}M
                  </span>
                </div>
                <div className="space-y-1.5">
                  <div className="h-1.5 rounded-full overflow-hidden" style={{ backgroundColor: "var(--bg-deepest)" }}>
                    <div
                      className="h-full rounded-full transition-[width] duration-300"
                      style={{
                        width: `${Math.min(100, (dem / maxAxis) * 100)}%`,
                        backgroundColor: sl.color,
                        opacity: 0.4,
                      }}
                    />
                  </div>
                  <div className="h-2 rounded-full overflow-hidden" style={{ backgroundColor: "var(--bg-deepest)" }}>
                    <div
                      className="h-full rounded-full transition-[width] duration-300"
                      style={{
                        width: `${Math.min(100, (al / maxAxis) * 100)}%`,
                        backgroundColor: sl.color,
                      }}
                    />
                  </div>
                </div>
                <div
                  className="text-xs font-mono-num"
                  style={{ color: deficit > 0 ? "var(--fail)" : "var(--text-muted)" }}
                >
                  {deficit > 0 ? `Shortfall: -${deficit} Mbps` : `Surplus headroom: +${al - dem} Mbps`}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
