import React, { useEffect, useRef, useState } from "react";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { BHUBANESWAR_TOWERS_FACT, BHUBANESWAR_ZONES_FACT } from "../../lib/publicData";

gsap.registerPlugin(ScrollTrigger);

interface CrisisBeat {
  tick: string;
  title: string;
  detail: string;
  activeZoneId: string;
  damagedTowerId?: string;
  steeringActive?: boolean;
  ambSum: number;
  ambNh16: number;
  iter4k: string;
  rasulIot: string;
}

const CRISIS_BEATS: CrisisBeat[] = [
  {
    tick: "T+6 to 8 min",
    title: "1. 4K traffic burst at ITER Campus",
    detail:
      "Students stream live cyclone updates in 4K (+15,000 streams -> 20,000 total in ITER Campus). Aggregate eMBB demand climbs sharply across ITER Campus and Jagamohan Nagar towers.",
    activeZoneId: "iter_campus",
    ambSum: 1,
    ambNh16: 0,
    iter4k: "20,000 streams",
    rasulIot: "20,000 sensors",
  },
  {
    tick: "T+14 to 16 min",
    title: "2. Tower damage & capacity drop",
    detail:
      "Grid power flickers degrade local capacity by 40% (remaining capacity = 60 Mbps). Reactive baseline schedules overshoot or lag by a full minute before recovering.",
    activeZoneId: "iter_campus",
    damagedTowerId: "gnb-jagamohan-nagar",
    steeringActive: true,
    ambSum: 1,
    ambNh16: 0,
    iter4k: "20,000 streams",
    rasulIot: "20,000 sensors",
  },
  {
    tick: "T+26 to 28 min",
    title: "3. Flood & utility IoT burst in Rasulgarh",
    detail:
      "Sensors rise 5x from 20,000 to 100,000 devices reporting storm telemetry. Massive uplink bursts coincide with ongoing city broadband congestion.",
    activeZoneId: "rasulgarh",
    damagedTowerId: "gnb-jagamohan-nagar",
    steeringActive: true,
    ambSum: 1,
    ambNh16: 0,
    iter4k: "20,000 streams",
    rasulIot: "100,000 sensors",
  },
  {
    tick: "T+34 to 36 min",
    title: "4. Emergency ambulance convergence at SUM Hospital",
    detail:
      "Nine additional ambulances converge on SUM Hospital (10 active ambulances, 8.5 Mbps HD video + telemetry each). Random Forest flags emergency; XGBoost switches to P99; eMBB steering offloads overflow to neighbors at 1.25x cost.",
    activeZoneId: "sum_hospital",
    damagedTowerId: "gnb-jagamohan-nagar",
    steeringActive: true,
    ambSum: 10,
    ambNh16: 0,
    iter4k: "20,000 streams",
    rasulIot: "100,000 sensors",
  },
  {
    tick: "T+36 to 38 min",
    title: "5. NH-16 emergency convoy across the corridor",
    detail:
      "Five more ambulances travel along the NH-16 Corridor (Jayadev Vihar & Vani Vihar). HiGHS LP + Safety Controller preserve URLLC delay <= 10 ms and packet loss < 0.5% while baselines degrade.",
    activeZoneId: "nh16_corridor",
    damagedTowerId: "gnb-jagamohan-nagar",
    steeringActive: true,
    ambSum: 10,
    ambNh16: 5,
    iter4k: "20,000 streams",
    rasulIot: "100,000 sensors",
  },
];

export const BhubaneswarScrollMap: React.FC = () => {
  const [activeBeat, setActiveBeat] = useState(0);
  const triggerRefs = useRef<Array<HTMLButtonElement | null>>([]);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (mq.matches) return;

    const triggers: ScrollTrigger[] = [];
    triggerRefs.current.forEach((el, idx) => {
      if (!el) return;
      triggers.push(
        ScrollTrigger.create({
          trigger: el,
          start: "top 60%",
          end: "bottom 40%",
          onEnter: () => setActiveBeat(idx),
          onEnterBack: () => setActiveBeat(idx),
        })
      );
    });

    return () => {
      triggers.forEach((t) => t.kill());
    };
  }, []);

  const beat = CRISIS_BEATS[activeBeat];

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
      {/* Left: Open Editorial Chapter Track (no nested boxes) */}
      <div className="lg:col-span-5 divide-y divide-[var(--border-hairline)] hairline-t hairline-b">
        {CRISIS_BEATS.map((item, idx) => {
          const active = idx === activeBeat;
          return (
            <button
              key={item.tick}
              ref={(el) => {
                triggerRefs.current[idx] = el;
              }}
              type="button"
              onClick={() => setActiveBeat(idx)}
              className="w-full text-left py-5 pl-4 pr-2 transition-colors cursor-pointer relative"
              style={{
                borderLeft: active ? "2px solid var(--accent)" : "2px solid transparent",
                backgroundColor: active ? "color-mix(in srgb, var(--bg-raised) 45%, transparent)" : "transparent",
              }}
            >
              <div className="font-mono-num text-xs" style={{ color: active ? "var(--accent)" : "var(--text-muted)" }}>
                {item.tick}
              </div>
              <h3
                className="text-base font-medium mt-1"
                style={{ color: active ? "var(--text-primary)" : "var(--text-secondary)" }}
              >
                {item.title}
              </h3>
              <p
                className="text-sm mt-1.5 leading-relaxed"
                style={{ color: active ? "var(--text-secondary)" : "var(--text-muted)" }}
              >
                {item.detail}
              </p>
            </button>
          );
        })}
      </div>

      {/* Right: Sticky Frameless Topographic Map Stage */}
      <div className="lg:col-span-7 lg:sticky lg:top-24 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono-num">
          <span style={{ color: "var(--text-secondary)" }}>
            6 zones · 10 gNB sites (100 Mbps nominal)
          </span>
          <span style={{ color: "var(--text-muted)" }}>
            Schematic city model (not to scale)
          </span>
        </div>

        <div
          className="rounded-lg overflow-hidden"
          style={{ backgroundColor: "var(--bg-deepest)", border: "1px solid var(--border-hairline)" }}
        >
          <svg
            viewBox="0 0 1000 800"
            className="w-full h-auto block select-none"
            role="img"
            aria-label="Bhubaneswar schematic digital twin map with 6 zones and 10 towers"
          >
            <defs>
              <pattern id="bhubaneswar-grid" width="100" height="100" patternUnits="userSpaceOnUse">
                <path d="M 100 0 L 0 0 0 100" fill="none" stroke="rgba(238,240,245,0.05)" strokeWidth="1" />
              </pattern>
              <marker id="steer-arrow" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                <path d="M 0 1 L 10 5 L 0 9 z" fill="#3b82f6" />
              </marker>
            </defs>
            <rect width="1000" height="800" fill="url(#bhubaneswar-grid)" />

            {/* 6 Zones */}
            {BHUBANESWAR_ZONES_FACT.map((z) => {
              const isFocused = beat.activeZoneId === z.zone_id;
              const isAmbZone =
                (z.zone_id === "sum_hospital" && beat.ambSum > 1) ||
                (z.zone_id === "nh16_corridor" && beat.ambNh16 > 0);
              const strokeCol = isAmbZone
                ? "var(--urllc)"
                : isFocused
                  ? "var(--warn)"
                  : "rgba(163,169,184,0.2)";
              const fillCol = isAmbZone
                ? "rgba(229,72,77,0.09)"
                : isFocused
                  ? "rgba(245,158,11,0.06)"
                  : "rgba(163,169,184,0.025)";

              const metaLine =
                z.zone_id === "sum_hospital"
                  ? `Amb: ${beat.ambSum} · Pop ${z.pop}`
                  : z.zone_id === "nh16_corridor"
                    ? `Amb: ${beat.ambNh16} · Pop ${z.pop}`
                    : z.zone_id === "iter_campus"
                      ? `${beat.iter4k} · Pop ${z.pop}`
                      : z.zone_id === "rasulgarh"
                        ? `${beat.rasulIot} · Pop ${z.pop}`
                        : `Pop ${z.pop} · 4K: ${z.streams}`;

              return (
                <g key={z.zone_id}>
                  <rect
                    x={z.x}
                    y={z.y}
                    width={z.w}
                    height={z.h}
                    rx={10}
                    fill={fillCol}
                    stroke={strokeCol}
                    strokeWidth={isFocused || isAmbZone ? 2 : 1}
                  />
                  <text x={z.x + 16} y={z.y + 26} fill="var(--text-primary)" fontSize="14" fontWeight="500">
                    {z.name.split(" (")[0]}
                  </text>
                  <text x={z.x + 16} y={z.y + 44} fill="var(--text-muted)" fontSize="11" className="font-mono-num">
                    {metaLine}
                  </text>
                </g>
              );
            })}

            {/* Example eMBB Neighbor Steering when active */}
            {beat.steeringActive && (
              <g>
                <path
                  d="M 195 565 Q 360 455 535 455"
                  fill="none"
                  stroke="#3b82f6"
                  strokeWidth="2.2"
                  strokeDasharray="6 4"
                  markerEnd="url(#steer-arrow)"
                />
                <rect x="292" y="468" width="144" height="22" rx="4" fill="var(--bg-deepest)" stroke="#3b82f6" strokeWidth="1" />
                <text x="364" y="483" textAnchor="middle" fill="#3b82f6" fontSize="11" className="font-mono-num" fontWeight="500">
                  eMBB Steer (1.25x)
                </text>
              </g>
            )}

            {/* 10 gNB Towers */}
            {BHUBANESWAR_TOWERS_FACT.map((st) => {
              const isDmg = beat.damagedTowerId === st.id;
              const isFocus = beat.activeZoneId === st.zone;
              const ringCol = isDmg ? "var(--warn)" : isFocus ? "var(--accent)" : "var(--ok)";
              return (
                <g key={st.id} transform={`translate(${st.x}, ${st.y})`}>
                  <circle
                    r={40}
                    fill="none"
                    stroke={ringCol}
                    strokeWidth={isDmg ? 2 : 1}
                    strokeDasharray={isDmg ? "5 4" : undefined}
                    opacity={0.65}
                  />
                  <circle r={20} fill="var(--bg-deepest)" stroke={ringCol} strokeWidth="1.75" />
                  <text y="4" textAnchor="middle" fill="var(--text-primary)" fontSize="10.5" className="font-mono-num" fontWeight="500">
                    {isDmg ? "60M" : "100M"}
                  </text>
                  <text y="36" textAnchor="middle" fill="var(--text-primary)" fontSize="11.5" fontWeight="500">
                    {st.name}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>
      </div>
    </div>
  );
};
