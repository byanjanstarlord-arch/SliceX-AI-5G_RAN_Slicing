"""City Digital Twin, Scenario Editor, Benchmark, Stress, and Report REST endpoints."""

from __future__ import annotations

import json
from typing import Any

from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import FileResponse, Response

from slicex.api.schemas import (
    CityCompareRequest,
    CityPreviewRequest,
    SaveScenarioRequest,
)
from slicex.city.benchmark import run_city_benchmark
from slicex.city.runner import compare_city
from slicex.city.scenarios import builtin_city_scenarios, validate_scenario
from slicex.city.stress import run_city_stress_sweep
from slicex.city.twin import build_city_trace
from slicex.city.zones import MAP_HEIGHT_M, MAP_WIDTH_M, default_city_stations, default_city_zones
from slicex.evaluation.reference_evidence import get_source_reference_tables
from slicex.models.config import SimulationConfig
from slicex.models.entities import Scenario, ScenarioEvent
from slicex.persistence.provenance import build_provenance_block
from slicex.persistence.reports import generate_city_comparison_csv, generate_city_comparison_pdf

router = APIRouter(prefix="/api/city", tags=["City Digital Twin"])


def _get_state(request: Request):
    return request.app.state.manager


@router.get("/zones")
def get_city_zones(request: Request) -> dict[str, Any]:
    mgr = _get_state(request)
    return {
        "map_width_m": MAP_WIDTH_M,
        "map_height_m": MAP_HEIGHT_M,
        "map_label": "SCHEMATIC CITY MODEL — NOT TO SCALE",
        "data_origin": "synthetic_illustrative_defaults",
        "zones": [z.model_dump() for z in mgr.city_zones],
        "stations": [s.model_dump() for s in mgr.city_stations],
    }


@router.post("/zones/reset")
def reset_city_zones(request: Request) -> dict[str, Any]:
    mgr = _get_state(request)
    mgr.city_zones = default_city_zones()
    mgr.city_stations = default_city_stations()
    return get_city_zones(request)


@router.get("/scenarios")
def get_city_scenarios(request: Request) -> dict[str, Any]:
    mgr = _get_state(request)
    saved = mgr.db.list_scenarios(mode="city")
    return {
        "builtin": [s.model_dump() for s in builtin_city_scenarios().values()],
        "saved": saved,
    }


@router.post("/scenarios")
def save_city_scenario(payload: SaveScenarioRequest, request: Request) -> dict[str, Any]:
    mgr = _get_state(request)
    zones = payload.zones or mgr.city_zones
    stations = payload.stations or mgr.city_stations
    errs = validate_scenario(payload.scenario, zones, stations)
    if errs:
        raise HTTPException(status_code=422, detail={"message": "Scenario validation failed", "errors": errs})
    ver = mgr.db.save_scenario_version(
        payload.scenario,
        extra_config={
            "zones": [z.model_dump() for z in zones],
            "stations": [s.model_dump() for s in stations],
        },
    )
    if payload.zones:
        mgr.city_zones = payload.zones
    if payload.stations:
        mgr.city_stations = payload.stations
    return {
        "scenario_id": ver.scenario_id,
        "version": ver.version,
        "content_hash": ver.content_hash,
    }


@router.post("/preview")
def preview_city_scenario(payload: CityPreviewRequest, request: Request) -> dict[str, Any]:
    mgr = _get_state(request)
    zones = payload.zones or mgr.city_zones
    stations = payload.stations or mgr.city_stations
    errs = validate_scenario(payload.scenario, zones, stations)
    if errs:
        raise HTTPException(status_code=422, detail={"message": "Scenario validation failed", "errors": errs})
    trace, trace_hash = build_city_trace(payload.scenario, zones, stations)
    timeline_preview = []
    for t in trace:
        tot_u = sum(d["URLLC"] for d in t.tower_demands.values())
        tot_e = sum(d["eMBB"] for d in t.tower_demands.values())
        tot_m = sum(d["mMTC"] for d in t.tower_demands.values())
        timeline_preview.append(
            {
                "tick": t.tick,
                "urllc_mbps": round(tot_u, 2),
                "embb_mbps": round(tot_e, 2),
                "mmtc_mbps": round(tot_m, 2),
                "emergency_declared": t.emergency_declared,
                "min_capacity_factor": min(t.tower_capacity_factors.values()),
            }
        )
    return {"trace_hash": trace_hash, "ticks": timeline_preview}


def _execute_compare_sync(mgr, req: CityCompareRequest) -> dict[str, Any]:
    # Fast path for unmodified default Cyclone Day
    is_default_cyclone = (
        req.scenario_id == "cyclone_day"
        and req.seed == 42
        and req.duration_ticks is None
        and req.ambulances_override is None
        and req.sum_hospital_damage_pct is None
        and req.jagamohan_damage_pct is None
        and req.embb_scale == 1.0
        and req.iot_scale == 1.0
        and req.custom_scenario is None
        and req.custom_zones is None
        and req.custom_stations is None
        and req.ablations == SimulationConfig().ablations
        and req.allocators == ["static", "dynamic", "slicex_ai"]
    )
    if is_default_cyclone and "default_cyclone_day" in mgr.city_comparisons_cache:
        return mgr.city_comparisons_cache["default_cyclone_day"]

    if req.custom_scenario is not None:
        sc = req.custom_scenario.model_copy(deep=True)
    else:
        builtins = builtin_city_scenarios()
        if req.scenario_id in builtins:
            sc = builtins[req.scenario_id].model_copy(deep=True)
        else:
            stored = mgr.db.get_scenario_version(req.scenario_id)
            if not stored or "scenario" not in stored:
                raise HTTPException(status_code=404, detail=f"Scenario '{req.scenario_id}' not found")
            sc = Scenario(**stored["scenario"])

    sc.seed = req.seed
    if req.duration_ticks is not None:
        sc.duration_ticks = req.duration_ticks

    zones = [z.model_copy(deep=True) for z in (req.custom_zones or mgr.city_zones)]
    stations = [s.model_copy(deep=True) for s in (req.custom_stations or mgr.city_stations)]

    # Apply What-If overrides strictly through real scenario mutations
    if req.embb_scale != 1.0:
        for z in zones:
            z.streams_4k = int(round(z.streams_4k * req.embb_scale))
        for evt in sc.events:
            if "streams_4k" in evt.parameter_deltas:
                evt.parameter_deltas["streams_4k"] *= req.embb_scale

    if req.iot_scale != 1.0:
        for z in zones:
            z.iot_devices = int(round(z.iot_devices * req.iot_scale))
        for evt in sc.events:
            if "iot_devices" in evt.parameter_deltas:
                evt.parameter_deltas["iot_devices"] *= req.iot_scale

    if req.ambulances_override is not None:
        # Adjust SUM Hospital + NH16 ambulance peak cleanly
        base_sum = next((z.ambulances for z in zones if z.zone_id == "sum_hospital"), 1)
        delta_total = max(0, req.ambulances_override - base_sum)
        updated_sum_evt = False
        for evt in sc.events:
            if evt.event_id == "evt-sum-ambulances":
                evt.parameter_deltas["ambulances"] = float(round(delta_total * 0.7))
                updated_sum_evt = True
            elif evt.event_id == "evt-nh16-ambulances":
                evt.parameter_deltas["ambulances"] = float(round(delta_total * 0.3))
        if not updated_sum_evt and delta_total > 0:
            sc.events.append(
                ScenarioEvent(
                    event_id="whatif-ambulances",
                    event_type="ambulance_burst",
                    target_zone_id="sum_hospital",
                    start_tick=min(sc.duration_ticks - 5, 16),
                    ramp_ticks=3,
                    end_tick=sc.duration_ticks - 2,
                    parameter_deltas={"ambulances": float(delta_total)},
                    description=f"What-If ambulance surge (+{delta_total} ambulances).",
                )
            )

    if req.jagamohan_damage_pct is not None:
        cf = max(0.0, min(1.0, 1.0 - req.jagamohan_damage_pct / 100.0))
        for evt in sc.events:
            if evt.target_tower_id == "gnb-jagamohan-nagar":
                evt.parameter_deltas["capacity_factor"] = cf
                evt.event_type = "tower_failure" if cf <= 0.0 else "tower_damage"

    if req.sum_hospital_damage_pct is not None and req.sum_hospital_damage_pct > 0:
        cf = max(0.0, min(1.0, 1.0 - req.sum_hospital_damage_pct / 100.0))
        sc.events.append(
            ScenarioEvent(
                event_id="whatif-sum-damage",
                event_type="tower_failure" if cf <= 0.0 else "tower_damage",
                target_tower_id="gnb-sum-hospital",
                target_zone_id="sum_hospital",
                start_tick=min(sc.duration_ticks - 5, 22),
                ramp_ticks=2,
                end_tick=sc.duration_ticks - 2,
                parameter_deltas={"capacity_factor": cf},
                description=f"What-If SUM Hospital {req.sum_hospital_damage_pct:.0f}% capacity damage.",
            )
        )

    errs = validate_scenario(sc, zones, stations)
    if errs:
        raise HTTPException(status_code=422, detail={"message": "Scenario validation failed", "errors": errs})

    cfg = SimulationConfig(ablations=req.ablations)
    cmp_res = compare_city(
        sc,
        zones=zones,
        stations=stations,
        profiles=mgr.slice_profiles,
        config=cfg,
        allocators=req.allocators,
        data_origin="simulated_single_run",
    )
    prov = build_provenance_block([sc.seed], cfg, sc.model_dump(), models_dir=mgr.models_dir, tick_duration_s=60.0)
    cmp_res["provenance"] = prov

    mgr.city_comparisons_cache[cmp_res["comparison_id"]] = cmp_res
    for alg, run_obj in cmp_res["runs"].items():
        mgr.db.save_simulation_run(
            run_id=run_obj["run_id"],
            mode="city",
            scenario_id=sc.scenario_id,
            scenario_version=sc.version,
            trace_hash=cmp_res["trace_hash"],
            allocator=alg,
            seed=sc.seed,
            status="completed",
            provenance=prov,
            metrics=run_obj["metrics"],
            data_origin="simulated_single_run",
            decision_records=run_obj["decision_records"] if alg == "slicex_ai" else None,
        )
    return cmp_res


@router.post("/compare")
def post_city_compare(payload: CityCompareRequest, request: Request) -> dict[str, Any]:
    mgr = _get_state(request)
    return _execute_compare_sync(mgr, payload)


@router.post("/jobs")
def start_city_compare_job(payload: CityCompareRequest, request: Request) -> dict[str, Any]:
    mgr = _get_state(request)
    job = mgr.create_job("city_compare", _execute_compare_sync, mgr, payload)
    return {"job_id": job["job_id"], "status": job["status"]}


@router.get("/jobs/{job_id}")
def get_city_job(job_id: str, request: Request) -> dict[str, Any]:
    mgr = _get_state(request)
    job = mgr.jobs.get(job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")
    return job


@router.post("/jobs/{job_id}/cancel")
def cancel_city_job(job_id: str, request: Request) -> dict[str, Any]:
    mgr = _get_state(request)
    try:
        return mgr.cancel_job(job_id)
    except KeyError:
        raise HTTPException(status_code=404, detail="Job not found")


@router.get("/models")
def get_city_models(request: Request) -> dict[str, Any]:
    mgr = _get_state(request)
    return mgr.registry.load_metrics_manifest()


@router.get("/benchmark")
def get_city_benchmark(request: Request) -> dict[str, Any]:
    mgr = _get_state(request)
    f = mgr.experiments_dir / "city_benchmark.json"
    if f.exists():
        return json.loads(f.read_text(encoding="utf-8"))
    return {
        "status": "not_yet_executed",
        "data_origin": "awaiting_live_run",
    }


@router.post("/benchmark")
def run_city_benchmark_job(request: Request, seeds: int = 5) -> dict[str, Any]:
    if seeds < 1 or seeds > 20:
        raise HTTPException(status_code=422, detail="seeds must be in [1, 20]")
    mgr = _get_state(request)
    job = mgr.create_job("city_benchmark", run_city_benchmark, seeds, mgr.experiments_dir, True)
    return {"job_id": job["job_id"], "status": job["status"]}


@router.get("/stress")
def get_city_stress(request: Request) -> dict[str, Any]:
    mgr = _get_state(request)
    f = mgr.experiments_dir / "city_stress.json"
    if f.exists():
        return json.loads(f.read_text(encoding="utf-8"))
    return {
        "status": "not_yet_executed",
        "data_origin": "awaiting_live_run",
    }


@router.post("/stress")
def run_city_stress_job(request: Request, seeds: int = 3) -> dict[str, Any]:
    if seeds < 1 or seeds > 10:
        raise HTTPException(status_code=422, detail="seeds must be in [1, 10]")
    mgr = _get_state(request)
    job = mgr.create_job("city_stress", run_city_stress_sweep, seeds, mgr.experiments_dir, True)
    return {"job_id": job["job_id"], "status": job["status"]}


@router.get("/runs")
def list_city_runs(request: Request) -> dict[str, Any]:
    mgr = _get_state(request)
    return {"runs": mgr.db.list_runs(mode="city")}


def _resolve_comparison(mgr, comp_or_run_id: str) -> dict[str, Any] | None:
    if comp_or_run_id in mgr.city_comparisons_cache:
        return mgr.city_comparisons_cache[comp_or_run_id]
    for cmp_obj in mgr.city_comparisons_cache.values():
        for run_obj in cmp_obj.get("runs", {}).values():
            if run_obj.get("run_id") == comp_or_run_id:
                return cmp_obj
    return None


@router.get("/report/{report_id}.csv")
def get_city_report_csv(report_id: str, request: Request) -> Response:
    mgr = _get_state(request)
    cmp_obj = _resolve_comparison(mgr, report_id)
    if not cmp_obj:
        raise HTTPException(status_code=404, detail="City comparison/run not found in active session")
    csv_text = generate_city_comparison_csv(cmp_obj)
    return Response(
        content=csv_text,
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="slicex_{report_id}.csv"'},
    )


@router.get("/report/{report_id}")
def get_city_report_pdf(report_id: str, request: Request) -> FileResponse:
    mgr = _get_state(request)
    cmp_obj = _resolve_comparison(mgr, report_id)
    if not cmp_obj:
        raise HTTPException(status_code=404, detail="City comparison/run not found in active session")
    prov = cmp_obj.get("provenance") or build_provenance_block(
        [cmp_obj["scenario"]["seed"]], SimulationConfig(), cmp_obj["scenario"], models_dir=mgr.models_dir
    )
    out_file = mgr.reports_dir / f"slicex_{report_id}.pdf"
    pdf_path, sha = generate_city_comparison_pdf(cmp_obj, prov, out_file)
    mgr.db.save_report_artifact(f"rep-{report_id}", report_id, "pdf", str(pdf_path.as_posix()), sha, prov)
    return FileResponse(
        path=pdf_path,
        media_type="application/pdf",
        filename=f"slicex_{report_id}.pdf",
    )
