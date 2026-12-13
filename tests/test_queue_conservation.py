"""Phase 2 tests: SimPy queue delay, finite buffer drops, deadline drops, and exact conservation."""


from slicex.engine.simpy_channel import SimPySliceQueue
from slicex.models.config import PhysicsConstants
from slicex.models.slice_types import default_slice_profiles


def test_queue_conservation_under_calm_and_overloaded_regimes() -> None:
    profiles = default_slice_profiles()
    physics = PhysicsConstants()
    q = SimPySliceQueue("gNB-1", profiles["URLLC"], physics)

    # 1. Calm regime: allocation > demand
    qs1 = q.step_tick(tick=0, demand_mbps=10.0, allocated_mbps=30.0)
    assert qs1.conservation_error_mbit < 1e-8
    assert qs1.packet_loss_rate == 0.0
    assert qs1.mean_delay_ms < 5.0
    assert qs1.mm1_reference_delay_ms is not None

    # 2. Extreme overload: demand >> allocation -> triggers deadline & tail drops
    for tick in range(1, 10):
        qs = q.step_tick(tick=tick, demand_mbps=60.0, allocated_mbps=8.0)
        lhs = qs.start_backlog_mbit + qs.arrivals_mbit
        rhs = qs.served_mbit + qs.dropped_buffer_mbit + qs.dropped_deadline_mbit + qs.end_backlog_mbit
        assert abs(lhs - rhs) < 1e-5
    assert qs.dropped_deadline_mbit + qs.dropped_buffer_mbit > 0.0
    assert qs.p95_delay_ms > 10.0
    assert qs.mm1_reference_delay_ms is None  # unstable mu <= lambda handled safely


def test_zero_allocation_drops_or_queues_with_exact_conservation() -> None:
    profiles = default_slice_profiles()
    physics = PhysicsConstants()
    q = SimPySliceQueue("gNB-1", profiles["URLLC"], physics)
    qs = q.step_tick(tick=0, demand_mbps=12.0, allocated_mbps=0.0)
    lhs = qs.start_backlog_mbit + qs.arrivals_mbit
    rhs = qs.served_mbit + qs.dropped_buffer_mbit + qs.dropped_deadline_mbit + qs.end_backlog_mbit
    assert abs(lhs - rhs) < 1e-6
    assert qs.served_mbit == 0.0
    assert qs.p95_delay_ms > profiles["URLLC"].max_tolerable_delay_ms
