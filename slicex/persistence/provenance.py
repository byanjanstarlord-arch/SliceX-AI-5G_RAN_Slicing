"""Reproducibility provenance block generator (PRD Section 24.2)."""

from __future__ import annotations

import hashlib
import json
import platform
import subprocess
from datetime import datetime, timezone
from typing import Any

import numpy
import pandas
import pydantic
import scipy
import simpy
import sklearn
import xgboost

from slicex.city.ml.registry import ModelRegistry
from slicex.models.config import SimulationConfig
from slicex.version import ENGINE_VERSION, SCHEMA_VERSION


def _git_status() -> tuple[str, bool]:
    try:
        sha = subprocess.run(
            ["git", "rev-parse", "--short", "HEAD"], capture_output=True, text=True, check=False
        ).stdout.strip()
        dirty_out = subprocess.run(
            ["git", "status", "--porcelain"], capture_output=True, text=True, check=False
        ).stdout.strip()
        return sha or "uncommitted", len(dirty_out) == 0
    except Exception:
        return "unknown", False


def build_provenance_block(
    seeds: list[int],
    config: SimulationConfig,
    scenario_payload: dict[str, Any] | None = None,
    models_dir: str = "models",
    tick_duration_s: float = 0.5,
) -> dict[str, Any]:
    """Assemble full scientific provenance metadata for runs, benchmarks, and reports."""
    git_sha, is_clean = _git_status()
    reg = ModelRegistry(models_dir)
    manifest = reg.load_metrics_manifest()
    model_versions = {
        k: v.get("version", "unknown") for k, v in manifest.get("models", {}).items()
    }
    config_blob = json.dumps(
        {"config": config.model_dump(), "scenario": scenario_payload or {}},
        sort_keys=True,
    )
    config_hash = hashlib.sha256(config_blob.encode("utf-8")).hexdigest()

    return {
        "engine_version": ENGINE_VERSION,
        "schema_version": SCHEMA_VERSION,
        "git_commit": git_sha,
        "working_tree_clean": is_clean,
        "timestamp_utc": datetime.now(timezone.utc).isoformat(),
        "python_version": platform.python_version(),
        "library_versions": {
            "simpy": simpy.__version__,
            "numpy": numpy.__version__,
            "pandas": pandas.__version__,
            "scipy": scipy.__version__,
            "scikit-learn": sklearn.__version__,
            "xgboost": xgboost.__version__,
            "pydantic": pydantic.__version__,
        },
        "seeds": seeds,
        "seed_count": len(seeds),
        "config_hash": config_hash,
        "warmup_ticks": config.warmup_ticks,
        "tick_duration_s": tick_duration_s,
        "physics_constants": config.physics.model_dump(),
        "lp_config": config.lp.model_dump(),
        "ablation_flags": config.ablations.model_dump(),
        "model_versions": model_versions,
    }
