"""City Twin multi-seed benchmark CLI (`python -m slicex.city.benchmark --seeds 10`)."""

from __future__ import annotations

import argparse
import csv
import json
import os
import time
import uuid
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path
from typing import Any

from slicex.city.ml.registry import ModelRegistry
from slicex.city.runner import precompute_city_ai_inputs, run_city_on_trace
from slicex.city.scenarios import builtin_city_scenarios
from slicex.city.twin import build_city_trace
from slicex.city.zones import default_city_stations, default_city_zones
from slicex.evaluation.ablation import run_city_ablations
from slicex.evaluation.reference_evidence import get_source_reference_tables
from slicex.evaluation.stats import compute_ci95, summarize_paired_samples
from slicex.models.config import AblationFlags, SimulationConfig
from slicex.persistence.database import SliceXDatabase
from slicex.persistence.provenance import build_provenance_block

_CITY_WORKER_MODELS = None


def _run_city_seed_task(task: tuple[str, int]) -> tuple[str, int, str, dict[str, dict[str, float]]]:
    global _CITY_WORKER_MODELS
    sc_id, seed = task
    if _CITY_WORKER_MODELS is None:
        reg = ModelRegistry()
        clf, _, _ = reg.load_city_classifier()
        fc, _, _ = reg.load_city_forecaster()
        _CITY_WORKER_MODELS = (clf, fc, default_city_zones(), default_city_stations(), builtin_city_scenarios())
    clf, fc, zones, stations, scenarios = _CITY_WORKER_MODELS
    cfg = SimulationConfig()
    variants: list[tuple[str, str, SimulationConfig]] = [
        ("static", "static", cfg),
        ("dynamic", "dynamic", cfg),
        ("slicex_ai", "slicex_ai", cfg),
        ("slicex_no_steering", "slicex_ai", SimulationConfig(ablations=AblationFlags(no_embb_steering=True))),
        ("slicex_rule_forecast", "slicex_ai", SimulationConfig(ablations=AblationFlags(rule_based_forecast=True))),
    ]
    sc = scenarios[sc_id].model_copy(deep=True)
    sc.seed = seed
    trace, thash = build_city_trace(sc, zones, stations, cfg.physics)
    pre_ml = precompute_city_ai_inputs(trace, zones, stations, clf, fc, cfg.physics, force_fallback=False)
    pre_rb = precompute_city_ai_inputs(trace, zones, stations, clf, fc, cfg.physics, force_fallback=True)
    metrics_by_var: dict[str, dict[str, float]] = {}
    keys = (
        "emergency_continuity_pct",
        "urllc_p95_delay_ms",
        "embb_demand_served_pct",
        "mmtc_delivered_pct",
        "jain_fairness_index",
    )
    for vname, alg, v_cfg in variants:
        out = run_city_on_trace(
            allocator_name=alg,  # type: ignore[arg-type]
            scenario=sc,
            zones=zones,
            stations=stations,
            trace=trace,
            trace_hash=thash,
            config=v_cfg,
            classifier=clf,
            forecaster=fc,
            data_origin="simulated_multi_seed",
            precomputed_ai=pre_rb if v_cfg.ablations.rule_based_forecast else pre_ml,
        )
        m = out["metrics"]
        metrics_by_var[vname] = {k: float(m[k]) for k in keys}
    return sc_id, seed, thash, metrics_by_var


def run_city_benchmark(
    num_seeds: int = 10,
    output_dir: str | Path = "experiments",
    persist_db: bool = True,
) -> dict[str, Any]:
    """Run all 6 city scenarios across Static, Dynamic, SliceX AI, and documented ablations."""
    t0 = time.perf_counter()
    seeds = list(range(num_seeds))
    scenarios = builtin_city_scenarios()
    cfg = SimulationConfig()
    variant_names = ["static", "dynamic", "slicex_ai", "slicex_no_steering", "slicex_rule_forecast"]
    metric_keys = [
        "emergency_continuity_pct",
        "urllc_p95_delay_ms",
        "embb_demand_served_pct",
        "mmtc_delivered_pct",
        "jain_fairness_index",
    ]

    results_by_key: dict[tuple[str, int], tuple[str, dict[str, dict[str, float]]]] = {}
    tasks = [(sc_id, s) for sc_id in scenarios for s in seeds]
    use_pool = os.name != "nt" and num_seeds >= 4
    if use_pool:
        try:
            workers = min(4, os.cpu_count() or 1)
            with ProcessPoolExecutor(max_workers=workers) as pool:
                for sc_id, s, thash, mvars in pool.map(_run_city_seed_task, tasks, chunksize=2):
                    results_by_key[(sc_id, s)] = (thash, mvars)
        except Exception:
            use_pool = False
    if not use_pool:
        for t in tasks:
            sc_id, s, thash, mvars = _run_city_seed_task(t)
            results_by_key[(sc_id, s)] = (thash, mvars)

    scenario_results: dict[str, Any] = {}
    csv_rows: list[dict[str, Any]] = []

    for sc_id, base_sc in scenarios.items():
        by_var: dict[str, dict[str, list[float]]] = {
            vname: {k: [] for k in metric_keys} for vname in variant_names
        }

        for s in seeds:
            thash, mvars = results_by_key[(sc_id, s)]
            for vname in variant_names:
                m = mvars[vname]
                for k in metric_keys:
                    by_var[vname][k].append(m[k])
                csv_rows.append(
                    {
                        "scenario_id": sc_id,
                        "seed": s,
                        "trace_hash": thash,
                        "variant": vname,
                        **m,
                    }
                )

        scenario_results[sc_id] = {
            "scenario_name": base_sc.name,
            "seeds": num_seeds,
            "variants": {
                vname: {k: compute_ci95(by_var[vname][k]) for k in metric_keys} for vname in variant_names
            },
            "paired_slicex_vs_dynamic": summarize_paired_samples(
                by_var["dynamic"]["emergency_continuity_pct"],
                by_var["slicex_ai"]["emergency_continuity_pct"],
                higher_is_better=True,
            ),
        }

    city_ablations = run_city_ablations(seeds)
    out_dir = Path(output_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    json_path = out_dir / "city_benchmark.json"
    csv_path = out_dir / "city_benchmark.csv"

    provenance = build_provenance_block(
        seeds=seeds,
        config=cfg,
        scenario_payload={"suite": "city_6_scenarios"},
        tick_duration_s=60.0,
    )
    benchmark_id = f"city-bench-s{num_seeds}-{uuid.uuid4().hex[:8]}"

    payload = {
        "benchmark_id": benchmark_id,
        "suite": "city_twin",
        "data_origin": "simulated_multi_seed",
        "num_seeds": num_seeds,
        "runtime_s": round(time.perf_counter() - t0, 2),
        "scenarios": scenario_results,
        "cyclone_ablations": city_ablations,
        "source_reference": get_source_reference_tables(),
        "provenance": provenance,
    }
    json_path.write_text(json.dumps(payload, indent=2), encoding="utf-8")

    if csv_rows:
        with csv_path.open("w", newline="", encoding="utf-8") as f:
            writer = csv.DictWriter(f, fieldnames=list(csv_rows[0].keys()))
            writer.writeheader()
            writer.writerows(csv_rows)

    if persist_db:
        db = SliceXDatabase()
        db.save_benchmark_result(
            benchmark_id=benchmark_id,
            suite="city_twin",
            seeds=seeds,
            summary={"cyclone_day": scenario_results.get("cyclone_day", {}).get("variants", {})},
            provenance=provenance,
            json_path=str(json_path.as_posix()),
            csv_path=str(csv_path.as_posix()),
        )

    return payload


def main() -> None:
    parser = argparse.ArgumentParser(description="Run SliceX AI City Twin Benchmark")
    parser.add_argument("--seeds", type=int, default=10)
    parser.add_argument("--output-dir", default="experiments")
    args = parser.parse_args()
    res = run_city_benchmark(num_seeds=args.seeds, output_dir=args.output_dir)
    cyc = res["scenarios"]["cyclone_day"]["variants"]
    print(json.dumps(
        {
            "benchmark_id": res["benchmark_id"],
            "runtime_s": res["runtime_s"],
            "cyclone_day_continuity": {k: cyc[k]["emergency_continuity_pct"] for k in cyc},
        },
        indent=2,
    ))


if __name__ == "__main__":
    main()
