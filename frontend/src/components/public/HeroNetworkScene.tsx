import React, { useEffect, useRef, useState } from "react";
import { SLICE_PROFILES_FACT } from "../../lib/publicData";

type SliceFilter = "ALL" | "URLLC" | "eMBB" | "mMTC";

const FILTER_OPTIONS: Array<{ id: SliceFilter; label: string }> = [
  { id: "ALL", label: "All slices" },
  { id: "URLLC", label: "URLLC" },
  { id: "eMBB", label: "eMBB" },
  { id: "mMTC", label: "mMTC" },
];

export const HeroNetworkScene: React.FC = () => {
  const [sliceFilter, setSliceFilter] = useState<SliceFilter>("ALL");
  const [ambStep, setAmbStep] = useState(18);
  const [reducedMotion, setReducedMotion] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReducedMotion(mq.matches);
    const onChange = () => setReducedMotion(mq.matches);
    mq.addEventListener?.("change", onChange);
    return () => mq.removeEventListener?.("change", onChange);
  }, []);

  // Gentle ambulance trajectory progress along NH-16 -> SUM Hospital corridor
  useEffect(() => {
    if (reducedMotion) return;
    const id = window.setInterval(() => {
      setAmbStep((prev) => (prev + 1) % 100);
    }, 90);
    return () => window.clearInterval(id);
  }, [reducedMotion]);

  // Code-rendered cellular glyph wavefront canvas (unslop/effects.md discipline: capped DPR, 8 fps, IO paused)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const chars = " .·:|+5Gms";
    const cell = 11;
    let frame = 0;
    let last = 0;
    let step = 0;
    let visible = true;

    const resizeAndBake = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.max(320, Math.floor(rect.width * dpr));
      canvas.height = Math.max(240, Math.floor(rect.height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      return { w: rect.width, h: rect.height };
    };

    let dims = resizeAndBake();
    const sources = [
      { rx: 0.62, ry: 0.24, r: 0.26, hue: "229, 72, 77" }, // URLLC SUM tower
      { rx: 0.72, ry: 0.56, r: 0.30, hue: "59, 130, 246" }, // eMBB Campus tower
      { rx: 0.87, ry: 0.72, r: 0.24, hue: "52, 211, 153" }, // mMTC IoT tower
    ];

    const draw = (tick: number) => {
      const { w, h } = dims;
      ctx.clearRect(0, 0, w, h);
      ctx.font = `500 10px "IBM Plex Mono", ui-monospace, monospace`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";

      const cols = Math.floor(w / cell);
      const rows = Math.floor(h / cell);

      for (let gy = 0; gy < rows; gy++) {
        for (let gx = 0; gx < cols; gx++) {
          const px = gx * cell + cell * 0.5;
          const py = gy * cell + cell * 0.5;
          const nx = px / w;
          const ny = py / h;

          // Keep left 18% quiet for overlap comfort near text boundary
          const leftFade = Math.max(0, Math.min(1, (nx - 0.08) / 0.28));
          const edgeFade =
            Math.min(1, ny / 0.14) *
            Math.min(1, (1 - ny) / 0.16) *
            Math.min(1, (1 - nx) / 0.1);

          let field = 0;
          let dominantHue = "56, 189, 248";
          let bestContrib = 0;

          for (const s of sources) {
            const dx = nx - s.rx;
            const dy = ny - s.ry;
            const dist = Math.hypot(dx * 1.15, dy);
            const ring = Math.cos(dist * 26 - tick * 0.16) * 0.5 + 0.5;
            const env = Math.exp(-(dist * dist) / (s.r * s.r));
            const contrib = env * (0.45 + 0.55 * ring);
            field += contrib;
            if (contrib > bestContrib) {
              bestContrib = contrib;
              dominantHue = s.hue;
            }
          }

          const intensity = Math.min(1, field * leftFade * edgeFade * 0.82);
          if (intensity < 0.09) continue;

          const charIdx = Math.min(
            chars.length - 1,
            Math.max(1, Math.floor(intensity * (chars.length - 1)))
          );
          ctx.fillStyle = `rgba(${dominantHue}, ${(intensity * 0.42).toFixed(3)})`;
          ctx.fillText(chars[charIdx], px, py);
        }
      }
    };

    const io = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
    });
    io.observe(canvas);

    const onResize = () => {
      dims = resizeAndBake();
      draw(step);
    };
    window.addEventListener("resize", onResize);

    draw(0);
    if (!reducedMotion) {
      const loop = (now: number) => {
        frame = requestAnimationFrame(loop);
        if (!visible || now - last < 125) return;
        last = now;
        step += 1;
        draw(step);
      };
      frame = requestAnimationFrame(loop);
    }

    return () => {
      cancelAnimationFrame(frame);
      io.disconnect();
      window.removeEventListener("resize", onResize);
    };
  }, [reducedMotion]);

  const progress = ambStep / 100;
  // Smooth ambulance transit from (135, 360) -> SUM Hospital (395, 118)
  const ambX = 135 + progress * 250;
  const ambY = 360 - progress * 238;

  const isVisible = (slice: "URLLC" | "eMBB" | "mMTC") =>
    sliceFilter === "ALL" || sliceFilter === slice;

  const activeSliceMeta =
    sliceFilter === "ALL"
      ? null
      : SLICE_PROFILES_FACT.find((s) => s.id === sliceFilter) || null;

  return (
    <div className="relative w-full select-none">
      {/* Unboxed atmospheric telemetry canvas */}
      <div className="relative h-[380px] sm:h-[430px] lg:h-[470px] w-full overflow-hidden">
        <canvas
          ref={canvasRef}
          aria-hidden="true"
          className="absolute inset-0 w-full h-full pointer-events-none"
        />

        {/* Soft edge fade into page ink */}
        <div
          aria-hidden="true"
          className="absolute inset-0 pointer-events-none"
          style={{
            background:
              "radial-gradient(ellipse at 65% 48%, transparent 45%, var(--bg-page) 98%)",
          }}
        />

        {/* Slice Filter Pill-free Hairline Switcher (Top Right) */}
        <div className="relative z-10 flex items-center justify-end gap-1 pt-1">
          {FILTER_OPTIONS.map((opt) => {
            const active = sliceFilter === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => setSliceFilter(opt.id)}
                className="px-2.5 py-1.5 text-xs rounded-md transition-colors cursor-pointer"
                style={{
                  backgroundColor: active ? "var(--bg-raised)" : "transparent",
                  color: active ? "var(--text-primary)" : "var(--text-muted)",
                  border: active ? "1px solid var(--border-strong)" : "1px solid transparent",
                  fontWeight: active ? 500 : 400,
                }}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        {/* Architectural Schematic Overlay (strictly separated coordinates — zero overlapping labels) */}
        <svg
          viewBox="0 0 720 420"
          className="relative z-10 w-full h-[335px] sm:h-[385px] lg:h-[420px]"
          role="img"
          aria-label="Schematic 5G RAN network slicing one 100 Mbps physical tower trunk into URLLC emergency, eMBB broadband, and mMTC sensor channels"
        >
          {/* Left Shared Physical Radio Source */}
          <g transform="translate(24, 178)">
            <rect
              width="124"
              height="60"
              rx="8"
              fill="var(--bg-card)"
              stroke="var(--border-strong)"
              strokeWidth="1"
            />
            <text
              x="14"
              y="26"
              fill="var(--text-primary)"
              fontSize="12"
              fontWeight="500"
              className="font-mono-num"
            >
              100 Mbps gNB
            </text>
            <text x="14" y="44" fill="var(--text-muted)" fontSize="11">
              Physical trunk
            </text>
          </g>

          {/* 3 Isolated Logical Slice Paths */}
          {/* URLLC Path -> gNB-1 SUM Hospital */}
          <path
            d="M 148 198 C 235 198, 255 110, 396 110"
            fill="none"
            stroke="var(--urllc)"
            strokeWidth={isVisible("URLLC") ? 2.5 : 1}
            strokeOpacity={isVisible("URLLC") ? 0.95 : 0.16}
          />
          {/* eMBB Path -> gNB-2 Campus */}
          <path
            d="M 148 208 C 245 208, 275 232, 468 232"
            fill="none"
            stroke="var(--embb)"
            strokeWidth={isVisible("eMBB") ? 2.2 : 1}
            strokeOpacity={isVisible("eMBB") ? 0.88 : 0.16}
          />
          {/* mMTC Path -> gNB-4 IoT Hub */}
          <path
            d="M 148 218 C 245 218, 295 316, 560 316"
            fill="none"
            stroke="var(--mmtc)"
            strokeWidth={isVisible("mMTC") ? 2 : 1}
            strokeDasharray="5 5"
            strokeOpacity={isVisible("mMTC") ? 0.88 : 0.16}
          />

          {/* Emergency Ambulance Route */}
          <line
            x1="135"
            y1="360"
            x2="385"
            y2="122"
            stroke="var(--urllc)"
            strokeWidth="1.25"
            strokeDasharray="4 4"
            strokeOpacity={isVisible("URLLC") ? 0.45 : 0.12}
          />

          {/* gNB-1 SUM Hospital (URLLC priority) */}
          <g opacity={isVisible("URLLC") ? 1 : 0.28}>
            <circle
              cx="396"
              cy="110"
              r="34"
              fill="rgba(229,72,77,0.08)"
              stroke="var(--urllc)"
              strokeOpacity="0.45"
              strokeWidth="1"
            />
            <circle cx="396" cy="110" r="14" fill="var(--bg-card)" stroke="var(--urllc)" strokeWidth="1.75" />
            <text
              x="396"
              y="114"
              textAnchor="middle"
              fill="var(--text-primary)"
              fontSize="10"
              fontWeight="500"
              className="font-mono-num"
            >
              gNB-1
            </text>
            {/* Clean pinned callout tag above right of tower — zero collision */}
            <line x1="412" y1="96" x2="442" y2="70" stroke="var(--urllc)" strokeWidth="1" strokeOpacity="0.65" />
            <rect
              x="442"
              y="48"
              width="192"
              height="40"
              rx="6"
              fill="var(--bg-card)"
              stroke="var(--border-strong)"
              strokeWidth="1"
            />
            <text x="454" y="65" fill="var(--text-primary)" fontSize="11.5" fontWeight="500">
              SUM Hospital · URLLC
            </text>
            <text x="454" y="80" fill="var(--urllc)" fontSize="10.5" className="font-mono-num">
              Min 20 Mbps · Target 5 ms
            </text>
          </g>

          {/* gNB-2 Campus 4K Streaming (eMBB) */}
          <g opacity={isVisible("eMBB") ? 1 : 0.25}>
            <circle
              cx="468"
              cy="232"
              r="30"
              fill="rgba(59,130,246,0.08)"
              stroke="var(--embb)"
              strokeDasharray="4 3"
              strokeOpacity="0.5"
              strokeWidth="1"
            />
            <circle cx="468" cy="232" r="13" fill="var(--bg-card)" stroke="var(--embb)" strokeWidth="1.6" />
            <text
              x="468"
              y="236"
              textAnchor="middle"
              fill="var(--text-primary)"
              fontSize="10"
              fontWeight="500"
              className="font-mono-num"
            >
              gNB-2
            </text>
            {/* Pinned callout strictly to the right */}
            <line x1="484" y1="224" x2="516" y2="208" stroke="var(--embb)" strokeWidth="1" strokeOpacity="0.65" />
            <rect
              x="516"
              y="188"
              width="180"
              height="40"
              rx="6"
              fill="var(--bg-card)"
              stroke="var(--border-strong)"
              strokeWidth="1"
            />
            <text x="528" y="205" fill="var(--text-primary)" fontSize="11.5" fontWeight="500">
              ITER Campus · eMBB
            </text>
            <text x="528" y="220" fill="var(--embb)" fontSize="10.5" className="font-mono-num">
              Steerable · 5QI 6 · 30 ms
            </text>
          </g>

          {/* gNB-4 Rasulgarh IoT Hub (mMTC) */}
          <g opacity={isVisible("mMTC") ? 1 : 0.25}>
            <circle cx="560" cy="316" r="24" fill="rgba(34,197,94,0.08)" stroke="var(--mmtc)" strokeOpacity="0.45" strokeWidth="1" />
            <circle cx="560" cy="316" r="12" fill="var(--bg-card)" stroke="var(--mmtc)" strokeWidth="1.5" />
            <text
              x="560"
              y="320"
              textAnchor="middle"
              fill="var(--text-primary)"
              fontSize="9.5"
              fontWeight="500"
              className="font-mono-num"
            >
              gNB-4
            </text>
            <text x="560" y="356" textAnchor="middle" fill="var(--text-secondary)" fontSize="11">
              Rasulgarh IoT · up to 100k sensors
            </text>
          </g>

          {/* Moving Emergency Ambulance Marker */}
          <g opacity={isVisible("URLLC") ? 1 : 0.25}>
            <line
              x1={ambX}
              y1={ambY}
              x2="396"
              y2="110"
              stroke="var(--urllc)"
              strokeWidth="1.5"
              strokeOpacity="0.7"
            />
            <circle cx={ambX} cy={ambY} r="9" fill="rgba(229,72,77,0.22)" />
            <circle cx={ambX} cy={ambY} r="4.5" fill="var(--urllc)" stroke="#ffffff" strokeWidth="1.2" />
            <rect
              x={Math.min(265, Math.max(24, ambX - 42))}
              y={Math.min(392, ambY + 14)}
              width="148"
              height="22"
              rx="4"
              fill="var(--bg-deepest)"
              stroke="var(--urllc)"
              strokeOpacity="0.6"
              strokeWidth="0.9"
            />
            <text
              x={Math.min(265, Math.max(24, ambX - 42)) + 8}
              y={Math.min(392, ambY + 14) + 14}
              fill="var(--text-primary)"
              fontSize="10"
              className="font-mono-num"
            >
              Ambulance UE-URLLC-1
            </text>
          </g>
        </svg>
      </div>

      {/* Quiet Spec Footnote Rail (no boxed borders) */}
      <div className="hairline-t pt-3 flex flex-wrap items-center justify-between gap-4 text-xs">
        {activeSliceMeta ? (
          <div className="flex flex-wrap items-center gap-4">
            <span className="font-medium flex items-center gap-2" style={{ color: "var(--text-primary)" }}>
              <span className="w-2 h-2 rounded-full" style={{ backgroundColor: activeSliceMeta.color }} />
              {activeSliceMeta.name}
            </span>
            <span className="font-mono-num" style={{ color: "var(--text-secondary)" }}>
              SST {activeSliceMeta.sst} · 5QI {activeSliceMeta.fiveQi} · Target {activeSliceMeta.targetDelayMs} ms (Max {activeSliceMeta.maxDelayMs} ms) · Floor {activeSliceMeta.minMbps} Mbps
            </span>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
            {SLICE_PROFILES_FACT.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setSliceFilter(s.id)}
                className="flex items-center gap-2 text-left cursor-pointer hover:opacity-90"
              >
                <span className="w-2 h-2 rounded-full" style={{ backgroundColor: s.color }} />
                <span className="font-medium" style={{ color: "var(--text-primary)" }}>
                  {s.id}
                </span>
                <span className="font-mono-num" style={{ color: "var(--text-muted)" }}>
                  {s.targetDelayMs} ms · min {s.minMbps} Mbps
                </span>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
