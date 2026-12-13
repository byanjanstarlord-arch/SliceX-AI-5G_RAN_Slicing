import React from "react";
import { Eye, EyeOff } from "lucide-react";

interface CityMapLegendProps {
  visible: boolean;
  onToggle: () => void;
  highlightedElement?: string | null;
  onHighlightElement?: (key: string | null) => void;
}

const LEGEND_ITEMS: Array<{
  key: string;
  label: string;
  meaning: string;
  swatch: React.ReactNode;
}> = [
  {
    key: "healthy_tower",
    label: "Healthy tower",
    meaning: "Nominal capacity factor (100%) and URLLC delay <= 10 ms",
    swatch: <span className="w-3 h-3 rounded-full border-2 inline-block shrink-0" style={{ borderColor: "#4cc38a", backgroundColor: "var(--bg-card)" }} />,
  },
  {
    key: "degraded_tower",
    label: "Degraded tower",
    meaning: "Partial damage / noisy neighbour (capacity < 100%) or URLLC delay > 10 ms",
    swatch: <span className="w-3 h-3 rounded-full border-2 border-dashed inline-block shrink-0" style={{ borderColor: "#f59e0b", backgroundColor: "var(--bg-card)" }} />,
  },
  {
    key: "failed_tower",
    label: "Failed / critical tower",
    meaning: "Offline tower (0 Mbps usable) forcing traffic reassociation",
    swatch: <span className="w-3 h-3 rounded-full border-2 inline-flex items-center justify-center text-[8px] font-bold shrink-0" style={{ borderColor: "#e5484d", color: "#e5484d" }}>×</span>,
  },
  {
    key: "embb_steering",
    label: "eMBB steering action",
    meaning: "Blue dashed arc: aggregate eMBB offload (1.25x target cost; URLLC never steered)",
    swatch: <span className="w-5 border-t-2 border-dashed inline-block shrink-0" style={{ borderColor: "#3b82f6" }} />,
  },
  {
    key: "sla_breach_zone",
    label: "Zone outage / SLA breach",
    meaning: "Red zone highlight: URLLC breach (>10 ms) or allotted eMBB/mMTC slice outage",
    swatch: <span className="w-3.5 h-3 rounded-sm border inline-block shrink-0" style={{ borderColor: "#e5484d", backgroundColor: "rgba(229,72,77,0.18)" }} />,
  },
  {
    key: "sla_pass_zone",
    label: "Slice protected / SLA ok",
    meaning: "Green zone highlight: active slice demand satisfied with SliceX AI protection",
    swatch: <span className="w-3.5 h-3 rounded-sm border inline-block shrink-0" style={{ borderColor: "#4cc38a", backgroundColor: "rgba(76,195,138,0.15)" }} />,
  },
  {
    key: "coverage_ring",
    label: "Coverage ring",
    meaning: "Configured gNB coverage halo around each base station site",
    swatch: <span className="w-3.5 h-3.5 rounded-full border inline-block shrink-0 opacity-75" style={{ borderColor: "#4cc38a" }} />,
  },
  {
    key: "traffic_activity",
    label: "Aggregated traffic activity",
    meaning: "Animated dashed link showing aggregate zone-to-tower simulated demand flow",
    swatch: <span className="w-5 border-t border-dotted inline-block shrink-0" style={{ borderColor: "#a1a1a6" }} />,
  },
];

export const CityMapLegend: React.FC<CityMapLegendProps> = ({
  visible,
  onToggle,
  highlightedElement = null,
  onHighlightElement,
}) => {
  return (
    <div className="surface-card p-3 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-xs font-medium">Interactive City Map Legend</span>
          <span className="text-[11px]" style={{ color: "var(--text-muted)" }}>
            Hover or click an entry to highlight matching elements on both maps · Click any tower, zone, or blue steering arc to inspect
          </span>
        </div>
        <button
          type="button"
          onClick={onToggle}
          className="btn-secondary px-2.5 py-1 text-[11px] inline-flex items-center gap-1.5 shrink-0"
        >
          {visible ? <EyeOff size={13} strokeWidth={1.5} /> : <Eye size={13} strokeWidth={1.5} />}
          {visible ? "Hide Legend" : "Show Legend"}
        </button>
      </div>

      {visible && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 pt-1">
          {LEGEND_ITEMS.map((item) => {
            const active = highlightedElement === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => onHighlightElement?.(active ? null : item.key)}
                onMouseEnter={() => onHighlightElement?.(item.key)}
                onMouseLeave={() => onHighlightElement?.(null)}
                className="text-left p-2 rounded-lg transition-colors cursor-pointer flex items-start gap-2"
                style={{
                  backgroundColor: active ? "var(--bg-raised)" : "var(--bg-deepest)",
                  border: active ? "1px solid var(--accent)" : "1px solid var(--border-hairline)",
                }}
              >
                <span className="mt-0.5">{item.swatch}</span>
                <div className="min-w-0">
                  <div className="text-[11px] font-medium leading-tight">{item.label}</div>
                  <div className="text-[10px] mt-0.5 leading-snug" style={{ color: "var(--text-muted)" }}>
                    {item.meaning}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
