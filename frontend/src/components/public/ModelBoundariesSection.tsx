import React from "react";

const BOUNDARIES = [
  {
    aspect: "Traffic & city scale",
    status: "Synthetic & schematic",
    detail:
      "The 6-zone, 10-gNB Bhubaneswar city map (1000 x 800 m) is explicitly not to scale. Populations, 4K streams (scaled /1000), and IoT bursts are synthetic defaults.",
  },
  {
    aspect: "RAN resource & queue model",
    status: "Abstract Mbps + SimPy",
    detail:
      "Models per-slice Mbps quotas over 20 ms subframe FIFO queues (1,500 B packets) and fixed propagation baselines—not physical PRBs, 3GPP PHY/MAC/HARQ, or channel fading.",
  },
  {
    aspect: "5G Core & slice admission",
    status: "Out of scope",
    detail:
      "AMF, SMF, UPF, PCF, and NSSF are not emulated; emergency declaration flags are treated as external inputs to the RAN scheduler.",
  },
  {
    aspect: "O-RAN RIC integration",
    status: "Proposed architecture",
    detail:
      "Mapping to Near-RT RIC xApp (E2 interface) and Non-RT RIC rApp (A1 policy) is conceptual guidance, not a connected hardware RIC.",
  },
];

const ROADMAP = [
  { stage: "01", title: "Current simulation", note: "TRL 4 SimPy + City Twin", active: true },
  { stage: "02", title: "ns-3 / 5G-LENA", note: "PHY/MAC/HARQ cross-check", active: false },
  { stage: "03", title: "E2 telemetry", note: "Live KPM metric ingestion", active: false },
  { stage: "04", title: "O-RAN testbed", note: "Near-RT RIC xApp + Open5GS", active: false },
  { stage: "05", title: "Future pilot", note: "Private 5G / disaster agency", active: false },
];

export const ModelBoundariesSection: React.FC = () => {
  return (
    <div className="space-y-12">
      {/* 2x2 Architectural Hairline Boundary Ledger */}
      <div className="grid grid-cols-1 md:grid-cols-2 hairline-t hairline-b divide-y md:divide-x divide-[var(--border-hairline)]">
        {BOUNDARIES.map((b, idx) => (
          <div
            key={b.aspect}
            className={`py-6 ${idx % 2 === 0 ? "md:pr-8" : "md:pl-8"} space-y-2`}
          >
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-base font-medium">{b.aspect}</h3>
              <span className="font-mono-num text-xs" style={{ color: "var(--text-muted)" }}>
                {b.status}
              </span>
            </div>
            <p className="text-sm leading-relaxed" style={{ color: "var(--text-secondary)" }}>
              {b.detail}
            </p>
          </div>
        ))}
      </div>

      {/* Horizontal 5-Node Baseline Validation Track */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <h3 className="font-display text-lg font-medium">
            Validation progression toward O-RAN testbed
          </h3>
          <span className="font-mono-num" style={{ color: "var(--text-muted)" }}>
            Stage 01 active in this release · Stages 02–05 planned
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 hairline-t divide-y sm:divide-y-0 sm:divide-x divide-[var(--border-hairline)]">
          {ROADMAP.map((step) => (
            <div key={step.stage} className="pt-4 pb-2 sm:px-4 first:pl-0 last:pr-0 space-y-1.5">
              <div className="flex items-center justify-between font-mono-num text-xs">
                <span style={{ color: step.active ? "var(--ok)" : "var(--text-muted)" }}>
                  {step.stage} · {step.active ? "Completed" : "Planned"}
                </span>
                <span
                  className="w-2 h-2 rounded-full"
                  style={{ backgroundColor: step.active ? "var(--ok)" : "var(--border-strong)" }}
                />
              </div>
              <div className="text-sm font-medium">{step.title}</div>
              <div className="text-xs leading-snug" style={{ color: "var(--text-muted)" }}>
                {step.note}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
