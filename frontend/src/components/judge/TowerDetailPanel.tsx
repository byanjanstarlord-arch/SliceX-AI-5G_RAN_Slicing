import React from "react";
import { AlertTriangle, CheckCircle2, ShieldAlert, X } from "lucide-react";
import { BaseStation, CityTowerTick, CityZone, SliceId } from "../../types/slicex";
import { SliceBadge } from "../shared/SliceBadge";

interface TowerDetailPanelProps {
  station: BaseStation;
  zone?: CityZone | null;
  aiTowerTick: CityTowerTick | null;
  baseTowerTick: CityTowerTick | null;
  baselineLabel: string;
  safetyFloorMbps?: number;
  riskTargetUrllcMbps?: number;
  tickLabel?: string;
  onClose?: () => void;
}

const SLICES: SliceId[] = ["URLLC", "eMBB", "mMTC"];

export const TowerDetailPanel: React.FC<TowerDetailPanelProps> = ({
  station,
  zone,
  aiTowerTick,
  baseTowerTick,
  baselineLabel,
  safetyFloorMbps,
  riskTargetUrllcMbps,
  tickLabel = "Current Tick",
  onClose,
}) => {
  const usableAi = aiTowerTick?.usable_capacity_mbps ?? station.nominal_capacity_mbps * station.capacity_factor;
  const usableBase = baseTowerTick?.usable_capacity_mbps ?? usableAi;
  const cf = aiTowerTick?.capacity_factor ?? station.capacity_factor;

  const aiAllocSum = aiTowerTick
    ? aiTowerTick.allocation_mbps.URLLC + aiTowerTick.allocation_mbps.eMBB + aiTowerTick.allocation_mbps.mMTC
    : 0;
  const baseAllocSum = baseTowerTick
    ? baseTowerTick.allocation_mbps.URLLC + baseTowerTick.allocation_mbps.eMBB + baseTowerTick.allocation_mbps.mMTC
    : 0;

  const aiUtilPct = usableAi > 0 ? (aiAllocSum / usableAi) * 100 : 0;
  const baseUtilPct = usableBase > 0 ? (baseAllocSum / usableBase) * 100 : 0;

  const baselineUrllcMin = 20.0;
  const dynamicFloor =
    safetyFloorMbps ??
    aiTowerTick?.required_floor_mbps ??
    aiTowerTick?.safety_override?.required_floor_mbps ??
    baselineUrllcMin;

  const currentUrllcAlloc = aiTowerTick?.allocation_mbps?.URLLC ?? 0;
  const forecastEmergencyReq =
    riskTargetUrllcMbps ??
    aiTowerTick?.forecast?.URLLC?.p99 ??
    aiTowerTick?.forecast?.URLLC?.p95 ??
    0;
  const remainingCap = Math.max(0, usableAi - aiAllocSum);

  const aiUnmetBySlice: Record<SliceId, number> = {
    URLLC: Math.max(0, (aiTowerTick?.effective_demand_mbps?.URLLC ?? 0) - (aiTowerTick?.allocation_mbps?.URLLC ?? 0)),
    eMBB: Math.max(0, (aiTowerTick?.effective_demand_mbps?.eMBB ?? 0) - (aiTowerTick?.embb_delivered_mbps ?? aiTowerTick?.allocation_mbps?.eMBB ?? 0)),
    mMTC: Math.max(0, (aiTowerTick?.effective_demand_mbps?.mMTC ?? 0) - (aiTowerTick?.mmtc_delivered_mbps ?? aiTowerTick?.allocation_mbps?.mMTC ?? 0)),
  };
  const baseUnmetBySlice: Record<SliceId, number> = {
    URLLC: Math.max(0, (baseTowerTick?.effective_demand_mbps?.URLLC ?? 0) - (baseTowerTick?.allocation_mbps?.URLLC ?? 0)),
    eMBB: Math.max(0, (baseTowerTick?.effective_demand_mbps?.eMBB ?? 0) - (baseTowerTick?.embb_delivered_mbps ?? baseTowerTick?.allocation_mbps?.eMBB ?? 0)),
    mMTC: Math.max(0, (baseTowerTick?.effective_demand_mbps?.mMTC ?? 0) - (baseTowerTick?.mmtc_delivered_mbps ?? baseTowerTick?.allocation_mbps?.mMTC ?? 0)),
  };
  const aiTotalUnmet = aiUnmetBySlice.URLLC + aiUnmetBySlice.eMBB + aiUnmetBySlice.mMTC;
  const baseTotalUnmet = baseUnmetBySlice.URLLC + baseUnmetBySlice.eMBB + baseUnmetBySlice.mMTC;

  const locationLabel = zone ? zone.name : station.zone_id || "Bhubaneswar Twin";
  const barMax = Math.max(usableAi, station.nominal_capacity_mbps, dynamicFloor, currentUrllcAlloc, 25);

  return (
    <div className="surface-card p-4 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3 pb-3 hairline-b">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-xs font-semibold uppercase tracking-wide" style={{ color: "var(--accent)" }}>
              Tower Bandwidth &amp; Emergency Reservation Inspector
            </span>
            <span className="font-mono-num text-[11px] px-2 py-0.5 rounded surface-raised">
              {tickLabel}
            </span>
          </div>
          <div className="mt-1 flex items-center gap-3 flex-wrap">
            <h3 className="text-base font-semibold">Tower: {station.name}</h3>
            <span className="font-mono-num text-xs" style={{ color: "var(--text-muted)" }}>
              {station.station_id} · Location: {locationLabel}
            </span>
          </div>
        </div>

        {onClose && (
          <button type="button" onClick={onClose} className="p-1.5 btn-secondary" aria-label="Close tower details">
            <X size={15} strokeWidth={1.5} />
          </button>
        )}
      </div>

      {/* Capacity & Utilization Header */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
        <div className="surface-raised p-2.5">
          <div className="text-[10px]" style={{ color: "var(--text-muted)" }}>Nominal Capacity</div>
          <div className="font-mono-num text-sm font-semibold mt-0.5">
            {station.nominal_capacity_mbps.toFixed(0)} Mbps
          </div>
        </div>
        <div className="surface-raised p-2.5">
          <div className="text-[10px]" style={{ color: "var(--text-muted)" }}>Usable Capacity</div>
          <div
            className="font-mono-num text-sm font-semibold mt-0.5"
            style={{ color: cf <= 0 ? "var(--fail)" : cf < 0.99 ? "var(--warn)" : "var(--ok)" }}
          >
            {usableAi.toFixed(1)} Mbps ({(cf * 100).toFixed(0)}%)
          </div>
        </div>
        <div className="surface-raised p-2.5">
          <div className="text-[10px]" style={{ color: "var(--text-muted)" }}>Tower Utilization (AI vs Base)</div>
          <div className="font-mono-num text-sm font-semibold mt-0.5">
            {aiUtilPct.toFixed(1)}% vs {baseUtilPct.toFixed(1)}%
          </div>
        </div>
        <div className="surface-raised p-2.5">
          <div className="text-[10px]" style={{ color: "var(--text-muted)" }}>Unmet Demand (AI vs Base)</div>
          <div
            className="font-mono-num text-sm font-semibold mt-0.5"
            style={{ color: aiTotalUnmet < baseTotalUnmet ? "var(--ok)" : "var(--text-primary)" }}
          >
            {aiTotalUnmet.toFixed(1)} vs {baseTotalUnmet.toFixed(1)} Mbps
          </div>
        </div>
      </div>

      {/* Bandwidth Redistribution Comparison Table */}
      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="hairline-b text-left" style={{ color: "var(--text-muted)" }}>
              <th className="py-1.5 pr-3">Metric / Slice</th>
              <th className="py-1.5 px-2 text-right">{baselineLabel}</th>
              <th className="py-1.5 px-2 text-right">SliceX AI</th>
              <th className="py-1.5 px-2 text-right">AI &minus; Baseline</th>
              <th className="py-1.5 pl-2 text-right">Demand (Raw / Eff)</th>
            </tr>
          </thead>
          <tbody className="font-mono-num">
            {SLICES.map((sl) => {
              const aiVal = aiTowerTick?.allocation_mbps?.[sl] ?? 0;
              const baseVal = baseTowerTick?.allocation_mbps?.[sl] ?? 0;
              const diff = aiVal - baseVal;
              const rawDem = aiTowerTick?.raw_demand_mbps?.[sl] ?? 0;
              const effDem = aiTowerTick?.effective_demand_mbps?.[sl] ?? rawDem;
              return (
                <tr key={sl} className="hairline-b">
                  <td className="py-2 pr-3 font-sans">
                    <div className="flex items-center gap-2">
                      <SliceBadge sliceId={sl} />
                      <span style={{ color: "var(--text-secondary)" }}>allocation</span>
                    </div>
                  </td>
                  <td className="py-2 px-2 text-right">{baseVal.toFixed(2)} Mbps</td>
                  <td className="py-2 px-2 text-right font-semibold">{aiVal.toFixed(2)} Mbps</td>
                  <td
                    className="py-2 px-2 text-right font-semibold"
                    style={{
                      color:
                        sl === "URLLC"
                          ? diff >= 0
                            ? "var(--ok)"
                            : "var(--warn)"
                          : diff >= 0
                            ? "#38bdf8"
                            : "var(--text-secondary)",
                    }}
                  >
                    {diff >= 0 ? "+" : ""}
                    {diff.toFixed(2)} Mbps
                  </td>
                  <td className="py-2 pl-2 text-right">
                    {rawDem.toFixed(2)} / {effDem.toFixed(2)} Mbps
                  </td>
                </tr>
              );
            })}
            <tr className="hairline-b">
              <td className="py-2 pr-3 font-sans" style={{ color: "var(--text-secondary)" }}>
                Unmet demand (total)
              </td>
              <td className="py-2 px-2 text-right">{baseTotalUnmet.toFixed(2)} Mbps</td>
              <td className="py-2 px-2 text-right font-semibold">{aiTotalUnmet.toFixed(2)} Mbps</td>
              <td
                className="py-2 px-2 text-right"
                style={{ color: aiTotalUnmet <= baseTotalUnmet ? "var(--ok)" : "var(--warn)" }}
              >
                {(aiTotalUnmet - baseTotalUnmet) >= 0 ? "+" : ""}
                {(aiTotalUnmet - baseTotalUnmet).toFixed(2)} Mbps
              </td>
              <td className="py-2 pl-2 text-right" style={{ color: "var(--text-muted)" }}>
                U:{aiUnmetBySlice.URLLC.toFixed(1)} · E:{aiUnmetBySlice.eMBB.toFixed(1)} · M:{aiUnmetBySlice.mMTC.toFixed(1)}
              </td>
            </tr>
            <tr>
              <td className="py-2 pr-3 font-sans" style={{ color: "var(--text-secondary)" }}>
                URLLC P95 Delay / Loss
              </td>
              <td className="py-2 px-2 text-right">
                {(baseTowerTick?.urllc_p95_delay_ms ?? 0).toFixed(2)} ms · {(baseTowerTick?.urllc_loss_pct ?? 0).toFixed(2)}%
              </td>
              <td
                className="py-2 px-2 text-right font-semibold"
                style={{ color: (aiTowerTick?.urllc_p95_delay_ms ?? 0) <= 10 ? "var(--ok)" : "var(--fail)" }}
              >
                {(aiTowerTick?.urllc_p95_delay_ms ?? 0).toFixed(2)} ms · {(aiTowerTick?.urllc_loss_pct ?? 0).toFixed(2)}%
              </td>
              <td className="py-2 px-2 text-right">
                {((aiTowerTick?.urllc_p95_delay_ms ?? 0) - (baseTowerTick?.urllc_p95_delay_ms ?? 0)).toFixed(2)} ms
              </td>
              <td className="py-2 pl-2 text-right" style={{ color: "var(--text-muted)" }}>
                SLA &le; 10 ms, &lt; 0.5%
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      {/* Emergency Resource Reservation Section */}
      <div className="surface-raised p-3.5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShieldAlert size={15} strokeWidth={1.6} style={{ color: "var(--urllc)" }} />
            <span className="text-xs font-semibold">Emergency Resource Reservation (SliceX AI)</span>
          </div>
          <span className="font-mono-num text-[11px] flex items-center gap-1" style={{ color: aiTowerTick?.feasible !== false ? "var(--ok)" : "var(--fail)" }}>
            {aiTowerTick?.feasible !== false ? <CheckCircle2 size={12} /> : <AlertTriangle size={12} />}
            {aiTowerTick?.feasible !== false ? "Safety Floor Feasible" : "Safety Floor Infeasible"}
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs font-mono-num">
          <div className="surface-card p-2">
            <div className="text-[10px] font-sans" style={{ color: "var(--text-muted)" }}>Baseline URLLC Min</div>
            <div className="font-semibold mt-0.5">{baselineUrllcMin.toFixed(2)} Mbps</div>
          </div>
          <div className="surface-card p-2">
            <div className="text-[10px] font-sans" style={{ color: "var(--text-muted)" }}>Dynamic Safety Floor</div>
            <div className="font-semibold mt-0.5" style={{ color: "var(--accent)" }}>
              {dynamicFloor.toFixed(2)} Mbps
            </div>
          </div>
          <div className="surface-card p-2">
            <div className="text-[10px] font-sans" style={{ color: "var(--text-muted)" }}>Current URLLC Alloc</div>
            <div className="font-semibold mt-0.5" style={{ color: "var(--urllc)" }}>
              {currentUrllcAlloc.toFixed(2)} Mbps
            </div>
          </div>
          <div className="surface-card p-2">
            <div className="text-[10px] font-sans" style={{ color: "var(--text-muted)" }}>Forecast Emergency Req</div>
            <div className="font-semibold mt-0.5">{forecastEmergencyReq.toFixed(2)} Mbps</div>
          </div>
          <div className="surface-card p-2">
            <div className="text-[10px] font-sans" style={{ color: "var(--text-muted)" }}>Remaining Capacity</div>
            <div className="font-semibold mt-0.5">{remainingCap.toFixed(2)} Mbps</div>
          </div>
        </div>

        {/* Visual gauge separating 20 Mbps dashed baseline from dynamic safety floor */}
        <div className="space-y-1.5">
          <div className="relative h-6 rounded-md overflow-hidden" style={{ backgroundColor: "var(--bg-deepest)", border: "1px solid var(--border-hairline)" }}>
            {/* Usable capacity region */}
            <div
              className="absolute inset-y-0 left-0 opacity-20"
              style={{
                width: `${Math.min(100, (usableAi / barMax) * 100)}%`,
                backgroundColor: "#4cc38a",
              }}
            />
            {/* Current URLLC allocation bar */}
            <div
              className="absolute inset-y-1 left-0 rounded-r"
              style={{
                width: `${Math.min(100, (currentUrllcAlloc / barMax) * 100)}%`,
                backgroundColor: "var(--urllc)",
                opacity: 0.85,
              }}
            />
            {/* Dashed 20 Mbps baseline reference marker */}
            <div
              className="absolute inset-y-0 border-l-2 border-dashed"
              style={{
                left: `${Math.min(99, (baselineUrllcMin / barMax) * 100)}%`,
                borderColor: "#ededed",
              }}
              title={`Configured URLLC Baseline Guarantee: ${baselineUrllcMin} Mbps`}
            />
            {/* Distinct Dynamic Safety Floor marker */}
            {dynamicFloor > 0 && (
              <div
                className="absolute inset-y-0 border-l-2"
                style={{
                  left: `${Math.min(99, (dynamicFloor / barMax) * 100)}%`,
                  borderColor: "#38bdf8",
                }}
                title={`Dynamic Safety Floor: ${dynamicFloor.toFixed(2)} Mbps`}
              />
            )}
          </div>
          <div className="flex flex-wrap items-center gap-4 text-[11px] font-mono-num" style={{ color: "var(--text-muted)" }}>
            <span className="flex items-center gap-1.5">
              <span className="w-3 h-2 rounded-xs inline-block" style={{ backgroundColor: "var(--urllc)" }} />
              URLLC Alloc ({currentUrllcAlloc.toFixed(1)} Mbps)
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-3 border-t-2 border-dashed inline-block" style={{ borderColor: "#ededed" }} />
              Baseline Guarantee (20.0 Mbps)
            </span>
            <span className="flex items-center gap-1.5" style={{ color: "#38bdf8" }}>
              <span className="w-3 border-t-2 inline-block" style={{ borderColor: "#38bdf8" }} />
              Dynamic Safety Floor ({dynamicFloor.toFixed(1)} Mbps)
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
