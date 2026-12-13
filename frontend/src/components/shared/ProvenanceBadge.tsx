import React from "react";

export type ProvenanceKind =
  | "live"
  | "single_run"
  | "multi_seed"
  | "reference"
  | "offline_copy"
  | "configured"
  | "ml"
  | "fallback";

const STYLES: Record<ProvenanceKind, { label: string; bg: string; fg: string; border: string }> = {
  live: {
    label: "LIVE TELEMETRY · SIMULATED",
    bg: "rgba(76, 195, 138, 0.12)",
    fg: "#4cc38a",
    border: "rgba(76, 195, 138, 0.32)",
  },
  single_run: {
    label: "SIMULATED · SINGLE RUN",
    bg: "rgba(56, 189, 248, 0.12)",
    fg: "#38bdf8",
    border: "rgba(56, 189, 248, 0.30)",
  },
  multi_seed: {
    label: "SIMULATED · MULTI-SEED",
    bg: "rgba(56, 189, 248, 0.12)",
    fg: "#38bdf8",
    border: "rgba(56, 189, 248, 0.30)",
  },
  reference: {
    label: "SOURCE REFERENCE (PRD §30)",
    bg: "rgba(245, 158, 11, 0.12)",
    fg: "#f59e0b",
    border: "rgba(245, 158, 11, 0.32)",
  },
  offline_copy: {
    label: "OFFLINE COPY — SAVED SIMULATION OUTPUT",
    bg: "rgba(229, 72, 77, 0.14)",
    fg: "#e5484d",
    border: "rgba(229, 72, 77, 0.36)",
  },
  configured: {
    label: "CONFIGURED TARGET",
    bg: "rgba(161, 161, 166, 0.12)",
    fg: "var(--text-secondary)",
    border: "var(--border-strong)",
  },
  ml: {
    label: "ML MODEL ACTIVE",
    bg: "rgba(76, 195, 138, 0.12)",
    fg: "#4cc38a",
    border: "rgba(76, 195, 138, 0.30)",
  },
  fallback: {
    label: "RULE-BASED FALLBACK",
    bg: "rgba(245, 158, 11, 0.12)",
    fg: "#f59e0b",
    border: "rgba(245, 158, 11, 0.32)",
  },
};

export const ProvenanceBadge: React.FC<{ kind: ProvenanceKind; customText?: string }> = ({ kind, customText }) => {
  const st = STYLES[kind];
  return (
    <span
      className="font-mono-num inline-flex items-center gap-1.5 px-2 py-0.5 text-[11px] font-medium rounded"
      style={{ backgroundColor: st.bg, color: st.fg, border: `1px solid ${st.border}` }}
    >
      <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: st.fg }} />
      {customText ?? st.label}
    </span>
  );
};
