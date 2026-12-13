"""City Twin Cyclone Day stress-test sweep (`python -m slicex.city.stress`)."""

from __future__ import annotations

import argparse
import json
import os
import time
import uuid
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path
from typing import Any

import numpy as np

from slicex.city.ml.registry import ModelRegistry
from slicex.city.runner import precompute_city_ai_inputs, run_city_on_trace
from slicex.city.scenarios import builtin_city_scenarios
from slicex.city.twin import build_city_trace
from slicex.city.zones import default_city_stations, default_city_zones
from slicex.evaluation.reference_evidence import get_source_reference_tables
from slicex.models.config import SimulationConfig
from slicex.models.entities import ScenarioEvent
from slicex.persistence.database import SliceXDatabase
from slicex.persistence.provenance import build_provenance_block

_STRESS_WORKER_CACHE = None


def _run_stress_task(task: tuple[str, int, int]) -> tuple[str, int, int, dict[str, float]]:
    global _STRESS_WORKER_CACHE
    kind, val, seed = task
    if _STRESS_WORKER_CACHE is None:
        reg = ModelRegistry()
        clf, _, _ = reg.load_city_classifier()
        fc, _, _ = reg.load_city_forecaster()
        _STRESS_WORKER_CACHE = (clf, fc, default_city_zones(), default_city_stations(), builtin_city_scenarios()["cyclone_day"])
    clf, fc, zones, stations, base_sc = _STRESS_WORKER_CACHE
    cfg = SimulationConfig()
    sc = base_sc.model_copy(deep=True)
    sc.seed = seed
    if kind == "amb":
        for evt in sc.events:
            if evt.event_id == "evt-sum-ambulances":
                evt.parameter_deltas["ambulances"] = max(0.0, float(val - 1) * 0.7)
            elif evt.event_id == "evt-nh16-ambulances":
                evt.parameter_deltas["ambulances"] = max(0.0, float(val - 1) * 0.3)
    else:
        cap_factor = round(1.0 - val / 100.0, 2)
        sc.events.append(
            ScenarioEvent(
                event_id="evt-sum-damage",
                event_type="tower_failure" if cap_factor <= 0.0 else "tower_damage",
                target_tower_id="gnb-sum-hospital",
                target_zone_id="sum_hospital",
                start_tick=28,
                ramp_ticks=2,
                end_tick=66,
                parameter_deltas={"capacity_factor": cap_factor},
                description=f"SUM Hospital tower {val}% capacity loss.",
            )
        )
    trace, thash = build_city_trace(sc, zones, stations, cfg.physics)
    pre_ai = precompute_city_ai_inputs(trace, zones, stations, clf, fc, cfg.physics)
    vals: dict[str, float] = {}
    for alg in ("static", "dynamic", "slicex_ai"):
        out = run_city_on_trace(
            allocator_name=alg,  # type: ignore[arg-type]
            scenario=sc,
            zones=zones,
            stations=stations,
            trace=trace,
            trace_hash=thash,
            config=cfg,
            classifier=clf,
            forecaster=fc,
            data_origin="simulated_multi_seed",
            precomputed_ai=pre_ai,
        )
        vals[alg] = float(out["metrics"]["emergency_continuity_pct"])
    return kind, val, seed, vals


def run_city_stress_sweep(
    seeds_per_point: int = 5,
    output_dir: str | Path = "experiments",
    persist_db: bool = True,
) -> dict[str, Any]:
    """Sweep ambulance counts (5..40) and SUM Hospital tower damage (20%..100%) on Cyclone Day."""
    t0 = time.perf_counter()
    seeds = list(range(seeds_per_point))
    cfg = SimulationConfig()

    amb_grid = [5, 10, 15, 20, 25, 30, 35, 40]
    damage_grid_pct = [20, 40, 60, 80, 100]

    tasks = [("amb", v, s) for v in amb_grid for s in seeds] + [("dmg", v, s) for v in damage_grid_pct for s in seeds]
    raw_results: dict[tuple[str, int], dict[str, list[float]]] = {
        ("amb", v): {a: [] for a in ("static", "dynamic", "slicex_ai")} for v in amb_grid
    }
    for v in damage_grid_pct:
        raw_results[("dmg", v)] = {a: [] for a in ("static", "dynamic", "slicex_ai")}

    use_pool = os.name != "nt" and seeds_per_point >= 3
    if use_pool:
        try:
            workers = min(4, os.cpu_count() or 1)
            with ProcessPoolExecutor(max_workers=workers) as pool:
                for kind, val, _s, vals in pool.map(_run_stress_task, tasks, chunksize=3):
                    for a in ("static", "dynamic", "slicex_ai"):
                        raw_results[(kind, val)][a].append(vals[a])
        except Exception:
            use_pool = False
    if not use_pool:
        for t in tasks:
            kind, val, _s, vals = _run_stress_task(t)
            for a in ("static", "dynamic", "slicex_ai"):
                raw_results[(kind, val)][a].append(vals[a])

    ambulance_sweep: list[dict[str, Any]] = [
        {
            "ambulances": amb_count,
            "seeds": seeds_per_point,
            "static": round(float(np.mean(raw_results[("amb", amb_count)]["static"])), 2),
            "dynamic": round(float(np.mean(raw_results[("amb", amb_count)]["dynamic"])), 2),
            "slicex_ai": round(float(np.mean(raw_results[("amb", amb_count)]["slicex_ai"])), 2),
        }
        for amb_count in amb_grid
    ]

    damage_sweep: list[dict[str, Any]] = [
        {
            "damage_pct": dmg_pct,
            "remaining_capacity_pct": 100 - dmg_pct,
            "seeds": seeds_per_point,
            "static": round(float(np.mean(raw_results[("dmg", dmg_pct)]["static"])), 2),
            "dynamic": round(float(np.mean(raw_results[("dmg", dmg_pct)]["dynamic"])), 2),
            "slicex_ai": round(float(np.mean(raw_results[("dmg", dmg_pct)]["slicex_ai"])), 2),
        }
        for dmg_pct in damage_grid_pct
    ]

    def _first_below_95(rows: list[dict[str, Any]], key: str, field: str) -> int | None:
        for r in rows:
            if r[key] < 95.0:
                return int(r[field])
        return None

    out_dir = Path(output_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    json_path = out_dir / "city_stress.json"

    provenance = build_provenance_block(
        seeds=seeds,
        config=cfg,
        scenario_payload={"suite": "cyclone_day_stress_sweep"},
        tick_duration_s=60.0,
    )
    benchmark_id = f"city-stress-s{seeds_per_point}-{uuid.uuid4().hex[:8]}"

    payload = {
        "benchmark_id": benchmark_id,
        "suite": "city_stress",
        "data_origin": "simulated_multi_seed",
        "seeds_per_point": seeds_per_point,
        "runtime_s": round(time.perf_counter() - t0, 2),
        "ambulance_sweep": ambulance_sweep,
        "sum_hospital_damage_sweep": damage_sweep,
        "below_95_thresholds": {
            "ambulances": {a: _first_below_95(ambulance_sweep, a, "ambulances") for a in ("static", "dynamic", "slicex_ai")},
            "damage_pct": {a: _first_below_95(damage_sweep, a, "damage_pct") for a in ("static", "dynamic", "slicex_ai")},
        },
        "source_reference": get_source_reference_tables(),
        "provenance": provenance,
    }
    json_path.write_text(json.dumps(payload, indent=2), encoding="utf-8")

    if persist_db:
        db = SliceXDatabase()
        db.save_benchmark_result(
            benchmark_id=benchmark_id,
            suite="city_stress",
            seeds=seeds,
            summary={"below_95_thresholds": payload["below_95_thresholds"]},
            provenance=provenance,
            json_path=str(json_path.as_posix()),
        )

    return payload


def main() -> None:
    parser = argparse.ArgumentParser(description="Run SliceX AI City Stress Sweep")
    parser.add_argument("--seeds", type=int, default=5)
    parser.add_argument("--output-dir", default="experiments")
    args = parser.parse_args()
    res = run_city_stress_sweep(seeds_per_point=args.seeds, output_dir=args.output_dir)
    print(json.dumps(
        {
            "benchmark_id": res["benchmark_id"],
            "runtime_s": res["runtime_s"],
            "below_95_thresholds": res["below_95_thresholds"],
            "ambulance_sweep": res["ambulance_sweep"],
        },
        indent=2,
    ))


if __name__ == "__main__":
    main()
