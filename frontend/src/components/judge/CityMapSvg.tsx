import React from "react";
import { BaseStation, CityTimelineTick, CityZone, SteeringActionItem } from "../../types/slicex";

interface CityMapSvgProps {
  title: string;
  subtitle: string;
  zones: CityZone[];
  stations: BaseStation[];
  tickData: CityTimelineTick | null;
  selectedTowerId: string | null;
  selectedZoneId: string | null;
  highlightedLegendKey?: string | null;
  isAiMap?: boolean;
  onSelectTower: (towerId: string) => void;
  onSelectZone: (zoneId: string) => void;
  onSelectSteeringAction?: (action: SteeringActionItem) => void;
}

export const CityMapSvg: React.FC<CityMapSvgProps> = ({
  title,
  subtitle,
  zones,
  stations,
  tickData,
  selectedTowerId,
  selectedZoneId,
  highlightedLegendKey = null,
  isAiMap = false,
  onSelectTower,
  onSelectZone,
  onSelectSteeringAction,
}) => {
  const stationMap = new Map(stations.map((s) => [s.station_id, s]));
  const uid = title.replace(/\W/g, "");

  return (
    <div className="surface-card p-3.5 flex flex-col gap-2.5">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-sm font-medium">{title}</span>
            <span
              className="font-mono-num text-[10px] px-1.5 py-0.5 rounded"
              style={{
                backgroundColor: isAiMap ? "rgba(56,189,248,0.14)" : "rgba(245,158,11,0.14)",
                color: isAiMap ? "#38bdf8" : "#f59e0b",
                border: isAiMap ? "1px solid rgba(56,189,248,0.3)" : "1px solid rgba(245,158,11,0.3)",
              }}
            >
              {isAiMap ? "FORECAST + SAFETY + STEERING" : "REACTIVE ALLOCATOR"}
            </span>
          </div>
          <div className="text-xs mt-0.5" style={{ color: "var(--text-muted)" }}>
            {subtitle}
          </div>
        </div>
        <span
          className="font-mono-num text-[10px] px-2 py-0.5 rounded"
          style={{
            backgroundColor: "var(--bg-raised)",
            color: "var(--text-muted)",
            border: "1px solid var(--border-hairline)",
          }}
        >
          SCHEMATIC CITY MODEL — NOT TO SCALE
        </span>
      </div>

      <div
        className="relative rounded-lg overflow-hidden"
        style={{ backgroundColor: "var(--bg-deepest)", border: "1px solid var(--border-hairline)" }}
      >
        <svg viewBox="0 0 1000 800" className="w-full h-auto block select-none" role="img" aria-label={title}>
          <defs>
            <pattern id={`grid-${uid}`} width="100" height="100" patternUnits="userSpaceOnUse">
              <path d="M 100 0 L 0 0 0 100" fill="none" stroke="rgba(161,161,166,0.08)" strokeWidth="1" />
            </pattern>
            <marker id={`arrow-${uid}`} viewBox="0 0 10 10" refX="7" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
              <path d="M 0 1 L 10 5 L 0 9 z" fill="#3b82f6" />
            </marker>
          </defs>
          <rect x="0" y="0" width="1000" height="800" fill={`url(#grid-${uid})`} />

          {/* Six City Zones (allotted per slice: eMBB = ITER & City Centre, mMTC = Rasulgarh & Patia, URLLC = SUM & NH-16) */}
          {zones.map((z) => {
            const zTick = tickData?.zones?.[z.zone_id];
            const hasAmb = (zTick?.ambulances ?? z.ambulances) > 0;
            const slaOk = zTick ? zTick.sla_ok : true;
            const isSel = selectedZoneId === z.zone_id;

            const zoneSlice: "URLLC" | "eMBB" | "mMTC" =
              zTick?.primary_slice ??
              (z.zone_id === "iter_campus" || z.zone_id === "city_centre"
                ? "eMBB"
                : z.zone_id === "rasulgarh" || z.zone_id === "patia_infocity"
                  ? "mMTC"
                  : "URLLC");

            // Compute slice demand & alloc locally as fallback for offline demo JSON too
            const servIds = zTick?.serving_towers ?? z.home_towers;
            let slDem = zTick?.slice_demand_mbps;
            let slAlloc = zTick?.slice_allocated_mbps;
            let slSteered = zTick?.slice_steered_mbps ?? 0;
            if (slDem === undefined || slAlloc === undefined) {
              slDem = servIds.reduce(
                (acc, tid) => acc + (tickData?.towers?.[tid]?.effective_demand_mbps?.[zoneSlice] ?? 0),
                0
              );
              slAlloc = servIds.reduce(
                (acc, tid) => acc + (tickData?.towers?.[tid]?.allocation_mbps?.[zoneSlice] ?? 0),
                0
              );
              slSteered =
                zoneSlice === "eMBB"
                  ? (tickData?.steering_actions ?? [])
                      .filter((sa) => servIds.includes(sa.source_tower_id))
                      .reduce((acc, sa) => acc + sa.steered_mbps, 0)
                  : 0;
            }

            const hasOutage =
              zTick?.slice_outage !== undefined
                ? zTick.slice_outage
                : zoneSlice === "URLLC"
                  ? servIds.length === 0 || (hasAmb && !slaOk)
                  : zoneSlice === "eMBB"
                    ? servIds.length === 0 || (slDem - slAlloc > 22 && slAlloc + slSteered < slDem * 0.82)
                    : servIds.length === 0 || (slDem - slAlloc > 15 && slAlloc < slDem * 0.8);

            const isSliceHealthy =
              !hasOutage &&
              (zTick?.slice_active ??
                (hasAmb ||
                  slSteered > 1 ||
                  (zoneSlice === "mMTC" && slDem >= 25) ||
                  (zTick && zTick.detected_event !== "normal")));

            let strokeCol = "rgba(161,161,166,0.22)";
            let fillCol = "rgba(161,161,166,0.04)";
            if (hasOutage) {
              strokeCol = "#e5484d";
              fillCol = "rgba(229,72,77,0.18)";
            } else if (isSliceHealthy) {
              strokeCol = "rgba(76,195,138,0.68)";
              fillCol = "rgba(76,195,138,0.10)";
            } else if (zTick && zTick.detected_event !== "normal") {
              strokeCol = "rgba(245,158,11,0.55)";
              fillCol = "rgba(245,158,11,0.07)";
            }

            const highlightZoneMatch =
              (highlightedLegendKey === "sla_breach_zone" && hasOutage) ||
              (highlightedLegendKey === "sla_pass_zone" && isSliceHealthy);

            const dimmed =
              highlightedLegendKey &&
              (highlightedLegendKey === "sla_breach_zone" || highlightedLegendKey === "sla_pass_zone") &&
              !highlightZoneMatch;

            const badgeLabel = hasOutage
              ? `${zoneSlice} OUTAGE`
              : zoneSlice === "URLLC" && hasAmb
                ? "SLA OK"
                : `${zoneSlice} OK`;

            return (
              <g
                key={z.zone_id}
                onClick={() => onSelectZone(z.zone_id)}
                className="cursor-pointer"
                opacity={dimmed ? 0.35 : 1}
              >
                <rect
                  x={z.x}
                  y={z.y}
                  width={z.width}
                  height={z.height}
                  rx={14}
                  fill={fillCol}
                  stroke={isSel ? "var(--accent)" : strokeCol}
                  strokeWidth={highlightZoneMatch ? 3.2 : hasOutage ? 2.6 : isSel ? 2.5 : 1.5}
                />
                <text
                  x={z.x + 14}
                  y={z.y + 24}
                  fill="var(--text-primary)"
                  fontSize="14"
                  fontWeight="600"
                >
                  {z.name.split(" (")[0]}
                </text>
                <text
                  x={z.x + 14}
                  y={z.y + 42}
                  fill={hasOutage ? "#fca5a5" : "var(--text-muted)"}
                  fontSize="10.5"
                  fontFamily="IBM Plex Mono, monospace"
                >
                  {zTick
                    ? zoneSlice === "URLLC"
                      ? `URLLC · Amb:${zTick.ambulances.toFixed(0)} · ${slAlloc.toFixed(0)}/${slDem.toFixed(0)}M`
                      : `${zoneSlice} · ${slAlloc.toFixed(0)}${slSteered > 0.5 ? `+${slSteered.toFixed(0)}` : ""}/${slDem.toFixed(0)}M · ${zTick.detected_event}`
                    : `${zoneSlice} · Pop:${(z.population / 1000).toFixed(0)}k`}
                </text>
                {(hasOutage || isSliceHealthy) && (
                  <g transform={`translate(${z.x + z.width - 96}, ${z.y + 11})`}>
                    <rect
                      width="84"
                      height="21"
                      rx="5"
                      fill={hasOutage ? "rgba(229,72,77,0.28)" : "rgba(76,195,138,0.18)"}
                      stroke={hasOutage ? "#e5484d" : "#4cc38a"}
                    />
                    <text
                      x="42"
                      y="14"
                      textAnchor="middle"
                      fill={hasOutage ? "#fca5a5" : "#4cc38a"}
                      fontSize="10"
                      fontFamily="IBM Plex Mono, monospace"
                      fontWeight="600"
                    >
                      {badgeLabel}
                    </text>
                  </g>
                )}

                {/* Aggregate zone-to-serving-tower animated traffic activity links */}
                {(zTick?.serving_towers ?? z.home_towers).map((tid) => {
                  const st = stationMap.get(tid);
                  if (!st) return null;
                  const tTick = tickData?.towers?.[tid];
                  const tDemand = tTick
                    ? tTick.effective_demand_mbps.URLLC + tTick.effective_demand_mbps.eMBB + tTick.effective_demand_mbps.mMTC
                    : 30;
                  const strokeW = Math.min(3.2, Math.max(1.1, tDemand / 45));
                  const trafficHighlight = highlightedLegendKey === "traffic_activity";
                  return (
                    <line
                      key={`${z.zone_id}-${tid}`}
                      x1={z.x + z.width * 0.5}
                      y1={z.y + z.height * 0.5}
                      x2={st.x}
                      y2={st.y}
                      stroke={trafficHighlight ? "#38bdf8" : "rgba(161,161,166,0.28)"}
                      strokeWidth={trafficHighlight ? strokeW + 1 : strokeW}
                      strokeDasharray="5 5"
                      className="city-traffic-flow"
                    />
                  );
                })}
              </g>
            );
          })}

          {/* eMBB Traffic Steering arcs (clickable!) */}
          {(tickData?.steering_actions ?? []).map((sa, idx) => {
            const src = stationMap.get(sa.source_tower_id);
            const dst = stationMap.get(sa.target_tower_id);
            if (!src || !dst) return null;
            const mx = (src.x + dst.x) / 2;
            const my = (src.y + dst.y) / 2 - 36;
            const steerHighlight = highlightedLegendKey === "embb_steering";
            return (
              <g
                key={`steer-${idx}`}
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectSteeringAction?.(sa);
                }}
                className="cursor-pointer"
              >
                <path
                  d={`M ${src.x} ${src.y} Q ${mx} ${my} ${dst.x} ${dst.y}`}
                  fill="none"
                  stroke="#3b82f6"
                  strokeWidth={steerHighlight ? 3.8 : 2.6}
                  strokeDasharray="6 4"
                  markerEnd={`url(#arrow-${uid})`}
                />
                {/* Invisible wider hit target for reliable clicking */}
                <path
                  d={`M ${src.x} ${src.y} Q ${mx} ${my} ${dst.x} ${dst.y}`}
                  fill="none"
                  stroke="transparent"
                  strokeWidth="16"
                />
                <rect
                  x={mx - 48}
                  y={my - 13}
                  width="96"
                  height="20"
                  rx="5"
                  fill="var(--bg-card)"
                  stroke="#3b82f6"
                  strokeWidth={steerHighlight ? 1.8 : 1.2}
                />
                <text
                  x={mx}
                  y={my + 1}
                  textAnchor="middle"
                  fill="#3b82f6"
                  fontSize="10.5"
                  fontFamily="IBM Plex Mono, monospace"
                  fontWeight="600"
                >
                  eMBB +{sa.steered_mbps.toFixed(1)}M ⓘ
                </text>
              </g>
            );
          })}

          {/* 10 gNB Tower Sites */}
          {stations.map((st) => {
            const tTick = tickData?.towers?.[st.station_id];
            const cf = tTick ? tTick.capacity_factor : st.capacity_factor;
            const usable = tTick ? tTick.usable_capacity_mbps : st.nominal_capacity_mbps * cf;
            const demandSum = tTick
              ? tTick.effective_demand_mbps.URLLC + tTick.effective_demand_mbps.eMBB + tTick.effective_demand_mbps.mMTC
              : 0;
            const isDamaged = cf > 0 && cf < 0.99;
            const isOffline = cf <= 0;
            const isOverloaded = demandSum > usable && usable > 0;
            const isSel = selectedTowerId === st.station_id;

            let ringColor = "#4cc38a";
            let statusType: "healthy_tower" | "degraded_tower" | "failed_tower" = "healthy_tower";
            if (isOffline) {
              ringColor = "#e5484d";
              statusType = "failed_tower";
            } else if (isDamaged || (tTick && tTick.urllc_p95_delay_ms > 10)) {
              ringColor = "#f59e0b";
              statusType = "degraded_tower";
            } else if (isOverloaded) {
              ringColor = "#38bdf8";
            }

            const uRatio = usable > 0 ? (tTick?.allocation_mbps.URLLC ?? 25) / usable : 0;
            const eRatio = usable > 0 ? (tTick?.allocation_mbps.eMBB ?? 60) / usable : 0;
            const mRatio = usable > 0 ? (tTick?.allocation_mbps.mMTC ?? 15) / usable : 0;

            // Emergency reservation markers on the 52px mini-bar
            const baselineMinRatio = usable > 0 ? Math.min(1, 20.0 / usable) : 0;
            const dynFloor = tTick?.required_floor_mbps ?? tTick?.safety_override?.required_floor_mbps ?? 0;
            const dynFloorRatio = usable > 0 && dynFloor > 0 ? Math.min(1, dynFloor / usable) : 0;
            const safetyTriggered = Boolean(tTick?.safety_override);

            const isTowerLegendDimmed =
              highlightedLegendKey &&
              ["healthy_tower", "degraded_tower", "failed_tower"].includes(highlightedLegendKey) &&
              highlightedLegendKey !== statusType;

            return (
              <g
                key={st.station_id}
                transform={`translate(${st.x}, ${st.y})`}
                onClick={() => onSelectTower(st.station_id)}
                className="cursor-pointer"
                opacity={isTowerLegendDimmed ? 0.35 : 1}
              >
                {/* Coverage / damage halo */}
                <circle
                  r={46}
                  fill="none"
                  stroke={highlightedLegendKey === "coverage_ring" ? "#38bdf8" : ringColor}
                  strokeWidth={highlightedLegendKey === "coverage_ring" ? 3 : isDamaged ? 2.5 : 1.5}
                  strokeDasharray={isDamaged ? "6 4" : undefined}
                  opacity={isOffline ? 0.35 : 0.78}
                />
                {/* Selection ring */}
                {isSel && <circle r={54} fill="none" stroke="var(--accent)" strokeWidth="2.5" />}

                {/* Safety override active badge on AI map */}
                {isAiMap && safetyTriggered && !isOffline && (
                  <g transform="translate(-26, -38)">
                    <rect width="52" height="14" rx="3" fill="rgba(56,189,248,0.22)" stroke="#38bdf8" strokeWidth="0.9" />
                    <text x="26" y="10" textAnchor="middle" fill="#38bdf8" fontSize="8.5" fontFamily="IBM Plex Mono, monospace" fontWeight="600">
                      FLOOR
                    </text>
                  </g>
                )}

                {/* Tower body */}
                <circle
                  r={22}
                  fill="var(--bg-card)"
                  stroke={ringColor}
                  strokeWidth={2.2}
                />

                {isOffline ? (
                  <g stroke="#e5484d" strokeWidth="2.5">
                    <line x1="-8" y1="-8" x2="8" y2="8" />
                    <line x1="8" y1="-8" x2="-8" y2="8" />
                  </g>
                ) : (
                  <text
                    y="4"
                    textAnchor="middle"
                    fill="var(--text-primary)"
                    fontSize="11"
                    fontFamily="IBM Plex Mono, monospace"
                    fontWeight="600"
                  >
                    {usable.toFixed(0)}M
                  </text>
                )}

                {/* Mini 3-slice stacked bar + baseline 20M dashed & dynamic floor marker */}
                {!isOffline && (
                  <g transform="translate(-28, 26)">
                    <rect width="56" height="7" rx="3" fill="var(--bg-raised)" />
                    <rect x="0" width={Math.max(0, 56 * uRatio)} height="7" rx="2" fill="#e5484d" />
                    <rect x={56 * uRatio} width={Math.max(0, 56 * eRatio)} height="7" fill="#3b82f6" />
                    <rect x={56 * (uRatio + eRatio)} width={Math.max(0, 56 * mRatio)} height="7" rx="2" fill="#22c55e" />
                    {/* 20 Mbps baseline reference tick */}
                    <line
                      x1={56 * baselineMinRatio}
                      y1={-2}
                      x2={56 * baselineMinRatio}
                      y2={9}
                      stroke="#ededed"
                      strokeWidth="1.2"
                      strokeDasharray="2 1"
                    />
                    {/* Dynamic safety floor marker (distinct cyan) */}
                    {isAiMap && dynFloorRatio > 0 && (
                      <line
                        x1={56 * dynFloorRatio}
                        y1={-3}
                        x2={56 * dynFloorRatio}
                        y2={10}
                        stroke="#38bdf8"
                        strokeWidth="1.8"
                      />
                    )}
                  </g>
                )}

                {/* Tower label */}
                <text
                  y={49}
                  textAnchor="middle"
                  fill="var(--text-primary)"
                  fontSize="11.5"
                  fontWeight="500"
                >
                  {st.name}
                </text>
                {tTick && (
                  <text
                    y={63}
                    textAnchor="middle"
                    fill={tTick.urllc_p95_delay_ms > 10 ? "#e5484d" : "var(--text-muted)"}
                    fontSize="10"
                    fontFamily="IBM Plex Mono, monospace"
                  >
                    {isOffline
                      ? "OFFLINE"
                      : `${tTick.urllc_p95_delay_ms.toFixed(1)}ms · ${tTick.allocation_mbps.URLLC.toFixed(0)}/${tTick.allocation_mbps.eMBB.toFixed(0)}/${tTick.allocation_mbps.mMTC.toFixed(0)}M`}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
};
