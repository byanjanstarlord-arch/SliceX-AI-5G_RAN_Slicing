import React, { useCallback, useEffect, useRef, useState } from "react";
import { Maximize2, ZoomIn, ZoomOut } from "lucide-react";
import { AllocatorName, LabTelemetryFrame, SliceId } from "../../types/slicex";
import { SLICE_META } from "../../lib/sliceTokens";

interface CellTopologyCanvasProps {
  frame: LabTelemetryFrame | null;
  allocator: AllocatorName;
  sliceFilter: SliceId | "ALL";
  showCoverage: boolean;
  showLabels: boolean;
  clusterMode: boolean;
  selectedTowerId: string | null;
  onSelectTower: (towerId: string) => void;
}

const WORLD_W = 1000;
const WORLD_H = 800;

export const CellTopologyCanvas: React.FC<CellTopologyCanvasProps> = ({
  frame,
  allocator,
  sliceFilter,
  showCoverage,
  showLabels,
  clusterMode,
  selectedTowerId,
  onSelectTower,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [size, setSize] = useState<{ w: number; h: number }>({ w: 800, h: 640 });
  const [zoom, setZoom] = useState(1.0);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [hoveredTowerId, setHoveredTowerId] = useState<string | null>(null);

  const dragRef = useRef<{
    active: boolean;
    moved: boolean;
    sx: number;
    sy: number;
    ox: number;
    oy: number;
  }>({
    active: false,
    moved: false,
    sx: 0,
    sy: 0,
    ox: 0,
    oy: 0,
  });

  // Smooth position interpolation buffer across frames
  const animRef = useRef<{
    prevPositions: Map<string, { x: number; y: number }>;
    currPositions: Map<string, { x: number; y: number }>;
    startTime: number;
    durationMs: number;
    scenarioKey: string;
  }>({
    prevPositions: new Map(),
    currPositions: new Map(),
    startTime: 0,
    durationMs: 240,
    scenarioKey: "",
  });

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(320, Math.floor(entry.contentRect.width));
        const h = Math.max(256, Math.round(w * 0.72));
        setSize((prev) => (prev.w === w && prev.h === h ? prev : { w, h }));
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Capture smooth start/end UE waypoints whenever frame updates
  useEffect(() => {
    if (!frame) return;
    const st = animRef.current;
    const scenarioChanged = st.scenarioKey !== `${frame.run_id}:${frame.scenario_id}:${frame.towers.length}`;
    if (scenarioChanged) {
      const fresh = new Map<string, { x: number; y: number }>();
      for (const u of frame.ues) fresh.set(u.ue_id, { x: u.x, y: u.y });
      st.prevPositions = fresh;
      st.currPositions = new Map(fresh);
      st.scenarioKey = `${frame.run_id}:${frame.scenario_id}:${frame.towers.length}`;
      st.startTime = performance.now();
      st.durationMs = 1;
      return;
    }

    st.prevPositions = new Map(st.currPositions);
    st.startTime = performance.now();
    const mqReduced = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
    st.durationMs = mqReduced
      ? 1
      : frame.running
        ? Math.min(450, Math.max(160, (frame.playback_interval_s || 0.5) * 850))
        : 180;
  }, [frame]);

  const computeTransform = useCallback(
    (cssW: number, cssH: number) => {
      const baseScale = Math.min(cssW / WORLD_W, cssH / WORLD_H);
      const effScale = baseScale * zoom;
      const offsetX = (cssW - WORLD_W * effScale) * 0.5 + pan.x;
      const offsetY = (cssH - WORLD_H * effScale) * 0.5 + pan.y;
      return { effScale, offsetX, offsetY };
    },
    [zoom, pan]
  );

  // Render frame with HiDPI scaling, circular cells, slice ring arcs & eased UE positions
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !frame) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let rafId = 0;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const targetW = Math.round(size.w * dpr);
    const targetH = Math.round(size.h * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    const styles = getComputedStyle(document.documentElement);
    const bgColor = styles.getPropertyValue("--bg-deepest").trim() || "#07080d";
    const cardColor = styles.getPropertyValue("--bg-card").trim() || "#11141c";
    const textPrimary = styles.getPropertyValue("--text-primary").trim() || "#eef0f5";
    const textMuted = styles.getPropertyValue("--text-muted").trim() || "#7a8296";
    const isLight = document.documentElement.getAttribute("data-theme") === "light";

    const towerMap = new Map(frame.towers.map((t) => [t.station_id, t]));
    const algState = frame.allocators[allocator];
    const qMap = new Map<string, any>();
    for (const q of algState?.queue_states ?? []) {
      qMap.set(`${q.tower_id}:${q.slice_id}`, q);
    }
    const decMap = new Map<string, any>();
    for (const d of algState?.decisions ?? []) {
      decMap.set(d.tower_id, d);
    }

    const drawScene = (now: number) => {
      const stAnim = animRef.current;
      const rawT = stAnim.durationMs <= 1 ? 1 : Math.min(1, Math.max(0, (now - stAnim.startTime) / stAnim.durationMs));
      // Cubic ease-out
      const easeT = 1 - Math.pow(1 - rawT, 3);

      const { effScale, offsetX, offsetY } = computeTransform(size.w, size.h);

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = bgColor;
      ctx.fillRect(0, 0, size.w, size.h);

      ctx.save();
      ctx.translate(offsetX, offsetY);
      ctx.scale(effScale, effScale);

      // Subtle architectural coordinate grid + axis markers
      ctx.strokeStyle = isLight ? "rgba(17,24,39,0.06)" : "rgba(238,240,245,0.055)";
      ctx.lineWidth = 1 / effScale;
      for (let x = 0; x <= WORLD_W; x += 100) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, WORLD_H);
        ctx.stroke();
      }
      for (let y = 0; y <= WORLD_H; y += 100) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(WORLD_W, y);
        ctx.stroke();
      }

      const nextTargetId = allocator === "slicex_ai" ? algState?.ambulance?.next_target_gnb_id : null;
      const preReserveMbps = allocator === "slicex_ai" ? algState?.ambulance?.pre_reserved_mbps ?? 0 : 0;

      // 1. True isotropic circular coverage cells
      for (const st of frame.towers) {
        const usable = algState?.usable_capacities?.[st.station_id] ?? st.nominal_capacity_mbps;
        const isOff = !st.active || usable <= 0;
        const isNoisy = st.noisy_neighbour;
        const isPreReserved = preReserveMbps > 0 && st.station_id === nextTargetId;

        if (showCoverage) {
          ctx.beginPath();
          ctx.arc(st.x, st.y, st.coverage_radius_m, 0, Math.PI * 2);
          ctx.fillStyle = isOff
            ? "rgba(229,72,77,0.045)"
            : isPreReserved
              ? "rgba(56,189,248,0.055)"
              : isNoisy
                ? "rgba(245,158,11,0.045)"
                : isLight
                  ? "rgba(2,132,199,0.035)"
                  : "rgba(56,189,248,0.025)";
          ctx.fill();
          ctx.strokeStyle = isOff
            ? "rgba(229,72,77,0.34)"
            : isPreReserved
              ? "rgba(56,189,248,0.52)"
              : isNoisy
                ? "rgba(245,158,11,0.36)"
                : isLight
                  ? "rgba(2,132,199,0.22)"
                  : "rgba(238,240,245,0.12)";
          ctx.setLineDash(isOff || isNoisy ? [7, 5] : isPreReserved ? [10, 4] : []);
          ctx.lineWidth = (isPreReserved ? 1.8 : 1) / effScale;
          ctx.stroke();
          ctx.setLineDash([]);
        }
      }

      // 2. Ambulance corridor route track
      const amb = frame.ues.find((u) => u.ue_id === "UE-URLLC-1");
      if (amb && amb.route_waypoints.length >= 2) {
        ctx.beginPath();
        ctx.moveTo(amb.route_waypoints[0][0], amb.route_waypoints[0][1]);
        for (let i = 1; i < amb.route_waypoints.length; i++) {
          ctx.lineTo(amb.route_waypoints[i][0], amb.route_waypoints[i][1]);
        }
        ctx.strokeStyle = "rgba(229,72,77,0.42)";
        ctx.lineWidth = 2 / effScale;
        ctx.setLineDash([7, 5]);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // 3. Handover / pre-reservation arcs
      for (const ho of frame.handover_events ?? []) {
        const src = towerMap.get(ho.source_tower_id);
        const dst = towerMap.get(ho.target_tower_id);
        if (src && dst) {
          ctx.beginPath();
          ctx.moveTo(src.x, src.y);
          ctx.lineTo(dst.x, dst.y);
          ctx.strokeStyle = ho.is_ambulance ? "#e5484d" : "#f59e0b";
          ctx.lineWidth = (ho.is_ambulance ? 2.6 : 1.4) / effScale;
          ctx.stroke();
        }
      }
      if (amb && nextTargetId && preReserveMbps > 0 && amb.serving_gnb_id !== nextTargetId) {
        const dst = towerMap.get(nextTargetId);
        const curPos = stAnim.prevPositions.get(amb.ue_id) ?? { x: amb.x, y: amb.y };
        const ax = curPos.x + (amb.x - curPos.x) * easeT;
        const ay = curPos.y + (amb.y - curPos.y) * easeT;
        if (dst) {
          ctx.beginPath();
          ctx.moveTo(ax, ay);
          ctx.lineTo(dst.x, dst.y);
          ctx.strokeStyle = "rgba(56,189,248,0.72)";
          ctx.lineWidth = 1.6 / effScale;
          ctx.setLineDash([5, 4]);
          ctx.stroke();
          ctx.setLineDash([]);
        }
      }

      // 4. Interpolated UEs & serving connections
      const filteredUes = frame.ues.filter((u) => sliceFilter === "ALL" || u.slice_id === sliceFilter);
      const linkBudget = clusterMode ? 35 : 90;
      let linksDrawn = 0;
      let ambDrawMeta: { ix: number; iy: number } | null = null;

      for (const ue of filteredUes) {
        const prev = stAnim.prevPositions.get(ue.ue_id) ?? { x: ue.x, y: ue.y };
        const ix = prev.x + (ue.x - prev.x) * easeT;
        const iy = prev.y + (ue.y - prev.y) * easeT;
        stAnim.currPositions.set(ue.ue_id, { x: ix, y: iy });

        const meta = SLICE_META[ue.slice_id];
        const st = ue.serving_gnb_id ? towerMap.get(ue.serving_gnb_id) : undefined;
        const qs = ue.serving_gnb_id ? qMap.get(`${ue.serving_gnb_id}:${ue.slice_id}`) : undefined;
        const hasDrop = qs && (qs.dropped_buffer_mbit > 0 || qs.dropped_deadline_mbit > 0);

        if (st && linksDrawn < linkBudget && (ue.ue_id === "UE-URLLC-1" || ue.current_demand_mbps > 0.3)) {
          linksDrawn += 1;
          ctx.beginPath();
          ctx.moveTo(ix, iy);
          ctx.lineTo(st.x, st.y);
          ctx.strokeStyle =
            ue.ue_id === "UE-URLLC-1"
              ? hasDrop
                ? "#e5484d"
                : "#4cc38a"
              : hasDrop
                ? "rgba(229,72,77,0.42)"
                : `${meta.color}38`;
          ctx.lineWidth = (ue.ue_id === "UE-URLLC-1" ? 2.2 : 0.85) / effScale;
          ctx.stroke();
        }

        const rScale = 1 / Math.max(0.75, Math.min(1.6, zoom * 0.95));
        ctx.fillStyle = meta.color;
        if (ue.ue_id === "UE-URLLC-1") {
          const d = 10 * rScale;
          ctx.beginPath();
          ctx.moveTo(ix, iy - d);
          ctx.lineTo(ix + d, iy);
          ctx.lineTo(ix, iy + d);
          ctx.lineTo(ix - d, iy);
          ctx.closePath();
          ctx.fill();
          ctx.strokeStyle = textPrimary;
          ctx.lineWidth = 1.6 / effScale;
          ctx.stroke();
          ambDrawMeta = { ix, iy };
        } else if (ue.slice_id === "URLLC") {
          const s = 4.6 * rScale;
          ctx.beginPath();
          ctx.moveTo(ix, iy - s);
          ctx.lineTo(ix + s * 0.9, iy + s * 0.85);
          ctx.lineTo(ix - s * 0.9, iy + s * 0.85);
          ctx.closePath();
          ctx.fill();
        } else if (ue.slice_id === "eMBB") {
          const s = 3.2 * rScale;
          ctx.fillRect(ix - s, iy - s, s * 2, s * 2);
        } else {
          ctx.beginPath();
          ctx.arc(ix, iy, 3.1 * rScale, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // 5. Base stations (gNBs) + Radial Live Slice Split Arcs + Crisp Label Chips
      for (const st of frame.towers) {
        const usable = algState?.usable_capacities?.[st.station_id] ?? st.nominal_capacity_mbps;
        const isOff = !st.active || usable <= 0;
        const isSel = selectedTowerId === st.station_id;
        const isHover = hoveredTowerId === st.station_id;
        const isPre = preReserveMbps > 0 && st.station_id === nextTargetId;
        const urllcQ = qMap.get(`${st.station_id}:URLLC`);
        const uDelay = urllcQ?.p95_delay_ms ?? 0;

        // Live slice share arc inside outer ring
        const dec = decMap.get(st.station_id);
        const alloc = dec?.final_allocation_mbps;
        const nodeR = 16 / Math.max(0.85, zoom * 0.9);

        if (isPre) {
          ctx.beginPath();
          ctx.arc(st.x, st.y, nodeR + 6 / effScale, 0, Math.PI * 2);
          ctx.strokeStyle = "#38bdf8";
          ctx.lineWidth = 1.5 / effScale;
          ctx.setLineDash([4 / effScale, 3 / effScale]);
          ctx.stroke();
          ctx.setLineDash([]);
        }

        ctx.beginPath();
        ctx.arc(st.x, st.y, nodeR, 0, Math.PI * 2);
        ctx.fillStyle = isOff ? "rgba(229,72,77,0.16)" : cardColor;
        ctx.fill();

        if (!isOff && alloc) {
          const total = Math.max(1, (alloc.URLLC || 0) + (alloc.eMBB || 0) + (alloc.mMTC || 0));
          const segs = [
            { val: alloc.URLLC || 0, color: "#e5484d" },
            { val: alloc.eMBB || 0, color: "#3b82f6" },
            { val: alloc.mMTC || 0, color: "#22c55e" },
          ];
          let aStart = -Math.PI / 2;
          for (const seg of segs) {
            const sweep = (seg.val / total) * Math.PI * 2;
            if (sweep > 0.02) {
              ctx.beginPath();
              ctx.arc(st.x, st.y, nodeR, aStart, aStart + sweep);
              ctx.strokeStyle = seg.color;
              ctx.lineWidth = (isSel ? 4.2 : 3.2) / effScale;
              ctx.stroke();
            }
            aStart += sweep;
          }
        } else {
          ctx.lineWidth = (isSel || isHover ? 2.6 : 2) / effScale;
          ctx.strokeStyle = isSel ? "#38bdf8" : isOff ? "#e5484d" : uDelay > 10 ? "#f59e0b" : "#4cc38a";
          ctx.stroke();
        }

        if (isSel || isHover) {
          ctx.beginPath();
          ctx.arc(st.x, st.y, nodeR + 3.5 / effScale, 0, Math.PI * 2);
          ctx.strokeStyle = isSel ? "#38bdf8" : textPrimary;
          ctx.lineWidth = 1.25 / effScale;
          ctx.stroke();
        }

        // Health center dot
        ctx.beginPath();
        ctx.arc(st.x, st.y, 4 / effScale, 0, Math.PI * 2);
        ctx.fillStyle = isOff ? "#e5484d" : uDelay > 10 ? "#f59e0b" : "#4cc38a";
        ctx.fill();

        if (showLabels) {
          const isCompact = size.w < 540;
          const fTitle = (isCompact ? 9 : 11) / effScale;
          const fSub = (isCompact ? 8 : 10) / effScale;
          const splitLabel = alloc
            ? `${(alloc.URLLC ?? 0).toFixed(0)}/${(alloc.eMBB ?? 0).toFixed(0)}/${(alloc.mMTC ?? 0).toFixed(0)}M`
            : `${usable.toFixed(0)}M`;
          const line1 = isPre ? `${st.name} · PRE-RES ${preReserveMbps.toFixed(0)}M` : st.name;
          const line2 = isOff ? "OFFLINE (KILLED)" : `${splitLabel} · ${uDelay.toFixed(1)}ms`;
          ctx.font = `500 ${fTitle}px "IBM Plex Mono", monospace`;
          const w1 = ctx.measureText(line1).width;
          ctx.font = `400 ${fSub}px "IBM Plex Mono", monospace`;
          const w2 = ctx.measureText(line2).width;
          const pad = (isCompact ? 10 : 14) / effScale;
          const boxW = Math.max(w1, w2) + pad;
          const boxH = (isCompact ? 25 : 31) / effScale;
          const bx = st.x - boxW * 0.5;
          const by = st.y + nodeR + 6 / effScale;

          ctx.fillStyle = isLight ? "rgba(255,255,255,0.92)" : "rgba(11,13,20,0.88)";
          ctx.strokeStyle = isSel
            ? "#38bdf8"
            : isPre
              ? "rgba(56,189,248,0.45)"
              : isLight
                ? "rgba(17,24,39,0.14)"
                : "rgba(238,240,245,0.12)";
          ctx.lineWidth = 1 / effScale;
          ctx.beginPath();
          ctx.roundRect(bx, by, boxW, boxH, 4 / effScale);
          ctx.fill();
          ctx.stroke();

          ctx.textAlign = "center";
          ctx.textBaseline = "top";
          ctx.fillStyle = textPrimary;
          ctx.font = `500 ${fTitle}px "IBM Plex Mono", monospace`;
          ctx.fillText(line1, st.x, by + (isCompact ? 3 : 4) / effScale);

          ctx.fillStyle = isOff ? "#e5484d" : uDelay > 10 ? "#f59e0b" : textMuted;
          ctx.font = `400 ${fSub}px "IBM Plex Mono", monospace`;
          ctx.fillText(line2, st.x, by + (isCompact ? 13.5 : 17) / effScale);
        }
      }

      // 6. Top-layer Ambulance status badge (drawn above all gNBs so rings never overlap text)
      if (ambDrawMeta) {
        const linkState = algState?.ambulance?.link_state ?? "ALIVE";
        const delayMs = algState?.ambulance?.urllc_p95_delay_ms ?? 0;
        const tagText = `Ambulance · ${linkState} (${delayMs.toFixed(1)}ms)`;
        ctx.font = `500 ${(size.w < 540 ? 9.5 : 11) / effScale}px "IBM Plex Mono", monospace`;
        const tw = ctx.measureText(tagText).width;
        const padX = 8 / effScale;
        const fullW = tw + padX * 2;
        const boxH = 21 / effScale;
        const bx = Math.max(8 / effScale, Math.min(WORLD_W - fullW - 8 / effScale, ambDrawMeta.ix - fullW * 0.5));
        const by = ambDrawMeta.iy < 68 ? ambDrawMeta.iy + 16 / effScale : ambDrawMeta.iy - 36 / effScale;

        ctx.fillStyle = isLight ? "rgba(255,255,255,0.96)" : "rgba(11,13,20,0.95)";
        ctx.strokeStyle = linkState === "ALIVE" ? "#4cc38a" : linkState === "DEGRADED" ? "#f59e0b" : "#e5484d";
        ctx.lineWidth = 1.1 / effScale;
        ctx.beginPath();
        ctx.roundRect(bx, by, fullW, boxH, 4 / effScale);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = textPrimary;
        ctx.textAlign = "left";
        ctx.textBaseline = "middle";
        ctx.fillText(tagText, bx + padX, by + boxH * 0.5);
      }

      ctx.restore();

      if (rawT < 1) {
        rafId = window.requestAnimationFrame(drawScene);
      }
    };

    rafId = window.requestAnimationFrame(drawScene);
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [
    frame,
    allocator,
    sliceFilter,
    showCoverage,
    showLabels,
    clusterMode,
    selectedTowerId,
    hoveredTowerId,
    zoom,
    pan,
    size,
    computeTransform,
  ]);

  const toWorldCoords = (clientX: number, clientY: number) => {
    if (!canvasRef.current) return null;
    const rect = canvasRef.current.getBoundingClientRect();
    const { effScale, offsetX, offsetY } = computeTransform(size.w, size.h);
    return {
      wx: (clientX - rect.left - offsetX) / effScale,
      wy: (clientY - rect.top - offsetY) / effScale,
    };
  };

  const findNearestTower = (wx: number, wy: number) => {
    if (!frame) return null;
    let nearest: string | null = null;
    let bestD = 32;
    for (const st of frame.towers) {
      const d = Math.hypot(st.x - wx, st.y - wy);
      if (d < bestD) {
        bestD = d;
        nearest = st.station_id;
      }
    }
    return nearest;
  };

  const handleClick = (ev: React.MouseEvent<HTMLCanvasElement>) => {
    if (dragRef.current.moved) return;
    const coords = toWorldCoords(ev.clientX, ev.clientY);
    if (!coords) return;
    const tid = findNearestTower(coords.wx, coords.wy);
    if (tid) onSelectTower(tid);
  };

  return (
    <div className="space-y-2.5">
      <div
        ref={containerRef}
        className="relative rounded-lg overflow-hidden"
        style={{ border: "1px solid var(--border-hairline)", backgroundColor: "var(--bg-deepest)" }}
      >
        <div className="absolute top-3 right-3 z-10 flex items-center gap-1">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(2.4, Number((z + 0.2).toFixed(2))))}
            className="w-8 h-8 inline-flex items-center justify-center btn-secondary"
            title="Zoom in"
            aria-label="Zoom in"
          >
            <ZoomIn size={14} strokeWidth={1.5} />
          </button>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.75, Number((z - 0.2).toFixed(2))))}
            className="w-8 h-8 inline-flex items-center justify-center btn-secondary"
            title="Zoom out"
            aria-label="Zoom out"
          >
            <ZoomOut size={14} strokeWidth={1.5} />
          </button>
          <button
            type="button"
            onClick={() => {
              setZoom(1.0);
              setPan({ x: 0, y: 0 });
            }}
            className="w-8 h-8 inline-flex items-center justify-center btn-secondary"
            title="Reset zoom and pan"
            aria-label="Fit canvas to view"
          >
            <Maximize2 size={14} strokeWidth={1.5} />
          </button>
        </div>

        <canvas
          ref={canvasRef}
          style={{ width: "100%", height: `${size.h}px` }}
          onClick={handleClick}
          onMouseDown={(e) => {
            dragRef.current = {
              active: true,
              moved: false,
              sx: e.clientX,
              sy: e.clientY,
              ox: pan.x,
              oy: pan.y,
            };
          }}
          onMouseMove={(e) => {
            if (dragRef.current.active) {
              const dx = e.clientX - dragRef.current.sx;
              const dy = e.clientY - dragRef.current.sy;
              if (Math.hypot(dx, dy) > 4) dragRef.current.moved = true;
              setPan({
                x: dragRef.current.ox + dx,
                y: dragRef.current.oy + dy,
              });
              return;
            }
            const coords = toWorldCoords(e.clientX, e.clientY);
            if (coords) {
              const tid = findNearestTower(coords.wx, coords.wy);
              setHoveredTowerId((prev) => (prev === tid ? prev : tid));
            }
          }}
          onMouseUp={() => {
            dragRef.current.active = false;
          }}
          onMouseLeave={() => {
            dragRef.current.active = false;
            setHoveredTowerId(null);
          }}
          className={`block ${hoveredTowerId ? "cursor-pointer" : "cursor-grab active:cursor-grabbing"}`}
        />
      </div>

      {/* Concise Visual Legend Strip */}
      <div
        className="flex flex-wrap items-center justify-between gap-x-5 gap-y-2 text-[11px] font-mono-num px-1"
        style={{ color: "var(--text-muted)" }}
      >
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block w-2.5 h-2.5 rotate-45" style={{ backgroundColor: "var(--urllc)" }} />
            Ambulance / URLLC
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block w-2 h-2" style={{ backgroundColor: "var(--embb)" }} />
            eMBB UE
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block w-2 h-2 rounded-full" style={{ backgroundColor: "var(--mmtc)" }} />
            mMTC Sensor
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block w-3 h-[2px]" style={{ backgroundColor: "#38bdf8" }} />
            Next gNB pre-reservation
          </span>
        </div>
        <span>Ring arcs = live URLLC / eMBB / mMTC allocation share · Click any gNB to inspect</span>
      </div>
    </div>
  );
};
