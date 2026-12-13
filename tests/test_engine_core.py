"""Phase 1+2+3 integration test on shared NetworkSliceSimulator."""

import pytest

from slicex.engine import NetworkSliceSimulator
from slicex.models import BaseStation


def test_shared_engine_steps_all_three_allocators_and_applies_isolation_leak() -> None:
    stations = [
        BaseStation(station_id="gNB-1", name="Tower 1", x=100.0, y=100.0, noisy_neighbour=True),
        BaseStation(station_id="gNB-2", name="Tower 2", x=400.0, y=100.0, noisy_neighbour=False),
    ]
    demand = {
        "gNB-1": {"URLLC": 18.0, "eMBB": 95.0, "mMTC": 25.0},
        "gNB-2": {"URLLC": 8.5, "eMBB": 40.0, "mMTC": 10.0},
    }
    forecasts = {
        "gNB-1": {
            "URLLC": {"p50": 18.0, "p90": 21.0, "p95": 23.0, "p99": 26.0},
            "eMBB": {"p50": 95.0, "p90": 105.0, "p95": 110.0, "p99": 115.0},
            "mMTC": {"p50": 25.0, "p90": 28.0, "p95": 30.0, "p99": 32.0},
        },
        "gNB-2": {
            "URLLC": {"p50": 8.5, "p90": 10.0, "p95": 11.0, "p99": 13.0},
            "eMBB": {"p50": 40.0, "p90": 45.0, "p95": 48.0, "p99": 50.0},
            "mMTC": {"p50": 10.0, "p90": 12.0, "p95": 13.0, "p99": 14.0},
        },
    }
    for alg in ("static", "dynamic", "slicex_ai"):
        sim = NetworkSliceSimulator(alg, stations)
        out = sim.step(
            tick=0,
            simulated_time_s=0.0,
            demand_by_tower=demand,
            forecasts_by_tower=forecasts,
            urllc_surge_towers={"gNB-1"},
        )
        assert out.usable_capacities["gNB-1"] == pytest.approx(86.0)
        assert out.usable_capacities["gNB-2"] == pytest.approx(100.0)
        assert len(out.isolation_leaks) == 1  # gNB-1 has unserved eMBB+mMTC > 4 Mbps
        assert out.isolation_leaks[0].leaked_mbit <= 0.85
        assert len(out.queue_states) == 6
