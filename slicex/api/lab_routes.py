"""Cell-Level Lab control, fault, slice profile, benchmark, history, and status endpoints."""

from __future__ import annotations

import json
from typing import Any

from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import Response

from benchmarks.run_benchmark import run_x1_x10_benchmark
from benchmarks.scenarios_x1_x10 import builtin_x1_x10_scenarios
from slicex.api.schemas import (
    AllocatorSelectRequest,
    AmbulanceControlRequest,
    BenchmarkRunRequest,
    CellScenarioSelectRequest,
    FaultToggleRequest,
    SliceProfilesUpdateRequest,
    SpeedControlRequest,
)
from slicex.api.ws import broadcast_snapshot
from slicex.engine.metrics import METRIC_CATALOG
from slicex.evaluation.reference_evidence import get_source_reference_tables
from slicex.models.slice_types import default_slice_profiles, validate_slice_profiles
from slicex.version import ENGINE_VERSION, SCHEMA_VERSION

router = APIRouter(prefix="/api", tags=["Cell-Level Lab & System"])


def _mgr(request: Request):
    return request.app.state.manager


@router.get("/status")
def get_system_status(request: Request) -> dict[str, Any]:
    mgr = _mgr(request)
    manifest = mgr.registry.load_metrics_manifest()
    with mgr.lab_lock:
        lab_info = {
            "session_id": mgr.lab_engine.session_id,
            "scenario_id": mgr.lab_engine.scenario_id,
            "num_gnbs": mgr.lab_engine.num_gnbs,
            "tick": mgr.lab_engine.tick,
            "running": mgr.lab_engine.running,
            "selected_allocator": mgr.lab_engine.selected_allocator,
            "playback_interval_s": mgr.lab_engine.playback_interval_s,
            "ws_clients": len(mgr.ws_clients),
        }
    return {
        "status": "healthy",
        "engine_version": ENGINE_VERSION,
        "schema_version": SCHEMA_VERSION,
        "mode": "single_in_memory_lab_instance",
        "lab": lab_info,
        "models": {
            k: {
                "version": v.get("version"),
                "promotion_status": v.get("promotion_status"),
                "checksum_sha256": v.get("checksum_sha256", "")[:16],
            }
            for k, v in manifest.get("models", {}).items()
        },
        "database_path_configured": True,
        "active_jobs": [
            {"job_id": j["job_id"], "job_type": j["job_type"], "status": j["status"]}
            for j in mgr.jobs.values()
        ],
    }


@router.get("/lab/snapshot")
def get_lab_snapshot(request: Request) -> dict[str, Any]:
    mgr = _mgr(request)
    with mgr.lab_lock:
        if mgr.lab_engine.latest_snapshot is None:
            return mgr.lab_engine.step()
        return mgr.lab_engine.latest_snapshot


@router.get("/lab/scenarios")
def list_cell_scenarios() -> dict[str, Any]:
    return {
        "scenarios": [s.model_dump() for s in builtin_x1_x10_scenarios(10).values()]
    }


@router.post("/control/start")
async def control_start(request: Request) -> dict[str, Any]:
    mgr = _mgr(request)
    with mgr.lab_lock:
        mgr.lab_engine.running = True
        snap = mgr.lab_engine.latest_snapshot or mgr.lab_engine.step()
    await broadcast_snapshot(mgr, snap)
    return {"running": True, "tick": snap["tick"]}


@router.post("/control/pause")
async def control_pause(request: Request) -> dict[str, Any]:
    mgr = _mgr(request)
    with mgr.lab_lock:
        mgr.lab_engine.running = False
        snap = mgr.lab_engine.latest_snapshot
    if snap:
        snap["running"] = False
        await broadcast_snapshot(mgr, snap)
    return {"running": False, "tick": mgr.lab_engine.tick}


@router.post("/control/step")
async def control_step(request: Request) -> dict[str, Any]:
    mgr = _mgr(request)
    with mgr.lab_lock:
        mgr.lab_engine.running = False
        snap = mgr.lab_engine.step()
    await broadcast_snapshot(mgr, snap)
    return snap


@router.post("/control/reset")
async def control_reset(request: Request) -> dict[str, Any]:
    mgr = _mgr(request)
    with mgr.lab_lock:
        snap = mgr.lab_engine.reset()
    await broadcast_snapshot(mgr, snap)
    return snap


@router.post("/control/speed")
async def control_speed(payload: SpeedControlRequest, request: Request) -> dict[str, Any]:
    mgr = _mgr(request)
    with mgr.lab_lock:
        mgr.lab_engine.playback_interval_s = payload.interval_s
    return {"playback_interval_s": payload.interval_s}


@router.post("/control/ambulance")
async def control_ambulance(payload: AmbulanceControlRequest, request: Request) -> dict[str, Any]:
    mgr = _mgr(request)
    with mgr.lab_lock:
        if payload.progress is not None:
            mgr.lab_engine.set_ambulance_progress(payload.progress, payload.auto_drive)
        elif payload.auto_drive is not None:
            mgr.lab_engine.input_gen.ambulance_auto_drive = payload.auto_drive
        if payload.pre_reservation_enabled is not None:
            mgr.lab_engine.set_pre_reservation(payload.pre_reservation_enabled)
        snap = mgr.lab_engine.step()
    await broadcast_snapshot(mgr, snap)
    return snap


@router.post("/faults")
async def toggle_fault(payload: FaultToggleRequest, request: Request) -> dict[str, Any]:
    mgr = _mgr(request)
    with mgr.lab_lock:
        try:
            res = mgr.lab_engine.set_fault(payload.fault, payload.enabled)
        except KeyError as exc:
            raise HTTPException(status_code=422, detail=f"Unsupported fault: {exc}")
        snap = mgr.lab_engine.step()
    await broadcast_snapshot(mgr, snap)
    return {"fault_result": res, "snapshot": snap}


@router.post("/base-station/{station_id}/toggle")
async def toggle_station(station_id: str, request: Request) -> dict[str, Any]:
    mgr = _mgr(request)
    with mgr.lab_lock:
        try:
            res = mgr.lab_engine.toggle_tower(station_id)
        except KeyError:
            raise HTTPException(status_code=404, detail=f"Base station '{station_id}' not found")
        snap = mgr.lab_engine.step()
    await broadcast_snapshot(mgr, snap)
    return {"toggle_result": res, "snapshot": snap}


@router.post("/scenario")
async def select_cell_scenario(payload: CellScenarioSelectRequest, request: Request) -> dict[str, Any]:
    mgr = _mgr(request)
    builtins = builtin_x1_x10_scenarios(payload.num_gnbs)
    if payload.scenario_id not in builtins:
        raise HTTPException(status_code=404, detail=f"Cell scenario '{payload.scenario_id}' not found")
    with mgr.lab_lock:
        snap = mgr.lab_engine.reset(
            scenario_id=payload.scenario_id,
            num_gnbs=payload.num_gnbs,
            seed=payload.seed,
            pre_reservation_enabled=payload.pre_reservation_enabled,
        )
    await broadcast_snapshot(mgr, snap)
    return snap


@router.post("/allocator")
async def select_lab_allocator(payload: AllocatorSelectRequest, request: Request) -> dict[str, Any]:
    mgr = _mgr(request)
    with mgr.lab_lock:
        mgr.lab_engine.selected_allocator = payload.allocator
        snap = mgr.lab_engine.latest_snapshot or mgr.lab_engine.step()
        snap["selected_allocator"] = payload.allocator
    await broadcast_snapshot(mgr, snap)
    return {"selected_allocator": payload.allocator}


@router.get("/slices")
def get_slice_profiles(request: Request) -> dict[str, Any]:
    mgr = _mgr(request)
    ok, errors = validate_slice_profiles(mgr.slice_profiles, 100.0)
    return {
        "profiles": {k: v.model_dump() for k, v in mgr.slice_profiles.items()},
        "valid": ok,
        "validation_errors": errors,
        "note": "Project-selected simulation parameters; priority, SST, 5QI and ARP are distinct fields.",
    }


@router.post("/slices")
def update_slice_profiles(payload: SliceProfilesUpdateRequest, request: Request) -> dict[str, Any]:
    ok, errors = validate_slice_profiles(payload.profiles, payload.tower_capacity_mbps)
    if not ok:
        raise HTTPException(
            status_code=422,
            detail={"message": "Infeasible slice configuration", "errors": errors},
        )
    mgr = _mgr(request)
    mgr.slice_profiles = payload.profiles
    with mgr.lab_lock:
        mgr.lab_engine.profiles = payload.profiles
    return {"valid": True, "profiles": {k: v.model_dump() for k, v in mgr.slice_profiles.items()}}


@router.post("/slices/reset")
def reset_slice_profiles(request: Request) -> dict[str, Any]:
    mgr = _mgr(request)
    mgr.slice_profiles = default_slice_profiles()
    return get_slice_profiles(request)


@router.get("/benchmarks/latest")
def get_latest_cell_benchmark(request: Request) -> dict[str, Any]:
    mgr = _mgr(request)
    f = mgr.experiments_dir / "verified_benchmark_results.json"
    if f.exists():
        return json.loads(f.read_text(encoding="utf-8"))
    return {
        "status": "not_yet_executed",
        "data_origin": "awaiting_live_run",
    }


@router.post("/benchmarks/run")
def run_cell_benchmark_job(payload: BenchmarkRunRequest, request: Request) -> dict[str, Any]:
    mgr = _mgr(request)
    job = mgr.create_job(
        "cell_benchmark",
        run_x1_x10_benchmark,
        payload.seeds,
        payload.num_gnbs,
        mgr.experiments_dir,
        payload.include_ablations,
        True,
    )
    return {"job_id": job["job_id"], "status": job["status"]}


@router.get("/export/benchmark")
def export_benchmark_csv(request: Request) -> Response:
    mgr = _mgr(request)
    csv_file = mgr.experiments_dir / "verified_benchmark_results.csv"
    if not csv_file.exists():
        raise HTTPException(status_code=404, detail="No cell benchmark CSV exported yet; run benchmark first.")
    return Response(
        content=csv_file.read_text(encoding="utf-8"),
        media_type="text/csv",
        headers={"Content-Disposition": 'attachment; filename="verified_benchmark_results.csv"'},
    )


@router.get("/history")
def get_history(request: Request) -> dict[str, Any]:
    mgr = _mgr(request)
    return {
        "runs": mgr.db.list_runs(limit=50),
        "benchmarks": mgr.db.list_benchmarks(limit=20),
    }


@router.get("/metrics/catalog")
def get_metric_catalog() -> dict[str, Any]:
    return {"metrics": {k: v.model_dump() for k, v in METRIC_CATALOG.items()}}


@router.get("/evidence/reference")
def get_reference_evidence() -> dict[str, Any]:
    return get_source_reference_tables()
