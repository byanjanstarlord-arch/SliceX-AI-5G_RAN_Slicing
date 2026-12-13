"""X1-X10 Cell-Level paired multi-seed benchmark runner (`python -m benchmarks.run_benchmark --seeds 30`)."""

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

from benchmarks.scenarios_x1_x10 import builtin_x1_x10_scenarios
from slicex.city.ml.registry import ModelRegistry
from slicex.engine.ab_runner import run_paired_cell_trace
from slicex.evaluation.ablation import run_cell_ablations
from slicex.evaluation.reference_evidence import get_source_reference_tables
from slicex.evaluation.stats import compute_ci95, summarize_paired_samples
from slicex.models.config import SimulationConfig
from slicex.persistence.database import SliceXDatabase
from slicex.persistence.provenance import build_provenance_block

_WORKER_CELL_FC = None


def _run_cell_pair_task(task: tuple[str, int, int]) -> tuple[str, int, dict[str, Any]]:
    global _WORKER_CELL_FC
    test_id, seed, num_gnbs = task
    if _WORKER_CELL_FC is None:
        _WORKER_CELL_FC, _, _ = ModelRegistry().load_cell_forecaster()
    spec = builtin_x1_x10_scenarios(num_gnbs)[test_id]  # type: ignore[arg-type]
    paired = run_paired_cell_trace(spec, seed=seed, config=SimulationConfig(), forecaster=_WORKER_CELL_FC)
    return test_id, seed, paired


def run_x1_x10_benchmark(
    num_seeds: int = 30,
    num_gnbs: int = 10,
    output_dir: str | Path = "experiments",
    include_ablations: bool = True,
    persist_db: bool = True,
) -> dict[str, Any]:
    """Run all X1-X10 paired tests across seeds 0..num_seeds-1."""
    t0 = time.perf_counter()
    seeds = list(range(num_seeds))
    scenarios = builtin_x1_x10_scenarios(num_gnbs)  # type: ignore[arg-type]
    cfg = SimulationConfig()

    tasks = [(test_id, s, num_gnbs) for test_id in scenarios for s in seeds]
    paired_by_key: dict[tuple[str, int], dict[str, Any]] = {}
    use_proc_pool = os.name != "nt" and num_seeds >= 4
    if use_proc_pool:
        try:
            workers = min(4, os.cpu_count() or 1)
            with ProcessPoolExecutor(max_workers=workers) as pool:
                for tid, s, paired in pool.map(_run_cell_pair_task, tasks, chunksize=4):
                    paired_by_key[(tid, s)] = paired
        except Exception:
            use_proc_pool = False

    if not use_proc_pool:
        forecaster, _, _ = ModelRegistry().load_cell_forecaster()
        for test_id, spec in scenarios.items():
            for s in seeds:
                paired_by_key[(test_id, s)] = run_paired_cell_trace(spec, seed=s, config=cfg, forecaster=forecaster)

    per_test_results: list[dict[str, Any]] = []
    agg_samples: dict[str, dict[str, list[float]]] = {
        alg: {
            "emergency_continuity_pct": [],
            "longest_outage_s": [],
            "urllc_p99_delay_ms": [],
            "urllc_packet_loss_pct": [],
            "embb_throughput_mbps": [],
            "overall_sla_compliance_pct": [],
            "jain_fairness_index": [],
        }
        for alg in ("static", "dynamic", "slicex_ai")
    }

    all_paired_rows: list[dict[str, Any]] = []
    sig_count_vs_dynamic = 0
    sig_exceptions: list[str] = []

    for test_id, spec in scenarios.items():
        per_alg_metrics: dict[str, dict[str, list[float]]] = {
            alg: {k: [] for k in agg_samples[alg]} for alg in ("static", "dynamic", "slicex_ai")
        }
        trace_hashes: list[str] = []

        for s in seeds:
            paired = paired_by_key[(test_id, s)]
            trace_hashes.append(paired["trace_hash"])
            for alg in ("static", "dynamic", "slicex_ai"):
                m = paired["results"][alg]
                for k in per_alg_metrics[alg]:
                    val = float(m[k])
                    per_alg_metrics[alg][k].append(val)
                    agg_samples[alg][k].append(val)
                all_paired_rows.append(
                    {
                        "test_id": test_id,
                        "seed": s,
                        "trace_hash": paired["trace_hash"],
                        "allocator": alg,
                        **{k: m[k] for k in per_alg_metrics[alg]},
                    }
                )

        # Paired statistical comparison: SliceX AI vs Dynamic & SliceX AI vs Static on Emergency Continuity
        stat_vs_dyn = summarize_paired_samples(
            per_alg_metrics["dynamic"]["emergency_continuity_pct"],
            per_alg_metrics["slicex_ai"]["emergency_continuity_pct"],
            higher_is_better=True,
        )
        stat_vs_static = summarize_paired_samples(
            per_alg_metrics["static"]["emergency_continuity_pct"],
            per_alg_metrics["slicex_ai"]["emergency_continuity_pct"],
            higher_is_better=True,
        )
        if stat_vs_dyn["significant_p_lt_0_01"] and stat_vs_dyn["absolute_delta"] > 0:
            sig_count_vs_dynamic += 1
        else:
            sig_exceptions.append(test_id)

        per_test_results.append(
            {
                "test_id": test_id,
                "name": spec.name,
                "what_it_tests": spec.what_it_tests,
                "seeds": len(seeds),
                "trace_hash_sample": trace_hashes[0],
                "summary": {
                    alg: {k: compute_ci95(per_alg_metrics[alg][k]) for k in per_alg_metrics[alg]}
                    for alg in ("static", "dynamic", "slicex_ai")
                },
                "paired_vs_dynamic": stat_vs_dyn,
                "paired_vs_static": stat_vs_static,
            }
        )

    aggregate = {
        alg: {k: compute_ci95(agg_samples[alg][k]) for k in agg_samples[alg]}
        for alg in ("static", "dynamic", "slicex_ai")
    }
    aggregate_vs_dynamic = summarize_paired_samples(
        agg_samples["dynamic"]["emergency_continuity_pct"],
        agg_samples["slicex_ai"]["emergency_continuity_pct"],
        higher_is_better=True,
    )

    ablations = run_cell_ablations(seeds=seeds, num_gnbs=num_gnbs) if include_ablations else []

    out_dir = Path(output_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    json_path = out_dir / "verified_benchmark_results.json"
    csv_path = out_dir / "verified_benchmark_results.csv"

    provenance = build_provenance_block(
        seeds=seeds,
        config=cfg,
        scenario_payload={"suite": "X1-X10", "num_gnbs": num_gnbs},
        tick_duration_s=cfg.physics.cell_tick_duration_s,
    )
    benchmark_id = f"x1-x10-s{num_seeds}-{uuid.uuid4().hex[:8]}"

    payload = {
        "benchmark_id": benchmark_id,
        "suite": "cell_x1_x10",
        "data_origin": "simulated_multi_seed",
        "num_seeds": num_seeds,
        "num_gnbs": num_gnbs,
        "runtime_s": round(time.perf_counter() - t0, 2),
        "significant_tests_p_lt_0_01_vs_dynamic": sig_count_vs_dynamic,
        "non_significant_or_adverse_tests": sig_exceptions,
        "aggregate": aggregate,
        "aggregate_vs_dynamic": aggregate_vs_dynamic,
        "per_test": per_test_results,
        "ablations_x2_x5_x6": ablations,
        "source_reference": get_source_reference_tables(),
        "provenance": provenance,
    }

    json_path.write_text(json.dumps(payload, indent=2), encoding="utf-8")

    if all_paired_rows:
        with csv_path.open("w", newline="", encoding="utf-8") as f:
            writer = csv.DictWriter(f, fieldnames=list(all_paired_rows[0].keys()))
            writer.writeheader()
            writer.writerows(all_paired_rows)

    if persist_db:
        db = SliceXDatabase()
        db.save_benchmark_result(
            benchmark_id=benchmark_id,
            suite="cell_x1_x10",
            seeds=seeds,
            summary={"aggregate": aggregate, "sig_vs_dynamic": sig_count_vs_dynamic, "exceptions": sig_exceptions},
            provenance=provenance,
            json_path=str(json_path.as_posix()),
            csv_path=str(csv_path.as_posix()),
        )

    return payload


def main() -> None:
    parser = argparse.ArgumentParser(description="Run SliceX AI X1-X10 Cell-Level Benchmark")
    parser.add_argument("--seeds", type=int, default=30)
    parser.add_argument("--gnbs", type=int, choices=[3, 10, 20], default=10)
    parser.add_argument("--output-dir", default="experiments")
    parser.add_argument("--no-ablations", action="store_true")
    args = parser.parse_args()
    res = run_x1_x10_benchmark(
        num_seeds=args.seeds,
        num_gnbs=args.gnbs,
        output_dir=args.output_dir,
        include_ablations=not args.no_ablations,
    )
    print(json.dumps(
        {
            "benchmark_id": res["benchmark_id"],
            "runtime_s": res["runtime_s"],
            "sig_vs_dynamic": res["significant_tests_p_lt_0_01_vs_dynamic"],
            "exceptions": res["non_significant_or_adverse_tests"],
            "aggregate_continuity": {
                alg: res["aggregate"][alg]["emergency_continuity_pct"]
                for alg in ("static", "dynamic", "slicex_ai")
            },
        },
        indent=2,
    ))


if __name__ == "__main__":
    main()
