import { AllocatorName, CityComparison, Scenario, SliceId, SliceProfile } from "../types/slicex";

async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  if (!res.ok) {
    let msg = `HTTP ${res.status}`;
    try {
      const errBody = await res.json();
      if (errBody?.detail?.message) msg = `${errBody.detail.message}: ${(errBody.detail.errors || []).join("; ")}`;
      else if (typeof errBody?.detail === "string") msg = errBody.detail;
      else if (errBody?.message) msg = errBody.message;
    } catch {
      // keep status text
    }
    throw new Error(msg);
  }
  return res.json() as Promise<T>;
}

export const api = {
  getStatus: () => fetchJson<any>("/api/status"),
  getCityZones: () => fetchJson<any>("/api/city/zones"),
  resetCityZones: () => fetchJson<any>("/api/city/zones/reset", { method: "POST" }),
  getCityScenarios: () => fetchJson<{ builtin: Scenario[]; saved: any[] }>("/api/city/scenarios"),
  saveCityScenario: (payload: { scenario: Scenario; zones?: any[]; stations?: any[] }) =>
    fetchJson<any>("/api/city/scenarios", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),
  previewCityScenario: (payload: { scenario: Scenario; zones?: any[]; stations?: any[] }) =>
    fetchJson<any>("/api/city/preview", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),
  compareCity: (body: Record<string, unknown>) =>
    fetchJson<CityComparison>("/api/city/compare", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  startCityJob: (body: Record<string, unknown>) =>
    fetchJson<{ job_id: string; status: string }>("/api/city/jobs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  getCityJob: (jobId: string) => fetchJson<any>(`/api/city/jobs/${jobId}`),
  getCityModels: () => fetchJson<any>("/api/city/models"),
  getCityBenchmark: () => fetchJson<any>("/api/city/benchmark"),
  runCityBenchmark: (seeds = 5) =>
    fetchJson<{ job_id: string; status: string }>(`/api/city/benchmark?seeds=${seeds}`, { method: "POST" }),
  getCityStress: () => fetchJson<any>("/api/city/stress"),
  runCityStress: (seeds = 3) =>
    fetchJson<{ job_id: string; status: string }>(`/api/city/stress?seeds=${seeds}`, { method: "POST" }),
  getCityRuns: () => fetchJson<{ runs: any[] }>("/api/city/runs"),

  // Cell Lab & System
  getLabSnapshot: () => fetchJson<any>("/api/lab/snapshot"),
  getLabScenarios: () => fetchJson<{ scenarios: any[] }>("/api/lab/scenarios"),
  controlStart: () => fetchJson<any>("/api/control/start", { method: "POST" }),
  controlPause: () => fetchJson<any>("/api/control/pause", { method: "POST" }),
  controlStep: () => fetchJson<any>("/api/control/step", { method: "POST" }),
  controlReset: () => fetchJson<any>("/api/control/reset", { method: "POST" }),
  controlSpeed: (interval_s: number) =>
    fetchJson<any>("/api/control/speed", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ interval_s }),
    }),
  controlAmbulance: (payload: { progress?: number; auto_drive?: boolean; pre_reservation_enabled?: boolean }) =>
    fetchJson<any>("/api/control/ambulance", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),
  toggleFault: (fault: string, enabled: boolean) =>
    fetchJson<any>("/api/faults", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ fault, enabled }),
    }),
  toggleBaseStation: (stationId: string) =>
    fetchJson<any>(`/api/base-station/${encodeURIComponent(stationId)}/toggle`, { method: "POST" }),
  selectCellScenario: (payload: { scenario_id: string; num_gnbs: 3 | 10 | 20; seed: number; pre_reservation_enabled: boolean }) =>
    fetchJson<any>("/api/scenario", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),
  selectAllocator: (allocator: AllocatorName) =>
    fetchJson<any>("/api/allocator", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ allocator }),
    }),

  // Slices, Benchmarks, History, Catalog
  getSlices: () => fetchJson<{ profiles: Record<SliceId, SliceProfile>; valid: boolean; validation_errors: string[]; note: string }>("/api/slices"),
  updateSlices: (profiles: Record<SliceId, SliceProfile>, tower_capacity_mbps = 100.0) =>
    fetchJson<any>("/api/slices", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ profiles, tower_capacity_mbps }),
    }),
  resetSlices: () => fetchJson<any>("/api/slices/reset", { method: "POST" }),
  getLatestBenchmarks: () => fetchJson<any>("/api/benchmarks/latest"),
  runBenchmarks: (payload: { seeds: number; num_gnbs: 3 | 10 | 20; include_ablations: boolean }) =>
    fetchJson<{ job_id: string; status: string }>("/api/benchmarks/run", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),
  getHistory: () => fetchJson<{ runs: any[]; benchmarks: any[] }>("/api/history"),
  getMetricCatalog: () => fetchJson<{ metrics: Record<string, any> }>("/api/metrics/catalog"),
  getReferenceEvidence: () => fetchJson<any>("/api/evidence/reference"),

  // Offline demo artifacts (served from public/demo/)
  loadOfflineJudgeDemo: async (): Promise<{
    comparison: CityComparison;
    benchmarks: any;
    models: any;
    assumptions: any;
  }> => {
    const [comparison, benchmarks, models, assumptions] = await Promise.all([
      fetchJson<CityComparison>("/demo/cyclone_day_replay.json"),
      fetchJson<any>("/demo/benchmark_summary.json"),
      fetchJson<any>("/demo/model_cards.json"),
      fetchJson<any>("/demo/assumptions.json"),
    ]);
    return { comparison, benchmarks, models, assumptions };
  },
};

export function telemetryWsUrl(): string {
  const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
  return `${proto}//${window.location.host}/ws/telemetry`;
}
