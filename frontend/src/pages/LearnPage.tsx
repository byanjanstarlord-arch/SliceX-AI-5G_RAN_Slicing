import React from "react";
import { BookOpen, Cpu, GitCommitHorizontal, Scale, ShieldAlert } from "lucide-react";
import { ProvenanceBadge } from "../components/shared/ProvenanceBadge";

export const LearnPage: React.FC = () => {
  return (
    <div className="space-y-6 max-w-5xl">
      <div>
        <div className="flex items-center gap-2.5 flex-wrap">
          <h1 className="text-2xl font-semibold tracking-tight">Technical Guide, Lineage &amp; Model Boundaries</h1>
          <ProvenanceBadge kind="configured" customText="TRL 4 RESEARCH PROTOTYPE" />
        </div>
        <p className="text-xs mt-1" style={{ color: "var(--text-secondary)" }}>
          Engineering reference, source attributions, mathematical formulation, and explicit scientific scope boundaries for hackathon and peer review.
        </p>
      </div>

      {/* 1. Lineage & Credits */}
      <div className="surface-card p-4 space-y-2.5">
        <h2 className="text-sm font-medium flex items-center gap-2">
          <GitCommitHorizontal size={16} strokeWidth={1.5} style={{ color: "var(--accent)" }} />
          Project Lineage &amp; Credits
        </h2>
        <ul className="text-xs space-y-1.5 list-disc pl-5" style={{ color: "var(--text-secondary)" }}>
          <li>
            <strong>Original SliceSim Simulator (2019):</strong> Credited in source project documentation to{" "}
            <em>Abdurrahman Dilma&ccedil;</em> and <em>Muhammed Emin G&uuml;re</em> (Bo&#287;azi&ccedil;i University, 2019), advised by <em>Prof. Tuna Tu&#287;cu</em>. Preserved untouched in <code>Slicesim/</code> and <code>examples/</code>.
          </li>
          <li>
            <strong>Earlier SliceSim Study (2021&ndash;22):</strong> Credited to <em>Prateek Patil, Adnan Ladji, Yash Mahale, and Suraj Baddi</em> (KLE Technological University, 2021&ndash;22).
          </li>
          <li>
            <strong>SliceX AI Architecture, City Twin, Quantile + LP Pipeline &amp; Benchmarks:</strong> Credited in the source Judge Prep Guide &amp; PRD v2.0 to <em>Team SliceNet</em>, cleanly rebuilt end-to-end with verified evidence isolation.
          </li>
        </ul>
      </div>

      {/* 2. Closed-loop mathematical pipeline */}
      <div className="surface-card p-4 space-y-3">
        <h2 className="text-sm font-medium flex items-center gap-2">
          <Cpu size={16} strokeWidth={1.5} style={{ color: "var(--accent)" }} />
          Closed-Loop Architecture: Detect &rarr; Forecast &rarr; Optimise &rarr; Protect
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
          <div className="surface-raised p-3 space-y-1">
            <div className="font-medium">1. Causal Event Detection</div>
            <p style={{ color: "var(--text-secondary)" }}>
              300-tree class-balanced Random Forest inspecting 13 relative features built solely from prior ticks (t&minus;1 or earlier) across 7 operational states (normal operation, ambulance burst, streaming burst, IoT burst, population surge, tower damage, tower failure).
            </p>
          </div>
          <div className="surface-raised p-3 space-y-1">
            <div className="font-medium">2. Quantile Demand Forecasting (P50&ndash;P99)</div>
            <p style={{ color: "var(--text-secondary)" }}>
              350-tree XGBoost quantile regressors predicting scale-invariant delta over prior observed demand across P50, P90, P95, and P99. Tail quantiles (P95/P99) size URLLC risk targets without waiting a full reactive tick.
            </p>
          </div>
          <div className="surface-raised p-3 space-y-1">
            <div className="font-medium">3. HiGHS Constrained Linear Program</div>
            <p style={{ color: "var(--text-secondary)" }}>
              15-variable LP per tower solved deterministically via <code>scipy.optimize.linprog(method=&quot;highs&quot;)</code>, minimizing asymmetric slice deficit penalties (URLLC weight 100 vs eMBB 10 vs mMTC 4), surplus fairness dispersion, and tick-to-tick allocation churn.
            </p>
          </div>
          <div className="surface-raised p-3 space-y-1">
            <div className="font-medium">4. Deterministic Safety Controller &amp; Steering</div>
            <p style={{ color: "var(--text-secondary)" }}>
              Applies closed-form M/M/1 queueing latency floor for URLLC using donor reclamation strictly in priority order (eMBB headroom first, then mMTC headroom). Offloadable eMBB streams can steer to neighbor towers at 1.25 Mbps cost/Mbps; URLLC is never steered.
            </p>
          </div>
        </div>
      </div>

      {/* 3. Fairness Rules */}
      <div className="surface-card p-4 space-y-2.5">
        <h2 className="text-sm font-medium flex items-center gap-2">
          <Scale size={16} strokeWidth={1.5} style={{ color: "var(--accent)" }} />
          Scientific Fairness &amp; Evidence Integrity
        </h2>
        <ul className="text-xs space-y-1.5 list-disc pl-5" style={{ color: "var(--text-secondary)" }}>
          <li>All allocators (Static 25/60/15, Dynamic Reactive, and SliceX AI) evaluate over identical precomputed per-tick <code>TraceTick[]</code> or lockstep cell arrivals/faults.</li>
          <li>Paired Wilcoxon signed-rank tests, paired t-tests, 95% confidence intervals, and Cohen&apos;s d are computed on matched seeds.</li>
          <li>Non-significant or adverse cases (such as X9 cascade multi-gNB physical capacity deficit) are reported transparently alongside gains.</li>
          <li>Historical source PRD Section 30 numbers are labeled <code>SOURCE REFERENCE</code> and never substituted for newly measured run outputs.</li>
        </ul>
      </div>

      {/* 4. Explicit TRL 4 Limitations */}
      <div className="surface-card p-4 space-y-2.5">
        <h2 className="text-sm font-medium flex items-center gap-2">
          <ShieldAlert size={16} strokeWidth={1.5} style={{ color: "var(--warn)" }} />
          TRL 4 Scope Boundaries &amp; Honest Limitations
        </h2>
        <ul className="text-xs space-y-1.5 list-disc pl-5" style={{ color: "var(--text-secondary)" }}>
          <li>Software discrete-event queueing simulator (SimPy 20 ms subframe steps, 1,500 B packets); does not emulate full 3GPP PHY/MAC/HARQ or physical RF fading channels.</li>
          <li>Bhubaneswar 6-zone 10-gNB map (1000 &times; 800 m) is explicitly a schematic model (<strong>NOT TO SCALE</strong>) using synthetic baseline populations and event curves.</li>
          <li>City-scale eMBB calculations apply explicit <code>/1000</code> demand scaling so 100 Mbps gNBs encounter realistic congestion rather than saturating identically at 100%.</li>
          <li>Proposed O-RAN Near-RT RIC xApp / Non-RT RIC rApp architecture illustrates deployment separation rather than an attached live RIC endpoint.</li>
        </ul>
      </div>

      {/* 5. Navigation Summary */}
      <div className="surface-card p-4 flex items-center gap-3 text-xs" style={{ color: "var(--text-secondary)" }}>
        <BookOpen size={16} strokeWidth={1.5} style={{ color: "var(--accent)" }} />
        <span>
          For a live 60-second hackathon demonstration, open <strong>Bhubaneswar Judge Mode</strong>, select <strong>Cyclone Day</strong>, click <strong>Run Judge Demo</strong>, inspect the SUM Hospital / NH16 Corridor key moments, and compare Static/Dynamic against SliceX AI.
        </span>
      </div>
    </div>
  );
};
