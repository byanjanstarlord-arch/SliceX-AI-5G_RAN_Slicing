import React, { useEffect, useRef, useState } from "react";
import { Cpu, Radar, Shield, TrendingUp } from "lucide-react";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

gsap.registerPlugin(ScrollTrigger);

interface PipelineShowcaseSectionProps {
  modelMetrics: any | null;
}

export const PipelineShowcaseSection: React.FC<PipelineShowcaseSectionProps> = ({ modelMetrics }) => {
  const [selectedStage, setSelectedStage] = useState<number>(0);
  const gridRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (mq.matches || !gridRef.current) return;

    const ctx = gsap.context(() => {
      gsap.from(".pipeline-stage-item", {
        y: 12,
        opacity: 0,
        duration: 0.4,
        stagger: 0.06,
        ease: "power2.out",
        clearProps: "transform,opacity",
        scrollTrigger: {
          trigger: gridRef.current,
          start: "top 82%",
          once: true,
        },
      });
    }, gridRef);

    return () => ctx.revert();
  }, []);

  const clfEval = modelMetrics?.models?.city_event_classifier?.evaluation_metrics;
  const fcEval = modelMetrics?.models?.city_quantile_forecaster?.evaluation_metrics;

  const clfValAcc =
    clfEval?.heldout_val_accuracy !== undefined
      ? `${(clfEval.heldout_val_accuracy * 100).toFixed(2)}%`
      : null;
  const clfCycAcc =
    clfEval?.heldout_cyclone_accuracy !== undefined
      ? `${(clfEval.heldout_cyclone_accuracy * 100).toFixed(2)}%`
      : null;
  const urllcP99Cov =
    fcEval?.heldout_cyclone?.URLLC?.coverage_p99 !== undefined
      ? `${(fcEval.heldout_cyclone.URLLC.coverage_p99 * 100).toFixed(2)}%`
      : null;

  const stages = [
    {
      step: "01",
      name: "Detect",
      engine: "Random Forest classifier",
      icon: Radar,
      summary: "Identifies which urban zone event is unfolding from strictly causal prior-tick (<= t-1) telemetry.",
      keyMetricLabel: "Held-out Cyclone Day accuracy",
      keyMetricValue: clfCycAcc ?? "Disjoint split",
      facts: [
        "300 class-balanced trees trained across 7 states: Normal, Emergency, Streaming Burst, IoT Burst, Population Surge, Tower Failure, Combined",
        "13 relative shape features (ToD ratios, 3-tick deltas, slice mix shares, tower capacity factor) — never raw zone population",
        clfCycAcc && clfValAcc
          ? `Artifact performance: ${clfValAcc} whole-trace validation accuracy · ${clfCycAcc} held-out Cyclone Day accuracy`
          : "Whole-trace disjoint evaluation split holding out Cyclone Day completely from training",
      ],
    },
    {
      step: "02",
      name: "Forecast",
      engine: "XGBoost quantile regressor",
      icon: TrendingUp,
      summary: "Predicts next-tick P50, P90, P95, and P99 demand distributions per tower and slice.",
      keyMetricLabel: "URLLC P99 Cyclone coverage",
      keyMetricValue: urllcP99Cov ?? "Rule fallback ready",
      facts: [
        "350 boosted trees (max depth 6) over 33 prior-tick lag, trend, capacity, and ToD features using scale-invariant delta targets",
        "URLLC selects P99 during detected surges (or P90 >= 19 Mbps) and P95 in calm periods; eMBB and mMTC size to P50",
        urllcP99Cov
          ? `Held-out Cyclone Day URLLC P99 empirical coverage: ${urllcP99Cov} (plus documented rule-based fallback ladder)`
          : "Calibrated P99 tail coverage paired with a rule-based fallback ladder (1.0 / 1.10 / 1.175 / 1.25x)",
      ],
    },
    {
      step: "03",
      name: "Optimise",
      engine: "SciPy / HiGHS linear program",
      icon: Cpu,
      summary: "Solves a 15-variable constrained LP per tower minimizing weighted shortfall, surplus waste, and churn.",
      keyMetricLabel: "Priority ratio (URLLC vs eMBB)",
      keyMetricValue: "100 : 10",
      facts: [
        "Variables: 3 slice allocations, 3 shortfall slacks, 3 surplus slacks, and 6 positive/negative churn slacks",
        "Objective weights prioritize URLLC deficit avoidance (w_URLLC=100, w_eMBB=10, w_mMTC=4; surplus=0.5, churn=0.25)",
        "Deterministic capacity constraint sum(b_i) <= usable_capacity and slice bounds [eff_min, eff_max]",
      ],
    },
    {
      step: "04",
      name: "Protect",
      engine: "Deterministic safety controller",
      icon: Shield,
      summary: "Enforces a queueing-derived M/M/1 URLLC safety floor and strict capacity conservation invariants.",
      keyMetricLabel: "Queueing delay bound",
      keyMetricValue: "<= 10 ms",
      facts: [
        "Required floor = clamp(target + packet_mbit / target_queue_s + 1.15 * backlog_drain + pre_reserve, eff_min, eff_max)",
        "If LP allocation < floor, reclaims spare capacity first, then eMBB down to 30 Mbps, then mMTC down to 10 Mbps",
        "Plus City Twin eMBB neighbor steering (1.25x capacity cost; URLLC is never steered) and safe fallback on exhaustion",
      ],
    },
  ];

  const active = stages[selectedStage];

  return (
    <div ref={gridRef} className="space-y-8">
      {/* Continuous 4-Stage Timeline Track */}
      <div className="grid grid-cols-2 lg:grid-cols-4 hairline-t hairline-b divide-x divide-[var(--border-hairline)]">
        {stages.map((st, idx) => {
          const Icon = st.icon;
          const isActive = idx === selectedStage;
          return (
            <button
              key={st.name}
              type="button"
              onClick={() => setSelectedStage(idx)}
              className="pipeline-stage-item p-4 sm:p-5 text-left transition-colors cursor-pointer relative"
              style={{
                backgroundColor: isActive ? "var(--bg-card)" : "transparent",
                borderBottom: isActive ? "2px solid var(--accent)" : "2px solid transparent",
              }}
            >
              <div className="flex items-center justify-between font-mono-num text-xs">
                <span style={{ color: isActive ? "var(--accent)" : "var(--text-muted)" }}>
                  Stage {st.step}
                </span>
                <Icon
                  size={16}
                  strokeWidth={1.5}
                  style={{ color: isActive ? "var(--text-primary)" : "var(--text-muted)" }}
                />
              </div>
              <div
                className="font-display text-lg font-medium mt-2"
                style={{ color: isActive ? "var(--text-primary)" : "var(--text-secondary)" }}
              >
                {st.name}
              </div>
              <div className="text-xs mt-1 leading-snug" style={{ color: "var(--text-muted)" }}>
                {st.engine}
              </div>
            </button>
          );
        })}
      </div>

      {/* Unboxed Asymmetric Stage Inspection Strip */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-4 space-y-2 lg:hairline-r lg:pr-8">
          <div className="font-mono-num text-xs" style={{ color: "var(--accent)" }}>
            Stage {active.step} — {active.name}
          </div>
          <h3 className="font-display text-2xl font-medium">{active.engine}</h3>
          <p className="text-sm leading-relaxed" style={{ color: "var(--text-secondary)" }}>
            {active.summary}
          </p>
          <div className="pt-4 hairline-t mt-4">
            <div className="text-xs" style={{ color: "var(--text-muted)" }}>
              {active.keyMetricLabel}
            </div>
            <div className="font-display font-mono-num text-2xl sm:text-3xl font-medium mt-1">
              {active.keyMetricValue}
            </div>
          </div>
        </div>

        <div className="lg:col-span-8 space-y-3">
          <div className="text-xs font-mono-num" style={{ color: "var(--text-muted)" }}>
            Causal execution specification
          </div>
          <ul className="divide-y divide-[var(--border-hairline)] hairline-t hairline-b">
            {active.facts.map((fact) => (
              <li
                key={fact}
                className="py-3.5 text-sm leading-relaxed"
                style={{ color: "var(--text-secondary)" }}
              >
                {fact}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
};
