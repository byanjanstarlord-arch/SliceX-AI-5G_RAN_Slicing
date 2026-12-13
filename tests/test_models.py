"""Phase 1 tests: unit conversions, slice profiles, and bounds validation."""

import math

import pytest

from slicex.models import (
    SLICE_ORDER,
    BaseStation,
    default_slice_profiles,
    validate_slice_profiles,
)
from slicex.models.units import (
    bits_to_mbit,
    bytes_to_bits,
    bytes_to_mbit,
    mb_per_s_to_mbps,
    mbit_over_duration_to_mbps,
    mbps_to_mbit_per_duration,
    mmtc_reports_to_mbps,
    packet_size_mbit,
    transmission_time_ms,
)


def test_unit_conversions_and_no_mbps_mbs_confusion() -> None:
    assert bytes_to_bits(1500) == 12000.0
    assert bits_to_mbit(1_000_000) == 1.0
    assert pytest.approx(bytes_to_mbit(1500), rel=1e-9) == 0.012
    assert pytest.approx(packet_size_mbit(1500), rel=1e-9) == 0.012
    assert pytest.approx(mbps_to_mbit_per_duration(20.0, 0.5), rel=1e-9) == 10.0
    assert pytest.approx(mbit_over_duration_to_mbps(10.0, 0.5), rel=1e-9) == 20.0
    assert mb_per_s_to_mbps(10.0) == 80.0
    assert pytest.approx(transmission_time_ms(1500, 12.0), rel=1e-9) == 1.0
    assert math.isinf(transmission_time_ms(1500, 0.0))
    # 20,000 devices * 0.5 reports/s * 4,000 bits = 40 Mbps
    assert pytest.approx(mmtc_reports_to_mbps(20_000, 0.5, 4000.0), rel=1e-9) == 40.0


def test_slice_profiles_keep_priority_sst_5qi_arp_separate() -> None:
    profiles = default_slice_profiles()
    assert tuple(profiles.keys()) == SLICE_ORDER
    u, e, m = profiles["URLLC"], profiles["eMBB"], profiles["mMTC"]
    assert (u.project_priority, u.sst, u.five_qi) == (1, 2, 82)
    assert (e.project_priority, e.sst, e.five_qi) == (2, 1, 6)
    assert (m.project_priority, m.sst, m.five_qi) == (3, 3, 9)
    assert u.arp_priority < e.arp_priority < m.arp_priority
    ok, errs = validate_slice_profiles(profiles, 100.0)
    assert ok and errs == []


def test_slice_profile_validation_flags_infeasible_aggregate_minimums() -> None:
    profiles = default_slice_profiles()
    profiles["URLLC"].guaranteed_min_mbps = 65.0
    ok, errs = validate_slice_profiles(profiles, 100.0)
    assert not ok
    assert any("exceed tower capacity" in err for err in errs)


def test_base_station_noisy_neighbour_capacity() -> None:
    st = BaseStation(station_id="gNB-1", name="Test", x=0.0, y=0.0, nominal_capacity_mbps=100.0)
    assert st.usable_capacity_mbps(0.86) == 100.0
    st.noisy_neighbour = True
    assert pytest.approx(st.usable_capacity_mbps(0.86), rel=1e-9) == 86.0
    st.capacity_factor = 0.0
    assert st.usable_capacity_mbps(0.86) == 0.0
