import React from "react";
import { ArrowRight, Info, X } from "lucide-react";
import { BaseStation, CityTowerTick, SteeringActionItem } from "../../types/slicex";

interface SteeringDetailPanelProps {
  action: SteeringActionItem;
  sourceStation?: BaseStation | null;
  targetStation?: BaseStation | null;
  sourceTower: CityTowerTick | null;
  targetTower: CityTowerTick | null;
  onClose: () => void;
}

export const SteeringDetailPanel: React.FC<SteeringDetailPanelProps> = ({
  action,
  sourceStation,
  targetStation,
  sourceTower,
  targetTower,
  onClose,
}) => {
  const srcBefore = action.source_headroom_before_mbps;
  const srcAfter =
    action.source_headroom_after_mbps !== undefined
      ? action.source_headroom_after_mbps
      : srcBefore !== undefined
        ? srcBefore + action.steered_mbps
        : undefined;

  const dstBefore = action.target_headroom_before_mbps;
  const dstAfter = action.target_headroom_after_mbps;

  const currentSrcCapHeadroom = sourceTower
    ? sourceTower.usable_capacity_mbps -
      (sourceTower.allocation_mbps.URLLC + sourceTower.allocation_mbps.eMBB + sourceTower.allocation_mbps.mMTC)
    : null;
  const currentDstCapHeadroom = targetTower
    ? targetTower.usable_capacity_mbps -
      (targetTower.allocation_mbps.URLLC + targetTower.allocation_mbps.eMBB + targetTower.allocation_mbps.mMTC)
    : null;

  return (
    <div className="surface-card p-4 space-y-3 border" style={{ borderColor: "rgba(59,130,246,0.45)" }}>
      <div className="flex flex-wrap items-start justify-between gap-2 pb-2.5 hairline-b">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold uppercase tracking-wide" style={{ color: "#3b82f6" }}>
              eMBB TRAFFIC STEERING
            </span>
            <span className="font-mono-num text-[11px] px-2 py-0.5 rounded surface-raised">
              Tick T+{action.tick}m
            </span>
          </div>
          <div className="mt-1.5 flex items-center gap-2 text-sm font-semibold">
            <span>{sourceStation?.name ?? action.source_tower_id}</span>
            <ArrowRight size={15} style={{ color: "#3b82f6" }} />
            <span>{targetStation?.name ?? action.target_tower_id}</span>
          </div>
        </div>

        <button type="button" onClick={onClose} className="p-1.5 btn-secondary" aria-label="Close steering details">
          <X size={15} strokeWidth={1.5} />
        </button>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs font-mono-num">
        <div className="surface-raised p-2.5">
          <div className="text-[10px] font-sans" style={{ color: "var(--text-muted)" }}>Demand Moved</div>
          <div className="text-sm font-semibold mt-0.5" style={{ color: "#3b82f6" }}>
            {action.steered_mbps.toFixed(2)} Mbps
          </div>
        </div>
        <div className="surface-raised p-2.5">
          <div className="text-[10px] font-sans" style={{ color: "var(--text-muted)" }}>Target Resource Cost</div>
          <div className="text-sm font-semibold mt-0.5">
            1.25x ({action.target_cost_mbps.toFixed(2)} Mbps)
          </div>
        </div>
        <div className="surface-raised p-2.5">
          <div className="text-[10px] font-sans" style={{ color: "var(--text-muted)" }}>Source Forecast Headroom</div>
          <div className="text-sm font-semibold mt-0.5">
            {srcBefore !== undefined && srcAfter !== undefined
              ? `${srcBefore.toFixed(1)} → ${srcAfter.toFixed(1)} Mbps`
              : currentSrcCapHeadroom !== null
                ? `${currentSrcCapHeadroom.toFixed(1)} Mbps remaining`
                : "N/A"}
          </div>
        </div>
        <div className="surface-raised p-2.5">
          <div className="text-[10px] font-sans" style={{ color: "var(--text-muted)" }}>Target Forecast Headroom</div>
          <div className="text-sm font-semibold mt-0.5">
            {dstBefore !== undefined && dstAfter !== undefined
              ? `${dstBefore.toFixed(1)} → ${dstAfter.toFixed(1)} Mbps`
              : currentDstCapHeadroom !== null
                ? `${currentDstCapHeadroom.toFixed(1)} Mbps remaining`
                : "N/A"}
          </div>
        </div>
      </div>

      <div className="surface-raised p-3 text-xs space-y-1.5">
        <div>
          <strong>Reason:</strong> {action.reason}
        </div>
        <div className="flex items-start gap-2 pt-1 hairline-t" style={{ color: "var(--text-secondary)" }}>
          <Info size={14} className="shrink-0 mt-0.5" style={{ color: "#3b82f6" }} />
          <span>
            <strong>Only eMBB demand is eligible for this steering mechanism. URLLC is never steered.</strong>{" "}
            This models aggregate slice-level eMBB demand offloading between neighbouring towers (at 1.25x radio cost), distinct from individual UE radio mobility and handover.
          </span>
        </div>
      </div>
    </div>
  );
};
