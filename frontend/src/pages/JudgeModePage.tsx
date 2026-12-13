import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Download,
  FastForward,
  FileSpreadsheet,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  SkipBack,
  SkipForward,
  Sliders,
} from "lucide-react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { api } from "../lib/api";
import {
  CityComparison,
  DecisionRecord,
  Scenario,
  SliceId,
  SteeringActionItem,
} from "../types/slicex";
import { CityMapSvg } from "../components/judge/CityMapSvg";
import { CityMapLegend } from "../components/judge/CityMapLegend";
import { AIPipelineStrip } from "../components/judge/AIPipelineStrip";
import { KpiComparisonTable } from "../components/judge/KpiComparisonTable";
import { TowerDetailPanel } from "../components/judge/TowerDetailPanel";
import { SlaInspectionPanel } from "../components/judge/SlaInspectionPanel";
import { SteeringDetailPanel } from "../components/judge/SteeringDetailPanel";
import { ModelPerformancePanel } from "../components/judge/ModelPerformancePanel";
import {
  ForecastConeChart,
  PerTowerAllocationBars,
  ZoneSlaHeatmap,
} from "../components/judge/JudgeCharts";
import { DecisionExplorerPanel } from "../components/judge/DecisionExplorerModal";
import { ProvenanceBadge } from "../components/shared/ProvenanceBadge";
import { ALLOCATOR_LABELS } from "../lib/sliceTokens";

interface JudgeModePageProps {
  initialScenarioId?: string;
  presentationMode?: boolean;
  onTogglePresentationMode?: () => void;
}

interface WhatIfConfig {
  ambs: number;
  sumDmg: number;
  jagDmg: number;
  embbScale: number;
  iotScale: number;
}

function defaultWhatIfForScenario(scId: string): WhatIfConfig {
  if (scId === "cyclone_day") {
    return { ambs: 15, sumDmg: 0, jagDmg: 40, embbScale: 1.0, iotScale: 1.0 };
  }
  if (scId === "ambulance_burst") {
    return { ambs: 13, sumDmg: 0, jagDmg: 0, embbScale: 1.0, iotScale: 1.0 };
  }
  if (scId === "tower_failure") {
    return { ambs: 6, sumDmg: 0, jagDmg: 0, embbScale: 1.0, iotScale: 1.0 };
  }
  return { ambs: 5, sumDmg: 0, jagDmg: 0, embbScale: 1.0, iotScale: 1.0 };
}

export const JudgeModePage: React.FC<JudgeModePageProps> = ({
  initialScenarioId,
  presentationMode = false,
  onTogglePresentationMode,
}) => {
  const initialSc = initialScenarioId || "cyclone_day";
  const initialDefaults = defaultWhatIfForScenario(initialSc);

  const [scenarios, setScenarios] = useState<Scenario[]>([]);
  const [scenarioId, setScenarioId] = useState<string>(initialSc);
  const [baselineAlg, setBaselineAlg] = useState<"static" | "dynamic">("static");
  const [seed, setSeed] = useState<number>(42);

  // What-If controls + baseline snapshot tracking
  const [whatIfAmbs, setWhatIfAmbs] = useState<number>(initialDefaults.ambs);
  const [sumDamagePct, setSumDamagePct] = useState<number>(initialDefaults.sumDmg);
  const [jagDamagePct, setJagDamagePct] = useState<number>(initialDefaults.jagDmg);
  const [embbScale, setEmbbScale] = useState<number>(initialDefaults.embbScale);
  const [iotScale, setIotScale] = useState<number>(initialDefaults.iotScale);
  const [appliedWhatIf, setAppliedWhatIf] = useState<WhatIfConfig>(initialDefaults);
  const [baseWhatIfDefaults, setBaseWhatIfDefaults] = useState<WhatIfConfig>(initialDefaults);
  const [whatIfStatus, setWhatIfStatus] = useState<{
    state: "idle" | "submitting" | "running" | "completed" | "failed";
    jobId?: string;
    runId?: string;
    label?: string;
  }>({ state: "idle" });

  const [comparison, setComparison] = useState<CityComparison | null>(null);
  const [originalComparison, setOriginalComparison] = useState<CityComparison | null>(null);
  const [stressData, setStressData] = useState<any>(null);
  const [cityBench, setCityBench] = useState<any>(null);
  const [modelMetrics, setModelMetrics] = useState<any>(null);
  const [runningBenchJob, setRunningBenchJob] = useState<string | null>(null);
  const [assumptions, setAssumptions] = useState<any>(null);
  const [offlineMode, setOfflineMode] = useState(false);

  const [loading, setLoading] = useState(true);
  const [jobProgress, setJobProgress] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Replay & Interactive Inspection state
  const [currentTick, setCurrentTick] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [pauseAtMoments, setPauseAtMoments] = useState(true);
  const [guidedDemoActive, setGuidedDemoActive] = useState(false);
  const [playbackSpeedMs, setPlaybackSpeedMs] = useState(550);
  const [selectedTowerId, setSelectedTowerId] = useState<string>("gnb-sum-hospital");
  const [selectedZoneId, setSelectedZoneId] = useState<string>("sum_hospital");
  const [selectedSlice, setSelectedSlice] = useState<SliceId>("URLLC");
  const [selectedDecision, setSelectedDecision] = useState<DecisionRecord | null>(null);

  const [legendVisible, setLegendVisible] = useState(true);
  const [highlightedLegendKey, setHighlightedLegendKey] = useState<string | null>(null);
  const [showTowerDetail, setShowTowerDetail] = useState(false);
  const [inspectedSteering, setInspectedSteering] = useState<SteeringActionItem | null>(null);
  const [inspectedSlaCell, setInspectedSlaCell] = useState<{ zoneId: string; tick: number } | null>(null);

  const [activeTab, setActiveTab] = useState<
    "charts" | "decisions" | "steering" | "stress" | "boundaries"
  >("charts");
  const [presDrawer, setPresDrawer] = useState<"none" | "whatif" | "benchmarks" | "boundaries">("none");

  const visitedMomentsRef = useRef<Set<number>>(new Set());

  const loadComparison = useCallback(
    async (opts?: {
      scId?: string;
      useWhatIf?: boolean;
      overrideAmbs?: number;
      overrideSumDmg?: number;
      overrideJagDmg?: number;
      overrideEmbb?: number;
      overrideIot?: number;
      overrideSeed?: number;
      experimentLabel?: string;
    }) => {
      const targetSc = opts?.scId || scenarioId;
      const targetSeed = opts?.overrideSeed ?? seed;
      setLoading(true);
      setError(null);
      setPlaying(false);
      setGuidedDemoActive(false);
      visitedMomentsRef.current.clear();

      try {
        const body: Record<string, unknown> = {
          scenario_id: targetSc,
          seed: targetSeed,
        };
        if (opts?.useWhatIf) {
          const nextAmbs = opts.overrideAmbs ?? whatIfAmbs;
          const nextSum = opts.overrideSumDmg ?? sumDamagePct;
          const nextJag = opts.overrideJagDmg ?? jagDamagePct;
          const nextEmbb = opts.overrideEmbb ?? embbScale;
          const nextIot = opts.overrideIot ?? iotScale;

          body.ambulances_override = nextAmbs;
          body.sum_hospital_damage_pct = nextSum;
          body.jagamohan_damage_pct = nextJag;
          body.embb_scale = nextEmbb;
          body.iot_scale = nextIot;

          setWhatIfStatus({ state: "submitting", label: opts.experimentLabel });
          setJobProgress("Submitting What-If counterfactual job...");
          const job = await api.startCityJob(body);
          setWhatIfStatus({ state: "running", jobId: job.job_id, label: opts.experimentLabel });
          setJobProgress(`Running counterfactual job ${job.job_id}...`);

          let res: CityComparison | null = null;
          for (let i = 0; i < 75; i++) {
            await new Promise((r) => setTimeout(r, 400));
            const st = await api.getCityJob(job.job_id);
            if (st.status === "completed") {
              res = st.result;
              break;
            }
            if (st.status === "failed") {
              throw new Error(st.error || "What-If job failed");
            }
          }
          if (!res) throw new Error("Timed out waiting for What-If job");

          setComparison(res);
          setAppliedWhatIf({
            ambs: nextAmbs,
            sumDmg: nextSum,
            jagDmg: nextJag,
            embbScale: nextEmbb,
            iotScale: nextIot,
          });
          setWhatIfStatus({
            state: "completed",
            jobId: job.job_id,
            runId: res.runs?.slicex_ai?.run_id,
            label: opts.experimentLabel,
          });
          setCurrentTick(0);
          setOfflineMode(false);
        } else {
          const res = await api.compareCity(body);
          const defs = defaultWhatIfForScenario(targetSc);
          setWhatIfAmbs(defs.ambs);
          setSumDamagePct(defs.sumDmg);
          setJagDamagePct(defs.jagDmg);
          setEmbbScale(defs.embbScale);
          setIotScale(defs.iotScale);
          setAppliedWhatIf(defs);
          setBaseWhatIfDefaults(defs);
          setWhatIfStatus({ state: "idle", runId: res.runs?.slicex_ai?.run_id });
          setComparison(res);
          setOriginalComparison(res);
          const scIdLoaded = res.scenario?.scenario_id || targetSc;
          if (scIdLoaded !== "cyclone_day" && res.key_moments && res.key_moments.length > 0) {
            const km = res.key_moments[0];
            const maxT = Math.max(0, (res.runs?.slicex_ai?.timeline?.length || 1) - 1);
            setPlaying(false);
            setCurrentTick(Math.min(maxT, km.tick + 2));
            if (km.target_zone_id) setSelectedZoneId(km.target_zone_id);
            if (km.target_tower_id) {
              setSelectedTowerId(km.target_tower_id);
            } else if (km.target_zone_id) {
              const zObj = (res.zones || []).find((z) => z.zone_id === km.target_zone_id);
              if (zObj?.home_towers?.[0]) setSelectedTowerId(zObj.home_towers[0]);
            }
            const ev = `${km.event_type || ""} ${scIdLoaded}`.toLowerCase();
            if (ev.includes("iot")) setSelectedSlice("mMTC");
            else if (ev.includes("stream") || ev.includes("pop")) setSelectedSlice("eMBB");
            else setSelectedSlice("URLLC");
          } else {
            setCurrentTick(0);
          }
          setOfflineMode(false);
        }
      } catch (err: any) {
        if (opts?.useWhatIf) {
          setWhatIfStatus({ state: "failed", label: opts.experimentLabel });
          setError(err?.message || "Counterfactual experiment failed");
        } else {
          try {
            const demo = await api.loadOfflineJudgeDemo();
            setComparison(demo.comparison);
            setOriginalComparison(demo.comparison);
            setStressData(demo.benchmarks?.city_stress || null);
            setCityBench(demo.benchmarks?.city_benchmark || null);
            setModelMetrics(demo.models || null);
            setAssumptions(demo.assumptions);
            setOfflineMode(true);
            setCurrentTick(0);
          } catch {
            setError(err?.message || "Failed to load city simulation comparison");
          }
        }
      } finally {
        setJobProgress(null);
        setLoading(false);
      }
    },
    [scenarioId, seed, whatIfAmbs, sumDamagePct, jagDamagePct, embbScale, iotScale]
  );

  useEffect(() => {
    let cancelled = false;
    async function init() {
      try {
        const [scRes, stRes, cbRes, mdRes] = await Promise.all([
          api.getCityScenarios(),
          api.getCityStress(),
          api.getCityBenchmark(),
          api.getCityModels(),
        ]);
        if (cancelled) return;
        setScenarios([...(scRes.builtin || []), ...(scRes.saved || [])]);
        setStressData(stRes);
        setCityBench(cbRes);
        setModelMetrics(mdRes);
      } catch {
        // Offline demo handled by loadComparison
      }
      if (!cancelled) {
        await loadComparison({ scId: initialScenarioId || "cyclone_day" });
      }
    }
    init();
    return () => {
      cancelled = true;
    };
  }, [initialScenarioId]); // eslint-disable-line react-hooks/exhaustive-deps

  const aiRun = comparison?.runs?.slicex_ai ?? null;
  const baseRun = comparison?.runs?.[baselineAlg] ?? comparison?.runs?.dynamic ?? null;
  const staticRun = comparison?.runs?.static ?? null;
  const totalTicks = aiRun?.timeline?.length ?? 0;

  // Autoplay loop with pause at Key Moments
  useEffect(() => {
    if (!playing || !aiRun || totalTicks === 0) return;
    const timer = window.setInterval(() => {
      setCurrentTick((prev) => {
        const next = prev + 1;
        if (next >= totalTicks) {
          setPlaying(false);
          return totalTicks - 1;
        }
        if (
          pauseAtMoments &&
          comparison?.key_moments?.some((k) => k.tick === next) &&
          !visitedMomentsRef.current.has(next)
        ) {
          visitedMomentsRef.current.add(next);
          setPlaying(false);
        }
        return next;
      });
    }, playbackSpeedMs);
    return () => window.clearInterval(timer);
  }, [playing, aiRun, totalTicks, pauseAtMoments, comparison, playbackSpeedMs]);

  // Keyboard shortcuts strictly guarded against input focus
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (document.activeElement?.tagName || "").toLowerCase();
      if (tag === "input" || tag === "textarea" || tag === "select") return;
      if (!totalTicks) return;

      if (e.code === "Space") {
        e.preventDefault();
        setPlaying((p) => !p);
      } else if (e.code === "ArrowRight") {
        e.preventDefault();
        setPlaying(false);
        setCurrentTick((t) => Math.min(totalTicks - 1, t + (e.shiftKey ? 5 : 1)));
      } else if (e.code === "ArrowLeft") {
        e.preventDefault();
        setPlaying(false);
        setCurrentTick((t) => Math.max(0, t - (e.shiftKey ? 5 : 1)));
      } else if (e.code === "Home") {
        e.preventDefault();
        setPlaying(false);
        setCurrentTick(0);
      } else if (e.code === "End") {
        e.preventDefault();
        setPlaying(false);
        setCurrentTick(totalTicks - 1);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [totalTicks]);

  const currentAiTick = aiRun?.timeline?.[currentTick] ?? null;
  const currentBaseTick = baseRun?.timeline?.[currentTick] ?? null;

  const tickDecisions = useMemo(() => {
    if (!aiRun) return [];
    return aiRun.decision_records.filter((d) => d.tick === currentTick);
  }, [aiRun, currentTick]);

  const inspectedDecision = useMemo(() => {
    if (selectedDecision && selectedDecision.tick === currentTick) return selectedDecision;
    return (
      tickDecisions.find((d) => d.tower_id === selectedTowerId) ||
      tickDecisions.find((d) => d.zone_id === selectedZoneId) ||
      tickDecisions[0] ||
      aiRun?.decision_records?.[0] ||
      null
    );
  }, [selectedDecision, currentTick, tickDecisions, selectedTowerId, selectedZoneId, aiRun]);

  // Chronological Decision Timeline entries (Scenario events + notable ticks)
  const chronologicalTimeline = useMemo(() => {
    if (!aiRun || !comparison) return [];
    const moments = comparison.key_moments || [];
    const seenTicks = new Set<number>();
    const rows: Array<{
      tick: number;
      eventTitle: string;
      eventType: string;
      zoneId: string;
      towerId: string;
      decision: DecisionRecord | null;
      aiDecisionSummary: string;
      resultSummary: string;
      slaOk: boolean;
    }> = [];

    for (const km of moments) {
      seenTicks.add(km.tick);
      const tData = aiRun.timeline[km.tick];
      const rec =
        aiRun.decision_records.find(
          (d) =>
            d.tick === km.tick &&
            ((km.target_tower_id && d.tower_id === km.target_tower_id) ||
              (km.target_zone_id && d.zone_id === km.target_zone_id))
        ) ||
        aiRun.decision_records.find((d) => d.tick === km.tick) ||
        null;

      const zRes = km.target_zone_id ? tData?.zones?.[km.target_zone_id] : undefined;
      const delayMs = rec?.outcome?.urllc_p95_delay_ms ?? zRes?.worst_urllc_delay_ms ?? 0;
      const lossPct = rec?.outcome?.urllc_loss_pct ?? zRes?.worst_urllc_loss_pct ?? 0;
      const slaOk =
        tData?.ambulance_sla_ok === false
          ? false
          : rec
            ? rec.outcome.sla_ok
            : zRes
              ? zRes.sla_ok
              : true;

      const aiParts: string[] = [];
      if (rec) {
        aiParts.push(`RF=${rec.event_detected.label}`);
        aiParts.push(`U target=${rec.risk_target?.targets_mbps?.URLLC?.toFixed(1) ?? "?"}M`);
        if (rec.safety_action?.triggered) {
          aiParts.push(`Safety floor ${Number(rec.safety_action.required_floor_mbps ?? 0).toFixed(1)}M`);
        } else {
          aiParts.push(`LP ${rec.lp_allocation?.lp_status ?? "ok"}`);
        }
      }
      if (tData?.steering_actions?.length) {
        const steered = tData.steering_actions.reduce((a, s) => a + s.steered_mbps, 0);
        aiParts.push(`Steered eMBB ${steered.toFixed(1)}M`);
      }

      rows.push({
        tick: km.tick,
        eventTitle: km.title,
        eventType: km.event_type,
        zoneId: km.target_zone_id || rec?.zone_id || "sum_hospital",
        towerId: km.target_tower_id || rec?.tower_id || "gnb-sum-hospital",
        decision: rec,
        aiDecisionSummary: aiParts.join(" · ") || "Slice optimization",
        resultSummary: `URLLC ${delayMs.toFixed(2)} ms · Loss ${lossPct.toFixed(2)}% · ${slaOk ? "SLA OK" : "BREACH"}`,
        slaOk,
      });
    }

    // Also include notable safety override or steering ticks not already in key_moments
    for (const rec of aiRun.decision_records) {
      if (seenTicks.has(rec.tick)) continue;
      if (rec.safety_action?.triggered || rec.steering_action || !rec.outcome.sla_ok) {
        seenTicks.add(rec.tick);
        rows.push({
          tick: rec.tick,
          eventTitle: rec.safety_action?.triggered
            ? `Safety Override (${rec.tower_id})`
            : rec.steering_action
              ? `eMBB Steering (${rec.tower_id})`
              : `SLA Evaluation (${rec.tower_id})`,
          eventType: rec.event_detected.label,
          zoneId: rec.zone_id,
          towerId: rec.tower_id,
          decision: rec,
          aiDecisionSummary: `RF=${rec.event_detected.label} · U=${rec.final_allocation.URLLC.toFixed(1)}M · ${
            rec.safety_action?.triggered ? "Safety intervened" : "LP optimal"
          }`,
          resultSummary: `URLLC ${rec.outcome.urllc_p95_delay_ms.toFixed(2)} ms · ${rec.outcome.sla_ok ? "SLA OK" : "BREACH"}`,
          slaOk: rec.outcome.sla_ok,
        });
      }
    }

    rows.sort((a, b) => a.tick - b.tick);
    return rows;
  }, [aiRun, comparison]);

  const activeKeyMoment = useMemo(() => {
    return comparison?.key_moments?.find((k) => k.tick === currentTick) ?? null;
  }, [comparison, currentTick]);

  const jumpToEventOffset = (dir: -1 | 1) => {
    const moments = comparison?.key_moments ?? [];
    if (!moments.length) return;
    setPlaying(false);
    if (dir > 0) {
      const next = moments.find((m) => m.tick > currentTick) || moments[0];
      setCurrentTick(next.tick);
      if (next.target_tower_id) setSelectedTowerId(next.target_tower_id);
      if (next.target_zone_id) setSelectedZoneId(next.target_zone_id);
    } else {
      const prev = [...moments].reverse().find((m) => m.tick < currentTick) || moments[moments.length - 1];
      setCurrentTick(prev.tick);
      if (prev.target_tower_id) setSelectedTowerId(prev.target_tower_id);
      if (prev.target_zone_id) setSelectedZoneId(prev.target_zone_id);
    }
  };

  const runJudgeDemo = () => {
    if (!totalTicks) return;
    visitedMomentsRef.current.clear();
    setPauseAtMoments(true);
    setGuidedDemoActive(true);
    setCurrentTick(0);
    setPlaying(true);
  };

  const isWhatIfStale =
    whatIfAmbs !== appliedWhatIf.ambs ||
    sumDamagePct !== appliedWhatIf.sumDmg ||
    jagDamagePct !== appliedWhatIf.jagDmg ||
    Math.abs(embbScale - appliedWhatIf.embbScale) > 1e-4 ||
    Math.abs(iotScale - appliedWhatIf.iotScale) > 1e-4;

  const isWhatIfModifiedFromBase =
    appliedWhatIf.ambs !== baseWhatIfDefaults.ambs ||
    appliedWhatIf.sumDmg !== baseWhatIfDefaults.sumDmg ||
    appliedWhatIf.jagDmg !== baseWhatIfDefaults.jagDmg ||
    Math.abs(appliedWhatIf.embbScale - baseWhatIfDefaults.embbScale) > 1e-4 ||
    Math.abs(appliedWhatIf.iotScale - baseWhatIfDefaults.iotScale) > 1e-4;

  if (loading && !comparison) {
    return (
      <div className="surface-card p-8 text-center text-sm" style={{ color: "var(--text-secondary)" }}>
        Computing synchronized Bhubaneswar City Digital Twin traces across Static, Dynamic, and SliceX AI...
      </div>
    );
  }

  if (error && !comparison) {
    return (
      <div className="surface-card p-6 space-y-3" style={{ borderColor: "var(--fail)" }}>
        <div className="text-sm font-medium" style={{ color: "var(--fail)" }}>
          Unable to load Bhubaneswar Digital Twin replay
        </div>
        <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
          {error}
        </p>
        <button type="button" onClick={() => loadComparison()} className="btn-primary px-3 py-1.5 text-xs">
          Retry comparison
        </button>
      </div>
    );
  }

  const aiM = aiRun?.metrics;
  const baseM = baseRun?.metrics;
  const origAiM = originalComparison?.runs?.slicex_ai?.metrics;
  const origBaseM = originalComparison?.runs?.[baselineAlg]?.metrics;

  const selectedStation = comparison?.stations?.find((s) => s.station_id === selectedTowerId) ?? comparison?.stations?.[0];
  const selectedStationZone = comparison?.zones?.find((z) => z.zone_id === selectedStation?.zone_id) ?? null;

  const aiSteeredTotal =
    aiM?.steered_embb_total_mbps !== undefined
      ? Number(aiM.steered_embb_total_mbps)
      : (aiRun?.steering_log ?? []).reduce((a: number, s: any) => a + Number(s.steered_mbps || 0), 0);
  const tickSteeredTotal = (currentAiTick?.steering_actions ?? []).reduce(
    (a, s) => a + Number(s.steered_mbps || 0),
    0
  );

  // Reusable What-If JSX block (used in Research mode & Presentation drawer)
  const whatIfSection = (
    <div className="surface-card p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 flex-wrap">
          <Sliders size={16} strokeWidth={1.5} style={{ color: "var(--accent)" }} />
          <h2 className="text-sm font-medium">Interactive What-If Counterfactual Experiment</h2>
          {isWhatIfStale && (
            <span
              className="font-mono-num text-[11px] px-2 py-0.5 rounded flex items-center gap-1"
              style={{ backgroundColor: "rgba(245,158,11,0.16)", color: "#f59e0b", border: "1px solid rgba(245,158,11,0.4)" }}
            >
              <AlertTriangle size={12} />
              STALE RESULT — Sliders modified since last run
            </span>
          )}
          {whatIfStatus.state === "completed" && !isWhatIfStale && (
            <span
              className="font-mono-num text-[11px] px-2 py-0.5 rounded flex items-center gap-1"
              style={{ backgroundColor: "rgba(76,195,138,0.14)", color: "#4cc38a", border: "1px solid rgba(76,195,138,0.35)" }}
            >
              <CheckCircle2 size={12} />
              Completed · Run {whatIfStatus.runId}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={offlineMode || loading}
            onClick={() => {
              const p = { ambs: 15, sumDmg: 0, jagDmg: 40, embb: 1.2, iot: 1.2 };
              setWhatIfAmbs(p.ambs);
              setSumDamagePct(p.sumDmg);
              setJagDamagePct(p.jagDmg);
              setEmbbScale(p.embb);
              setIotScale(p.iot);
              loadComparison({
                scId: scenarioId,
                useWhatIf: true,
                overrideAmbs: p.ambs,
                overrideSumDmg: p.sumDmg,
                overrideJagDmg: p.jagDmg,
                overrideEmbb: p.embb,
                overrideIot: p.iot,
                experimentLabel: "Experiment A — Successful Protection",
              });
            }}
            className="btn-secondary px-2.5 py-1 text-[11px]"
          >
            Experiment A — Successful Protection
          </button>
          <button
            type="button"
            disabled={offlineMode || loading}
            onClick={() => {
              const p = { ambs: 38, sumDmg: 70, jagDmg: 90, embb: 1.8, iot: 1.5 };
              setWhatIfAmbs(p.ambs);
              setSumDamagePct(p.sumDmg);
              setJagDamagePct(p.jagDmg);
              setEmbbScale(p.embb);
              setIotScale(p.iot);
              loadComparison({
                scId: scenarioId,
                useWhatIf: true,
                overrideAmbs: p.ambs,
                overrideSumDmg: p.sumDmg,
                overrideJagDmg: p.jagDmg,
                overrideEmbb: p.embb,
                overrideIot: p.iot,
                experimentLabel: "Experiment B — Infrastructure Overload",
              });
            }}
            className="btn-secondary px-2.5 py-1 text-[11px]"
            style={{ borderColor: "rgba(229,72,77,0.38)", color: "var(--urllc)" }}
          >
            Experiment B — Infrastructure Overload
          </button>
        </div>
      </div>

      {jobProgress && (
        <div className="surface-raised px-3 py-2 font-mono-num text-xs" style={{ color: "var(--accent)" }}>
          {jobProgress}
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
        <label className="surface-raised p-2.5 space-y-1">
          <div className="flex justify-between">
            <span style={{ color: "var(--text-secondary)" }}>Peak Ambulances</span>
            <span className="font-mono-num font-medium">{whatIfAmbs}</span>
          </div>
          <input type="range" min={1} max={45} value={whatIfAmbs} onChange={(e) => setWhatIfAmbs(Number(e.target.value))} className="w-full" />
        </label>

        <label className="surface-raised p-2.5 space-y-1">
          <div className="flex justify-between">
            <span style={{ color: "var(--text-secondary)" }}>SUM Hospital Damage</span>
            <span className="font-mono-num font-medium">{sumDamagePct}%</span>
          </div>
          <input type="range" min={0} max={100} step={10} value={sumDamagePct} onChange={(e) => setSumDamagePct(Number(e.target.value))} className="w-full" />
        </label>

        <label className="surface-raised p-2.5 space-y-1">
          <div className="flex justify-between">
            <span style={{ color: "var(--text-secondary)" }}>Jagamohan Damage</span>
            <span className="font-mono-num font-medium">{jagDamagePct}%</span>
          </div>
          <input type="range" min={0} max={100} step={10} value={jagDamagePct} onChange={(e) => setJagDamagePct(Number(e.target.value))} className="w-full" />
        </label>

        <label className="surface-raised p-2.5 space-y-1">
          <div className="flex justify-between">
            <span style={{ color: "var(--text-secondary)" }}>4K Stream Scale</span>
            <span className="font-mono-num font-medium">{embbScale.toFixed(1)}x</span>
          </div>
          <input type="range" min={0.5} max={2.5} step={0.1} value={embbScale} onChange={(e) => setEmbbScale(Number(e.target.value))} className="w-full" />
        </label>

        <label className="surface-raised p-2.5 space-y-1">
          <div className="flex justify-between">
            <span style={{ color: "var(--text-secondary)" }}>IoT Device Scale</span>
            <span className="font-mono-num font-medium">{iotScale.toFixed(1)}x</span>
          </div>
          <input type="range" min={0.5} max={3.0} step={0.1} value={iotScale} onChange={(e) => setIotScale(Number(e.target.value))} className="w-full" />
        </label>
      </div>

      {/* Explicit Change Summary + Original vs Counterfactual Outcome */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 text-xs">
        <div className="surface-raised p-3 space-y-1">
          <div className="font-semibold uppercase tracking-wide text-[11px]" style={{ color: "var(--accent)" }}>
            WHAT-IF EXPERIMENT SUMMARY (Base Scenario: {comparison?.scenario?.name})
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-3 gap-y-1 font-mono-num text-[11px]">
            <div>
              Peak Ambulances:{" "}
              <strong>{whatIfAmbs === baseWhatIfDefaults.ambs ? `${whatIfAmbs} (Unchanged)` : `${baseWhatIfDefaults.ambs} → ${whatIfAmbs}`}</strong>
            </div>
            <div>
              SUM Damage:{" "}
              <strong>{sumDamagePct === baseWhatIfDefaults.sumDmg ? `${sumDamagePct}% (Unchanged)` : `${baseWhatIfDefaults.sumDmg}% → ${sumDamagePct}%`}</strong>
            </div>
            <div>
              Jagamohan Dmg:{" "}
              <strong>{jagDamagePct === baseWhatIfDefaults.jagDmg ? `${jagDamagePct}% (Unchanged)` : `${baseWhatIfDefaults.jagDmg}% → ${jagDamagePct}%`}</strong>
            </div>
            <div>
              4K Demand:{" "}
              <strong>{Math.abs(embbScale - baseWhatIfDefaults.embbScale) < 1e-4 ? "Unchanged (1.0x)" : `${baseWhatIfDefaults.embbScale.toFixed(1)}x → ${embbScale.toFixed(1)}x`}</strong>
            </div>
            <div>
              IoT Demand:{" "}
              <strong>{Math.abs(iotScale - baseWhatIfDefaults.iotScale) < 1e-4 ? "Unchanged (1.0x)" : `${baseWhatIfDefaults.iotScale.toFixed(1)}x → ${iotScale.toFixed(1)}x`}</strong>
            </div>
            <div>
              Controlled Seed: <strong>{seed}</strong>
            </div>
          </div>
        </div>

        {isWhatIfModifiedFromBase && originalComparison && origAiM && aiM ? (
          <div className="surface-raised p-3 space-y-1">
            <div className="font-semibold uppercase tracking-wide text-[11px]" style={{ color: "var(--ok)" }}>
              Original Run vs Counterfactual Outcome (Same Seed {seed})
            </div>
            <div className="grid grid-cols-2 gap-2 font-mono-num text-[11px]">
              <div>
                <div style={{ color: "var(--text-muted)" }}>Original ({originalComparison.runs.slicex_ai.run_id})</div>
                <div>
                  AI Cont: <strong>{Number(origAiM.emergency_continuity_pct).toFixed(2)}%</strong> · P95: {Number(origAiM.urllc_p95_delay_ms).toFixed(2)} ms
                </div>
                <div style={{ color: "var(--text-muted)" }}>
                  {baselineAlg}: {Number(origBaseM?.emergency_continuity_pct ?? 0).toFixed(2)}%
                </div>
              </div>
              <div>
                <div style={{ color: "var(--accent)" }}>Counterfactual ({aiRun?.run_id})</div>
                <div>
                  AI Cont: <strong>{Number(aiM.emergency_continuity_pct).toFixed(2)}%</strong> · P95: {Number(aiM.urllc_p95_delay_ms).toFixed(2)} ms
                </div>
                <div style={{ color: "var(--text-muted)" }}>
                  {baselineAlg}: {Number(baseM?.emergency_continuity_pct ?? 0).toFixed(2)}%
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div className="surface-raised p-3 flex items-center justify-between gap-3">
            <div className="text-[11px]" style={{ color: "var(--text-secondary)" }}>
              Adjust sliders or try <strong>Experiment A</strong> (protection) vs <strong>Experiment B</strong> (physical capacity overload), then run with seed {seed}.
            </div>
          </div>
        )}
      </div>

      <div className="flex items-center justify-end gap-2">
        {isWhatIfModifiedFromBase && (
          <button
            type="button"
            disabled={offlineMode || loading}
            onClick={() => loadComparison({ scId: scenarioId, overrideSeed: seed })}
            className="btn-secondary px-3 py-1.5 text-xs"
          >
            Reset to Original Run
          </button>
        )}
        <button
          type="button"
          disabled={offlineMode || loading}
          onClick={() =>
            loadComparison({
              scId: scenarioId,
              useWhatIf: true,
              experimentLabel: "Custom What-If Counterfactual",
            })
          }
          className="btn-primary px-4 py-1.5 text-xs"
        >
          Re-run What-If Trace
        </button>
      </div>
    </div>
  );

  // Reusable Decision Timeline Section
  const decisionTimelineSection = aiRun && (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
      <div className="xl:col-span-5 surface-card p-4 space-y-3">
        <div>
          <h3 className="text-sm font-medium">Chronological Event &amp; AI Decision Timeline</h3>
          <p className="text-xs" style={{ color: "var(--text-muted)" }}>
            Click any row to jump to that tick and inspect the full 6-step decision record.
          </p>
        </div>

        <div className="overflow-x-auto max-h-[340px]">
          <table className="w-full text-xs">
            <thead>
              <tr className="hairline-b text-left" style={{ color: "var(--text-muted)" }}>
                <th className="py-1.5 pr-2">Tick</th>
                <th className="py-1.5 px-2">Event</th>
                <th className="py-1.5 px-2">AI Decision</th>
                <th className="py-1.5 pl-2 text-right">Result</th>
              </tr>
            </thead>
            <tbody>
              {chronologicalTimeline.map((row) => {
                const isActive = row.tick === currentTick;
                return (
                  <tr
                    key={`${row.tick}-${row.eventTitle}`}
                    onClick={() => {
                      setPlaying(false);
                      setCurrentTick(row.tick);
                      setSelectedZoneId(row.zoneId);
                      setSelectedTowerId(row.towerId);
                      if (row.decision) setSelectedDecision(row.decision);
                    }}
                    className="hairline-b cursor-pointer transition-colors"
                    style={{
                      backgroundColor: isActive ? "var(--bg-raised)" : undefined,
                    }}
                  >
                    <td className="py-2 pr-2 font-mono-num font-semibold whitespace-nowrap">
                      T+{row.tick}m
                    </td>
                    <td className="py-2 px-2">
                      <div className="font-medium line-clamp-1">{row.eventTitle}</div>
                      <div className="text-[10px] font-mono-num" style={{ color: "var(--text-muted)" }}>
                        {row.zoneId} · {row.towerId}
                      </div>
                    </td>
                    <td className="py-2 px-2 font-mono-num text-[11px]" style={{ color: "var(--text-secondary)" }}>
                      {row.aiDecisionSummary}
                    </td>
                    <td
                      className="py-2 pl-2 text-right font-mono-num text-[11px] font-semibold whitespace-nowrap"
                      style={{ color: row.slaOk ? "var(--ok)" : "var(--fail)" }}
                    >
                      {row.slaOk ? "PASS" : "BREACH"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* All recorded towers at current tick */}
        <div className="pt-2 hairline-t space-y-1.5">
          <div className="text-xs font-medium" style={{ color: "var(--text-secondary)" }}>
            Tower Records at {currentAiTick?.simulated_time} ({tickDecisions.length})
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-[160px] overflow-y-auto">
            {(tickDecisions.length > 0 ? tickDecisions : aiRun.decision_records.slice(0, 12)).map((d) => {
              const active = inspectedDecision?.decision_id === d.decision_id;
              return (
                <button
                  key={d.decision_id}
                  type="button"
                  onClick={() => {
                    setSelectedDecision(d);
                    setSelectedTowerId(d.tower_id);
                    setSelectedZoneId(d.zone_id);
                  }}
                  className="text-left p-2 rounded-lg text-xs cursor-pointer"
                  style={{
                    backgroundColor: active ? "var(--bg-raised)" : "var(--bg-deepest)",
                    border: active ? "1px solid var(--accent)" : "1px solid var(--border-hairline)",
                  }}
                >
                  <div className="flex items-center justify-between font-mono-num">
                    <span className="font-medium truncate">{d.tower_id}</span>
                    <span style={{ color: d.outcome.sla_ok ? "var(--ok)" : "var(--fail)" }}>
                      {d.outcome.urllc_p95_delay_ms.toFixed(1)}ms
                    </span>
                  </div>
                  <div className="text-[10px] truncate" style={{ color: "var(--text-muted)" }}>
                    {d.event_detected.label} · {d.safety_action.triggered ? "Safety override" : "LP OK"}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <div className="xl:col-span-7">
        <DecisionExplorerPanel
          record={inspectedDecision}
          usableCapacityMbps={
            inspectedDecision
              ? currentAiTick?.towers?.[inspectedDecision.tower_id]?.usable_capacity_mbps
              : undefined
          }
        />
      </div>
    </div>
  );

  // Reusable Dynamic Benchmarks & Live Stress Sweep section
  const activeMultiSeed = cityBench?.scenarios?.[scenarioId];
  const triggerLiveSweep = async (kind: "stress" | "city_benchmark") => {
    setRunningBenchJob(kind);
    try {
      const job = kind === "stress" ? await api.runCityStress(2) : await api.runCityBenchmark(3);
      for (let i = 0; i < 240; i++) {
        await new Promise((r) => setTimeout(r, 900));
        const st = await api.getCityJob(job.job_id);
        if (st.status === "completed") {
          const [stRes, cbRes] = await Promise.all([api.getCityStress(), api.getCityBenchmark()]);
          setStressData(stRes);
          setCityBench(cbRes);
          break;
        }
        if (st.status === "failed") break;
      }
    } catch {
      // handled cleanly
    } finally {
      setRunningBenchJob(null);
    }
  };

  const stressAndReferenceSection = (
    <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
      <div className="surface-card p-4 space-y-3">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div>
            <h3 className="text-sm font-medium">Ambulance Scaling Stress Curve</h3>
            <p className="text-xs" style={{ color: "var(--text-muted)" }}>
              Live measured emergency continuity vs ambulance burst density on Cyclone Day.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <ProvenanceBadge
              kind={stressData?.ambulance_sweep ? "multi_seed" : "configured"}
              customText={
                stressData?.ambulance_sweep
                  ? `MEASURED (${stressData.seeds_per_point} SEEDS)`
                  : "NOT YET RUN"
              }
            />
            {!offlineMode && (
              <button
                type="button"
                disabled={Boolean(runningBenchJob)}
                onClick={() => triggerLiveSweep("stress")}
                className="btn-secondary px-2.5 py-1 text-[11px]"
              >
                {runningBenchJob === "stress" ? "Running..." : "Re-run Sweep"}
              </button>
            )}
          </div>
        </div>

        {stressData?.ambulance_sweep ? (
          <div className="h-[260px]">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart
                data={stressData.ambulance_sweep}
                margin={{ top: 8, right: 12, left: -10, bottom: 0 }}
              >
                <CartesianGrid stroke="rgba(161,161,166,0.12)" strokeDasharray="3 3" />
                <XAxis dataKey="ambulances" tick={{ fill: "#85858b", fontSize: 11 }} />
                <YAxis domain={[0, 105]} tick={{ fill: "#85858b", fontSize: 11 }} unit="%" />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "var(--bg-card)",
                    border: "1px solid var(--border-strong)",
                    borderRadius: "8px",
                    fontSize: "12px",
                  }}
                />
                <ReferenceLine y={95} stroke="#4cc38a" strokeDasharray="3 3" />
                <Line type="monotone" dataKey="static" stroke="#a1a1a6" strokeWidth={1.6} name="Static" />
                <Line type="monotone" dataKey="dynamic" stroke="#f59e0b" strokeWidth={1.8} name="Dynamic" />
                <Line type="monotone" dataKey="slicex_ai" stroke="#38bdf8" strokeWidth={2.4} name="SliceX AI" />
              </LineChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <div className="surface-raised p-6 text-xs text-center" style={{ color: "var(--text-muted)" }}>
            Click &quot;Re-run Sweep&quot; above to run live paired stress sweeps across 5..40 ambulances.
          </div>
        )}
      </div>

      <div className="surface-card p-4 space-y-3">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div>
            <h3 className="text-sm font-medium">
              Live &amp; Multi-Seed Benchmark — {comparison?.scenario?.name || scenarioId}
            </h3>
            <p className="text-xs" style={{ color: "var(--text-muted)" }}>
              Strictly computed from the active simulation trace (seed {seed}) and measured multi-seed runs.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <ProvenanceBadge
              kind={activeMultiSeed ? "multi_seed" : "single_run"}
              customText={
                activeMultiSeed
                  ? `MEASURED (${cityBench.num_seeds} SEEDS)`
                  : `LIVE SEED ${seed}`
              }
            />
            {!offlineMode && (
              <button
                type="button"
                disabled={Boolean(runningBenchJob)}
                onClick={() => triggerLiveSweep("city_benchmark")}
                className="btn-secondary px-2.5 py-1 text-[11px]"
              >
                {runningBenchJob === "city_benchmark" ? "Running..." : "Run Multi-Seed"}
              </button>
            )}
          </div>
        </div>

        {activeMultiSeed?.variants ? (
          <table className="w-full text-xs font-mono-num">
            <thead>
              <tr className="hairline-b text-left" style={{ color: "var(--text-muted)" }}>
                <th className="py-1.5">Allocator / Variant</th>
                <th className="py-1.5 text-right">Continuity (Mean)</th>
                <th className="py-1.5 text-right">URLLC P95</th>
                <th className="py-1.5 text-right">eMBB Served</th>
              </tr>
            </thead>
            <tbody>
              {[
                ["static", "Static (25/60/15)"],
                ["dynamic", "Dynamic (Reactive)"],
                ["slicex_ai", "SliceX AI (Full ML + LP + Safety)"],
                ["slicex_no_steering", "Ablation: No eMBB Steering"],
                ["slicex_rule_forecast", "Ablation: Rule Forecast"],
              ]
                .filter(([k]) => Boolean(activeMultiSeed.variants[k]))
                .map(([k, label]) => {
                  const v = activeMultiSeed.variants[k];
                  return (
                    <tr key={k} className="hairline-b">
                      <td className="py-2 font-sans">{label}</td>
                      <td className="py-2 text-right">{v.emergency_continuity_pct.mean.toFixed(1)}%</td>
                      <td className="py-2 text-right">{v.urllc_p95_delay_ms.mean.toFixed(2)} ms</td>
                      <td className="py-2 text-right">{v.embb_demand_served_pct.mean.toFixed(1)}%</td>
                    </tr>
                  );
                })}
            </tbody>
          </table>
        ) : comparison?.runs ? (
          <table className="w-full text-xs font-mono-num">
            <thead>
              <tr className="hairline-b text-left" style={{ color: "var(--text-muted)" }}>
                <th className="py-1.5">Allocator (Seed {seed})</th>
                <th className="py-1.5 text-right">Continuity</th>
                <th className="py-1.5 text-right">URLLC P95</th>
                <th className="py-1.5 text-right">eMBB Served</th>
              </tr>
            </thead>
            <tbody>
              {(["static", "dynamic", "slicex_ai"] as const)
                .filter((k) => Boolean(comparison.runs[k]))
                .map((k) => {
                  const m = comparison.runs[k].metrics;
                  return (
                    <tr key={k} className="hairline-b">
                      <td className="py-2 font-sans">{ALLOCATOR_LABELS[k]}</td>
                      <td className="py-2 text-right">{Number(m.emergency_continuity_pct).toFixed(1)}%</td>
                      <td className="py-2 text-right">{Number(m.urllc_p95_delay_ms).toFixed(2)} ms</td>
                      <td className="py-2 text-right">{Number(m.embb_demand_served_pct).toFixed(1)}%</td>
                    </tr>
                  );
                })}
            </tbody>
          </table>
        ) : null}
      </div>
    </div>
  );

  return (
    <div className="space-y-4">
      {/* Header & Top Action Bar */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <h1 className="text-2xl font-semibold tracking-tight">
              {presentationMode ? "SLICEX AI — JUDGE MODE" : "Bhubaneswar City Twin — Judge Mode"}
            </h1>
            <ProvenanceBadge kind={offlineMode ? "offline_copy" : "single_run"} />
            {comparison?.model_status && (
              <ProvenanceBadge
                kind={
                  comparison.model_status.classifier_fallback || comparison.model_status.forecaster_fallback
                    ? "fallback"
                    : "ml"
                }
                customText={
                  comparison.model_status.classifier_fallback || comparison.model_status.forecaster_fallback
                    ? "FALLBACK MODELS IN USE"
                    : `ML ACTIVE (RF ${comparison.model_status.classifier_version} / XGB ${comparison.model_status.forecaster_version})`
                }
              />
            )}
          </div>
          {!presentationMode && (
            <p className="text-xs mt-1" style={{ color: "var(--text-secondary)" }}>
              Paired counterfactual replay over identical demand trace{" "}
              <span className="font-mono-num">{comparison?.trace_hash?.slice(0, 12)}</span>. Keyboard: Space Play/Pause · Arrow Left/Right Step · Shift+Arrow 5 Ticks · Home/End.
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onTogglePresentationMode && (
            <button
              type="button"
              onClick={onTogglePresentationMode}
              className={presentationMode ? "btn-secondary px-3.5 py-2 text-xs inline-flex items-center gap-1.5" : "btn-primary px-3.5 py-2 text-xs inline-flex items-center gap-1.5"}
            >
              {presentationMode ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
              {presentationMode ? "EXIT PRESENTATION MODE" : "ENTER JUDGE PRESENTATION MODE"}
            </button>
          )}
          <button
            type="button"
            onClick={runJudgeDemo}
            className="btn-accent px-3.5 py-2 text-xs inline-flex items-center gap-1.5"
          >
            <FastForward size={14} strokeWidth={1.5} />
            Run Judge Demo
          </button>
          {!offlineMode && comparison?.comparison_id && !presentationMode && (
            <>
              <a
                href={`/api/city/report/${comparison.comparison_id}`}
                className="btn-secondary px-3 py-2 text-xs inline-flex items-center gap-1.5"
              >
                <Download size={14} strokeWidth={1.5} />
                PDF Report
              </a>
              <a
                href={`/api/city/report/${comparison.comparison_id}.csv`}
                className="btn-secondary px-3 py-2 text-xs inline-flex items-center gap-1.5"
              >
                <FileSpreadsheet size={14} strokeWidth={1.5} />
                CSV
              </a>
            </>
          )}
        </div>
      </div>

      {/* Consistency & Traceability Audit Banner (Improvement 13) */}
      {comparison && aiRun && baseRun && (
        <div className="surface-card px-3.5 py-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] font-mono-num" style={{ color: "var(--text-secondary)" }}>
          <span>
            <strong style={{ color: "var(--text-muted)" }}>SCENARIO:</strong>{" "}
            {comparison.scenario.name} (v{comparison.scenario.version})
          </span>
          <span>
            <strong style={{ color: "var(--text-muted)" }}>SEED:</strong> {comparison.scenario.seed}
          </span>
          <span>
            <strong style={{ color: "var(--text-muted)" }}>AI RUN:</strong> {aiRun.run_id}
          </span>
          <span>
            <strong style={{ color: "var(--text-muted)" }}>BASE RUN:</strong> {baseRun.run_id}
          </span>
          <span>
            <strong style={{ color: "var(--text-muted)" }}>TRACE:</strong> {comparison.trace_hash.slice(0, 12)}
          </span>
          <span>
            <strong style={{ color: "var(--text-muted)" }}>TICK:</strong> {currentTick}/{Math.max(0, totalTicks - 1)} ({currentAiTick?.simulated_time})
          </span>
          <span>
            <strong style={{ color: "var(--text-muted)" }}>WINDOW:</strong> T+0..T+{Math.max(0, totalTicks - 1)}m ({aiM?.evaluated_ticks ?? totalTicks} ticks)
          </span>
          <span>
            <strong style={{ color: "var(--text-muted)" }}>SCOPE:</strong>{" "}
            {comparison.data_origin === "offline_saved_simulation_output" ? "Offline Single-Run Copy" : "Single-Run Paired Trace"}
          </span>
        </div>
      )}

      {/* Improvement 1: Interactive 4-Stage AI Decision Pipeline */}
      <AIPipelineStrip
        record={inspectedDecision}
        tickRecords={tickDecisions}
        onSelectRecord={(rec) => {
          setSelectedDecision(rec);
          setSelectedTowerId(rec.tower_id);
          setSelectedZoneId(rec.zone_id);
        }}
        towerTick={inspectedDecision ? currentAiTick?.towers?.[inspectedDecision.tower_id] : null}
        zones={comparison?.zones}
        stations={comparison?.stations}
        currentTick={currentTick}
        totalTicks={totalTicks}
        presentationMode={presentationMode}
      />

      {/* Scenario, Transport & Shared Timeline Bar */}
      <div className="surface-card p-3.5 space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <div>
              <label className="block text-[11px] mb-1" style={{ color: "var(--text-muted)" }}>
                Scenario
              </label>
              <select
                value={scenarioId}
                disabled={offlineMode || loading}
                onChange={(e) => {
                  const nextId = e.target.value;
                  setScenarioId(nextId);
                  if (nextId === "cyclone_day") {
                    setSelectedZoneId("sum_hospital");
                    setSelectedTowerId("gnb-sum-hospital");
                    setSelectedSlice("URLLC");
                  }
                  loadComparison({ scId: nextId });
                }}
                className="px-2.5 py-1.5 text-xs rounded-lg surface-raised border"
                style={{ borderColor: "var(--border-strong)", color: "var(--text-primary)" }}
              >
                {scenarios.length > 0 ? (
                  scenarios.map((s) => (
                    <option key={s.scenario_id} value={s.scenario_id}>
                      {s.name} ({s.scenario_id})
                    </option>
                  ))
                ) : (
                  <option value="cyclone_day">Cyclone Day (cyclone_day)</option>
                )}
              </select>
            </div>

            <div>
              <label className="block text-[11px] mb-1" style={{ color: "var(--text-muted)" }}>
                Left Map Baseline
              </label>
              <select
                value={baselineAlg}
                onChange={(e) => setBaselineAlg(e.target.value as "static" | "dynamic")}
                className="px-2.5 py-1.5 text-xs rounded-lg surface-raised border"
                style={{ borderColor: "var(--border-strong)", color: "var(--text-primary)" }}
              >
                <option value="dynamic">Dynamic (Reactive)</option>
                <option value="static">Static (25/60/15)</option>
              </select>
            </div>

            {!presentationMode && (
              <>
                <div>
                  <label className="block text-[11px] mb-1" style={{ color: "var(--text-muted)" }}>
                    Seed
                  </label>
                  <input
                    type="number"
                    value={seed}
                    disabled={offlineMode || loading}
                    onChange={(e) => setSeed(Number(e.target.value) || 0)}
                    className="w-20 px-2.5 py-1.5 text-xs rounded-lg surface-raised border font-mono-num"
                    style={{ borderColor: "var(--border-strong)", color: "var(--text-primary)" }}
                  />
                </div>

                <button
                  type="button"
                  disabled={offlineMode || loading}
                  onClick={() => loadComparison({ scId: scenarioId, overrideSeed: seed })}
                  className="btn-secondary px-3 py-1.5 text-xs mt-4"
                >
                  Re-simulate
                </button>
              </>
            )}
          </div>

          {/* Transport + Event Navigation Controls */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => jumpToEventOffset(-1)}
              className="btn-secondary px-2.5 py-1.5 text-xs font-mono-num"
            >
              ◀ PREVIOUS EVENT
            </button>
            <button
              type="button"
              onClick={() => {
                setPlaying(false);
                setCurrentTick(0);
              }}
              className="p-1.5 btn-secondary"
              aria-label="Reset tick to zero"
            >
              <RotateCcw size={15} strokeWidth={1.5} />
            </button>
            <button
              type="button"
              onClick={() => {
                setPlaying(false);
                setCurrentTick((t) => Math.max(0, t - 1));
              }}
              className="p-1.5 btn-secondary"
              aria-label="Step back one tick"
            >
              <SkipBack size={15} strokeWidth={1.5} />
            </button>
            <button
              type="button"
              onClick={() => setPlaying((p) => !p)}
              className="btn-primary px-3 py-1.5 text-xs inline-flex items-center gap-1.5"
            >
              {playing ? <Pause size={14} strokeWidth={1.5} /> : <Play size={14} strokeWidth={1.5} />}
              {playing ? "Pause" : "Play"}
            </button>
            <button
              type="button"
              onClick={() => {
                setPlaying(false);
                setCurrentTick((t) => Math.min(totalTicks - 1, t + 1));
              }}
              className="p-1.5 btn-secondary"
              aria-label="Step forward one tick"
            >
              <SkipForward size={15} strokeWidth={1.5} />
            </button>
            <button
              type="button"
              onClick={() => jumpToEventOffset(1)}
              className="btn-secondary px-2.5 py-1.5 text-xs font-mono-num"
            >
              NEXT EVENT ▶
            </button>
            <select
              value={playbackSpeedMs}
              onChange={(e) => setPlaybackSpeedMs(Number(e.target.value))}
              className="px-2 py-1.5 text-xs rounded-lg surface-raised border font-mono-num"
              style={{ borderColor: "var(--border-strong)", color: "var(--text-primary)" }}
              aria-label="Playback speed"
            >
              <option value={900}>0.6x</option>
              <option value={550}>1x</option>
              <option value={250}>2x</option>
            </select>
            <label className="inline-flex items-center gap-1.5 text-xs ml-1 cursor-pointer" style={{ color: "var(--text-secondary)" }}>
              <input
                type="checkbox"
                checked={pauseAtMoments}
                onChange={(e) => setPauseAtMoments(e.target.checked)}
              />
              Pause at key events
            </label>
          </div>
        </div>

        {totalTicks > 0 && (
          <div className="space-y-2 pt-1">
            <div className="flex items-center justify-between text-xs font-mono-num">
              <span>
                SHARED TIMELINE · Tick {currentTick} / {totalTicks - 1} · {currentAiTick?.simulated_time}
              </span>
              <span style={{ color: currentAiTick?.emergency_declared ? "var(--urllc)" : "var(--ok)" }}>
                {currentAiTick?.emergency_declared ? "EMERGENCY ACTIVE" : "CALM / NORMAL OPERATION"}
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={totalTicks - 1}
              value={currentTick}
              onChange={(e) => {
                setPlaying(false);
                setCurrentTick(Number(e.target.value));
              }}
              className="w-full accent-sky-400 cursor-pointer"
              aria-label="Timeline tick scrubber"
            />
            {comparison?.key_moments && comparison.key_moments.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px]" style={{ color: "var(--text-muted)" }}>
                  Key moments:
                </span>
                {comparison.key_moments.map((km) => (
                  <button
                    key={km.event_id}
                    type="button"
                    onClick={() => {
                      setPlaying(false);
                      setCurrentTick(km.tick);
                      if (km.target_tower_id) setSelectedTowerId(km.target_tower_id);
                      if (km.target_zone_id) setSelectedZoneId(km.target_zone_id);
                    }}
                    className="font-mono-num text-[11px] px-2 py-0.5 rounded btn-secondary"
                    style={{
                      borderColor: km.tick === currentTick ? "var(--accent)" : undefined,
                      color: km.tick === currentTick ? "var(--accent)" : "var(--text-secondary)",
                    }}
                  >
                    T+{km.tick}m · {km.title}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Guided Demo Narration Banner when paused at a Key Moment */}
      {guidedDemoActive && activeKeyMoment && !playing && (
        <div
          className="surface-card p-3.5 flex flex-wrap items-center justify-between gap-3 border"
          style={{ borderColor: "var(--accent)", backgroundColor: "rgba(56,189,248,0.08)" }}
        >
          <div className="space-y-1 text-xs">
            <div className="font-semibold uppercase tracking-wide" style={{ color: "var(--accent)" }}>
              GUIDED DEMO PAUSED AT KEY EVENT · T+{activeKeyMoment.tick}m
            </div>
            <div className="font-medium text-sm">{activeKeyMoment.title}</div>
            {inspectedDecision && (
              <div style={{ color: "var(--text-secondary)" }}>
                {inspectedDecision.explanation}
              </div>
            )}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setPlaying(true)}
              className="btn-accent px-3 py-1.5 text-xs inline-flex items-center gap-1"
            >
              <Play size={13} />
              Continue Demo
            </button>
            <button
              type="button"
              onClick={() => setGuidedDemoActive(false)}
              className="btn-secondary px-2.5 py-1.5 text-xs"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* Synchronized Split-Screen Maps + Interactive Legend */}
      {comparison && (
        <div className="space-y-3">
          <CityMapLegend
            visible={legendVisible}
            onToggle={() => setLegendVisible((v) => !v)}
            highlightedElement={highlightedLegendKey}
            onHighlightElement={setHighlightedLegendKey}
          />

          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
            {(() => {
              const zoneSliceFor = (zid: string): SliceId =>
                zid === "iter_campus" || zid === "city_centre"
                  ? "eMBB"
                  : zid === "rasulgarh" || zid === "patia_infocity"
                    ? "mMTC"
                    : "URLLC";
              const baseOutages = Object.values(currentBaseTick?.zones || {}).filter((z) => z.slice_outage).length;
              const aiOutages = Object.values(currentAiTick?.zones || {}).filter((z) => z.slice_outage).length;
              return (
                <>
                  <CityMapSvg
                    title={`Baseline — ${ALLOCATOR_LABELS[baselineAlg]}`}
                    subtitle={`Run continuity: ${baseM?.emergency_continuity_pct?.toFixed(1)}% · Tick SLA: ${
                      currentBaseTick?.ambulance_sla_ok === null
                        ? "NO AMB"
                        : currentBaseTick?.ambulance_sla_ok
                          ? "OK"
                          : "BREACHED"
                    } · Slice outages: ${baseOutages}/6`}
                    zones={comparison.zones}
                    stations={comparison.stations}
                    tickData={currentBaseTick}
                    selectedTowerId={selectedTowerId}
                    selectedZoneId={selectedZoneId}
                    highlightedLegendKey={highlightedLegendKey}
                    isAiMap={false}
                    onSelectTower={(tid) => {
                      setSelectedTowerId(tid);
                      setShowTowerDetail(true);
                    }}
                    onSelectZone={(zid) => {
                      setSelectedZoneId(zid);
                      setSelectedSlice(zoneSliceFor(zid));
                      const z = comparison.zones.find((item) => item.zone_id === zid);
                      if (z?.home_towers?.[0]) {
                        setSelectedTowerId(z.home_towers[0]);
                        setShowTowerDetail(true);
                      }
                    }}
                  />
                  <CityMapSvg
                    title="SliceX AI — Quantile Forecast + HiGHS LP + Safety"
                    subtitle={`Run continuity: ${aiM?.emergency_continuity_pct?.toFixed(1)}% · Tick SLA: ${
                      currentAiTick?.ambulance_sla_ok === null
                        ? "NO AMB"
                        : currentAiTick?.ambulance_sla_ok
                          ? "OK"
                          : "BREACHED"
                    } · Slice outages: ${aiOutages}/6 · Steered: ${tickSteeredTotal.toFixed(1)} Mbps`}
                    zones={comparison.zones}
                    stations={comparison.stations}
                    tickData={currentAiTick}
                    selectedTowerId={selectedTowerId}
                    selectedZoneId={selectedZoneId}
                    highlightedLegendKey={highlightedLegendKey}
                    isAiMap={true}
                    onSelectTower={(tid) => {
                      setSelectedTowerId(tid);
                      setShowTowerDetail(true);
                    }}
                    onSelectZone={(zid) => {
                      setSelectedZoneId(zid);
                      setSelectedSlice(zoneSliceFor(zid));
                      const z = comparison.zones.find((item) => item.zone_id === zid);
                      if (z?.home_towers?.[0]) {
                        setSelectedTowerId(z.home_towers[0]);
                        setShowTowerDetail(true);
                      }
                    }}
                    onSelectSteeringAction={(sa) => setInspectedSteering(sa)}
                  />
                </>
              );
            })()}
          </div>

          {/* Selected Tower Bandwidth & Emergency Reservation Panel */}
          {showTowerDetail && selectedStation && (
            <TowerDetailPanel
              station={selectedStation}
              zone={selectedStationZone}
              aiTowerTick={currentAiTick?.towers?.[selectedStation.station_id] ?? null}
              baseTowerTick={currentBaseTick?.towers?.[selectedStation.station_id] ?? null}
              baselineLabel={ALLOCATOR_LABELS[baselineAlg]}
              safetyFloorMbps={
                currentAiTick?.towers?.[selectedStation.station_id]?.required_floor_mbps ??
                currentAiTick?.towers?.[selectedStation.station_id]?.safety_override?.required_floor_mbps
              }
              riskTargetUrllcMbps={
                tickDecisions.find((d) => d.tower_id === selectedStation.station_id)?.risk_target?.targets_mbps?.URLLC
              }
              tickLabel={currentAiTick?.simulated_time ?? `T+${currentTick}m`}
              onClose={() => setShowTowerDetail(false)}
            />
          )}

          {/* Selected eMBB Steering Arc Detail Panel */}
          {inspectedSteering && (
            <SteeringDetailPanel
              action={inspectedSteering}
              sourceStation={comparison.stations.find((s) => s.station_id === inspectedSteering.source_tower_id)}
              targetStation={comparison.stations.find((s) => s.station_id === inspectedSteering.target_tower_id)}
              sourceTower={aiRun?.timeline?.[inspectedSteering.tick]?.towers?.[inspectedSteering.source_tower_id] ?? null}
              targetTower={aiRun?.timeline?.[inspectedSteering.tick]?.towers?.[inspectedSteering.target_tower_id] ?? null}
              onClose={() => setInspectedSteering(null)}
            />
          )}
        </div>
      )}

      {/* Improvement 5: Side-by-Side Comparative KPI Table */}
      {aiRun && baseRun && (
        <KpiComparisonTable
          aiRun={aiRun}
          baseRun={baseRun}
          staticRun={staticRun}
          baselineLabel={ALLOCATOR_LABELS[baselineAlg]}
          currentAiTick={currentAiTick}
          currentBaseTick={currentBaseTick}
          currentTick={currentTick}
        />
      )}

      {/* PRESENTATION MODE: Single-screen curated Judge blueprint (Item 12) */}
      {presentationMode && aiRun && comparison ? (
        <div className="space-y-4">
          {decisionTimelineSection}

          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
            <ForecastConeChart
              run={aiRun}
              towerId={selectedTowerId}
              sliceId={selectedSlice}
              currentTick={currentTick}
              keyMoments={comparison.key_moments}
              stations={comparison.stations}
              onSelectTick={(t) => {
                setPlaying(false);
                setCurrentTick(t);
              }}
            />
            <PerTowerAllocationBars tickData={currentAiTick} />
          </div>

          <ZoneSlaHeatmap
            run={aiRun}
            baseRun={baseRun}
            zones={comparison.zones}
            selectedTowerId={selectedTowerId}
            selectedZoneId={selectedZoneId}
            selectedSlice={selectedSlice}
            currentTick={currentTick}
            onSelectTick={(t) => {
              setPlaying(false);
              setCurrentTick(t);
            }}
            onInspectCell={(zid, t, servTower) => {
              setSelectedZoneId(zid);
              if (servTower) {
                setSelectedTowerId(servTower);
                setShowTowerDetail(true);
              }
              setInspectedSlaCell({ zoneId: zid, tick: t });
            }}
          />

          {inspectedSlaCell && (
            <SlaInspectionPanel
              zone={comparison.zones.find((z) => z.zone_id === inspectedSlaCell.zoneId) ?? null}
              zoneId={inspectedSlaCell.zoneId}
              tick={inspectedSlaCell.tick}
              aiZoneTick={aiRun.timeline?.[inspectedSlaCell.tick]?.zones?.[inspectedSlaCell.zoneId] ?? null}
              baseZoneTick={baseRun?.timeline?.[inspectedSlaCell.tick]?.zones?.[inspectedSlaCell.zoneId] ?? null}
              aiDecision={
                aiRun.decision_records.find(
                  (d) => d.tick === inspectedSlaCell.tick && d.zone_id === inspectedSlaCell.zoneId
                ) ??
                aiRun.decision_records.find((d) => d.tick === inspectedSlaCell.tick) ??
                null
              }
              baselineLabel={ALLOCATOR_LABELS[baselineAlg]}
              onClose={() => setInspectedSlaCell(null)}
            />
          )}

          {/* Bottom quick drawers */}
          <div className="flex flex-wrap items-center gap-2 pt-1">
            {(
              [
                { id: "whatif", label: "WHAT-IF EXPERIMENT" },
                { id: "benchmarks", label: "BENCHMARKS" },
                { id: "boundaries", label: "MODEL BOUNDARIES" },
              ] as const
            ).map((btn) => (
              <button
                key={btn.id}
                type="button"
                onClick={() => setPresDrawer((d) => (d === btn.id ? "none" : btn.id))}
                className="px-3.5 py-2 text-xs font-mono-num rounded-lg cursor-pointer inline-flex items-center gap-1.5"
                style={{
                  backgroundColor: presDrawer === btn.id ? "var(--bg-raised)" : "var(--bg-card)",
                  border: presDrawer === btn.id ? "1px solid var(--accent)" : "1px solid var(--border-strong)",
                  color: presDrawer === btn.id ? "var(--accent)" : "var(--text-primary)",
                }}
              >
                {presDrawer === btn.id ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                {btn.label}
              </button>
            ))}
          </div>

          {presDrawer === "whatif" && whatIfSection}
          {presDrawer === "benchmarks" && stressAndReferenceSection}
          {presDrawer === "boundaries" && (
            <ModelPerformancePanel
              modelStatus={comparison.model_status}
              modelMetrics={modelMetrics}
              aiRun={aiRun}
              assumptions={assumptions}
              onJumpToTick={(t, tid) => {
                setPlaying(false);
                setCurrentTick(t);
                if (tid) setSelectedTowerId(tid);
              }}
            />
          )}
        </div>
      ) : (
        /* RESEARCH WORKSPACE MODE: Full controls + tabbed deep analysis */
        <>
          {whatIfSection}

          {/* Sub-view Navigation Tabs */}
          <div className="flex flex-wrap items-center gap-1.5 pb-1 hairline-b">
            {[
              { id: "charts", label: "Forecast Cone, Tower Bars & SLA Heatmap" },
              { id: "decisions", label: "Decision Timeline & Inspector" },
              { id: "steering", label: "eMBB Steering & Failover Log" },
              { id: "stress", label: "Stress Sweeps & Benchmarks" },
              { id: "boundaries", label: "TRL 4 Boundaries & O-RAN Architecture" },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id as any)}
                className="px-3 py-1.5 text-xs rounded-lg cursor-pointer transition-colors"
                style={{
                  backgroundColor: activeTab === tab.id ? "var(--bg-raised)" : "transparent",
                  border: activeTab === tab.id ? "1px solid var(--border-strong)" : "1px solid transparent",
                  color: activeTab === tab.id ? "var(--text-primary)" : "var(--text-secondary)",
                  fontWeight: activeTab === tab.id ? 500 : 400,
                }}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Tab Content */}
          {activeTab === "charts" && aiRun && comparison && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 surface-card p-3">
                <div className="flex flex-wrap items-center gap-3 text-xs">
                  <span>Inspect Tower:</span>
                  <select
                    value={selectedTowerId}
                    onChange={(e) => setSelectedTowerId(e.target.value)}
                    className="px-2.5 py-1 rounded surface-raised border font-mono-num"
                    style={{ borderColor: "var(--border-strong)", color: "var(--text-primary)" }}
                  >
                    {comparison.stations.map((s) => (
                      <option key={s.station_id} value={s.station_id}>
                        {s.name} ({s.station_id})
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => setShowTowerDetail((v) => !v)}
                    className="btn-secondary px-2.5 py-1 text-xs"
                  >
                    {showTowerDetail ? "Hide Tower Detail Panel" : "Open Tower Detail Panel"}
                  </button>
                  <span>Slice:</span>
                  {(["URLLC", "eMBB", "mMTC"] as const).map((sl) => (
                    <button
                      key={sl}
                      type="button"
                      onClick={() => setSelectedSlice(sl)}
                      className="px-2.5 py-1 rounded text-xs cursor-pointer"
                      style={{
                        backgroundColor: selectedSlice === sl ? "var(--bg-raised)" : "transparent",
                        border: selectedSlice === sl ? "1px solid var(--border-strong)" : "1px solid var(--border-hairline)",
                      }}
                    >
                      {sl}
                    </button>
                  ))}
                </div>
                <div className="font-mono-num text-xs" style={{ color: "var(--text-muted)" }}>
                  Click any heatmap cell or forecast tick to inspect details.
                </div>
              </div>

              <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                <ForecastConeChart
                  run={aiRun}
                  towerId={selectedTowerId}
                  sliceId={selectedSlice}
                  currentTick={currentTick}
                  keyMoments={comparison.key_moments}
                  stations={comparison.stations}
                  onSelectTick={(t) => {
                    setPlaying(false);
                    setCurrentTick(t);
                  }}
                />
                <PerTowerAllocationBars tickData={currentAiTick} />
              </div>

              <ZoneSlaHeatmap
                run={aiRun}
                baseRun={baseRun}
                zones={comparison.zones}
                selectedTowerId={selectedTowerId}
                selectedZoneId={selectedZoneId}
                selectedSlice={selectedSlice}
                currentTick={currentTick}
                onSelectTick={(t) => {
                  setPlaying(false);
                  setCurrentTick(t);
                }}
                onInspectCell={(zid, t, servTower) => {
                  setSelectedZoneId(zid);
                  if (servTower) {
                    setSelectedTowerId(servTower);
                    setShowTowerDetail(true);
                  }
                  setInspectedSlaCell({ zoneId: zid, tick: t });
                }}
              />

              {inspectedSlaCell && (
                <SlaInspectionPanel
                  zone={comparison.zones.find((z) => z.zone_id === inspectedSlaCell.zoneId) ?? null}
                  zoneId={inspectedSlaCell.zoneId}
                  tick={inspectedSlaCell.tick}
                  aiZoneTick={aiRun.timeline?.[inspectedSlaCell.tick]?.zones?.[inspectedSlaCell.zoneId] ?? null}
                  baseZoneTick={baseRun?.timeline?.[inspectedSlaCell.tick]?.zones?.[inspectedSlaCell.zoneId] ?? null}
                  aiDecision={
                    aiRun.decision_records.find(
                      (d) => d.tick === inspectedSlaCell.tick && d.zone_id === inspectedSlaCell.zoneId
                    ) ??
                    aiRun.decision_records.find((d) => d.tick === inspectedSlaCell.tick) ??
                    null
                  }
                  baselineLabel={ALLOCATOR_LABELS[baselineAlg]}
                  onClose={() => setInspectedSlaCell(null)}
                />
              )}
            </div>
          )}

          {activeTab === "decisions" && aiRun && decisionTimelineSection}

          {activeTab === "steering" && aiRun && (
            <div className="space-y-4">
              {/* Steering Consistency Audit Summary */}
              <div className="surface-card p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div>
                  <strong>Steering Consistency Check:</strong> Run Total Steered eMBB ={" "}
                  <span className="font-mono-num font-semibold" style={{ color: "#3b82f6" }}>
                    {aiSteeredTotal.toFixed(2)} Mbps
                  </span>{" "}
                  ({aiRun.steering_log.length} log entries) · Selected Tick T+{currentTick}m Steered eMBB ={" "}
                  <span className="font-mono-num font-semibold" style={{ color: "#38bdf8" }}>
                    {tickSteeredTotal.toFixed(2)} Mbps
                  </span>{" "}
                  ({currentAiTick?.steering_actions?.length ?? 0} map arcs).
                </div>
                <div className="font-mono-num" style={{ color: "var(--text-muted)" }}>
                  eMBB-only offloading · 1.25x target cost · URLLC never steered
                </div>
              </div>

              <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                <div className="surface-card p-4 space-y-3">
                  <div>
                    <h3 className="text-sm font-medium">eMBB Traffic Steering Log</h3>
                    <p className="text-xs" style={{ color: "var(--text-muted)" }}>
                      Click any row to jump to that tick and inspect source/target headroom before and after steering.
                    </p>
                  </div>
                  {aiRun.steering_log.length === 0 ? (
                    <div className="surface-raised p-4 text-xs" style={{ color: "var(--text-muted)" }}>
                      No eMBB steering required in this trace (local donor headroom absorbed URLLC spikes).
                    </div>
                  ) : (
                    <div className="overflow-x-auto max-h-[340px]">
                      <table className="w-full text-xs font-mono-num">
                        <thead>
                          <tr className="hairline-b text-left" style={{ color: "var(--text-muted)" }}>
                            <th className="py-1.5">Tick</th>
                            <th className="py-1.5">From</th>
                            <th className="py-1.5">To</th>
                            <th className="py-1.5 text-right">Steered</th>
                            <th className="py-1.5 text-right">Cost (1.25x)</th>
                          </tr>
                        </thead>
                        <tbody>
                          {aiRun.steering_log.map((s: SteeringActionItem, idx: number) => (
                            <tr
                              key={idx}
                              onClick={() => {
                                setPlaying(false);
                                setCurrentTick(s.tick);
                                setInspectedSteering(s);
                              }}
                              className="hairline-b cursor-pointer"
                              style={{
                                backgroundColor: s.tick === currentTick ? "var(--bg-raised)" : undefined,
                              }}
                            >
                              <td className="py-1.5">T+{s.tick}m</td>
                              <td className="py-1.5">{s.source_tower_id}</td>
                              <td className="py-1.5">{s.target_tower_id}</td>
                              <td className="py-1.5 text-right">{Number(s.steered_mbps).toFixed(2)} Mbps</td>
                              <td className="py-1.5 text-right">{Number(s.target_cost_mbps).toFixed(2)} Mbps</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                <div className="surface-card p-4 space-y-3">
                  <div>
                    <h3 className="text-sm font-medium">Tower Failover &amp; Re-association Events</h3>
                    <p className="text-xs" style={{ color: "var(--text-muted)" }}>
                      Re-association events recorded when a tower enters capacity_factor = 0 (e.g. Kalinga Nagar in tower_failure).
                    </p>
                  </div>
                  <div className="space-y-2 max-h-[340px] overflow-y-auto text-xs">
                    {aiRun.timeline.every((t) => t.reassociations.length === 0) ? (
                      <div className="surface-raised p-4" style={{ color: "var(--text-muted)" }}>
                        No complete tower failovers (capacity_factor = 0) occurred in this run.
                      </div>
                    ) : (
                      aiRun.timeline
                        .filter((t) => t.reassociations.length > 0)
                        .slice(0, 20)
                        .map((t) =>
                          t.reassociations.map((r, i) => (
                            <div key={`${t.tick}-${i}`} className="surface-raised p-2.5 flex items-center justify-between">
                              <span>
                                <span className="font-mono-num font-medium">T+{t.tick}m</span> · {r.zone_id}:{" "}
                                <span style={{ color: "var(--fail)" }}>{r.failed_tower_id}</span> → {r.target_towers.join(", ")}
                              </span>
                              <span className="font-mono-num">{(r.reassigned_share * 100).toFixed(0)}%</span>
                            </div>
                          ))
                        )
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeTab === "stress" && stressAndReferenceSection}

          {activeTab === "boundaries" && comparison && (
            <ModelPerformancePanel
              modelStatus={comparison.model_status}
              modelMetrics={modelMetrics}
              aiRun={aiRun}
              assumptions={assumptions}
              onJumpToTick={(t, tid) => {
                setPlaying(false);
                setCurrentTick(t);
                if (tid) setSelectedTowerId(tid);
                setActiveTab("charts");
              }}
            />
          )}
        </>
      )}
    </div>
  );
};
