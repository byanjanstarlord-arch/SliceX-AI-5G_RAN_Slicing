import React, { useEffect, useState } from "react";
import { AlertTriangle, Pause, Play, PowerOff, RotateCcw, Shield, StepForward } from "lucide-react";
import { api } from "../lib/api";
import { AllocatorName, LabTelemetryFrame, SliceId } from "../types/slicex";
import { CellTopologyCanvas } from "../components/lab/CellTopologyCanvas";
import { ALLOCATOR_LABELS } from "../lib/sliceTokens";
import { WsStatus } from "../lib/useTelemetrySocket";

interface CellLabPageProps {
  frame: LabTelemetryFrame | null;
  setFrame: (f: LabTelemetryFrame) => void;
  wsStatus: WsStatus;
  onRefreshSnapshot: () => void;
}

export const CellLabPage: React.FC<CellLabPageProps> = ({ frame, setFrame, wsStatus, onRefreshSnapshot }) => {
  const [scenarios, setScenarios] = useState<any[]>([]);
  const [scenarioId, setScenarioId] = useState<string>(() => frame?.scenario_id || "X6");
  const [numGnbs, setNumGnbs] = useState<3 | 10 | 20>(() => {
    const count = frame?.towers?.length;
    return count === 3 || count === 20 ? count : 10;
  });
  const [seed, setSeed] = useState(42);
  const [selectedTowerId, setSelectedTowerId] = useState<string | null>(null);
  const [sliceFilter, setSliceFilter] = useState<SliceId | "ALL">("ALL");
  const [showCoverage, setShowCoverage] = useState(true);
  const [showLabels, setShowLabels] = useState(true);
  const [clusterMode, setClusterMode] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .getLabScenarios()
      .then((res) => {
        const list = (res.scenarios || []).map((s: any) => ({
          ...s,
          scenario_id: s.scenario_id || s.test_id,
        }));
        setScenarios(list);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!frame) {
      onRefreshSnapshot();
      return;
    }
    if (frame.scenario_id) setScenarioId(frame.scenario_id);
    const len = frame.towers?.length;
    if (len === 3 || len === 10 || len === 20) setNumGnbs(len);
  }, [frame, onRefreshSnapshot]);

  const activeAllocator: AllocatorName = frame?.selected_allocator ?? "slicex_ai";
  const ambUe = frame?.ues?.find((u) => u.ue_id === "UE-URLLC-1");
  const ambProgress = ambUe?.route_progress ?? 0;

  // Default inspected tower follows selected tower or ambulance serving tower cleanly
  const effectiveTowerId =
    selectedTowerId ||
    frame?.allocators?.[activeAllocator]?.ambulance?.serving_gnb_id ||
    frame?.towers?.[0]?.station_id ||
    null;

  const inspectedTower = frame?.towers?.find((t) => t.station_id === effectiveTowerId) || null;
  const activeAlgState = frame?.allocators?.[activeAllocator];
  const inspectedDecision = activeAlgState?.decisions?.find((d: any) => d.tower_id === effectiveTowerId);
  const inspectedDemand = effectiveTowerId ? frame?.demand_by_tower?.[effectiveTowerId] : undefined;
  const inspectedForecast = effectiveTowerId ? frame?.forecasts?.[effectiveTowerId] : undefined;
  const inspectedQueues = (activeAlgState?.queue_states || []).filter((q: any) => q.tower_id === effectiveTowerId);
  const inspectedLeak = (activeAlgState?.isolation_leaks || []).find((l: any) => l.tower_id === effectiveTowerId);

  const runAction = async (fn: () => Promise<any>, expectsFrame = true) => {
    setBusy(true);
    setError(null);
    try {
      const res = await fn();
      if (expectsFrame && res?.tick !== undefined) setFrame(res);
      else if (res?.snapshot) setFrame(res.snapshot);
    } catch (err: any) {
      setError(err?.message || "Lab control request failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header + Live Transport */}
      <div className="flex flex-wrap items-end justify-between gap-4 pb-4 hairline-b">
        <div className="space-y-1">
          <div className="flex items-center gap-3 flex-wrap">
            <h1 className="font-display text-2xl sm:text-3xl font-medium tracking-tight">
              Cell-Level Network Lab
            </h1>
            <span
              className="inline-flex items-center gap-1.5 font-mono-num text-xs"
              style={{ color: wsStatus === "connected" ? "var(--ok)" : wsStatus === "offline" ? "var(--fail)" : "var(--warn)" }}
            >
              <span
                className="w-1.5 h-1.5 rounded-full"
                style={{
                  backgroundColor:
                    wsStatus === "connected" ? "var(--ok)" : wsStatus === "offline" ? "var(--fail)" : "var(--warn)",
                }}
              />
              WS: {wsStatus}
            </span>
          </div>
          <p className="text-xs sm:text-sm max-w-3xl" style={{ color: "var(--text-secondary)" }}>
            Paired lockstep discrete-event SimPy lab running Static, Dynamic, and SliceX AI over identical UE paths, arrivals, handover transitions, and RF faults.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => runAction(() => (frame?.running ? api.controlPause() : api.controlStart()), false)}
            className="btn-primary px-4 h-9 text-xs inline-flex items-center gap-1.5"
          >
            {frame?.running ? <Pause size={14} strokeWidth={1.5} /> : <Play size={14} strokeWidth={1.5} />}
            {frame?.running ? "Pause" : "Start Live"}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => runAction(() => api.controlStep())}
            className="btn-secondary px-3.5 h-9 text-xs inline-flex items-center gap-1.5"
          >
            <StepForward size={14} strokeWidth={1.5} />
            Step
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => runAction(() => api.controlReset())}
            className="btn-secondary px-3.5 h-9 text-xs inline-flex items-center gap-1.5"
          >
            <RotateCcw size={14} strokeWidth={1.5} />
            Reset
          </button>
        </div>
      </div>

      {error && (
        <div
          className="px-3.5 py-2.5 rounded-lg text-xs"
          style={{
            backgroundColor: "rgba(229,72,77,0.08)",
            border: "1px solid rgba(229,72,77,0.3)",
            color: "var(--fail)",
          }}
        >
          {error}
        </div>
      )}

      {/* Scenario Setup Bar (Unclipped, wraps gracefully without right-edge overflow) */}
      <div className="space-y-2 pb-4 hairline-b">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="flex flex-wrap items-end gap-3">
            <div>
              <label className="block text-[11px] mb-1" style={{ color: "var(--text-muted)" }}>
                Benchmark scenario (X1–X10)
              </label>
              <select
                value={scenarioId}
                disabled={busy}
                onChange={(e) => {
                  const nextId = e.target.value;
                  setScenarioId(nextId);
                  setSelectedTowerId(null);
                  runAction(() =>
                    api.selectCellScenario({
                      scenario_id: nextId,
                      num_gnbs: numGnbs,
                      seed,
                      pre_reservation_enabled: frame?.pre_reservation_enabled ?? true,
                    })
                  );
                }}
                className="px-2.5 h-9 text-xs rounded-lg surface-raised border"
                style={{ borderColor: "var(--border-strong)", color: "var(--text-primary)" }}
              >
                {(scenarios.length > 0
                  ? scenarios
                  : [
                      { scenario_id: "X1", name: "X1 Normal Operation" },
                      { scenario_id: "X2", name: "X2 Ambulance into Congested Cell" },
                      { scenario_id: "X3", name: "X3 Sudden Surge Waves" },
                      { scenario_id: "X4", name: "X4 Single gNB Failure" },
                      { scenario_id: "X5", name: "X5 Moving Ambulance Handover" },
                      { scenario_id: "X6", name: "X6 Combined Crisis + Failover" },
                      { scenario_id: "X7", name: "X7 Stadium 4K Surge" },
                      { scenario_id: "X8", name: "X8 10,000-Device IoT Storm" },
                      { scenario_id: "X9", name: "X9 Two-gNB Cascade Outage" },
                      { scenario_id: "X10", name: "X10 Noisy-Neighbour Interference" },
                    ]
                ).map((s) => {
                  const id = s.scenario_id || s.test_id;
                  return (
                    <option key={id} value={id}>
                      {s.name}
                    </option>
                  );
                })}
              </select>
            </div>

            <div>
              <label className="block text-[11px] mb-1" style={{ color: "var(--text-muted)" }}>
                gNB count
              </label>
              <select
                value={numGnbs}
                disabled={busy}
                onChange={(e) => {
                  const nextGnbs = Number(e.target.value) as 3 | 10 | 20;
                  setNumGnbs(nextGnbs);
                  setSelectedTowerId(null);
                  runAction(() =>
                    api.selectCellScenario({
                      scenario_id: scenarioId,
                      num_gnbs: nextGnbs,
                      seed,
                      pre_reservation_enabled: frame?.pre_reservation_enabled ?? true,
                    })
                  );
                }}
                className="px-2.5 h-9 text-xs rounded-lg surface-raised border font-mono-num"
                style={{ borderColor: "var(--border-strong)", color: "var(--text-primary)" }}
              >
                <option value={3}>3 gNBs</option>
                <option value={10}>10 gNBs</option>
                <option value={20}>20 gNBs</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] mb-1" style={{ color: "var(--text-muted)" }}>
                Seed
              </label>
              <input
                type="number"
                value={seed}
                onChange={(e) => setSeed(Number(e.target.value) || 0)}
                className="w-16 px-2.5 h-9 text-xs rounded-lg surface-raised border font-mono-num"
                style={{ borderColor: "var(--border-strong)", color: "var(--text-primary)" }}
              />
            </div>

            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setSelectedTowerId(null);
                runAction(() =>
                  api.selectCellScenario({
                    scenario_id: scenarioId,
                    num_gnbs: numGnbs,
                    seed,
                    pre_reservation_enabled: frame?.pre_reservation_enabled ?? true,
                  })
                );
              }}
              className="btn-secondary px-3.5 h-9 text-xs"
              style={{ borderColor: "var(--border-strong)" }}
            >
              Apply Scenario
            </button>
          </div>

          <div className="flex items-center gap-2.5 text-xs">
            <span style={{ color: "var(--text-muted)" }}>Playback rate</span>
            <select
              value={frame?.playback_interval_s ?? 0.5}
              onChange={(e) => api.controlSpeed(Number(e.target.value)).then(() => onRefreshSnapshot())}
              className="px-2.5 h-9 rounded-lg surface-raised border font-mono-num text-xs"
              style={{ borderColor: "var(--border-strong)", color: "var(--text-primary)" }}
              aria-label="Tick interval"
            >
              <option value={0.25}>0.25s / tick</option>
              <option value={0.5}>0.5s / tick</option>
              <option value={1.0}>1.0s / tick</option>
              <option value={2.0}>2.0s / tick</option>
            </select>
          </div>
        </div>

        {(() => {
          const activeSpec = scenarios.find((s) => (s.scenario_id || s.test_id) === scenarioId);
          if (!activeSpec) return null;
          return (
            <p className="text-xs" style={{ color: "var(--text-muted)" }}>
              <span className="font-medium" style={{ color: "var(--text-secondary)" }}>
                Active benchmark ({activeSpec.scenario_id}):
              </span>{" "}
              {activeSpec.description}
            </p>
          );
        })()}
      </div>

      {/* Prominent A/B/C Engine Switcher Strip (Zero clipping, side-by-side ambulance telemetry) */}
      <div className="grid grid-cols-1 md:grid-cols-3 hairline-b divide-y md:divide-y-0 md:divide-x divide-[var(--border-hairline)]">
        {(["static", "dynamic", "slicex_ai"] as AllocatorName[]).map((alg) => {
          const active = activeAllocator === alg;
          const amb = frame?.allocators?.[alg]?.ambulance;
          const ok = amb?.link_state === "ALIVE";
          return (
            <button
              key={alg}
              type="button"
              onClick={() => runAction(() => api.selectAllocator(alg), false).then(() => onRefreshSnapshot())}
              className="py-3 px-4 first:pl-1 text-left transition-colors cursor-pointer relative flex items-center justify-between gap-3"
              style={{
                borderBottom: active ? "2px solid var(--accent)" : "2px solid transparent",
                backgroundColor: active ? "color-mix(in srgb, var(--bg-card) 75%, transparent)" : "transparent",
              }}
            >
              <div>
                <div className="text-xs font-medium" style={{ color: active ? "var(--text-primary)" : "var(--text-secondary)" }}>
                  Canvas view · {ALLOCATOR_LABELS[alg]}
                </div>
                <div className="font-mono-num text-[11px] mt-0.5" style={{ color: "var(--text-muted)" }}>
                  {amb
                    ? `${amb.serving_gnb_id || "—"} · ${amb.urllc_p95_delay_ms.toFixed(1)} ms · pre-res ${amb.pre_reserved_mbps.toFixed(0)}M`
                    : "Waiting for frame"}
                </div>
              </div>
              {amb && (
                <span
                  className="font-mono-num text-xs shrink-0"
                  style={{ color: ok ? "var(--ok)" : amb.link_state === "DEGRADED" ? "var(--warn)" : "var(--fail)" }}
                >
                  {amb.link_state}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Main Split: HiDPI Canvas Left + Live Inspector & Fault Controls Right */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-8 space-y-3">
          {/* Canvas Telemetry Filter Header */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs pb-1">
            <div className="font-mono-num" style={{ color: "var(--text-secondary)" }}>
              Tick <strong className="font-medium text-[var(--text-primary)]">{frame?.tick ?? 0}</strong> ({frame?.simulated_time_s?.toFixed(1) ?? "0.0"}s) · Forecast: {frame?.forecast_source ?? "—"}
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <select
                value={sliceFilter}
                onChange={(e) => setSliceFilter(e.target.value as any)}
                className="px-2 py-1 rounded surface-raised border text-xs"
                style={{ borderColor: "var(--border-strong)", color: "var(--text-primary)" }}
              >
                <option value="ALL">All Slices</option>
                <option value="URLLC">URLLC Only</option>
                <option value="eMBB">eMBB Only</option>
                <option value="mMTC">mMTC Only</option>
              </select>
              <label className="inline-flex items-center gap-1.5 cursor-pointer" style={{ color: "var(--text-secondary)" }}>
                <input type="checkbox" checked={showCoverage} onChange={(e) => setShowCoverage(e.target.checked)} />
                Coverage
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer" style={{ color: "var(--text-secondary)" }}>
                <input type="checkbox" checked={showLabels} onChange={(e) => setShowLabels(e.target.checked)} />
                Labels
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer" style={{ color: "var(--text-secondary)" }}>
                <input type="checkbox" checked={clusterMode} onChange={(e) => setClusterMode(e.target.checked)} />
                Cluster
              </label>
            </div>
          </div>

          <CellTopologyCanvas
            frame={frame}
            allocator={activeAllocator}
            sliceFilter={sliceFilter}
            showCoverage={showCoverage}
            showLabels={showLabels}
            clusterMode={clusterMode}
            selectedTowerId={effectiveTowerId}
            onSelectTower={(tid) => setSelectedTowerId(tid)}
          />
        </div>

        {/* Right Column: Live Tower Inspector + Waypoint + Faults + Outage Drill */}
        <div className="xl:col-span-4 divide-y divide-[var(--border-hairline)] hairline-t hairline-b">
          {/* 1. Selected Tower Live Allocation & Decision Readout */}
          <div className="py-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="text-[11px] font-mono-num" style={{ color: "var(--accent)" }}>
                  {selectedTowerId ? "Selected tower" : "Auto-tracking ambulance cell"}
                </div>
                <h2 className="text-sm font-medium mt-0.5">
                  {inspectedTower ? `${inspectedTower.name} (${inspectedTower.station_id})` : "Select any gNB"}
                </h2>
              </div>
              {inspectedDecision?.usable_capacity_mbps !== undefined && (
                <span className="font-mono-num text-xs" style={{ color: "var(--text-secondary)" }}>
                  {inspectedDecision.usable_capacity_mbps.toFixed(0)} Mbps cap
                </span>
              )}
            </div>

            {inspectedDecision && (
              <>
                {/* Allocation Bar */}
                <div className="space-y-1.5">
                  <div className="h-5 rounded overflow-hidden flex font-mono-num text-[10px] font-medium text-white" style={{ backgroundColor: "var(--bg-deepest)" }}>
                    {(
                      [
                        { id: "URLLC", color: "#e5484d" },
                        { id: "eMBB", color: "#3b82f6" },
                        { id: "mMTC", color: "#22c55e" },
                      ] as const
                    ).map((sl) => {
                      const val = inspectedDecision.final_allocation_mbps?.[sl.id] ?? 0;
                      const cap = Math.max(1, inspectedDecision.usable_capacity_mbps || 100);
                      return (
                        <div
                          key={sl.id}
                          style={{
                            width: `${(val / cap) * 100}%`,
                            backgroundColor: sl.color,
                            color: sl.id === "mMTC" ? "#07140d" : "#ffffff",
                          }}
                          className="flex items-center justify-center transition-[width] duration-200"
                          title={`${sl.id}: ${val.toFixed(1)} Mbps`}
                        >
                          {val >= 11 ? `${sl.id[0]} ${val.toFixed(0)}M` : ""}
                        </div>
                      );
                    })}
                  </div>

                  {/* Compact Slice Demand vs Alloc Rows */}
                  <div className="grid grid-cols-3 gap-2 pt-1 text-[11px] font-mono-num">
                    {(["URLLC", "eMBB", "mMTC"] as const).map((sl) => {
                      const alloc = inspectedDecision.final_allocation_mbps?.[sl] ?? 0;
                      const dem = inspectedDemand?.[sl] ?? 0;
                      const qs = inspectedQueues.find((q: any) => q.slice_id === sl);
                      const delay = qs?.p95_delay_ms;
                      return (
                        <div key={sl}>
                          <div style={{ color: "var(--text-muted)" }}>{sl}</div>
                          <div className="font-medium text-[var(--text-primary)]">
                            {alloc.toFixed(1)}M / {dem.toFixed(1)}M
                          </div>
                          <div style={{ color: sl === "URLLC" && (delay ?? 0) > 10 ? "var(--fail)" : "var(--text-muted)" }}>
                            {delay !== undefined ? `${delay.toFixed(1)} ms` : "—"}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Live Forecast / LP / Safety / Isolation Summary */}
                <div className="pt-2 hairline-t space-y-1 text-[11px] font-mono-num" style={{ color: "var(--text-secondary)" }}>
                  {inspectedForecast?.URLLC && (
                    <div className="flex justify-between">
                      <span style={{ color: "var(--text-muted)" }}>URLLC forecast (P50 / P99)</span>
                      <span>
                        {Number(inspectedForecast.URLLC.p50 ?? 0).toFixed(1)} /{" "}
                        {Number(inspectedForecast.URLLC.p99 ?? 0).toFixed(1)} Mbps
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between">
                    <span style={{ color: "var(--text-muted)" }}>LP &amp; safety override</span>
                    <span>
                      {inspectedDecision.lp_status}
                      {inspectedDecision.safety_override
                        ? ` (+${inspectedDecision.safety_override.deficit_mbps?.toFixed(1) ?? "0"}M floor)`
                        : ""}
                    </span>
                  </div>
                  {inspectedLeak && (
                    <div className="flex justify-between" style={{ color: "var(--warn)" }}>
                      <span>Noisy-neighbour bleed</span>
                      <span>{Number(inspectedLeak.leak_mbit ?? 0).toFixed(2)} Mbit/tick</span>
                    </div>
                  )}
                </div>
              </>
            )}
          </div>

          {/* 2. Ambulance Route & Pre-Reservation */}
          <div className="py-4 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-medium flex items-center gap-2">
                <Shield size={14} strokeWidth={1.5} style={{ color: "var(--urllc)" }} />
                Ambulance Waypoint &amp; Pre-Reservation
              </h2>
              <span className="font-mono-num text-xs">{(ambProgress * 100).toFixed(0)}%</span>
            </div>

            <input
              type="range"
              min={0}
              max={1}
              step={0.02}
              value={ambProgress}
              onChange={(e) => runAction(() => api.controlAmbulance({ progress: Number(e.target.value), auto_drive: false }))}
              className="w-full"
              aria-label="Ambulance corridor position"
            />

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <label className="inline-flex items-center gap-1.5 cursor-pointer" style={{ color: "var(--text-secondary)" }}>
                <input
                  type="checkbox"
                  checked={frame?.pre_reservation_enabled ?? true}
                  onChange={(e) => runAction(() => api.controlAmbulance({ pre_reservation_enabled: e.target.checked }))}
                />
                36 Mbps Route Pre-Reservation
              </label>

              <button
                type="button"
                onClick={() => runAction(() => api.controlAmbulance({ auto_drive: true }))}
                className="btn-secondary px-2.5 py-1 text-xs"
              >
                Auto-Drive Corridor
              </button>
            </div>
          </div>

          {/* 3. Live Fault Injection Switches */}
          <div className="py-4 space-y-2">
            <h2 className="text-xs font-medium flex items-center gap-2 pb-1">
              <AlertTriangle size={14} strokeWidth={1.5} style={{ color: "var(--warn)" }} />
              Live Fault Injection Switches
            </h2>
            {(
              [
                ["urllc_burst", "URLLC Emergency Burst (+28 Mbps)"],
                ["embb_surge", "eMBB 4K Crowd Surge (+75 Mbps)"],
                ["mmtc_storm", "10k IoT Reporting Storm (+60 Mbps)"],
                ["noisy_neighbour", "Noisy-Neighbour RF Interference"],
              ] as const
            ).map(([key, label]) => {
              const active = Boolean(frame?.fault_state?.[key]);
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => runAction(() => api.toggleFault(key, !active))}
                  className="w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs cursor-pointer transition-colors"
                  style={{
                    backgroundColor: active ? "rgba(229,72,77,0.12)" : "var(--bg-card)",
                    border: active ? "1px solid rgba(229,72,77,0.36)" : "1px solid var(--border-hairline)",
                  }}
                >
                  <span>{label}</span>
                  <span className="font-mono-num font-medium" style={{ color: active ? "var(--fail)" : "var(--text-muted)" }}>
                    {active ? "ON" : "OFF"}
                  </span>
                </button>
              );
            })}
          </div>

          {/* 4. Tower Outage Drill */}
          <div className="py-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-medium flex items-center gap-2">
                <PowerOff size={14} strokeWidth={1.5} />
                Tower Outage Drill
              </h2>
              <span className="font-mono-num text-[11px]" style={{ color: "var(--text-muted)" }}>
                Click any gNB on map
              </span>
            </div>
            <div className="flex items-center gap-2">
              <select
                value={effectiveTowerId || ""}
                onChange={(e) => setSelectedTowerId(e.target.value)}
                className="flex-1 px-2.5 h-8 text-xs rounded-lg surface-raised border font-mono-num"
                style={{ borderColor: "var(--border-strong)", color: "var(--text-primary)" }}
              >
                {(frame?.towers || []).map((t) => (
                  <option key={t.station_id} value={t.station_id}>
                    {t.name} ({t.active ? "Active" : "KILLED"})
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={!frame?.towers?.length || busy}
                onClick={() => {
                  const target = effectiveTowerId || frame?.towers?.[0]?.station_id;
                  if (target) runAction(() => api.toggleBaseStation(target));
                }}
                className="btn-secondary px-3 h-8 text-xs"
              >
                Toggle Kill
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Lockstep Side-by-Side Comparison Table */}
      {frame && (
        <div className="pt-4 hairline-t space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-medium">Paired Lockstep Comparison (Tick {frame.tick})</h2>
            <span className="font-mono-num text-xs" style={{ color: "var(--text-muted)" }}>
              Identical mobility, faults &amp; packet arrivals across all 3 engines
            </span>
          </div>
          <div className="overflow-x-auto hairline-t hairline-b">
            <table className="w-full text-xs">
              <thead>
                <tr className="hairline-b text-left" style={{ color: "var(--text-muted)" }}>
                  <th className="py-2.5 pr-3 font-medium">Allocator</th>
                  <th className="py-2.5 px-2 font-medium">Serving gNB</th>
                  <th className="py-2.5 px-2 font-medium">Target Next gNB</th>
                  <th className="py-2.5 px-2 font-medium">Handover Stage</th>
                  <th className="py-2.5 px-2 text-right font-medium">Pre-Reserved</th>
                  <th className="py-2.5 px-2 text-right font-medium">URLLC P95</th>
                  <th className="py-2.5 px-2 text-right font-medium">Packet Loss</th>
                  <th className="py-2.5 pl-2 text-right font-medium">Ambulance Link</th>
                </tr>
              </thead>
              <tbody className="font-mono-num divide-y divide-[var(--border-hairline)]">
                {(["static", "dynamic", "slicex_ai"] as AllocatorName[]).map((alg) => {
                  const a = frame.allocators[alg];
                  const amb = a.ambulance;
                  const active = alg === activeAllocator;
                  return (
                    <tr
                      key={alg}
                      style={{
                        backgroundColor: active ? "color-mix(in srgb, var(--bg-card) 60%, transparent)" : "transparent",
                      }}
                    >
                      <td className="py-2.5 pr-3 font-sans font-medium">{ALLOCATOR_LABELS[alg]}</td>
                      <td className="py-2.5 px-2">{amb.serving_gnb_id || "—"}</td>
                      <td className="py-2.5 px-2">{amb.next_target_gnb_id || "—"}</td>
                      <td className="py-2.5 px-2">{amb.handover_stage}</td>
                      <td className="py-2.5 px-2 text-right">{amb.pre_reserved_mbps.toFixed(1)} Mbps</td>
                      <td className="py-2.5 px-2 text-right">{amb.urllc_p95_delay_ms.toFixed(2)} ms</td>
                      <td className="py-2.5 px-2 text-right">{amb.urllc_loss_pct.toFixed(2)}%</td>
                      <td
                        className="py-2.5 pl-2 text-right font-medium"
                        style={{
                          color:
                            amb.link_state === "ALIVE"
                              ? "var(--ok)"
                              : amb.link_state === "DEGRADED"
                                ? "var(--warn)"
                                : "var(--fail)",
                        }}
                      >
                        {amb.link_state}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
