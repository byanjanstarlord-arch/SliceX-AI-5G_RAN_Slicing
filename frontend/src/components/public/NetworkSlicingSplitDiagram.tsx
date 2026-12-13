import React, { useEffect, useRef, useState } from "react";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { SLICE_PROFILES_FACT } from "../../lib/publicData";

gsap.registerPlugin(ScrollTrigger);

export const NetworkSlicingSplitDiagram: React.FC = () => {
  const [splitProgress, setSplitProgress] = useState(1);
  const sectionRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (mq.matches || !sectionRef.current) {
      setSplitProgress(1);
      return;
    }

    const ctx = gsap.context(() => {
      ScrollTrigger.create({
        trigger: sectionRef.current,
        start: "top 80%",
        end: "center 45%",
        scrub: true,
        onUpdate: (self) => {
          setSplitProgress(Math.max(0.2, Math.min(1, self.progress)));
        },
      });
    }, sectionRef);

    return () => ctx.revert();
  }, []);

  const spread = 104 * splitProgress;

  return (
    <div ref={sectionRef} className="space-y-6">
      <div className="hairline-t hairline-b py-8">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-4 text-xs font-mono-num">
          <span style={{ color: "var(--text-secondary)" }}>
            Abstract RAN resource partitioning (Mbps / 20 ms subframe queues)
          </span>
          <span style={{ color: "var(--text-muted)" }}>
            Dynamic logical quotas over shared radio hardware
          </span>
        </div>

        <svg
          viewBox="0 0 920 310"
          className="w-full h-auto block select-none"
          role="img"
          aria-label="Diagram showing one shared 5G RAN gNB splitting dynamically into URLLC, eMBB, and mMTC logical slices"
        >
          {/* Left Shared Physical RAN Source */}
          <g transform="translate(12, 95)">
            <rect
              width="200"
              height="120"
              rx="8"
              fill="var(--bg-card)"
              stroke="var(--border-strong)"
              strokeWidth="1"
            />
            <text x="20" y="38" fill="var(--text-primary)" fontSize="14.5" fontWeight="500">
              Shared 5G gNB
            </text>
            <text x="20" y="60" fill="var(--accent)" fontSize="12" className="font-mono-num">
              100 Mbps nominal
            </text>
            <text x="20" y="82" fill="var(--text-muted)" fontSize="11" className="font-mono-num">
              25 subframes x 20 ms
            </text>
            <text x="20" y="100" fill="var(--text-muted)" fontSize="11" className="font-mono-num">
              1,500 B FIFO queues
            </text>
          </g>

          {/* Logical Slice Channels */}
          <path
            d={`M 212 155 C 325 155, 345 ${155 - spread}, 440 ${155 - spread}`}
            fill="none"
            stroke="var(--urllc)"
            strokeWidth="2.2"
          />
          <path
            d="M 212 155 L 440 155"
            fill="none"
            stroke="var(--embb)"
            strokeWidth="2.2"
          />
          <path
            d={`M 212 155 C 325 155, 345 ${155 + spread}, 440 ${155 + spread}`}
            fill="none"
            stroke="var(--mmtc)"
            strokeWidth="2.2"
          />

          {/* Right Endpoint Spec Channels (Hairline rules, not thick neon boxes) */}
          {[
            { sl: SLICE_PROFILES_FACT[0], y: 155 - spread },
            { sl: SLICE_PROFILES_FACT[1], y: 155 },
            { sl: SLICE_PROFILES_FACT[2], y: 155 + spread },
          ].map(({ sl, y }) => (
            <g key={sl.id} transform={`translate(440, ${y - 36})`}>
              <rect
                width="468"
                height="72"
                rx="6"
                fill="var(--bg-card)"
                stroke="var(--border-hairline)"
                strokeWidth="1"
              />
              <rect x="0" y="0" width="3" height="72" rx="1.5" fill={sl.color} />
              <text x="18" y="26" fill="var(--text-primary)" fontSize="13.5" fontWeight="500">
                {sl.name}
              </text>
              <text x="452" y="26" textAnchor="end" fill={sl.color} fontSize="11.5" className="font-mono-num">
                SST {sl.sst} · 5QI {sl.fiveQi} · Priority {sl.priority}
              </text>
              <text x="18" y="50" fill="var(--text-secondary)" fontSize="11.5" className="font-mono-num">
                Target {sl.targetDelayMs} ms (Max {sl.maxDelayMs} ms) · Rel {sl.reliability} · Range {sl.minMbps}-{sl.maxMbps} Mbps
              </text>
            </g>
          ))}
        </svg>

        <p className="text-xs pt-4" style={{ color: "var(--text-muted)" }}>
          Scope note: SliceX AI models RAN slice capacity allocation in Mbps per tick across finite-buffer 20 ms subframe queues—not physical PRB spectrum grids or 5G Core (AMF/SMF/NSSF) signaling.
        </p>
      </div>
    </div>
  );
};
