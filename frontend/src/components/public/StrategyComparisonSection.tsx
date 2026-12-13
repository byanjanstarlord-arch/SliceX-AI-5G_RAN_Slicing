import React, { useState } from "react";

type TrafficRegime = "calm" | "surge" | "cascade";

interface StrategyProfile {
  name: string;
  mechanism: string;
  alloc: { URLLC: number; eMBB: number; mMTC: number };
  slaOutcome: string;
  slaOk: boolean;
  tradeOff: string;
}

const REGIMES: Record<
  TrafficRegime,
  {
    label: string;
    usableCap: number;
    demand: { URLLC: number; eMBB: number; mMTC: number };
    strategies: StrategyProfile[];
  }
> = {
  calm: {
    label: "Calm load (100 Mbps)",
    usableCap: 100,
    demand: { URLLC: 8, eMBB: 48, mMTC: 10 },
    strategies: [
      {
        name: "Static (25 / 60 / 15)",
        mechanism: "Fixed percentage split regardless of arrivals.",
        alloc: { URLLC: 25, eMBB: 60, mMTC: 15 },
        slaOutcome: "URLLC OK · All slices served",
        slaOk: true,
        tradeOff: "Matches or beats adaptive methods when traffic stays within fixed shares.",
      },
      {
        name: "Dynamic (Reactive)",
        mechanism: "Sizes tick t from t-1 observed demand + backlog drain.",
        alloc: { URLLC: 20, eMBB: 64, mMTC: 16 },
        slaOutcome: "URLLC OK · High utilization",
        slaOk: true,
        tradeOff: "Slightly tighter URLLC headroom during steady state.",
      },
      {
        name: "SliceX AI (LP + Safety)",
        mechanism: "P95 calm URLLC target + P50 eMBB/mMTC via HiGHS LP.",
        alloc: { URLLC: 22, eMBB: 62, mMTC: 16 },
        slaOutcome: "URLLC OK · Smooth low-churn split",
        slaOk: true,
        tradeOff: "No advantage needed in calm conditions; Static already performs well.",
      },
    ],
  },
  surge: {
    label: "Emergency surge + 40% damage (60 Mbps)",
    usableCap: 60,
    demand: { URLLC: 28, eMBB: 44, mMTC: 12 },
    strategies: [
      {
        name: "Static (25 / 60 / 15)",
        mechanism: "Fixed 25% of 60 Mbps yields 15 Mbps URLLC.",
        alloc: { URLLC: 15, eMBB: 36, mMTC: 9 },
        slaOutcome: "URLLC breach (-13 Mbps shortfall)",
        slaOk: false,
        tradeOff: "Cannot borrow eMBB capacity during emergencies.",
      },
      {
        name: "Dynamic (Reactive)",
        mechanism: "Reacts one tick late using prior 12 Mbps observation.",
        alloc: { URLLC: 14, eMBB: 36, mMTC: 10 },
        slaOutcome: "URLLC breach (1-tick reaction lag)",
        slaOk: false,
        tradeOff: "Drops emergency deadline packets before catching up.",
      },
      {
        name: "SliceX AI (LP + Safety)",
        mechanism: "Anticipates P99 surge, enforces M/M/1 floor, reclaims eMBB.",
        alloc: { URLLC: 30, eMBB: 20, mMTC: 10 },
        slaOutcome: "URLLC protected (Delay <= 10 ms)",
        slaOk: true,
        tradeOff: "Explicitly trades eMBB throughput and Jain fairness to protect emergency traffic.",
      },
    ],
  },
  cascade: {
    label: "Severe Multi-Tower Overload (35 Mbps)",
    usableCap: 35,
    demand: { URLLC: 42, eMBB: 45, mMTC: 15 },
    strategies: [
      {
        name: "Static (25 / 60 / 15)",
        mechanism: "Scales fixed shares to 35 Mbps.",
        alloc: { URLLC: 8.8, eMBB: 21, mMTC: 5.2 },
        slaOutcome: "URLLC breach (Physical exhaustion)",
        slaOk: false,
        tradeOff: "Fails completely under multi-tower cascade.",
      },
      {
        name: "Dynamic (Reactive)",
        mechanism: "Scales bounded minimums to 35 Mbps.",
        alloc: { URLLC: 15, eMBB: 14, mMTC: 6 },
        slaOutcome: "URLLC breach (Physical exhaustion)",
        slaOk: false,
        tradeOff: "Insufficient physical capacity.",
      },
      {
        name: "SliceX AI (LP + Safety)",
        mechanism: "Proportional bound scaling + logs Safety Floor infeasible.",
        alloc: { URLLC: 20, eMBB: 10, mMTC: 5 },
        slaOutcome: "Infeasible logged (Honest degradation)",
        slaOk: false,
        tradeOff: "Cannot invent spectrum: when physical capacity drops below demand, SliceX AI degrades too and logs infeasibility.",
      },
    ],
  },
};

export const StrategyComparisonSection: React.FC = () => {
  const [regime, setRegime] = useState<TrafficRegime>("surge");
  const current = REGIMES[regime];

  return (
    <div className="space-y-6">
      {/* Hairline Regime Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-4 hairline-b">
        <div className="flex flex-wrap items-center gap-1">
          {(["calm", "surge", "cascade"] as const).map((key) => {
            const active = regime === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => setRegime(key)}
                className="py-3 px-4 text-sm transition-colors cursor-pointer"
                style={{
                  borderBottom: active ? "2px solid var(--accent)" : "2px solid transparent",
                  color: active ? "var(--text-primary)" : "var(--text-muted)",
                  fontWeight: active ? 500 : 400,
                }}
              >
                {REGIMES[key].label}
              </button>
            );
          })}
        </div>

        <div className="font-mono-num text-xs py-2" style={{ color: "var(--text-muted)" }}>
          Offered demand: URLLC {current.demand.URLLC}M · eMBB {current.demand.eMBB}M · mMTC {current.demand.mMTC}M (Cap {current.usableCap} Mbps)
        </div>
      </div>

      {/* Comparative Horizontal Rows */}
      <div className="divide-y divide-[var(--border-hairline)] hairline-b">
        {current.strategies.map((st) => {
          const isAi = st.name.startsWith("SliceX");
          return (
            <div
              key={st.name}
              className="py-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center"
              style={{
                borderLeft: isAi ? "2px solid var(--accent)" : "2px solid transparent",
                paddingLeft: "16px",
              }}
            >
              <div className="lg:col-span-4 space-y-1">
                <div className="flex items-center gap-3">
                  <h3 className="font-display text-lg font-medium">{st.name}</h3>
                  <span
                    className="font-mono-num text-xs"
                    style={{ color: st.slaOk ? "var(--ok)" : "var(--fail)" }}
                  >
                    {st.slaOk ? "SLA satisfied" : "SLA breach"}
                  </span>
                </div>
                <p className="text-sm leading-relaxed" style={{ color: "var(--text-secondary)" }}>
                  {st.mechanism}
                </p>
              </div>

              <div className="lg:col-span-4 space-y-2">
                <div
                  className="h-7 rounded overflow-hidden flex font-mono-num text-[11px] font-medium text-white"
                  style={{ backgroundColor: "var(--bg-deepest)" }}
                >
                  <div
                    style={{
                      width: `${(st.alloc.URLLC / current.usableCap) * 100}%`,
                      backgroundColor: "var(--urllc)",
                    }}
                    className="flex items-center justify-center transition-[width] duration-300"
                  >
                    U:{st.alloc.URLLC}M
                  </div>
                  <div
                    style={{
                      width: `${(st.alloc.eMBB / current.usableCap) * 100}%`,
                      backgroundColor: "var(--embb)",
                    }}
                    className="flex items-center justify-center transition-[width] duration-300"
                  >
                    E:{st.alloc.eMBB}M
                  </div>
                  <div
                    style={{
                      width: `${(st.alloc.mMTC / current.usableCap) * 100}%`,
                      backgroundColor: "var(--mmtc)",
                      color: "#07140d",
                    }}
                    className="flex items-center justify-center transition-[width] duration-300"
                  >
                    M:{st.alloc.mMTC}M
                  </div>
                </div>
                <div className="font-mono-num text-xs" style={{ color: st.slaOk ? "var(--ok)" : "var(--fail)" }}>
                  {st.slaOutcome}
                </div>
              </div>

              <div className="lg:col-span-4 text-xs leading-relaxed" style={{ color: "var(--text-muted)" }}>
                <span style={{ color: "var(--text-secondary)" }} className="font-medium">
                  Trade-off:{" "}
                </span>
                {st.tradeOff}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
