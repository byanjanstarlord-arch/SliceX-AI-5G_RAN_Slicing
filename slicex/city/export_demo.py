"""Offline Judge Demo export (`python -m slicex.city.export_demo`) (PRD Section 28.3)."""

from __future__ import annotations

import argparse
import json
from pathlib import Path
from typing import Any

from slicex.city.ml.registry import ModelRegistry
from slicex.city.runner import compare_city
from slicex.city.scenarios import builtin_city_scenarios
from slicex.models.config import SimulationConfig
from slicex.persistence.provenance import build_provenance_block


def export_offline_demo(
    demo_dir: str | Path = "frontend/public/demo",
    experiments_dir: str | Path = "experiments",
    models_dir: str | Path = "models",
) -> dict[str, Any]:
    """Write Cyclone Day replay, benchmarks, model cards, and assumptions for offline Judge Mode."""
    out_dir = Path(demo_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    exp_dir = Path(experiments_dir)

    sc = builtin_city_scenarios()["cyclone_day"]
    cfg = SimulationConfig()
    cmp_res = compare_city(sc, config=cfg, data_origin="offline_saved_simulation_output")
    provenance = build_provenance_block(
        seeds=[sc.seed],
        config=cfg,
        scenario_payload=sc.model_dump(),
        models_dir=str(models_dir),
        tick_duration_s=60.0,
    )
    cmp_res["provenance"] = provenance
    cmp_res["offline_label"] = "OFFLINE COPY — SAVED SIMULATION OUTPUT"

    (out_dir / "cyclone_day_replay.json").write_text(json.dumps(cmp_res, indent=2), encoding="utf-8")

    # Export model cards
    manifest = ModelRegistry(models_dir).load_metrics_manifest()
    (out_dir / "model_cards.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")

    # Export measured benchmark/stress simulation outputs
    summary: dict[str, Any] = {
        "offline_label": "OFFLINE COPY — SAVED SIMULATION OUTPUT",
        "provenance": provenance,
    }
    for fname, key in [
        ("city_benchmark.json", "city_benchmark"),
        ("city_stress.json", "city_stress"),
        ("verified_benchmark_results.json", "cell_benchmark"),
    ]:
        fpath = exp_dir / fname
        if fpath.exists():
            summary[key] = json.loads(fpath.read_text(encoding="utf-8"))

    (out_dir / "benchmark_summary.json").write_text(json.dumps(summary, indent=2), encoding="utf-8")

    assumptions = {
        "offline_label": "OFFLINE COPY — SAVED SIMULATION OUTPUT",
        "trl": 4,
        "boundaries": [
            "Software discrete-event simulation (SimPy 20 ms subframe FIFO queues, 1,500 B packets); not a 3GPP PHY/MAC/HARQ radio stack.",
            "Bhubaneswar 6-zone, 10-gNB map (1000 x 800 m) is schematic and NOT TO SCALE; zone populations and traffic are synthetic.",
            "eMBB city formula uses explicit /1000 aggregation scale to keep simulated cell pressure proportional.",
            "Propagation baselines (URLLC 1.2 ms, eMBB 10 ms, mMTC 20 ms) and handover breaks (2 ms vs 18 ms) are model assumptions.",
            "Noisy-neighbour 86% capacity factor and 0.012 Mbit/Mbps isolation leak (cap 0.85 Mbit/tick) apply identically to all allocators.",
            "O-RAN Near-RT RIC xApp / Non-RT RIC rApp mapping is proposed architecture only, not a connected live RIC.",
        ],
    }
    (out_dir / "assumptions.json").write_text(json.dumps(assumptions, indent=2), encoding="utf-8")

    return {
        "demo_dir": str(out_dir.as_posix()),
        "files": ["cyclone_day_replay.json", "model_cards.json", "benchmark_summary.json", "assumptions.json"],
        "slicex_ai_continuity": cmp_res["runs"]["slicex_ai"]["metrics"]["emergency_continuity_pct"],
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Export SliceX AI offline Judge Mode artifacts")
    parser.add_argument("--demo-dir", default="frontend/public/demo")
    args = parser.parse_args()
    res = export_offline_demo(demo_dir=args.demo_dir)
    print(json.dumps(res, indent=2))


if __name__ == "__main__":
    main()
