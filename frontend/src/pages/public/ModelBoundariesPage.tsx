import React from "react";
import { ArrowRight, ArrowUpRight, CheckCircle2, Clock } from "lucide-react";
import { ModelBoundariesSection } from "../../components/public/ModelBoundariesSection";

interface ModelBoundariesPageProps {
  onNavigatePath: (path: string) => void;
}

const ORAN_MAPPING = [
  {
    entity: "Near-RT RIC xApp (10 ms – 1 s loop)",
    slicexRole: "Optimization + Safety Controller + Per-Tick Steering",
    interfaceName: "E2 Service Model (E2SM-RC / E2SM-KPM)",
    status: "Conceptual mapping (local Python + HiGHS)",
  },
  {
    entity: "Non-RT RIC rApp (> 1 s policy & training)",
    slicexRole: "Random Forest Event Training & XGBoost Quantile Policy",
    interfaceName: "A1 Policy Intent & Enrichment Info",
    status: "Conceptual mapping (offline joblib artifacts)",
  },
  {
    entity: "3GPP NWDAF / PCF / NSSF",
    slicexRole: "Network Data Analytics, Policy Rules & Slice Selection",
    interfaceName: "SBI / Service-Based Interfaces",
    status: "Out of scope (external emergency trigger assumed)",
  },
  {
    entity: "E2 Node (O-CU / O-DU MAC Scheduler)",
    slicexRole: "20 ms SimPy Subframe FIFO Queue & Capacity Partition",
    interfaceName: "Physical PRB Allocation / MAC Scheduling",
    status: "Abstracted to continuous Mbps quotas + FIFO physics",
  },
];

const REGULATORY_CONTEXT = [
  {
    heading: "TRAI 2018 net-neutrality prohibitions",
    detail:
      "Paid fast-lanes or commercial prioritization for streaming/gaming apps are prohibited under India's non-discriminatory internet access framework.",
  },
  {
    heading: "Statutory emergency & specialised exceptions",
    detail:
      "Public safety, disaster response, telemedicine, and critical life-safety URLLC slices qualify as non-commercial public-interest exceptions when transparent and proportionate.",
  },
  {
    heading: "2026 draft 5G slicing regulatory framing",
    detail:
      "Aligns with emerging QoS-differentiated slicing oversight by enforcing auditable safety logs, explicit eMBB starvation floors, and transparent preemption justification.",
  },
];

export const ModelBoundariesPage: React.FC<ModelBoundariesPageProps> = ({ onNavigatePath }) => {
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
          05 — Scientific scope &amp; boundaries
        </div>
        <h1 className="font-display text-4xl sm:text-5xl font-medium leading-[1.06] tracking-[-0.03em]">
          Explicit TRL 4 Simulation Boundaries &amp; Path to Field Validation.
        </h1>
        <p className="text-base sm:text-lg leading-relaxed" style={{ color: "var(--text-secondary)" }}>
          Credible engineering starts with stating clearly what a prototype simulates, what it
          abstracts away, and what empirical steps stand between simulation and a live carrier
          O-RAN deployment.
        </p>
      </header>

      {/* Core Boundary Grid + Roadmap */}
      <section className="space-y-6">
        <h2 className="font-display text-2xl sm:text-3xl font-medium">
          Scope boundaries &amp; validation stages
        </h2>
        <ModelBoundariesSection />
      </section>

      {/* Simulated vs Out of Scope Comparison (Hairline 2-Col Ledger) */}
      <section className="grid grid-cols-1 lg:grid-cols-2 hairline-t hairline-b divide-y lg:divide-y-0 lg:divide-x divide-[var(--border-hairline)]">
        <div className="py-8 lg:pr-10 space-y-4">
          <div className="flex items-center gap-2 font-mono-num text-xs" style={{ color: "var(--ok)" }}>
            <CheckCircle2 size={15} strokeWidth={1.5} />
            Implemented &amp; verified in this platform
          </div>
          <ul className="divide-y divide-[var(--border-hairline)] hairline-t text-sm leading-relaxed" style={{ color: "var(--text-secondary)" }}>
            <li className="py-3.5">
              Deterministic trace generation across 6 synthetic zones, 10 gNBs, AR(1) temporal noise,
              and immutable baseline vs SliceX AI paired comparisons.
            </li>
            <li className="py-3.5">
              Real-time SimPy discrete-event 20 ms subframe FIFO queues enforcing strict Mbit flow
              conservation and noisy-neighbour cross-slice interference leakage.
            </li>
            <li className="py-3.5">
              Scikit-learn Random Forest (300 trees, 13 causal features) + XGBoost quantile trees
              (P50/P90/P99 + interpolated P95) + HiGHS 15-variable LP + deterministic M/M/1 safety.
            </li>
            <li className="py-3.5">
              Non-emergency neighbour eMBB steering (load &gt; 0.78, cost factor 1.25x) and moving
              ambulance route pre-reservation (&gt;36 Mbps headroom).
            </li>
          </ul>
        </div>

        <div className="py-8 lg:pl-10 space-y-4">
          <div className="flex items-center gap-2 font-mono-num text-xs" style={{ color: "var(--warn)" }}>
            <Clock size={15} strokeWidth={1.5} />
            Explicitly out of scope (future phases)
          </div>
          <ul className="divide-y divide-[var(--border-hairline)] hairline-t text-sm leading-relaxed" style={{ color: "var(--text-secondary)" }}>
            <li className="py-3.5">
              Physical RF channel effects: fading, MIMO beamforming, BLER, HARQ retransmissions, and
              discrete Physical Resource Block (PRB) grid allocation.
            </li>
            <li className="py-3.5">
              5G Core control plane (AMF, SMF, UPF, NSSF, PCF) signaling delays and subscriber
              authentication.
            </li>
            <li className="py-3.5">
              Live carrier OSS/CDR feeds, GIS terrain propagation maps, hospital EMS partnerships,
              or commercial operator trials (no real-world deployments are claimed).
            </li>
            <li className="py-3.5">
              Active O-RAN E2/A1 protocol termination with commercial CU/DU hardware.
            </li>
          </ul>
        </div>
      </section>

      {/* O-RAN & 3GPP Conceptual Architecture Mapping */}
      <section className="space-y-4">
        <div className="space-y-1">
          <h2 className="font-display text-2xl sm:text-3xl font-medium">
            Conceptual O-RAN Alliance &amp; 3GPP architecture mapping
          </h2>
          <p className="text-sm" style={{ color: "var(--text-secondary)" }}>
            How each SliceX AI software module maps cleanly into standardized telecom control loops
            when transitioning toward ns-3 5G-LENA and O-RAN SC integration.
          </p>
        </div>

        <div className="overflow-x-auto hairline-t hairline-b">
          <table className="w-full text-left text-xs sm:text-sm border-collapse">
            <thead>
              <tr className="hairline-b font-mono-num text-xs" style={{ color: "var(--text-muted)" }}>
                <th className="py-3.5 pr-4 font-medium">Standard component</th>
                <th className="py-3.5 px-4 font-medium">Mapped SliceX AI responsibility</th>
                <th className="py-3.5 px-4 font-medium">Interface</th>
                <th className="py-3.5 pl-4 font-medium">Current status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-hairline)]">
              {ORAN_MAPPING.map((row) => (
                <tr key={row.entity}>
                  <td className="py-4 pr-4 font-medium">{row.entity}</td>
                  <td className="py-4 px-4" style={{ color: "var(--text-secondary)" }}>{row.slicexRole}</td>
                  <td className="py-4 px-4 font-mono-num text-xs" style={{ color: "var(--accent)" }}>{row.interfaceName}</td>
                  <td className="py-4 pl-4 text-xs" style={{ color: "var(--text-muted)" }}>{row.status}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Policy & Net Neutrality Context */}
      <section className="space-y-6">
        <div className="space-y-1">
          <h2 className="font-display text-2xl sm:text-3xl font-medium">
            Telecom governance &amp; emergency preemption context
          </h2>
          <p className="text-sm" style={{ color: "var(--text-secondary)" }}>
            Why SliceX AI restricts aggressive throttling and steering strictly to safety-critical
            public emergencies with auditable override logs.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 hairline-t hairline-b divide-y md:divide-y-0 md:divide-x divide-[var(--border-hairline)]">
          {REGULATORY_CONTEXT.map((item) => (
            <div key={item.heading} className="py-6 md:px-6 first:pl-0 last:pr-0 space-y-2">
              <div className="text-base font-medium">{item.heading}</div>
              <p className="text-sm leading-relaxed" style={{ color: "var(--text-secondary)" }}>
                {item.detail}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Footer CTA */}
      <footer className="hairline-t pt-10 flex flex-wrap items-center justify-between gap-6">
        <div>
          <div className="font-mono-num text-xs" style={{ color: "var(--text-muted)" }}>
            Verify directly in the simulator
          </div>
          <div className="font-display text-2xl font-medium mt-1">
            Inspect every constraint &amp; failure sweep in Bhubaneswar Judge Mode
          </div>
        </div>
        <div className="flex flex-wrap gap-3">
          <a
            href="/app/judge-mode"
            onClick={(e) => handleLink(e, "/app/judge-mode")}
            className="btn-primary inline-flex items-center gap-2 px-5 h-11 text-sm"
          >
            Launch Judge Mode
            <ArrowUpRight size={15} strokeWidth={1.5} />
          </a>
          <a
            href="/research"
            onClick={(e) => handleLink(e, "/research")}
            className="btn-secondary inline-flex items-center gap-2 px-5 h-11 text-sm"
          >
            Review benchmarks
            <ArrowRight size={15} strokeWidth={1.5} />
          </a>
        </div>
      </footer>
    </div>
  );
};
