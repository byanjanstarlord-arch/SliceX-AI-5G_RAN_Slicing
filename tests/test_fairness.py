"""Fairness regression tests verifying byte-identical inputs and physics across allocators."""

from slicex.city import builtin_city_scenarios, compare_city
from slicex.engine.ab_runner import DualLockstepABEngine


def test_cell_lockstep_fairness_identical_inputs_and_usable_capacity() -> None:
    engine = DualLockstepABEngine(scenario_id="X10", num_gnbs=10, seed=7)
    for _ in range(15):
        snap = engine.step()
        caps_static = snap["allocators"]["static"]["usable_capacities"]
        caps_dyn = snap["allocators"]["dynamic"]["usable_capacities"]
        caps_ai = snap["allocators"]["slicex_ai"]["usable_capacities"]
        assert caps_static == caps_dyn == caps_ai

        # Actual demand seen by every allocator on every tower must match identically
        decs_s = {d["tower_id"]: d["actual_demand_mbps"] for d in snap["allocators"]["static"]["decisions"]}
        decs_d = {d["tower_id"]: d["actual_demand_mbps"] for d in snap["allocators"]["dynamic"]["decisions"]}
        decs_a = {d["tower_id"]: d["actual_demand_mbps"] for d in snap["allocators"]["slicex_ai"]["decisions"]}
        assert decs_s == decs_d == decs_a

        # Isolation leaks exist identically under identical unserved overflow physics
        for alg in ("static", "dynamic", "slicex_ai"):
            for lk in snap["allocators"][alg]["isolation_leaks"]:
                assert lk["leaked_mbit"] <= 0.85


def test_city_twin_fairness_identical_trace_hash_and_capacity() -> None:
    sc = builtin_city_scenarios()["cyclone_day"]
    cmp_res = compare_city(sc)
    h_s = cmp_res["runs"]["static"]["trace_hash"]
    h_d = cmp_res["runs"]["dynamic"]["trace_hash"]
    h_a = cmp_res["runs"]["slicex_ai"]["trace_hash"]
    assert h_s == h_d == h_a

    # Capacity factor at every tick & tower must be identical across all 3 runs
    for tick_idx in range(len(cmp_res["runs"]["static"]["timeline"])):
        t_s = cmp_res["runs"]["static"]["timeline"][tick_idx]["towers"]
        t_d = cmp_res["runs"]["dynamic"]["timeline"][tick_idx]["towers"]
        t_a = cmp_res["runs"]["slicex_ai"]["timeline"][tick_idx]["towers"]
        for tid in t_s:
            assert t_s[tid]["usable_capacity_mbps"] == t_d[tid]["usable_capacity_mbps"] == t_a[tid]["usable_capacity_mbps"]
