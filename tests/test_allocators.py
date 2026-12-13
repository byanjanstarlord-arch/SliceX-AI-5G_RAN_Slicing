"""Phase 3 tests: Static, Dynamic, HiGHS LP, Safety Controller, fallback & infeasibility."""

import pytest

from slicex.algorithms import (
    AllocationContext,
    DynamicAllocator,
    SliceXAIAllocator,
    StaticAllocator,
)
from slicex.models.config import AblationFlags, SimulationConfig
from slicex.models.slice_types import SLICE_ORDER, default_slice_profiles


def _make_ctx(
    usable_cap: float = 100.0,
    last_obs: dict[str, float] | None = None,
    backlog: dict[str, float] | None = None,
    forecasts: dict[str, dict[str, float]] | None = None,
    surge: bool = False,
    pre_reserve: float = 0.0,
    ablations: AblationFlags | None = None,
) -> AllocationContext:
    cfg = SimulationConfig(ablations=ablations or AblationFlags())
    return AllocationContext(
        tower_id="gNB-SUM",
        tick=10,
        usable_capacity_mbps=usable_cap,
        nominal_capacity_mbps=100.0,
        profiles=default_slice_profiles(),
        previous_allocation_mbps={"URLLC": 25.0, "eMBB": 60.0, "mMTC": 15.0},
        last_observed_demand_mbps=last_obs or {"URLLC": 10.0, "eMBB": 55.0, "mMTC": 12.0},
        current_backlog_mbit=backlog or {"URLLC": 0.0, "eMBB": 0.0, "mMTC": 0.0},
        forecasts=forecasts
        or {
            "URLLC": {"p50": 15.0, "p90": 24.0, "p95": 27.0, "p99": 32.0},
            "eMBB": {"p50": 60.0, "p90": 70.0, "p95": 74.0, "p99": 80.0},
            "mMTC": {"p50": 12.0, "p90": 15.0, "p95": 17.0, "p99": 19.0},
        },
        actual_demand_mbps={"URLLC": 30.0, "eMBB": 60.0, "mMTC": 12.0},
        urllc_surge_flagged=surge,
        pre_reserved_urllc_mbps=pre_reserve,
        tick_duration_s=0.5,
        config=cfg,
    )


def test_static_allocator_fixed_25_60_15() -> None:
    alloc = StaticAllocator()
    dec = alloc.allocate(_make_ctx(usable_cap=86.0))
    assert pytest.approx(dec.final_allocation_mbps["URLLC"], rel=1e-6) == 21.5
    assert pytest.approx(dec.final_allocation_mbps["eMBB"], rel=1e-6) == 51.6
    assert pytest.approx(dec.final_allocation_mbps["mMTC"], rel=1e-6) == 12.9
    assert sum(dec.final_allocation_mbps.values()) <= 86.0 + 1e-6


def test_dynamic_allocator_preserves_one_tick_lag_and_scales_small_tower() -> None:
    alloc = DynamicAllocator()
    dec = alloc.allocate(_make_ctx(usable_cap=100.0, last_obs={"URLLC": 30.0, "eMBB": 80.0, "mMTC": 20.0}))
    assert dec.final_allocation_mbps["URLLC"] >= 30.0
    assert dec.final_allocation_mbps["eMBB"] >= 30.0
    assert dec.final_allocation_mbps["mMTC"] >= 10.0
    assert sum(dec.final_allocation_mbps.values()) <= 100.0 + 1e-6

    # Small tower (< sum of minimums = 60 Mbps) must scale down proportionally & report shortfall
    small = alloc.allocate(_make_ctx(usable_cap=45.0))
    assert not small.feasible
    assert sum(small.final_allocation_mbps.values()) <= 45.0 + 1e-6


def test_slicex_ai_lp_and_safety_override_and_infeasibility_reporting() -> None:
    alloc = SliceXAIAllocator()
    dec = alloc.allocate(_make_ctx(usable_cap=100.0, surge=True))
    assert dec.lp_status == "optimal"
    assert dec.targets_mbps["URLLC"] == 32.0  # P99 used in surge
    assert dec.final_allocation_mbps["URLLC"] >= 32.0
    assert sum(dec.final_allocation_mbps.values()) <= 100.0 + 1e-6

    # Trigger safety override via substantial URLLC backlog when median-only ablation under-targets LP
    dec_safe = alloc.allocate(
        _make_ctx(
            usable_cap=100.0,
            backlog={"URLLC": 8.0, "eMBB": 0.0, "mMTC": 0.0},
            ablations=AblationFlags(median_only_forecast=True),
        )
    )
    assert dec_safe.safety_override is not None
    assert "Safety override" in dec_safe.safety_override.explanation
    assert dec_safe.final_allocation_mbps["URLLC"] > dec_safe.raw_lp_allocation_mbps["URLLC"]

    # Physically infeasible capacity: 35 Mbps tower cannot satisfy 32 Mbps URLLC + 30 eMBB + 10 mMTC mins
    infeasible = alloc.allocate(
        _make_ctx(usable_cap=35.0, pre_reserve=36.0, surge=True)
    )
    assert not infeasible.feasible
    assert infeasible.infeasible_reason is not None
    assert sum(infeasible.final_allocation_mbps.values()) <= 35.0 + 1e-6


def test_offline_tower_returns_zero_cleanly() -> None:
    for cls in (StaticAllocator, DynamicAllocator, SliceXAIAllocator):
        dec = cls().allocate(_make_ctx(usable_cap=0.0))
        for s in SLICE_ORDER:
            assert dec.final_allocation_mbps[s] == 0.0
