"""Phase 6 tests: Cell-Level Lab lockstep, 3/10/20 topologies, ambulance route, pre-reservation, and fault injection."""

from benchmarks.scenarios_x1_x10 import build_cell_topology, builtin_x1_x10_scenarios
from slicex.engine.ab_runner import DualLockstepABEngine, run_paired_cell_trace


def test_topologies_3_10_20_and_ue_counts() -> None:
    for n in (3, 10, 20):
        stations = build_cell_topology(n)
        assert len(stations) == n
        assert all(s.nominal_capacity_mbps == 100.0 for s in stations)
        engine = DualLockstepABEngine(scenario_id="X1", num_gnbs=n, seed=42)
        snap = engine.step()
        assert len(snap["towers"]) == n
        assert 75 <= len(snap["ues"]) <= 180


def test_lockstep_faults_tower_toggle_and_ambulance_scrub() -> None:
    engine = DualLockstepABEngine(scenario_id="X5", num_gnbs=10, seed=42)
    s0 = engine.step()
    assert s0["allocators"]["slicex_ai"]["ambulance"]["link_state"] in ("ALIVE", "DEGRADED", "LOST")

    # Scrub ambulance along route and verify position/serving tower updates
    engine.set_ambulance_progress(0.55, auto_drive=False)
    s1 = engine.step()
    amb1 = next(u for u in s1["ues"] if u["ue_id"] == "UE-URLLC-1")
    engine.set_ambulance_progress(0.90, auto_drive=False)
    s2 = engine.step()
    amb2 = next(u for u in s2["ues"] if u["ue_id"] == "UE-URLLC-1")
    assert (amb1["x"], amb1["y"]) != (amb2["x"], amb2["y"])

    # Toggle tower kill & restore
    t_res = engine.toggle_tower("cell-gNB-1")
    assert t_res["active"] is False
    s3 = engine.step()
    assert s3["allocators"]["static"]["usable_capacities"]["cell-gNB-1"] == 0.0
    assert s3["allocators"]["slicex_ai"]["usable_capacities"]["cell-gNB-1"] == 0.0
    engine.toggle_tower("cell-gNB-1")

    # Fault toggle: noisy neighbour -> 86% usable capacity across all 3 allocators
    engine.set_fault("noisy_neighbour", True)
    s4 = engine.step()
    assert s4["allocators"]["static"]["usable_capacities"]["cell-gNB-1"] == 86.0
    assert s4["allocators"]["dynamic"]["usable_capacities"]["cell-gNB-1"] == 86.0
    assert s4["allocators"]["slicex_ai"]["usable_capacities"]["cell-gNB-1"] == 86.0


def test_paired_x1_x10_scenarios_execute_cleanly() -> None:
    scenarios = builtin_x1_x10_scenarios(10)
    assert len(scenarios) == 10
    res_x6 = run_paired_cell_trace(scenarios["X6"], seed=0)
    assert len(res_x6["trace_hash"]) == 64
    assert res_x6["results"]["slicex_ai"]["emergency_continuity_pct"] >= 0.0
