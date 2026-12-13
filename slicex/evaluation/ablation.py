"""Cell-level and City Twin ablation study runners (PRD Sections 18.3 & 19.3)."""

from __future__ import annotations

import os
from concurrent.futures import ProcessPoolExecutor
from typing import Any

import numpy as np

from benchmarks.scenarios_x1_x10 import builtin_x1_x10_scenarios
from slicex.city.ml.registry import ModelRegistry
from slicex.city.runner import precompute_city_ai_inputs, run_city_on_trace
from slicex.city.scenarios import builtin_city_scenarios
from slicex.city.twin import build_city_trace
from slicex.city.zones import default_city_stations, default_city_zones
from slicex.engine.ab_runner import run_paired_cell_trace
from slicex.evaluation.stats import compute_ci95
from slicex.models.config import AblationFlags, SimulationConfig

_WORKER_ABL_FC = None


def _run_cell_ablation_task(task: tuple[str, dict[str, bool], str, int, int]) -> tuple[str, float, float]:
    global _WORKER_ABL_FC
    var_id, flags_dict, test_id, seed, num_gnbs = task
    if _WORKER_ABL_FC is None:
        _WORKER_ABL_FC, _, _ = ModelRegistry().load_cell_forecaster()
    cfg = SimulationConfig(ablations=AblationFlags(**flags_dict))
    spec = builtin_x1_x10_scenarios(num_gnbs)[test_id]  # type: ignore[arg-type]
    res = run_paired_cell_trace(spec, seed=seed, config=cfg, allocators=["slicex_ai"], forecaster=_WORKER_ABL_FC)
    m = res["results"]["slicex_ai"]
    return var_id, float(m["emergency_continuity_pct"]), float(m["urllc_p95_delay_ms"])


def run_cell_ablations(seeds: list[int], num_gnbs: int = 10) -> list[dict[str, Any]]:
    """Run X2+X5+X6 ablations removing one SliceX AI component at a time."""
    scenarios = builtin_x1_x10_scenarios(num_gnbs)  # type: ignore[arg-type]
    ablation_cases: list[tuple[str, str, AblationFlags]] = [
        ("full_slicex_ai", "Full SliceX AI", AblationFlags()),
        ("median_only", "Median-only forecast (no P99)", AblationFlags(median_only_forecast=True)),
        ("no_safety_controller", "No safety controller", AblationFlags(no_safety_controller=True)),
        ("no_forecast", "No forecast (last observed demand)", AblationFlags(no_forecast=True)),
        ("no_route_prereservation", "No route pre-reservation", AblationFlags(no_route_prereservation=True)),
        ("equal_slice_weights", "Equal slice weights", AblationFlags(equal_slice_weights=True)),
    ]
    focus_tests = ["X2", "X5", "X6"]

    collected: dict[str, tuple[list[float], list[float]]] = {vid: ([], []) for vid, _, _ in ablation_cases}
    use_pool = os.name != "nt" and len(seeds) >= 4
    if use_pool:
        try:
            tasks = [
                (var_id, flags.model_dump(), test_id, s, num_gnbs)
                for var_id, _, flags in ablation_cases
                for test_id in focus_tests
                for s in seeds
            ]
            workers = min(4, os.cpu_count() or 1)
            with ProcessPoolExecutor(max_workers=workers) as pool:
                for vid, cont, delay in pool.map(_run_cell_ablation_task, tasks, chunksize=6):
                    collected[vid][0].append(cont)
                    collected[vid][1].append(delay)
        except Exception:
            use_pool = False
    if not use_pool:
        reg = ModelRegistry()
        cell_fc, _, _ = reg.load_cell_forecaster()
        for var_id, _, flags in ablation_cases:
            cfg = SimulationConfig(ablations=flags)
            for test_id in focus_tests:
                spec = scenarios[test_id]
                for s in seeds:
                    res = run_paired_cell_trace(spec, seed=s, config=cfg, allocators=["slicex_ai"], forecaster=cell_fc)
                    m = res["results"]["slicex_ai"]
                    collected[var_id][0].append(m["emergency_continuity_pct"])
                    collected[var_id][1].append(m["urllc_p95_delay_ms"])

    rows: list[dict[str, Any]] = []
    for var_id, label, _ in ablation_cases:
        cont_vals, delay_vals = collected[var_id]
        c_stats = compute_ci95(cont_vals)
        d_stats = compute_ci95(delay_vals)
        rows.append(
            {
                "variant_id": var_id,
                "label": label,
                "tests": focus_tests,
                "seeds": len(seeds),
                "continuity_pct": c_stats["mean"],
                "continuity_ci95": [c_stats["ci95_low"], c_stats["ci95_high"]],
                "p95_urllc_delay_ms": d_stats["mean"],
                "p95_delay_ci95": [d_stats["ci95_low"], d_stats["ci95_high"]],
            }
        )
    return rows


def run_city_ablations(seeds: list[int]) -> list[dict[str, Any]]:
    """Run Cyclone Day city ablations (no eMBB steering, rule-based forecast)."""
    base_sc = builtin_city_scenarios()["cyclone_day"]
    zones = default_city_zones()
    stations = default_city_stations()
    reg = ModelRegistry()
    clf, _, _ = reg.load_city_classifier()
    fc, _, _ = reg.load_city_forecaster()

    variants: list[tuple[str, str, AblationFlags]] = [
        ("full_slicex_ai", "Full SliceX AI", AblationFlags()),
        ("no_embb_steering", "No eMBB steering", AblationFlags(no_embb_steering=True)),
        ("rule_based_forecast", "Rule-based forecast (no ML)", AblationFlags(rule_based_forecast=True)),
    ]
    traces_by_seed = {}
    for s in seeds:
        sc = base_sc.model_copy(deep=True)
        sc.seed = s
        tr, th = build_city_trace(sc, zones, stations)
        pre_ml = precompute_city_ai_inputs(tr, zones, stations, clf, fc, SimulationConfig().physics, force_fallback=False)
        pre_rb = precompute_city_ai_inputs(tr, zones, stations, clf, fc, SimulationConfig().physics, force_fallback=True)
        traces_by_seed[s] = (sc, tr, th, pre_ml, pre_rb)

    rows: list[dict[str, Any]] = []
    for vid, label, flags in variants:
        cfg = SimulationConfig(ablations=flags)
        conts: list[float] = []
        delays: list[float] = []
        embb_s: list[float] = []
        mmtc_s: list[float] = []
        for s in seeds:
            sc, tr, th, pre_ml, pre_rb = traces_by_seed[s]
            out = run_city_on_trace(
                allocator_name="slicex_ai",
                scenario=sc,
                zones=zones,
                stations=stations,
                trace=tr,
                trace_hash=th,
                config=cfg,
                classifier=clf,
                forecaster=fc,
                precomputed_ai=pre_rb if flags.rule_based_forecast else pre_ml,
            )
            m = out["metrics"]
            conts.append(m["emergency_continuity_pct"])
            delays.append(m["urllc_p95_delay_ms"])
            embb_s.append(m["embb_demand_served_pct"])
            mmtc_s.append(m["mmtc_delivered_pct"])
        rows.append(
            {
                "variant_id": vid,
                "label": label,
                "seeds": len(seeds),
                "emergency_continuity_pct": round(float(np.mean(conts)), 2),
                "urllc_p95_delay_ms": round(float(np.mean(delays)), 2),
                "embb_demand_served_pct": round(float(np.mean(embb_s)), 2),
                "mmtc_delivered_pct": round(float(np.mean(mmtc_s)), 2),
            }
        )
    return rows
