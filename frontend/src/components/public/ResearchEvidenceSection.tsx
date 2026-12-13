import React from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { ArrowUpRight } from "lucide-react";
import { PublicEvidenceState } from "../../lib/publicData";
import { ProvenanceBadge } from "../shared/ProvenanceBadge";

interface ResearchEvidenceSectionProps {
  evidence: PublicEvidenceState;
  onNavigatePath: (path: string) => void;
}

export const ResearchEvidenceSection: React.FC<ResearchEvidenceSectionProps> = ({
  evidence,
  onNavigatePath,
}) => {
  const cellAgg = evidence.cellBenchmark?.aggregate;
  const cityCyclone = evidence.cityBenchmark?.scenarios?.cyclone_day?.variants;

  const hasMeasured = Boolean(cellAgg && cityCyclone);

  const chartData = (evidence.cellBenchmark?.per_test || []).map((t: any) => ({
    test: t.test_id,
    Static: Number(t.summary.static.emergency_continuity_pct.mean.toFixed(1)),
    Dynamic: Number(t.summary.dynamic.emergency_continuity_pct.mean.toFixed(1)),
    "SliceX AI": Number(t.summary.slicex_ai.emergency_continuity_pct.mean.toFixed(1)),
  }));

  return (
    <div className="space-y-10">
      {/* Live Provenance Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <ProvenanceBadge
            kind={hasMeasured ? "multi_seed" : "configured"}
            customText={
              hasMeasured
                ? `LIVE MEASURED · ${evidence.cellBenchmark?.num_seeds ?? 5} SEEDS`
                : "AWAITING LIVE BENCHMARK RUN"
            }
          />
          {evidence.cellBenchmark?.benchmark_id && (
            <span className="font-mono-num text-xs" style={{ color: "var(--text-muted)" }}>
              Artifact {evidence.cellBenchmark.benchmark_id} · Real paired-seed output
            </span>
          )}
        </div>
      </div>

      {/* Unboxed Architectural Stat Rail (strictly live measured data) */}
      {cellAgg && cityCyclone ? (
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 hairline-t hairline-b divide-y md:divide-y-0 md:divide-x divide-[var(--border-hairline)] font-mono-num">
          <div className="py-5 px-4 first:pl-0">
            <div className="font-sans text-xs" style={{ color: "var(--text-muted)" }}>Cyclone continuity</div>
            <div className="text-2xl sm:text-3xl font-medium mt-1.5" style={{ color: "var(--ok)" }}>
              {cityCyclone.slicex_ai.emergency_continuity_pct.mean.toFixed(2)}%
            </div>
            <div className="text-xs mt-1" style={{ color: "var(--text-secondary)" }}>
              vs {cityCyclone.dynamic.emergency_continuity_pct.mean.toFixed(1)}% Dynamic ({evidence.cityBenchmark?.num_seeds ?? 3} seeds)
            </div>
          </div>

          <div className="py-5 px-4">
            <div className="font-sans text-xs" style={{ color: "var(--text-muted)" }}>X1–X10 continuity</div>
            <div className="text-2xl sm:text-3xl font-medium mt-1.5" style={{ color: "var(--accent)" }}>
              {cellAgg.slicex_ai.emergency_continuity_pct.mean.toFixed(2)}%
            </div>
            <div className="text-xs mt-1" style={{ color: "var(--text-secondary)" }}>
              vs {cellAgg.dynamic.emergency_continuity_pct.mean.toFixed(1)}% Dynamic ({evidence.cellBenchmark?.num_seeds ?? 5} seeds)
            </div>
          </div>

          <div className="py-5 px-4">
            <div className="font-sans text-xs" style={{ color: "var(--text-muted)" }}>Longest outage</div>
            <div className="text-2xl sm:text-3xl font-medium mt-1.5">
              {cellAgg.slicex_ai.longest_outage_s.mean.toFixed(2)} s
            </div>
            <div className="text-xs mt-1" style={{ color: "var(--text-secondary)" }}>
              vs {cellAgg.dynamic.longest_outage_s.mean.toFixed(2)} s Dynamic
            </div>
          </div>

          <div className="py-5 px-4">
            <div className="font-sans text-xs" style={{ color: "var(--text-muted)" }}>URLLC packet loss</div>
            <div className="text-2xl sm:text-3xl font-medium mt-1.5">
              {cellAgg.slicex_ai.urllc_packet_loss_pct.mean.toFixed(2)}%
            </div>
            <div className="text-xs mt-1" style={{ color: "var(--text-secondary)" }}>
              vs {cellAgg.dynamic.urllc_packet_loss_pct.mean.toFixed(2)}% Dynamic
            </div>
          </div>

          <div className="py-5 px-4">
            <div className="font-sans text-xs" style={{ color: "var(--text-muted)" }}>eMBB donor load</div>
            <div className="text-2xl sm:text-3xl font-medium mt-1.5" style={{ color: "var(--embb)" }}>
              {cellAgg.slicex_ai.embb_throughput_mbps.mean.toFixed(1)} Mbps
            </div>
            <div className="text-xs mt-1" style={{ color: "var(--text-secondary)" }}>
              vs {cellAgg.dynamic.embb_throughput_mbps.mean.toFixed(1)} Dynamic
            </div>
          </div>

          <div className="py-5 px-4 last:pr-0">
            <div className="font-sans text-xs" style={{ color: "var(--text-muted)" }}>Jain fairness</div>
            <div className="text-2xl sm:text-3xl font-medium mt-1.5">
              {cellAgg.slicex_ai.jain_fairness_index.mean.toFixed(4)}
            </div>
            <div className="text-xs mt-1" style={{ color: "var(--text-secondary)" }}>
              vs {cellAgg.dynamic.jain_fairness_index.mean.toFixed(4)} Dynamic
            </div>
          </div>
        </div>
      ) : (
        <div className="py-6 text-xs hairline-t hairline-b" style={{ color: "var(--text-muted)" }}>
          No live multi-seed benchmark artifacts recorded yet. Run the Cell X1–X10 or City Twin benchmark in the platform Benchmark Centre to populate live measurements.
        </div>
      )}

      {/* Main Chart Moment */}
      {chartData.length > 0 && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-medium">
                X1–X10 cell-level emergency continuity by scenario (%)
              </h3>
              <p className="text-xs mt-0.5" style={{ color: "var(--text-muted)" }}>
                Paired-seed comparison across 10 gNBs under identical UE mobility, arrivals, and radio interference constants.
              </p>
            </div>
            <div className="flex items-center gap-4 text-xs font-mono-num">
              <span className="flex items-center gap-1.5" style={{ color: "var(--text-muted)" }}>
                <span className="w-2.5 h-2.5 rounded-sm bg-[#64748b]" /> Static
              </span>
              <span className="flex items-center gap-1.5" style={{ color: "var(--text-secondary)" }}>
                <span className="w-2.5 h-2.5 rounded-sm bg-[#f59e0b]" /> Dynamic
              </span>
              <span className="flex items-center gap-1.5" style={{ color: "var(--accent)" }}>
                <span className="w-2.5 h-2.5 rounded-sm bg-[#38bdf8]" /> SliceX AI
              </span>
              <a
                href="/research"
                onClick={(e) => {
                  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                  e.preventDefault();
                  onNavigatePath("/research");
                }}
                className="btn-secondary px-3 py-1.5 text-xs inline-flex items-center gap-1"
              >
                Full research
                <ArrowUpRight size={13} strokeWidth={1.5} />
              </a>
            </div>
          </div>

          <div className="h-[330px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 12, right: 8, left: -12, bottom: 0 }}>
                <CartesianGrid stroke="rgba(163,169,184,0.1)" strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="test" tick={{ fill: "#7a8296", fontSize: 11 }} axisLine={false} tickLine={false} />
                <YAxis domain={[0, 105]} tick={{ fill: "#7a8296", fontSize: 11 }} unit="%" axisLine={false} tickLine={false} />
                <Tooltip
                  formatter={(v: any, name: string) => [`${Number(v).toFixed(1)}%`, name]}
                  contentStyle={{
                    backgroundColor: "var(--bg-card)",
                    border: "1px solid var(--border-strong)",
                    borderRadius: "8px",
                    fontSize: "12px",
                  }}
                />
                <Bar dataKey="Static" fill="#525b6e" radius={[2, 2, 0, 0]} />
                <Bar dataKey="Dynamic" fill="#d97706" radius={[2, 2, 0, 0]} />
                <Bar dataKey="SliceX AI" fill="#38bdf8" radius={[2, 2, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}
    </div>
  );
};
