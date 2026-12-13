import { useEffect, useState } from "react";
import { api } from "./api";

export interface PublicEvidenceState {
  loading: boolean;
  offline: boolean;
  cityBenchmark: any | null;
  cityStress: any | null;
  cellBenchmark: any | null;
  referenceEvidence: any | null;
  modelMetrics: any | null;
  assumptions: any | null;
}

export function usePublicEvidence(): PublicEvidenceState {
  const [state, setState] = useState<PublicEvidenceState>({
    loading: true,
    offline: false,
    cityBenchmark: null,
    cityStress: null,
    cellBenchmark: null,
    referenceEvidence: null,
    modelMetrics: null,
    assumptions: null,
  });

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const [cityB, cityS, cellB, models] = await Promise.all([
          api.getCityBenchmark(),
          api.getCityStress(),
          api.getLatestBenchmarks(),
          api.getCityModels(),
        ]);
        if (cancelled) return;
        setState({
          loading: false,
          offline: false,
          cityBenchmark: cityB?.scenarios ? cityB : null,
          cityStress: cityS?.ambulance_sweep ? cityS : null,
          cellBenchmark: cellB?.aggregate ? cellB : null,
          referenceEvidence: null,
          modelMetrics: models?.models ? models : null,
          assumptions: null,
        });
      } catch {
        try {
          const [benchRes, modelsRes, assumptionsRes] = await Promise.all([
            fetch("/demo/benchmark_summary.json").then((r) => (r.ok ? r.json() : null)),
            fetch("/demo/model_cards.json").then((r) => (r.ok ? r.json() : null)),
            fetch("/demo/assumptions.json").then((r) => (r.ok ? r.json() : null)),
          ]);
          if (cancelled) return;
          setState({
            loading: false,
            offline: true,
            cityBenchmark: benchRes?.city_benchmark || null,
            cityStress: benchRes?.city_stress || null,
            cellBenchmark: benchRes?.cell_benchmark || null,
            referenceEvidence: benchRes?.source_reference || null,
            modelMetrics: modelsRes || null,
            assumptions: assumptionsRes || null,
          });
        } catch {
          if (!cancelled) {
            setState((prev) => ({ ...prev, loading: false, offline: true }));
          }
        }
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, []);

  return state;
}

export const SLICE_PROFILES_FACT = [
  {
    id: "URLLC" as const,
    name: "URLLC — Emergency & Critical",
    sst: 2,
    fiveQi: 82,
    priority: 1,
    targetDelayMs: 5,
    maxDelayMs: 10,
    reliability: "99.999%",
    minMbps: 20,
    maxMbps: 90,
    staticShare: "25%",
    propMs: 1.2,
    bufferMbit: 2.0,
    color: "#e5484d",
    example: "Ambulance live vital signs & video feed (8.5 Mbps each) + critical V2X",
  },
  {
    id: "eMBB" as const,
    name: "eMBB — Enhanced Broadband",
    sst: 1,
    fiveQi: 6,
    priority: 2,
    targetDelayMs: 30,
    maxDelayMs: 80,
    reliability: "99%",
    minMbps: 30,
    maxMbps: 90,
    staticShare: "60%",
    propMs: 10.0,
    bufferMbit: 15.0,
    color: "#3b82f6",
    example: "4K video streams, storm news livestreams, mobile broadband (/1000 city scale)",
  },
  {
    id: "mMTC" as const,
    name: "mMTC — Massive IoT",
    sst: 3,
    fiveQi: 9,
    priority: 3,
    targetDelayMs: 100,
    maxDelayMs: 300,
    reliability: "95%",
    minMbps: 10,
    maxMbps: 80,
    staticShare: "15%",
    propMs: 20.0,
    bufferMbit: 10.0,
    color: "#22c55e",
    example: "Up to 100,000 municipal & flood sensors reporting 4,000-bit payloads",
  },
];

export const BHUBANESWAR_ZONES_FACT = [
  {
    zone_id: "sum_hospital",
    name: "SUM Hospital (Kalinga Nagar)",
    towers: ["SUM Hospital", "Kalinga Nagar"],
    pop: "30,000",
    streams: "1,200",
    iot: "5,000",
    amb: "1 base → 10 peak",
    x: 60,
    y: 70,
    w: 290,
    h: 240,
  },
  {
    zone_id: "iter_campus",
    name: "ITER Campus & Jagamohan Nagar",
    towers: ["ITER Campus", "Jagamohan Nagar"],
    pop: "60,000",
    streams: "5,000 → 20,000",
    iot: "4,000",
    amb: "0",
    x: 75,
    y: 430,
    w: 330,
    h: 300,
  },
  {
    zone_id: "rasulgarh",
    name: "Rasulgarh IoT Hub",
    towers: ["Rasulgarh"],
    pop: "30,000",
    streams: "600",
    iot: "20,000 → 100,000",
    amb: "0",
    x: 715,
    y: 340,
    w: 235,
    h: 270,
  },
  {
    zone_id: "city_centre",
    name: "City Centre (Master Canteen)",
    towers: ["Master Canteen", "Esplanade"],
    pop: "80,000",
    streams: "5,000",
    iot: "8,000",
    amb: "0",
    x: 445,
    y: 345,
    w: 255,
    h: 250,
  },
  {
    zone_id: "patia_infocity",
    name: "Patia-Infocity IT Park",
    towers: ["Patia-Infocity"],
    pop: "45,000",
    streams: "2,500",
    iot: "5,000",
    amb: "0",
    x: 680,
    y: 55,
    w: 255,
    h: 230,
  },
  {
    zone_id: "nh16_corridor",
    name: "NH-16 Corridor (Jayadev Vihar)",
    towers: ["Jayadev Vihar", "Vani Vihar"],
    pop: "20,000",
    streams: "900",
    iot: "6,000",
    amb: "0 → 5 convoy",
    x: 380,
    y: 130,
    w: 280,
    h: 180,
  },
];

export const BHUBANESWAR_TOWERS_FACT = [
  { id: "gnb-sum-hospital", name: "SUM Hospital", x: 150, y: 210, zone: "sum_hospital" },
  { id: "gnb-kalinga-nagar", name: "Kalinga Nagar", x: 280, y: 145, zone: "sum_hospital" },
  { id: "gnb-iter-campus", name: "ITER Campus", x: 195, y: 565, zone: "iter_campus" },
  { id: "gnb-jagamohan-nagar", name: "Jagamohan Nagar", x: 345, y: 645, zone: "iter_campus" },
  { id: "gnb-rasulgarh", name: "Rasulgarh", x: 820, y: 470, zone: "rasulgarh" },
  { id: "gnb-master-canteen", name: "Master Canteen", x: 535, y: 455, zone: "city_centre" },
  { id: "gnb-esplanade", name: "Esplanade", x: 655, y: 395, zone: "city_centre" },
  { id: "gnb-patia-infocity", name: "Patia-Infocity", x: 770, y: 155, zone: "patia_infocity" },
  { id: "gnb-jayadev-vihar", name: "Jayadev Vihar", x: 445, y: 250, zone: "nh16_corridor" },
  { id: "gnb-vani-vihar", name: "Vani Vihar", x: 605, y: 220, zone: "nh16_corridor" },
];
