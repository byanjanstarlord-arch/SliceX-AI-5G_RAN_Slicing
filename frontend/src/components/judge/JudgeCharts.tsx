import React, { useMemo, useState } from "react";
import {
  Area,
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  BaseStation,
  CityRunResult,
  CityTimelineTick,
  CityZone,
  DecisionRecord,
  SliceId,
} from "../../types/slicex";
import { SLICE_META } from "../../lib/sliceTokens";

interface KeyMoment {
  tick: number;
  event_id: string;
  event_type: string;
  title: string;
  target_zone_id?: string | null;
  target_tower_id?: string | null;
}

const SHORT_EVENT_TAG: Record<string, string> = {
  streaming_burst: "4K Burst",
  tower_damage: "Tower Dmg",
  tower_failure: "Tower Fail",
  iot_burst: "IoT Storm",
  ambulance_burst: "Ambulances",
  population_surge: "Pop Surge",
  noisy_neighbour: "Noisy RF",
};

export const ForecastConeChart: React.FC<{
  run: CityRunResult;
  towerId: string;
  sliceId: SliceId;
  currentTick: number;
  keyMoments?: KeyMoment[];
  stations?: BaseStation[];
  onSelectTick?: (tick: number) => void;
}> = ({ run, towerId, sliceId, currentTick, keyMoments = [], stations = [], onSelectTick }) => {
  const [inspectedTick, setInspectedTick] = useState<number | null>(null);
  const activeInspectTick = inspectedTick ?? currentTick;

  const towerName = stations.find((s) => s.station_id === towerId)?.name ?? towerId;

  const data = useMemo(
    () =>
      run.timeline.map((t) => {
        const tw = t.towers[towerId];
        const fc = tw?.forecast?.[sliceId] ?? { p50: 0, p90: 0, p95: 0, p99: 0 };
        const p50 = Number((fc.p50 ?? 0).toFixed(2));
        const p90 = Number((fc.p90 ?? p50).toFixed(2));
        const p95 = Number((fc.p95 ?? p90).toFixed(2));
        const p99 = Number((fc.p99 ?? p95).toFixed(2));
        const actual = Number((tw?.raw_demand_mbps?.[sliceId] ?? 0).toFixed(2));
        const alloc = Number((tw?.allocation_mbps?.[sliceId] ?? 0).toFixed(2));
        const isOffline = (tw?.capacity_factor ?? 1) <= 0;
        const obsStatus =
          t.tick === 0
            ? "cold_start"
            : isOffline
              ? "tower_offline"
              : actual === 0
                ? "zero_demand"
                : "observed";

        return {
          tick: t.tick,
          actual,
          p50,
          p90,
          p95,
          p99,
          bandBase: p50,
          band50_90: Number(Math.max(0, p90 - p50).toFixed(2)),
          band90_99: Number(Math.max(0, p99 - p90).toFixed(2)),
          allocated: alloc,
          obsStatus,
          forecastSource: tw?.forecast_source ?? "ml",
        };
      }),
    [run, towerId, sliceId]
  );

  const inspectedRow = data[activeInspectTick] ?? data[0] ?? null;
  const inspectedDecision: DecisionRecord | undefined = useMemo(() => {
    return run.decision_records.find((d) => d.tick === activeInspectTick && d.tower_id === towerId) ||
      run.decision_records.find((d) => d.tick === activeInspectTick);
  }, [run.decision_records, activeInspectTick, towerId]);

  const reasonText = useMemo(() => {
    if (inspectedDecision?.risk_target?.reasons?.[sliceId]) {
      return inspectedDecision.risk_target.reasons[sliceId];
    }
    if (sliceId !== "URLLC") {
      return `P50 median selected for ${sliceId} planning (${inspectedRow?.forecastSource ?? "ml"}).`;
    }
    if ((inspectedRow?.p90 ?? 0) >= 19.0) {
      return "P99 tail selected: P90 URLLC forecast reached >= 19.0 Mbps surge threshold.";
    }
    return "P95 selected in calm regime; switches to P99 if RF emergency flag or P90 >= 19.0 Mbps triggers.";
  }, [inspectedDecision, sliceId, inspectedRow]);

  const selectedRiskQuantile =
    sliceId === "URLLC"
      ? reasonText.includes("P99")
        ? "P99"
        : "P95"
      : "P50";

  return (
    <div className="surface-card p-4 space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="text-sm font-medium">
            Quantile Forecast Cone — {towerName} ({sliceId})
          </h3>
          <p className="text-xs" style={{ color: "var(--text-muted)" }}>
            Causal P50 / P90 / P95 / P99 predictions from prior ticks (&le; t-1) vs realized demand at tick t (Mbps). Click any tick point to inspect.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-[11px] font-mono-num">
          <span style={{ color: SLICE_META[sliceId].color }}>● Realized</span>
          <span style={{ color: "#38bdf8" }}>— P99 Tail</span>
          <span style={{ color: "#7dd3fc" }}>-- P95</span>
          <span style={{ color: "#a5b4fc" }}>·· P90</span>
          <span style={{ color: "var(--text-secondary)" }}>-- P50 Median</span>
          <span style={{ color: "#4cc38a" }}>— Allocated</span>
        </div>
      </div>

      <div className="h-[275px]">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart
            data={data}
            margin={{ top: 18, right: 16, left: 4, bottom: 0 }}
            onClick={(state: any) => {
              const clicked = state?.activeLabel;
              if (typeof clicked === "number") {
                setInspectedTick(clicked);
              }
            }}
          >
            <CartesianGrid stroke="rgba(161,161,166,0.12)" strokeDasharray="3 3" />
            <XAxis dataKey="tick" tick={{ fill: "#85858b", fontSize: 11 }} tickFormatter={(v) => `T+${v}`} />
            <YAxis
              width={66}
              tick={{ fill: "#85858b", fontSize: 11 }}
              tickFormatter={(v) => `${v} Mbps`}
            />
            <Tooltip
              formatter={(value: any, name: string) => {
                if (name === "bandBase" || name === "band50_90" || name === "band90_99") return [null, null];
                return [`${Number(value).toFixed(2)} Mbps`, name];
              }}
              labelFormatter={(label: any, payload: any) => {
                const row = payload?.[0]?.payload;
                const statusNote =
                  row?.obsStatus === "cold_start"
                    ? " · Tick 0 (no prior observation for ML)"
                    : row?.obsStatus === "tower_offline"
                      ? " · Tower Offline (demand reassociated)"
                      : row?.obsStatus === "zero_demand"
                        ? " · Genuine 0 Mbps demand"
                        : "";
                return `Tick T+${label} min${statusNote}`;
              }}
              contentStyle={{
                backgroundColor: "var(--bg-card)",
                border: "1px solid var(--border-strong)",
                borderRadius: "8px",
                fontSize: "12px",
              }}
            />
            {/* Shaded Quantile Confidence Bands */}
            <Area type="monotone" dataKey="bandBase" stackId="cone" fill="transparent" stroke="none" isAnimationActive={false} legendType="none" />
            <Area type="monotone" dataKey="band50_90" stackId="cone" fill="rgba(165,180,252,0.13)" stroke="none" name="P50–P90 Band" isAnimationActive={false} />
            <Area type="monotone" dataKey="band90_99" stackId="cone" fill="rgba(56,189,248,0.18)" stroke="none" name="P90–P99 Band" isAnimationActive={false} />

            {/* Quantile Lines */}
            <Line type="monotone" dataKey="p99" stroke="#38bdf8" strokeWidth={1.7} dot={false} name="P99 Tail" />
            <Line type="monotone" dataKey="p95" stroke="#7dd3fc" strokeWidth={1.2} strokeDasharray="3 3" dot={false} name="P95 (Calm Target)" />
            <Line type="monotone" dataKey="p90" stroke="#a5b4fc" strokeWidth={1.2} strokeDasharray="2 2" dot={false} name="P90" />
            <Line type="monotone" dataKey="p50" stroke="#a1a1a6" strokeWidth={1.4} strokeDasharray="5 4" dot={false} name="P50 Median" />

            {/* Realized & Allocated */}
            <Line type="monotone" dataKey="actual" stroke={SLICE_META[sliceId].color} strokeWidth={2.3} dot={false} activeDot={{ r: 5 }} name="Realized Demand" />
            <Line type="monotone" dataKey="allocated" stroke="#4cc38a" strokeWidth={1.5} dot={false} name="Allocated" />

            {/* Key City Event Markers */}
            {keyMoments.map((km) => (
              <ReferenceLine
                key={km.event_id}
                x={km.tick}
                stroke="rgba(245,158,11,0.55)"
                strokeDasharray="3 3"
                label={{
                  value: `T+${km.tick} ${SHORT_EVENT_TAG[km.event_type] || "Event"}`,
                  position: "top",
                  fill: "#f59e0b",
                  fontSize: 9.5,
                }}
              />
            ))}

            {/* Current Timeline Cursor & Inspected Cursor */}
            <ReferenceLine x={currentTick} stroke="#ededed" strokeWidth={1.5} strokeDasharray="2 2" />
            {inspectedTick !== null && inspectedTick !== currentTick && (
              <ReferenceLine x={inspectedTick} stroke="#38bdf8" strokeWidth={1.5} />
            )}
          </ComposedChart>
        </ResponsiveContainer>
      </div>

      {/* Forecast Decision Inspection Card */}
      {inspectedRow && (
        <div className="surface-raised p-3 text-xs space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-semibold uppercase tracking-wide" style={{ color: "#38bdf8" }}>
                FORECAST INSPECTION
              </span>
              <span className="font-mono-num">
                Tower: {towerName} · Obs Tick: {Math.max(0, inspectedRow.tick - 1)} → Predicted Tick: {inspectedRow.tick}
              </span>
            </div>
            <div className="flex items-center gap-2">
              {inspectedTick !== null && (
                <button
                  type="button"
                  onClick={() => setInspectedTick(null)}
                  className="btn-secondary px-2 py-0.5 text-[11px]"
                >
                  Follow Playhead
                </button>
              )}
              {onSelectTick && inspectedRow.tick !== currentTick && (
                <button
                  type="button"
                  onClick={() => onSelectTick(inspectedRow.tick)}
                  className="btn-primary px-2 py-0.5 text-[11px]"
                >
                  Jump to T+{inspectedRow.tick}m
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-6 gap-2 font-mono-num">
            <div>
              <div className="text-[10px] font-sans" style={{ color: "var(--text-muted)" }}>{sliceId} P50</div>
              <div className="font-semibold">{inspectedRow.p50.toFixed(2)} Mbps</div>
            </div>
            <div>
              <div className="text-[10px] font-sans" style={{ color: "var(--text-muted)" }}>{sliceId} P90</div>
              <div className="font-semibold">{inspectedRow.p90.toFixed(2)} Mbps</div>
            </div>
            <div>
              <div className="text-[10px] font-sans" style={{ color: "var(--text-muted)" }}>{sliceId} P95</div>
              <div className="font-semibold">{inspectedRow.p95.toFixed(2)} Mbps</div>
            </div>
            <div>
              <div className="text-[10px] font-sans" style={{ color: "var(--text-muted)" }}>{sliceId} P99</div>
              <div className="font-semibold" style={{ color: "#38bdf8" }}>{inspectedRow.p99.toFixed(2)} Mbps</div>
            </div>
            <div>
              <div className="text-[10px] font-sans" style={{ color: "var(--text-muted)" }}>Realized Demand</div>
              <div className="font-semibold" style={{ color: SLICE_META[sliceId].color }}>
                {inspectedRow.obsStatus === "tower_offline"
                  ? "Offline (0 Mbps)"
                  : `${inspectedRow.actual.toFixed(2)} Mbps`}
              </div>
            </div>
            <div>
              <div className="text-[10px] font-sans" style={{ color: "var(--text-muted)" }}>Selected Risk Target</div>
              <div className="font-semibold" style={{ color: "var(--accent)" }}>
                {selectedRiskQuantile}
              </div>
            </div>
          </div>

          <div className="text-[11px]" style={{ color: "var(--text-secondary)" }}>
            <strong>Reason:</strong> {reasonText}
            {inspectedRow.tick === 0 && " (At Tick 0, no prior-tick observation exists yet so forecast initializes at cold-start.)"}
          </div>
        </div>
      )}
    </div>
  );
};

export const PerTowerAllocationBars: React.FC<{
  tickData: CityTimelineTick | null;
  urllcMinMbps?: number;
}> = ({ tickData, urllcMinMbps = 20 }) => {
  if (!tickData) return null;
  const rows = Object.values(tickData.towers).map((tw) => {
    const dynFloor = tw.required_floor_mbps ?? tw.safety_override?.required_floor_mbps ?? null;
    return {
      tower: tw.tower_id.replace("gnb-", ""),
      URLLC: Number(tw.allocation_mbps.URLLC.toFixed(2)),
      eMBB: Number(tw.allocation_mbps.eMBB.toFixed(2)),
      mMTC: Number(tw.allocation_mbps.mMTC.toFixed(2)),
      usable: Number(tw.usable_capacity_mbps.toFixed(1)),
      dynamicFloor: dynFloor && dynFloor > 0 ? Number(dynFloor.toFixed(2)) : undefined,
    };
  });

  const hasDynamicFloor = rows.some((r) => r.dynamicFloor !== undefined);

  return (
    <div className="surface-card p-4">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div>
          <h3 className="text-sm font-medium">Per-Tower Slice Allocation ({tickData.simulated_time})</h3>
          <p className="text-xs" style={{ color: "var(--text-muted)" }}>
            Stacked Mbps quotas showing 20 Mbps baseline URLLC guarantee (dashed) and dynamic safety floor (cyan line)
          </p>
        </div>
        <div className="flex items-center gap-3 text-[11px] font-mono-num">
          <span style={{ color: "#e5484d" }}>-- 20 Mbps Min</span>
          {hasDynamicFloor && <span style={{ color: "#38bdf8" }}>● Dynamic Floor</span>}
        </div>
      </div>

      <div className="h-[275px]">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={rows} margin={{ top: 8, right: 14, left: 4, bottom: 20 }}>
            <CartesianGrid stroke="rgba(161,161,166,0.12)" strokeDasharray="3 3" />
            <XAxis dataKey="tower" tick={{ fill: "#85858b", fontSize: 10 }} angle={-22} textAnchor="end" height={45} />
            <YAxis width={66} tick={{ fill: "#85858b", fontSize: 11 }} tickFormatter={(v) => `${v} Mbps`} />
            <Tooltip
              formatter={(value: any, name: string) => [`${Number(value).toFixed(2)} Mbps`, name]}
              contentStyle={{
                backgroundColor: "var(--bg-card)",
                border: "1px solid var(--border-strong)",
                borderRadius: "8px",
                fontSize: "12px",
              }}
            />
            <ReferenceLine
              y={urllcMinMbps}
              stroke="#e5484d"
              strokeDasharray="4 3"
              label={{ value: "Baseline min 20 Mbps", fill: "#e5484d", fontSize: 10, position: "insideTopRight" }}
            />
            <Bar dataKey="URLLC" stackId="a" fill="#e5484d" />
            <Bar dataKey="eMBB" stackId="a" fill="#3b82f6" />
            <Bar dataKey="mMTC" stackId="a" fill="#22c55e" />
            {hasDynamicFloor && (
              <Line
                type="monotone"
                dataKey="dynamicFloor"
                stroke="#38bdf8"
                strokeWidth={2}
                dot={{ r: 3, fill: "#38bdf8" }}
                name="Dynamic Safety Floor"
                connectNulls={false}
              />
            )}
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
};

type HeatmapFilter = "all" | "emergency" | "breaches" | "tower" | "slice";

export const ZoneSlaHeatmap: React.FC<{
  run: CityRunResult;
  baseRun?: CityRunResult | null;
  zones?: CityZone[];
  selectedTowerId?: string | null;
  selectedZoneId?: string | null;
  selectedSlice?: SliceId;
  currentTick: number;
  onSelectTick: (tick: number) => void;
  onInspectCell?: (zoneId: string, tick: number, servingTower?: string) => void;
}> = ({
  run,
  baseRun,
  zones: zoneMeta = [],
  selectedTowerId,
  selectedZoneId,
  selectedSlice = "URLLC",
  currentTick,
  onSelectTick,
  onInspectCell,
}) => {
  const [filter, setFilter] = useState<HeatmapFilter>("all");
  const [viewMode, setViewMode] = useState<"slicex_ai" | "baseline">("slicex_ai");

  const activeRun = viewMode === "baseline" && baseRun ? baseRun : run;
  const zoneEntries = Object.entries(activeRun.sla_heatmap);

  // Compute global ambulance-tick denominator for activeRun
  const continuitySummary = useMemo(() => {
    let ambTicks = 0;
    let passedAmbTicks = 0;
    const timeline = activeRun.timeline || [];
    for (const t of timeline) {
      if (t.ambulance_sla_ok !== null && t.ambulance_sla_ok !== undefined) {
        ambTicks += 1;
        if (t.ambulance_sla_ok) passedAmbTicks += 1;
      }
    }
    return {
      passed: passedAmbTicks,
      total: ambTicks,
      pct: ambTicks > 0 ? (100 * passedAmbTicks) / ambTicks : 100,
    };
  }, [activeRun]);

  const filteredZones = useMemo(() => {
    return zoneEntries.filter(([zid, cells]) => {
      const hasEmergency = cells.some((c) => c.ambulances > 0);
      const hasBreach = cells.some((c) => c.ambulances > 0 && !c.sla_ok);
      const zMeta = zoneMeta.find((z) => z.zone_id === zid);
      const tServ = activeRun.timeline?.[currentTick]?.zones?.[zid]?.serving_towers ?? zMeta?.home_towers ?? [];

      if (filter === "emergency") return hasEmergency;
      if (filter === "breaches") return hasBreach;
      if (filter === "tower" && selectedTowerId) return tServ.includes(selectedTowerId);
      if (filter === "slice" && selectedTowerId) return tServ.includes(selectedTowerId);
      return true;
    });
  }, [zoneEntries, filter, zoneMeta, activeRun.timeline, currentTick, selectedTowerId]);

  return (
    <div className="surface-card p-4 space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-medium">
            Zone-by-Time Emergency SLA Heatmap ({activeRun.allocator})
          </h3>
          <p className="text-xs mt-0.5" style={{ color: "var(--text-muted)" }}>
            Emergency SLA requires worst serving tower URLLC P95 delay &le; 10 ms and loss &lt; 0.5%. Zones without ambulances stay outside the continuity denominator.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {baseRun && (
            <div className="inline-flex rounded-lg p-0.5 surface-raised border" style={{ borderColor: "var(--border-hairline)" }}>
              <button
                type="button"
                onClick={() => setViewMode("slicex_ai")}
                className="px-2.5 py-1 text-[11px] rounded cursor-pointer"
                style={{
                  backgroundColor: viewMode === "slicex_ai" ? "var(--bg-card)" : "transparent",
                  color: viewMode === "slicex_ai" ? "var(--accent)" : "var(--text-muted)",
                  fontWeight: viewMode === "slicex_ai" ? 600 : 400,
                }}
              >
                SliceX AI
              </button>
              <button
                type="button"
                onClick={() => setViewMode("baseline")}
                className="px-2.5 py-1 text-[11px] rounded cursor-pointer"
                style={{
                  backgroundColor: viewMode === "baseline" ? "var(--bg-card)" : "transparent",
                  color: viewMode === "baseline" ? "var(--warn)" : "var(--text-muted)",
                  fontWeight: viewMode === "baseline" ? 600 : 400,
                }}
              >
                Baseline ({baseRun.allocator})
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Filters & Continuity Denominator */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: "all", label: "All zones" },
              { id: "emergency", label: "Emergency zones only" },
              { id: "breaches", label: "SLA breaches only" },
              { id: "tower", label: `Selected tower (${selectedTowerId?.replace("gnb-", "") || "none"})` },
              { id: "slice", label: `Selected slice (${selectedSlice})` },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilter(f.id)}
              className="px-2.5 py-1 rounded-lg text-[11px] cursor-pointer transition-colors"
              style={{
                backgroundColor: filter === f.id ? "var(--bg-raised)" : "transparent",
                border: filter === f.id ? "1px solid var(--accent)" : "1px solid var(--border-hairline)",
                color: filter === f.id ? "var(--text-primary)" : "var(--text-secondary)",
              }}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-3 text-[11px] font-mono-num">
          <span style={{ color: "var(--text-secondary)" }}>
            Ambulance-ticks: <strong>{continuitySummary.passed}/{continuitySummary.total}</strong> ({continuitySummary.pct.toFixed(1)}%)
          </span>
          <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-[#4cc38a]" /> Pass (Amb)</span>
          <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-[#e5484d]" /> Breach (Amb)</span>
          <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm" style={{ backgroundColor: "rgba(161,161,166,0.18)" }} /> No Amb (Excluded)</span>
        </div>
      </div>

      {filter === "slice" && selectedSlice !== "URLLC" && (
        <div className="text-[11px] px-2.5 py-1.5 rounded surface-raised" style={{ color: "var(--text-secondary)" }}>
          Showing zones served by <strong>{selectedTowerId}</strong>. Note: Emergency continuity SLA is defined on <strong>URLLC</strong> delay (&le;10 ms) &amp; loss (&lt;0.5%).
        </div>
      )}

      <div className="space-y-1.5 overflow-x-auto">
        {filteredZones.length === 0 ? (
          <div className="surface-raised p-4 text-center text-xs" style={{ color: "var(--text-muted)" }}>
            No zones match the selected filter ({filter}) in {activeRun.allocator}.
          </div>
        ) : (
          filteredZones.map(([zid, cells]) => {
            const zInfo = zoneMeta.find((z) => z.zone_id === zid);
            const peakAmb = cells.reduce((m, c) => Math.max(m, c.ambulances), 0);
            const curCell = cells[currentTick];
            const zoneAmbTicks = cells.filter((c) => c.ambulances > 0).length;
            const zoneAmbPass = cells.filter((c) => c.ambulances > 0 && c.sla_ok).length;
            const isZoneSelected = selectedZoneId === zid;

            return (
              <div
                key={zid}
                className="flex items-center gap-2 min-w-[740px] py-0.5 px-1 rounded"
                style={{
                  backgroundColor: isZoneSelected ? "rgba(56,189,248,0.06)" : undefined,
                }}
              >
                <div className="w-48 shrink-0 text-xs flex items-center justify-between gap-2 pr-1">
                  <span className="truncate font-medium" style={{ color: isZoneSelected ? "var(--accent)" : "var(--text-secondary)" }} title={zInfo?.name ?? zid}>
                    {zInfo?.name.split(" (")[0] ?? zid}
                  </span>
                  <span
                    className="font-mono-num text-[10px] px-1.5 py-0.5 rounded shrink-0"
                    style={{
                      backgroundColor: peakAmb > 0 ? "rgba(229,72,77,0.12)" : "var(--bg-raised)",
                      color: peakAmb > 0 ? "var(--urllc)" : "var(--text-muted)",
                    }}
                    title={`Current: ${curCell?.ambulances?.toFixed(0) ?? 0} amb · Peak: ${peakAmb.toFixed(0)} amb · Zone amb-ticks: ${zoneAmbPass}/${zoneAmbTicks}`}
                  >
                    Amb:{curCell ? curCell.ambulances.toFixed(0) : 0}/{peakAmb.toFixed(0)}
                    {zoneAmbTicks > 0 ? ` (${zoneAmbPass}/${zoneAmbTicks})` : ""}
                  </span>
                </div>

                <div className="flex-1 grid gap-0.5" style={{ gridTemplateColumns: `repeat(${cells.length}, minmax(4px, 1fr))` }}>
                  {cells.map((c) => {
                    const active = c.ambulances > 0;
                    const hideCell = filter === "breaches" && (!active || c.sla_ok);
                    const bg = !active
                      ? c.sla_ok
                        ? "rgba(161,161,166,0.16)"
                        : "rgba(245,158,11,0.35)"
                      : c.sla_ok
                        ? "#4cc38a"
                        : "#e5484d";
                    return (
                      <button
                        key={c.tick}
                        type="button"
                        onClick={() => {
                          onSelectTick(c.tick);
                          const serv = activeRun.timeline?.[c.tick]?.zones?.[zid]?.serving_towers?.[0] ?? zInfo?.home_towers?.[0];
                          onInspectCell?.(zid, c.tick, serv);
                        }}
                        title={`${zInfo?.name ?? zid} | T+${c.tick}m | Amb:${c.ambulances.toFixed(0)} | Delay:${c.delay_ms}ms | Loss:${c.loss_pct}% | ${active ? (c.sla_ok ? "PASS" : "BREACH") : "NO AMB (EXCLUDED)"}`}
                        className="h-5 rounded-[2px] cursor-pointer transition-opacity hover:opacity-80"
                        style={{
                          backgroundColor: bg,
                          opacity: hideCell ? 0.18 : 1,
                          outline: c.tick === currentTick ? "2px solid var(--text-primary)" : undefined,
                        }}
                      />
                    );
                  })}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
