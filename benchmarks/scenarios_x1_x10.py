"""X1-X10 Cell-Level Benchmark scenarios, 3/10/20 gNB topologies, and UE generator (PRD Sections 17 & 18)."""

from __future__ import annotations

import math
from typing import Literal

import numpy as np
from pydantic import BaseModel, Field

from slicex.engine.rng import SeededStreamManager
from slicex.models.entities import UE, BaseStation, DeviceType, MobilityProfile, TrafficProfile
from slicex.models.slice_types import SliceId

MAP_W = 1000.0
MAP_H = 800.0


class CellScenarioSpec(BaseModel):
    scenario_id: str
    name: str
    description: str
    what_it_tests: str
    num_gnbs: Literal[3, 10, 20] = 10
    num_ues: int = Field(default=105, ge=20, le=500)
    duration_ticks: int = Field(default=90, ge=15, le=500)
    warmup_ticks: int = Field(default=6, ge=0, le=50)
    urllc_burst_ticks: tuple[int, int] | None = None
    urllc_burst_mbps: float = 0.0
    surge_wave_period: int | None = None
    embb_surge_ticks: tuple[int, int] | None = None
    embb_surge_mbps: float = 0.0
    mmtc_storm_ticks: tuple[int, int] | None = None
    mmtc_storm_devices: int = 0
    noisy_neighbour_gnbs: list[str] = Field(default_factory=list)
    fail_gnbs_schedule: list[tuple[int, str]] = Field(default_factory=list)
    congested_target_gnb: str | None = None
    ambulance_speed_mps: float = 14.0


def build_cell_topology(num_gnbs: Literal[3, 10, 20] = 10, nominal_cap_mbps: float = 100.0) -> list[BaseStation]:
    """Build 3, 10, or 20 gNB sites on a 1000x800 m field with overlapping coverage."""
    if num_gnbs == 3:
        coords = [(250.0, 400.0, 340.0), (500.0, 400.0, 340.0), (750.0, 400.0, 340.0)]
    elif num_gnbs == 10:
        coords = [
            (180.0, 220.0, 270.0),
            (410.0, 200.0, 270.0),
            (650.0, 200.0, 270.0),
            (840.0, 240.0, 270.0),
            (210.0, 440.0, 270.0),
            (470.0, 420.0, 270.0),
            (720.0, 440.0, 270.0),
            (230.0, 640.0, 270.0),
            (520.0, 640.0, 270.0),
            (790.0, 630.0, 270.0),
        ]
    else:  # 20 gNBs (5 x 4 grid)
        coords = []
        for r in range(4):
            for c in range(5):
                x = 120.0 + c * 190.0
                y = 130.0 + r * 180.0
                coords.append((x, y, 220.0))

    stations = []
    for idx, (x, y, rad) in enumerate(coords):
        stations.append(
            BaseStation(
                station_id=f"cell-gNB-{idx + 1}",
                name=f"gNB-{idx + 1}",
                x=x,
                y=y,
                nominal_capacity_mbps=nominal_cap_mbps,
                coverage_radius_m=rad,
            )
        )
    return stations


def build_ambulance_waypoints(stations: list[BaseStation]) -> list[tuple[float, float]]:
    """Build a multi-tower route across the topology so UE-URLLC-1 crosses handovers."""
    if len(stations) == 3:
        return [(120.0, 400.0), (260.0, 400.0), (500.0, 400.0), (740.0, 400.0), (880.0, 400.0)]
    # Traverse across the middle-to-upper corridor of stations
    sorted_x = sorted(stations, key=lambda s: (s.x, s.y))
    picks = [sorted_x[0], sorted_x[len(sorted_x) // 3], sorted_x[(2 * len(sorted_x)) // 3], sorted_x[-1]]
    return [(max(40.0, picks[0].x - 60.0), picks[0].y)] + [(p.x, p.y) for p in picks] + [
        (min(MAP_W - 40.0, picks[-1].x + 50.0), picks[-1].y)
    ]


def generate_initial_ues(
    stations: list[BaseStation],
    num_ues: int,
    seed: int,
    ambulance_speed_mps: float = 14.0,
    congested_target_gnb: str | None = None,
) -> list[UE]:
    """Create 75-180 deterministic UEs across all 8 device classes plus UE-URLLC-1 ambulance."""
    rng = SeededStreamManager(seed).stream("cell_ue_init")
    waypoints = build_ambulance_waypoints(stations)
    ues: list[UE] = []

    # Dedicated ambulance UE-URLLC-1
    amb = UE(
        ue_id="UE-URLLC-1",
        device_type="ambulance",
        slice_id="URLLC",
        x=waypoints[0][0],
        y=waypoints[0][1],
        mobility=MobilityProfile(pattern="waypoint", speed_mps=ambulance_speed_mps, step_std_m=0.0),
        traffic=TrafficProfile(mean_mbps=9.5, burst_probability=0.22, burst_multiplier=2.1),
        route_waypoints=waypoints,
        route_progress=0.0,
    )
    ues.append(amb)

    device_catalog: list[tuple[DeviceType, SliceId, float, float, float, float]] = [
        # (type, slice, weight, mean_mbps, burst_prob, burst_mult)
        ("connected_vehicle", "URLLC", 0.08, 1.4, 0.15, 2.2),
        ("4k_video", "eMBB", 0.18, 4.8, 0.15, 1.7),
        ("vr", "eMBB", 0.09, 3.6, 0.18, 1.8),
        ("gaming", "eMBB", 0.12, 1.9, 0.15, 1.6),
        ("smartphone", "eMBB", 0.22, 1.4, 0.12, 1.5),
        ("crowd", "eMBB", 0.11, 1.2, 0.15, 1.8),
        ("iot_sensor", "mMTC", 0.20, 0.45, 0.20, 2.5),
    ]
    weights = np.array([d[2] for d in device_catalog])
    weights = weights / np.sum(weights)

    target_station = next((s for s in stations if s.station_id == congested_target_gnb), None)

    for idx in range(1, num_ues):
        choice_idx = int(rng.choice(len(device_catalog), p=weights))
        dtype, sl, _, mean_mbps, b_prob, b_mult = device_catalog[choice_idx]

        # Place ~35% near congested target station if specified (for X2)
        if target_station is not None and idx % 3 == 0 and sl != "URLLC":
            angle = float(rng.uniform(0, 2 * math.pi))
            rad = float(rng.uniform(10.0, target_station.coverage_radius_m * 0.65))
            ux = float(np.clip(target_station.x + rad * math.cos(angle), 25.0, MAP_W - 25.0))
            uy = float(np.clip(target_station.y + rad * math.sin(angle), 25.0, MAP_H - 25.0))
        else:
            st = stations[int(rng.integers(0, len(stations)))]
            angle = float(rng.uniform(0, 2 * math.pi))
            rad = float(rng.uniform(15.0, st.coverage_radius_m * 0.85))
            ux = float(np.clip(st.x + rad * math.cos(angle), 20.0, MAP_W - 20.0))
            uy = float(np.clip(st.y + rad * math.sin(angle), 20.0, MAP_H - 20.0))

        speed = 0.0 if dtype == "iot_sensor" else (8.0 if dtype == "connected_vehicle" else float(rng.uniform(1.0, 4.5)))
        pattern = "stationary" if dtype == "iot_sensor" else "random_walk"
        ues.append(
            UE(
                ue_id=f"UE-{sl}-{idx}",
                device_type=dtype,
                slice_id=sl,
                x=round(ux, 2),
                y=round(uy, 2),
                mobility=MobilityProfile(
                    pattern=pattern,  # type: ignore[arg-type]
                    speed_mps=speed,
                    heading_rad=float(rng.uniform(0, 2 * math.pi)),
                    step_std_m=2.0 if dtype != "iot_sensor" else 0.0,
                ),
                traffic=TrafficProfile(
                    mean_mbps=mean_mbps * float(rng.uniform(0.8, 1.25)),
                    burst_probability=b_prob,
                    burst_multiplier=b_mult,
                ),
            )
        )

    return ues


def builtin_x1_x10_scenarios(num_gnbs: Literal[3, 10, 20] = 10) -> dict[str, CellScenarioSpec]:
    """Return the ten X1-X10 benchmark scenarios (PRD Section 18.1)."""
    ue_count = 85 if num_gnbs == 3 else (110 if num_gnbs == 10 else 160)
    mid_gnb = "cell-gNB-2" if num_gnbs == 3 else "cell-gNB-6"
    fail_1 = "cell-gNB-2" if num_gnbs == 3 else "cell-gNB-6"
    fail_2 = "cell-gNB-3" if num_gnbs == 3 else "cell-gNB-5"

    return {
        "X1": CellScenarioSpec(
            scenario_id="X1",
            name="X1 Normal Operation",
            description="Ordinary mixed-slice network load without faults or extreme surges.",
            what_it_tests="Baseline behavior under ordinary load",
            num_gnbs=num_gnbs,
            num_ues=ue_count,
        ),
        "X2": CellScenarioSpec(
            scenario_id="X2",
            name="X2 Ambulance into Congested Cell",
            description="Emergency ambulance UE enters an already congested cell with high eMBB demand.",
            what_it_tests="Emergency UE enters an already congested serving cell",
            num_gnbs=num_gnbs,
            num_ues=ue_count + 15,
            urllc_burst_ticks=(4, 80),
            urllc_burst_mbps=24.0,
            embb_surge_ticks=(2, 82),
            embb_surge_mbps=55.0,
            congested_target_gnb=mid_gnb,
        ),
        "X3": CellScenarioSpec(
            scenario_id="X3",
            name="X3 Sudden Surge Waves",
            description="Repeated sharp wave surges across URLLC and eMBB slices.",
            what_it_tests="Repeated sudden demand surges",
            num_gnbs=num_gnbs,
            num_ues=ue_count,
            surge_wave_period=12,
            urllc_burst_mbps=24.0,
            embb_surge_mbps=45.0,
        ),
        "X4": CellScenarioSpec(
            scenario_id="X4",
            name="X4 Single gNB Failure",
            description="One base station drops to 0% capacity mid-run, forcing UE reassociation.",
            what_it_tests="Recovery and emergency continuity after one tower failure",
            num_gnbs=num_gnbs,
            num_ues=ue_count,
            urllc_burst_ticks=(3, 82),
            urllc_burst_mbps=16.0,
            fail_gnbs_schedule=[(8, fail_1)],
        ),
        "X5": CellScenarioSpec(
            scenario_id="X5",
            name="X5 Moving Ambulance Handover",
            description="UE-URLLC-1 travels at high speed across multiple cells under congested load.",
            what_it_tests="URLLC continuity during ambulance mobility and handover",
            num_gnbs=num_gnbs,
            num_ues=ue_count,
            urllc_burst_ticks=(3, 82),
            urllc_burst_mbps=20.0,
            embb_surge_ticks=(2, 82),
            embb_surge_mbps=45.0,
            ambulance_speed_mps=24.0,
        ),
        "X6": CellScenarioSpec(
            scenario_id="X6",
            name="X6 Combined Crisis + Failover",
            description="Overlapping URLLC ambulance surge, eMBB video burst, noisy neighbour, and gNB failover.",
            what_it_tests="Overlapping crisis conditions and critical tower failure",
            num_gnbs=num_gnbs,
            num_ues=ue_count + 10,
            urllc_burst_ticks=(4, 82),
            urllc_burst_mbps=22.0,
            embb_surge_ticks=(2, 82),
            embb_surge_mbps=48.0,
            noisy_neighbour_gnbs=["cell-gNB-1", fail_2],
            fail_gnbs_schedule=[(12, fail_1)],
        ),
        "X7": CellScenarioSpec(
            scenario_id="X7",
            name="X7 Stadium 4K Surge",
            description="Extreme eMBB 4K streaming burst while URLLC stays light.",
            what_it_tests="High eMBB demand with multiple users/streams",
            num_gnbs=num_gnbs,
            num_ues=min(180, ue_count + 40),
            embb_surge_ticks=(2, 85),
            embb_surge_mbps=85.0,
        ),
        "X8": CellScenarioSpec(
            scenario_id="X8",
            name="X8 10,000-Device IoT Storm",
            description="Massive 10,000-device mMTC reporting storm (4,000 bits/report).",
            what_it_tests="Large mMTC population/report storm",
            num_gnbs=num_gnbs,
            num_ues=ue_count,
            mmtc_storm_ticks=(2, 85),
            mmtc_storm_devices=10_000,
        ),
        "X9": CellScenarioSpec(
            scenario_id="X9",
            name="X9 Two-gNB Cascade Outage",
            description="Two adjacent gNBs fail in cascade under heavy crisis load, exhausting physical capacity.",
            what_it_tests="Severe multi-cell infrastructure failure",
            num_gnbs=num_gnbs,
            num_ues=ue_count + 20,
            urllc_burst_ticks=(3, 84),
            urllc_burst_mbps=26.0,
            embb_surge_ticks=(3, 84),
            embb_surge_mbps=50.0,
            fail_gnbs_schedule=[(6, fail_1), (14, fail_2)],
        ),
        "X10": CellScenarioSpec(
            scenario_id="X10",
            name="X10 Noisy-Neighbour Interference",
            description="Noisy-neighbour interference reduces usable capacity to 86% and causes URLLC isolation leak.",
            what_it_tests="Reduced usable capacity and isolation-leak model",
            num_gnbs=num_gnbs,
            num_ues=ue_count + 10,
            urllc_burst_ticks=(3, 84),
            urllc_burst_mbps=18.0,
            embb_surge_ticks=(2, 84),
            embb_surge_mbps=55.0,
            mmtc_storm_ticks=(2, 84),
            mmtc_storm_devices=10_000,
            noisy_neighbour_gnbs=[s.station_id for s in build_cell_topology(num_gnbs)[: max(2, num_gnbs // 2)]],
        ),
    }
