import React from "react";
import { ArrowUpRight, MapPin, Radio } from "lucide-react";

interface EnvironmentsShowcaseProps {
  onNavigatePath: (path: string) => void;
}

export const EnvironmentsShowcase: React.FC<EnvironmentsShowcaseProps> = ({ onNavigatePath }) => {
  const handleLink = (e: React.MouseEvent<HTMLAnchorElement>, path: string) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    onNavigatePath(path);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 hairline-t hairline-b divide-y lg:divide-y-0 lg:divide-x divide-[var(--border-hairline)]">
      {/* Environment 01: Bhubaneswar City Digital Twin */}
      <div className="py-8 lg:pr-10 flex flex-col justify-between gap-8">
        <div className="space-y-5">
          <div className="flex items-center justify-between">
            <span className="font-mono-num text-xs" style={{ color: "var(--accent)" }}>
              01 · Minute-scale twin replay
            </span>
            <MapPin size={16} strokeWidth={1.5} style={{ color: "var(--text-muted)" }} />
          </div>

          <h3 className="font-display text-2xl sm:text-3xl font-medium">
            Bhubaneswar City Digital Twin
          </h3>
          <p className="text-sm sm:text-base leading-relaxed" style={{ color: "var(--text-secondary)" }}>
            Builds one immutable arrival trace across 6 synthetic zones and 10 gNB tower sites,
            then replays Static, Dynamic Reactive, and SliceX AI side-by-side over synchronized
            timeline scrubbers, P50/P90/P99 forecast cones, and counterfactual What-If sweeps.
          </p>

          <dl className="grid grid-cols-2 gap-y-4 gap-x-6 pt-4 hairline-t text-xs font-mono-num">
            <div>
              <dt style={{ color: "var(--text-muted)" }} className="font-sans">Topology</dt>
              <dd className="font-medium text-sm mt-0.5 text-[var(--text-primary)]">
                6 zones · 10 gNBs (100 Mbps)
              </dd>
            </div>
            <div>
              <dt style={{ color: "var(--text-muted)" }} className="font-sans">Time step</dt>
              <dd className="font-medium text-sm mt-0.5 text-[var(--text-primary)]">
                1 tick = 1 min (64–72 ticks)
              </dd>
            </div>
            <div>
              <dt style={{ color: "var(--text-muted)" }} className="font-sans">AI mechanisms</dt>
              <dd className="font-medium text-sm mt-0.5 text-[var(--text-primary)]">
                RF + XGBoost + eMBB steer
              </dd>
            </div>
            <div>
              <dt style={{ color: "var(--text-muted)" }} className="font-sans">Audit exports</dt>
              <dd className="font-medium text-sm mt-0.5 text-[var(--text-primary)]">
                Decision timeline + PDF/CSV
              </dd>
            </div>
          </dl>
        </div>

        <div className="flex items-center justify-between gap-4 pt-2">
          <span className="font-mono-num text-xs" style={{ color: "var(--text-muted)" }}>
            /app/judge-mode
          </span>
          <a
            href="/app/judge-mode"
            onClick={(e) => handleLink(e, "/app/judge-mode")}
            className="btn-primary px-4 h-10 text-sm inline-flex items-center gap-2"
          >
            Open Judge Mode
            <ArrowUpRight size={15} strokeWidth={1.5} />
          </a>
        </div>
      </div>

      {/* Environment 02: Cell-Level Network Lab */}
      <div className="py-8 lg:pl-10 flex flex-col justify-between gap-8">
        <div className="space-y-5">
          <div className="flex items-center justify-between">
            <span className="font-mono-num text-xs" style={{ color: "var(--ok)" }}>
              02 · 20 ms subframe SimPy lockstep
            </span>
            <Radio size={16} strokeWidth={1.5} style={{ color: "var(--text-muted)" }} />
          </div>

          <h3 className="font-display text-2xl sm:text-3xl font-medium">
            Cell-Level Live Network Lab
          </h3>
          <p className="text-sm sm:text-base leading-relaxed" style={{ color: "var(--text-secondary)" }}>
            Executes paired <code>DualLockstepABEngine</code> simulation with 75–180 moving UEs,
            3/10/20 gNBs, ambulance waypoint route pre-reservation (36 Mbps), live WebSocket
            telemetry streaming, and instant fault injection across X1–X10 scenarios.
          </p>

          <dl className="grid grid-cols-2 gap-y-4 gap-x-6 pt-4 hairline-t text-xs font-mono-num">
            <div>
              <dt style={{ color: "var(--text-muted)" }} className="font-sans">Topology presets</dt>
              <dd className="font-medium text-sm mt-0.5 text-[var(--text-primary)]">
                3, 10, or 20 gNBs · 75–180 UEs
              </dd>
            </div>
            <div>
              <dt style={{ color: "var(--text-muted)" }} className="font-sans">Subframe tick</dt>
              <dd className="font-medium text-sm mt-0.5 text-[var(--text-primary)]">
                0.5 s / 25 x 20 ms FIFO
              </dd>
            </div>
            <div>
              <dt style={{ color: "var(--text-muted)" }} className="font-sans">Mobility loop</dt>
              <dd className="font-medium text-sm mt-0.5 text-[var(--text-primary)]">
                Handover &amp; pre-reservation
              </dd>
            </div>
            <div>
              <dt style={{ color: "var(--text-muted)" }} className="font-sans">Controls</dt>
              <dd className="font-medium text-sm mt-0.5 text-[var(--text-primary)]">
                Fault toggles &amp; tower kill
              </dd>
            </div>
          </dl>
        </div>

        <div className="flex items-center justify-between gap-4 pt-2">
          <span className="font-mono-num text-xs" style={{ color: "var(--text-muted)" }}>
            /app/lab
          </span>
          <a
            href="/app/lab"
            onClick={(e) => handleLink(e, "/app/lab")}
            className="btn-secondary px-4 h-10 text-sm inline-flex items-center gap-2"
          >
            Open Cell-Level Lab
            <ArrowUpRight size={15} strokeWidth={1.5} />
          </a>
        </div>
      </div>
    </div>
  );
};
