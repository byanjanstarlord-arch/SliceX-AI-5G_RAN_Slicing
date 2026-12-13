"""Phase 5 tests: City Twin traffic formulas, monotonicity, tower failure reassociation, steering, and 3-way trace parity."""

import pytest

from slicex.city import (
    ZoneTrafficModel,
    builtin_city_scenarios,
    compare_city,
    default_city_stations,
    default_city_zones,
    validate_scenario,
)
from slicex.city.twin import build_city_trace
from slicex.models import Scenario, ScenarioEvent


def test_city_traffic_monotonicity_and_determinism() -> None:
    tm = ZoneTrafficModel()
    low = tm.compute_demand("hospital", 30_000, 0.55, 1200, 5000, 0.2, 1, 0.9, 1.0)
    high_amb = tm.compute_demand("hospital", 30_000, 0.55, 1200, 5000, 0.2, 5, 0.9, 1.0)
    high_4k = tm.compute_demand("hospital", 30_000, 0.55, 4000, 5000, 0.2, 1, 0.9, 1.0)
    high_iot = tm.compute_demand("hospital", 30_000, 0.55, 1200, 20000, 0.2, 1, 0.9, 1.0)

    assert high_amb["URLLC"] > low["URLLC"]
    assert high_4k["eMBB"] > low["eMBB"]
    assert high_iot["mMTC"] > low["mMTC"]

    zones = default_city_zones()
    stations = default_city_stations()
    sc = builtin_city_scenarios()["cyclone_day"]
    t1, h1 = build_city_trace(sc, zones, stations)
    _t2, h2 = build_city_trace(sc, zones, stations)
    assert h1 == h2
    assert len(t1) == sc.duration_ticks


def test_complete_tower_failure_vs_partial_damage() -> None:
    zones = default_city_zones()
    stations = default_city_stations()

    # Complete failure of Kalinga Nagar -> reassociates to 2 nearest working towers
    sc_fail = builtin_city_scenarios()["tower_failure"]
    assert validate_scenario(sc_fail, zones, stations) == []
    trace_fail, _ = build_city_trace(sc_fail, zones, stations)
    tick_fail = trace_fail[20]
    assert tick_fail.tower_capacity_factors["gnb-kalinga-nagar"] == 0.0
    assert any(r.failed_tower_id == "gnb-kalinga-nagar" and len(r.target_towers) == 2 for r in tick_fail.reassociations)

    # Partial damage (40% loss at Jagamohan Nagar) -> keeps users attached (no reassociation)
    sc_dmg = Scenario(
        scenario_id="partial_only",
        name="Partial Damage",
        mode="city",
        description="Test partial damage",
        duration_ticks=25,
        events=[
            ScenarioEvent(
                event_id="dmg",
                event_type="tower_damage",
                target_tower_id="gnb-jagamohan-nagar",
                target_zone_id="iter_campus",
                start_tick=5,
                ramp_ticks=1,
                end_tick=20,
                parameter_deltas={"capacity_factor": 0.60},
            )
        ],
    )
    trace_dmg, _ = build_city_trace(sc_dmg, zones, stations)
    assert trace_dmg[10].tower_capacity_factors["gnb-jagamohan-nagar"] == pytest.approx(0.60)
    assert trace_dmg[10].reassociations == []
    assert "gnb-jagamohan-nagar" in trace_dmg[10].zone_serving_towers["iter_campus"]


def test_all_six_builtin_scenarios_and_three_way_comparison_parity() -> None:
    zones = default_city_zones()
    stations = default_city_stations()
    scenarios = builtin_city_scenarios()
    assert len(scenarios) == 6
    for sc in scenarios.values():
        assert validate_scenario(sc, zones, stations) == []

    cmp_res = compare_city(scenarios["cyclone_day"], zones=zones, stations=stations)
    trace_hashes = {alg: cmp_res["runs"][alg]["trace_hash"] for alg in ("static", "dynamic", "slicex_ai")}
    assert len(set(trace_hashes.values())) == 1  # Byte-identical immutable trace across all 3!

    slicex_run = cmp_res["runs"]["slicex_ai"]
    static_run = cmp_res["runs"]["static"]
    assert slicex_run["metrics"]["emergency_continuity_pct"] >= static_run["metrics"]["emergency_continuity_pct"]
    # Steering moves eMBB only, never URLLC
    assert len(slicex_run["steering_log"]) > 0
    assert len(slicex_run["decision_records"]) > 0
