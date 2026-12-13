"""Single-process shared application state, precomputed Cyclone Day cache, and async job worker."""

from __future__ import annotations

import asyncio
import os
import threading
import uuid
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from slicex.city.ml.registry import ModelRegistry
from slicex.city.runner import compare_city
from slicex.city.scenarios import builtin_city_scenarios
from slicex.city.zones import default_city_stations, default_city_zones
from slicex.engine.ab_runner import DualLockstepABEngine
from slicex.models.config import SimulationConfig
from slicex.models.entities import BaseStation, Zone
from slicex.models.slice_types import SliceId, SliceProfile, default_slice_profiles
from slicex.persistence.database import SliceXDatabase
from slicex.persistence.provenance import build_provenance_block


class AppStateManager:
    """Owns the single active in-memory Cell Lab instance, City cache, SQLite DB, and bounded worker."""

    def __init__(self) -> None:
        self.db_path = os.environ.get("SLICEX_DB_PATH", "data/slicex.db")
        self.models_dir = os.environ.get("SLICEX_MODELS_DIR", "models")
        self.experiments_dir = Path(os.environ.get("SLICEX_EXPERIMENTS_DIR", "experiments"))
        self.reports_dir = Path(os.environ.get("SLICEX_REPORTS_DIR", "reports"))
        self.experiments_dir.mkdir(parents=True, exist_ok=True)
        self.reports_dir.mkdir(parents=True, exist_ok=True)

        self.db = SliceXDatabase(self.db_path)
        self.registry = ModelRegistry(self.models_dir)

        # Editable active city defaults & slice profiles
        self.city_zones: list[Zone] = default_city_zones()
        self.city_stations: list[BaseStation] = default_city_stations()
        self.slice_profiles: dict[SliceId, SliceProfile] = default_slice_profiles()

        # Seed built-in scenarios as immutable v1 snapshots if absent
        for sc in builtin_city_scenarios().values():
            self.db.save_scenario_version(sc)

        # Single active in-memory Cell-Level Lab lockstep instance
        self.lab_lock = threading.Lock()
        self.lab_engine = DualLockstepABEngine(scenario_id="X6", num_gnbs=10, seed=42)
        self.lab_engine.step()  # Initial tick snapshot ready immediately

        # Background worker & jobs registry
        self.executor = ThreadPoolExecutor(max_workers=2, thread_name_prefix="slicex-worker")
        self.jobs: dict[str, dict[str, Any]] = {}
        self.city_comparisons_cache: dict[str, dict[str, Any]] = {}
        self.ws_clients: set[Any] = set()
        self._loop_task: asyncio.Task[Any] | None = None

        # Precompute flagship Cyclone Day comparison once so Judge Mode opens instantly
        self._init_default_cyclone_comparison()

    def _init_default_cyclone_comparison(self) -> None:
        sc = builtin_city_scenarios()["cyclone_day"]
        cfg = SimulationConfig()
        cmp_res = compare_city(
            sc,
            zones=self.city_zones,
            stations=self.city_stations,
            profiles=self.slice_profiles,
            config=cfg,
            data_origin="precomputed_default_cyclone",
        )
        prov = build_provenance_block([sc.seed], cfg, sc.model_dump(), models_dir=self.models_dir, tick_duration_s=60.0)
        cmp_res["provenance"] = prov
        self.city_comparisons_cache[cmp_res["comparison_id"]] = cmp_res
        self.city_comparisons_cache["default_cyclone_day"] = cmp_res

        # Save SliceX AI run record into SQLite if not already stored
        sx = cmp_res["runs"]["slicex_ai"]
        if self.db.get_run(sx["run_id"]) is None:
            self.db.save_simulation_run(
                run_id=sx["run_id"],
                mode="city",
                scenario_id=sc.scenario_id,
                scenario_version=sc.version,
                trace_hash=cmp_res["trace_hash"],
                allocator="slicex_ai",
                seed=sc.seed,
                status="completed",
                provenance=prov,
                metrics=sx["metrics"],
                data_origin="precomputed_default_cyclone",
                decision_records=sx["decision_records"],
            )

    def create_job(self, job_type: str, fn, *args, **kwargs) -> dict[str, Any]:
        job_id = f"job-{job_type}-{uuid.uuid4().hex[:8]}"
        job_record = {
            "job_id": job_id,
            "job_type": job_type,
            "status": "running",
            "created_at": datetime.now(timezone.utc).isoformat(),
            "completed_at": None,
            "result": None,
            "error": None,
        }
        self.jobs[job_id] = job_record

        def _runner() -> None:
            try:
                res = fn(*args, **kwargs)
                job_record["result"] = res
                job_record["status"] = "completed"
            except Exception as exc:
                job_record["error"] = f"{type(exc).__name__}: execution failed"
                job_record["status"] = "failed"
            finally:
                job_record["completed_at"] = datetime.now(timezone.utc).isoformat()

        self.executor.submit(_runner)
        return job_record

    def cancel_job(self, job_id: str) -> dict[str, Any]:
        job = self.jobs.get(job_id)
        if not job:
            raise KeyError(job_id)
        if job["status"] == "running":
            job["status"] = "cancelled"
        return job

    def shutdown(self) -> None:
        if self._loop_task and not self._loop_task.done():
            self._loop_task.cancel()
        self.executor.shutdown(wait=False)
