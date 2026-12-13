import React, { useEffect, useState } from "react";
import { Play, Plus, RotateCcw, Save, Trash2 } from "lucide-react";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { api } from "../lib/api";
import { BaseStation, CityZone, Scenario, ScenarioEvent } from "../types/slicex";
import { NavRoute } from "../components/layout/AppShell";

interface ConfigurePageProps {
  onNavigate: (route: NavRoute, scenarioId?: string) => void;
}

export const ConfigurePage: React.FC<ConfigurePageProps> = ({ onNavigate }) => {
  const [zones, setZones] = useState<CityZone[]>([]);
  const [stations, setStations] = useState<BaseStation[]>([]);
  const [scenarios, setScenarios] = useState<Scenario[]>([]);
  const [selected, setSelected] = useState<Scenario | null>(null);
  const [preview, setPreview] = useState<any[] | null>(null);
  const [saveResult, setSaveResult] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const loadData = async () => {
    try {
      const [zRes, sRes] = await Promise.all([api.getCityZones(), api.getCityScenarios()]);
      setZones(zRes.zones || []);
      setStations(zRes.stations || []);
      const all = [...(sRes.builtin || []), ...(sRes.saved || []).map((x: any) => x.scenario || x)];
      setScenarios(all);
      if (all.length > 0 && !selected) {
        const clone = structuredClone(all[0]);
        clone.scenario_id = `${clone.scenario_id}_custom`;
        clone.name = `${clone.name} Custom`;
        setSelected(clone);
      }
    } catch (err: any) {
      setError(err?.message || "Failed to load city configuration (backend required)");
    }
  };

  useEffect(() => {
    loadData();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const runPreview = async () => {
    if (!selected) return;
    setError(null);
    try {
      const res = await api.previewCityScenario({ scenario: selected, zones, stations });
      setPreview(res.ticks || []);
    } catch (err: any) {
      setError(err?.message || "Scenario preview validation failed");
    }
  };

  const saveScenario = async () => {
    if (!selected) return;
    setSaving(true);
    setError(null);
    setSaveResult(null);
    try {
      const res = await api.saveCityScenario({ scenario: selected, zones, stations });
      setSaveResult(`Saved scenario '${res.scenario_id}' v${res.version} (hash ${res.content_hash.slice(0, 12)})`);
      await loadData();
    } catch (err: any) {
      setError(err?.message || "Failed to save scenario");
    } finally {
      setSaving(false);
    }
  };

  const addEvent = () => {
    if (!selected) return;
    const evt: ScenarioEvent = {
      event_id: `evt-${selected.events.length + 1}`,
      event_type: "ambulance_burst",
      target_zone_id: zones[0]?.zone_id || "sum_hospital",
      target_tower_id: null,
      start_tick: 15,
      ramp_ticks: 3,
      end_tick: 45,
      parameter_deltas: { ambulances: 8 },
      description: "Custom scheduled surge event.",
    };
    setSelected({ ...selected, events: [...selected.events, evt] });
  };

  if (!selected) {
    return (
      <div className="surface-card p-6 text-sm" style={{ color: error ? "var(--fail)" : "var(--text-secondary)" }}>
        {error || "Loading scenario & zone builder..."}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Scenario &amp; City Zone Builder</h1>
          <p className="text-xs mt-1" style={{ color: "var(--text-secondary)" }}>
            Edit synthetic Bhubaneswar zone baselines, schedule capacity/demand events, preview 3-slice traffic trajectories, and persist versioned scenarios to SQLite.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => api.resetCityZones().then((r) => { setZones(r.zones); setStations(r.stations); })}
            className="btn-secondary px-3 py-2 text-xs inline-flex items-center gap-1.5"
          >
            <RotateCcw size={14} strokeWidth={1.5} />
            Reset Defaults
          </button>
          <button type="button" onClick={runPreview} className="btn-secondary px-3 py-2 text-xs inline-flex items-center gap-1.5">
            <Play size={14} strokeWidth={1.5} />
            Preview Curve
          </button>
          <button type="button" disabled={saving} onClick={saveScenario} className="btn-accent px-3.5 py-2 text-xs inline-flex items-center gap-1.5">
            <Save size={14} strokeWidth={1.5} />
            Save Version
          </button>
        </div>
      </div>

      {error && (
        <div className="surface-card p-3 text-xs" style={{ borderColor: "var(--fail)", color: "var(--fail)" }}>
          {error}
        </div>
      )}
      {saveResult && (
        <div className="surface-card p-3 flex items-center justify-between text-xs" style={{ borderColor: "var(--ok)", color: "var(--ok)" }}>
          <span>{saveResult}</span>
          <button type="button" onClick={() => onNavigate("judge", selected.scenario_id)} className="btn-primary px-3 py-1 text-xs">
            Open in Judge Mode
          </button>
        </div>
      )}

      {/* Scenario Metadata & Template Picker */}
      <div className="surface-card p-4 grid grid-cols-1 md:grid-cols-5 gap-3 text-xs">
        <div>
          <label className="block mb-1" style={{ color: "var(--text-muted)" }}>
            Clone From Template
          </label>
          <select
            onChange={(e) => {
              const found = scenarios.find((s) => s.scenario_id === e.target.value);
              if (found) {
                const clone = structuredClone(found);
                clone.scenario_id = `${clone.scenario_id}_custom`;
                clone.name = `${clone.name} Custom`;
                setSelected(clone);
              }
            }}
            className="w-full px-2.5 py-1.5 rounded-lg surface-raised border"
            style={{ borderColor: "var(--border-strong)", color: "var(--text-primary)" }}
          >
            {scenarios.map((s) => (
              <option key={s.scenario_id} value={s.scenario_id}>
                {s.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block mb-1" style={{ color: "var(--text-muted)" }}>
            Scenario ID
          </label>
          <input
            value={selected.scenario_id}
            onChange={(e) => setSelected({ ...selected, scenario_id: e.target.value })}
            className="w-full px-2.5 py-1.5 rounded-lg surface-raised border font-mono-num"
            style={{ borderColor: "var(--border-strong)", color: "var(--text-primary)" }}
          />
        </div>

        <div>
          <label className="block mb-1" style={{ color: "var(--text-muted)" }}>
            Display Name
          </label>
          <input
            value={selected.name}
            onChange={(e) => setSelected({ ...selected, name: e.target.value })}
            className="w-full px-2.5 py-1.5 rounded-lg surface-raised border"
            style={{ borderColor: "var(--border-strong)", color: "var(--text-primary)" }}
          />
        </div>

        <div>
          <label className="block mb-1" style={{ color: "var(--text-muted)" }}>
            Duration (ticks)
          </label>
          <input
            type="number"
            min={20}
            max={144}
            value={selected.duration_ticks}
            onChange={(e) => setSelected({ ...selected, duration_ticks: Number(e.target.value) || 60 })}
            className="w-full px-2.5 py-1.5 rounded-lg surface-raised border font-mono-num"
            style={{ borderColor: "var(--border-strong)", color: "var(--text-primary)" }}
          />
        </div>

        <div>
          <label className="block mb-1" style={{ color: "var(--text-muted)" }}>
            Seed
          </label>
          <input
            type="number"
            value={selected.seed}
            onChange={(e) => setSelected({ ...selected, seed: Number(e.target.value) || 42 })}
            className="w-full px-2.5 py-1.5 rounded-lg surface-raised border font-mono-num"
            style={{ borderColor: "var(--border-strong)", color: "var(--text-primary)" }}
          />
        </div>
      </div>

      {/* Preview Curve Chart */}
      {preview && (
        <div className="surface-card p-4 space-y-2">
          <h2 className="text-sm font-medium">3-Slice Aggregate City Demand Preview</h2>
          <div className="h-[220px]">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={preview} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                <CartesianGrid stroke="rgba(161,161,166,0.12)" strokeDasharray="3 3" />
                <XAxis dataKey="tick" tick={{ fill: "#85858b", fontSize: 11 }} />
                <YAxis tick={{ fill: "#85858b", fontSize: 11 }} unit="M" />
                <Tooltip contentStyle={{ backgroundColor: "var(--bg-card)", border: "1px solid var(--border-strong)", borderRadius: "8px", fontSize: "12px" }} />
                <Line type="monotone" dataKey="urllc_mbps" stroke="#e5484d" dot={false} strokeWidth={2} name="URLLC" />
                <Line type="monotone" dataKey="embb_mbps" stroke="#3b82f6" dot={false} strokeWidth={2} name="eMBB" />
                <Line type="monotone" dataKey="mmtc_mbps" stroke="#22c55e" dot={false} strokeWidth={2} name="mMTC" />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* Zones Editor */}
      <div className="surface-card p-4 space-y-3">
        <h2 className="text-sm font-medium">City Zones (Synthetic Defaults)</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="hairline-b text-left" style={{ color: "var(--text-muted)" }}>
                <th className="py-1.5">Zone</th>
                <th className="py-1.5">Type</th>
                <th className="py-1.5 text-right">Population</th>
                <th className="py-1.5 text-right">4K Streams</th>
                <th className="py-1.5 text-right">IoT Devices</th>
                <th className="py-1.5 text-right">Ambulances</th>
              </tr>
            </thead>
            <tbody className="font-mono-num">
              {zones.map((z, idx) => (
                <tr key={z.zone_id} className="hairline-b">
                  <td className="py-2 font-sans font-medium">{z.name}</td>
                  <td className="py-2 font-sans" style={{ color: "var(--text-muted)" }}>
                    {z.zone_type}
                  </td>
                  <td className="py-1.5 text-right">
                    <input
                      type="number"
                      value={z.population}
                      onChange={(e) => {
                        const copy = [...zones];
                        copy[idx] = { ...z, population: Number(e.target.value) || 0 };
                        setZones(copy);
                      }}
                      className="w-24 px-2 py-1 text-right rounded surface-raised border"
                      style={{ borderColor: "var(--border-hairline)", color: "var(--text-primary)" }}
                    />
                  </td>
                  <td className="py-1.5 text-right">
                    <input
                      type="number"
                      value={z.streams_4k}
                      onChange={(e) => {
                        const copy = [...zones];
                        copy[idx] = { ...z, streams_4k: Number(e.target.value) || 0 };
                        setZones(copy);
                      }}
                      className="w-20 px-2 py-1 text-right rounded surface-raised border"
                      style={{ borderColor: "var(--border-hairline)", color: "var(--text-primary)" }}
                    />
                  </td>
                  <td className="py-1.5 text-right">
                    <input
                      type="number"
                      value={z.iot_devices}
                      onChange={(e) => {
                        const copy = [...zones];
                        copy[idx] = { ...z, iot_devices: Number(e.target.value) || 0 };
                        setZones(copy);
                      }}
                      className="w-24 px-2 py-1 text-right rounded surface-raised border"
                      style={{ borderColor: "var(--border-hairline)", color: "var(--text-primary)" }}
                    />
                  </td>
                  <td className="py-1.5 text-right">
                    <input
                      type="number"
                      value={z.ambulances}
                      onChange={(e) => {
                        const copy = [...zones];
                        copy[idx] = { ...z, ambulances: Number(e.target.value) || 0 };
                        setZones(copy);
                      }}
                      className="w-16 px-2 py-1 text-right rounded surface-raised border"
                      style={{ borderColor: "var(--border-hairline)", color: "var(--text-primary)" }}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Event Schedule Editor */}
      <div className="surface-card p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-medium">Scheduled City Events</h2>
          <button type="button" onClick={addEvent} className="btn-secondary px-2.5 py-1 text-xs inline-flex items-center gap-1">
            <Plus size={14} strokeWidth={1.5} />
            Add Event
          </button>
        </div>

        <div className="space-y-2 text-xs">
          {selected.events.map((evt, idx) => (
            <div key={evt.event_id + idx} className="surface-raised p-3 grid grid-cols-1 md:grid-cols-6 gap-2 items-center">
              <select
                value={evt.event_type}
                onChange={(e) => {
                  const evts = [...selected.events];
                  evts[idx] = { ...evt, event_type: e.target.value as any };
                  setSelected({ ...selected, events: evts });
                }}
                className="px-2 py-1 rounded surface-card border"
                style={{ borderColor: "var(--border-hairline)", color: "var(--text-primary)" }}
              >
                <option value="ambulance_burst">ambulance_burst</option>
                <option value="streaming_burst">streaming_burst</option>
                <option value="iot_burst">iot_burst</option>
                <option value="population_surge">population_surge</option>
                <option value="tower_damage">tower_damage</option>
                <option value="tower_failure">tower_failure</option>
              </select>

              <select
                value={evt.target_zone_id || ""}
                onChange={(e) => {
                  const evts = [...selected.events];
                  evts[idx] = { ...evt, target_zone_id: e.target.value || null };
                  setSelected({ ...selected, events: evts });
                }}
                className="px-2 py-1 rounded surface-card border"
                style={{ borderColor: "var(--border-hairline)", color: "var(--text-primary)" }}
              >
                <option value="">All / Tower Target</option>
                {zones.map((z) => (
                  <option key={z.zone_id} value={z.zone_id}>
                    {z.zone_id}
                  </option>
                ))}
              </select>

              <input
                type="number"
                value={evt.start_tick}
                onChange={(e) => {
                  const evts = [...selected.events];
                  evts[idx] = { ...evt, start_tick: Number(e.target.value) || 0 };
                  setSelected({ ...selected, events: evts });
                }}
                className="px-2 py-1 rounded surface-card border font-mono-num"
                style={{ borderColor: "var(--border-hairline)", color: "var(--text-primary)" }}
                title="Start tick"
              />

              <input
                type="number"
                value={evt.end_tick ?? ""}
                placeholder="End tick"
                onChange={(e) => {
                  const evts = [...selected.events];
                  evts[idx] = { ...evt, end_tick: e.target.value === "" ? null : Number(e.target.value) };
                  setSelected({ ...selected, events: evts });
                }}
                className="px-2 py-1 rounded surface-card border font-mono-num"
                style={{ borderColor: "var(--border-hairline)", color: "var(--text-primary)" }}
                title="End tick"
              />

              <span className="font-mono-num text-[11px] truncate" style={{ color: "var(--text-secondary)" }}>
                {JSON.stringify(evt.parameter_deltas)}
              </span>

              <button
                type="button"
                onClick={() => {
                  const evts = selected.events.filter((_, i) => i !== idx);
                  setSelected({ ...selected, events: evts });
                }}
                className="p-1.5 btn-secondary justify-self-end"
                aria-label="Delete event"
              >
                <Trash2 size={14} strokeWidth={1.5} />
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
