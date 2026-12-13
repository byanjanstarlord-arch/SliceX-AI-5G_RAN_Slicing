"""Six built-in City Twin scenarios + validation, cloning, and versioning (PRD Section 10)."""

from __future__ import annotations

from slicex.models.entities import BaseStation, Scenario, ScenarioEvent, Zone


def builtin_city_scenarios() -> dict[str, Scenario]:
    """Return all six required built-in Bhubaneswar City Twin scenarios."""
    return {
        "cyclone_day": Scenario(
            scenario_id="cyclone_day",
            name="Cyclone Day — Multi-Zone Disaster",
            mode="city",
            version=1,
            description=(
                "Flagship disaster scenario combining ITER 4K storm streaming surge, "
                "40% capacity damage at Jagamohan Nagar tower, Rasulgarh 100k IoT flood storm, "
                "and 15 emergency ambulances converging on SUM Hospital and NH-16."
            ),
            duration_ticks=72,
            start_hour=14,
            seed=42,
            events=[
                ScenarioEvent(
                    event_id="evt-iter-4k",
                    event_type="streaming_burst",
                    target_zone_id="iter_campus",
                    start_tick=6,
                    ramp_ticks=4,
                    end_tick=30,
                    parameter_deltas={"streams_4k": 15_000},
                    description="ITER Campus students stream live cyclone updates in 4K (+15,000 streams).",
                ),
                ScenarioEvent(
                    event_id="evt-jagamohan-dmg",
                    event_type="tower_damage",
                    target_tower_id="gnb-jagamohan-nagar",
                    target_zone_id="iter_campus",
                    start_tick=18,
                    ramp_ticks=3,
                    end_tick=58,
                    parameter_deltas={"capacity_factor": 0.60},
                    description="Storm wind damage reduces Jagamohan Nagar tower to 60% usable capacity (40% loss).",
                ),
                ScenarioEvent(
                    event_id="evt-rasulgarh-iot",
                    event_type="iot_burst",
                    target_zone_id="rasulgarh",
                    start_tick=26,
                    ramp_ticks=4,
                    end_tick=54,
                    parameter_deltas={"iot_devices": 80_000, "reports_per_s": 0.2},
                    description="Rasulgarh flood & municipal sensors report in sync (100,000 IoT devices).",
                ),
                ScenarioEvent(
                    event_id="evt-sum-ambulances",
                    event_type="ambulance_burst",
                    target_zone_id="sum_hospital",
                    start_tick=34,
                    ramp_ticks=5,
                    end_tick=66,
                    parameter_deltas={"ambulances": 9},
                    description="Emergency ambulances converge on SUM Hospital (+9 -> 10 active ambulances).",
                ),
                ScenarioEvent(
                    event_id="evt-nh16-ambulances",
                    event_type="ambulance_burst",
                    target_zone_id="nh16_corridor",
                    start_tick=36,
                    ramp_ticks=4,
                    end_tick=66,
                    parameter_deltas={"ambulances": 5},
                    description="Emergency convoy along NH-16 Corridor (+5 active ambulances).",
                ),
            ],
            metadata={"is_flagship_judge_scenario": True},
        ),
        "ambulance_burst": Scenario(
            scenario_id="ambulance_burst",
            name="Ambulance Burst (SUM Hospital)",
            mode="city",
            version=1,
            description="Sudden emergency ambulance surge converging on SUM Hospital and NH-16.",
            duration_ticks=64,
            start_hour=15,
            seed=42,
            events=[
                ScenarioEvent(
                    event_id="evt-amb-sum",
                    event_type="ambulance_burst",
                    target_zone_id="sum_hospital",
                    start_tick=12,
                    ramp_ticks=4,
                    end_tick=50,
                    parameter_deltas={"ambulances": 9},
                    description="SUM Hospital ambulance surge (+9 -> 10 ambulances).",
                ),
                ScenarioEvent(
                    event_id="evt-amb-nh16",
                    event_type="ambulance_burst",
                    target_zone_id="nh16_corridor",
                    start_tick=16,
                    ramp_ticks=3,
                    end_tick=50,
                    parameter_deltas={"ambulances": 7},
                    description="NH-16 highway ambulance arrival (+7 ambulances).",
                ),
            ],
        ),
        "streaming_congestion": Scenario(
            scenario_id="streaming_congestion",
            name="4K Streaming Congestion",
            mode="city",
            version=1,
            description="Heavy eMBB 4K video surge in ITER Campus and City Centre.",
            duration_ticks=64,
            start_hour=19,
            seed=42,
            events=[
                ScenarioEvent(
                    event_id="evt-stream-iter",
                    event_type="streaming_burst",
                    target_zone_id="iter_campus",
                    start_tick=10,
                    ramp_ticks=4,
                    end_tick=48,
                    parameter_deltas={"streams_4k": 3_000},
                    description="ITER Campus +3,000 concurrent 4K streams exceeding static eMBB slice.",
                ),
                ScenarioEvent(
                    event_id="evt-stream-cc",
                    event_type="streaming_burst",
                    target_zone_id="city_centre",
                    start_tick=14,
                    ramp_ticks=4,
                    end_tick=48,
                    parameter_deltas={"streams_4k": 2_400},
                    description="City Centre +2,400 concurrent 4K streams exceeding static eMBB slice.",
                ),
            ],
        ),
        "iot_burst": Scenario(
            scenario_id="iot_burst",
            name="IoT Telemetry Storm",
            mode="city",
            version=1,
            description="Synchronized mMTC sensor reporting storm across Rasulgarh IoT Hub and Patia-Infocity IT Park.",
            duration_ticks=64,
            start_hour=11,
            seed=42,
            events=[
                ScenarioEvent(
                    event_id="evt-iot-rasulgarh",
                    event_type="iot_burst",
                    target_zone_id="rasulgarh",
                    start_tick=12,
                    ramp_ticks=3,
                    end_tick=48,
                    parameter_deltas={"iot_devices": 1_000, "reports_per_s": 0.02},
                    description="Rasulgarh IoT Hub surges (~46 Mbps mMTC telemetry).",
                ),
                ScenarioEvent(
                    event_id="evt-iot-patia",
                    event_type="iot_burst",
                    target_zone_id="patia_infocity",
                    start_tick=14,
                    ramp_ticks=3,
                    end_tick=48,
                    parameter_deltas={"iot_devices": 32_000, "reports_per_s": 0.14},
                    description="Patia-Infocity IT Park surges to 37,000 IoT sensors (~44 Mbps mMTC telemetry).",
                ),
            ],
        ),
        "population_surge": Scenario(
            scenario_id="population_surge",
            name="Festival / Population Surge",
            mode="city",
            version=1,
            description="Large crowd concentration in City Centre and Patia-Infocity raising mixed slice demand.",
            duration_ticks=64,
            start_hour=17,
            seed=42,
            events=[
                ScenarioEvent(
                    event_id="evt-pop-cc",
                    event_type="population_surge",
                    target_zone_id="city_centre",
                    start_tick=10,
                    ramp_ticks=5,
                    end_tick=52,
                    parameter_deltas={"population": 70_000, "active_share": 0.25, "streams_4k": 4_000},
                    description="City Centre crowd surge (+70,000 people, +25% active share).",
                ),
                ScenarioEvent(
                    event_id="evt-pop-sum",
                    event_type="ambulance_burst",
                    target_zone_id="sum_hospital",
                    start_tick=20,
                    ramp_ticks=3,
                    end_tick=52,
                    parameter_deltas={"ambulances": 4},
                    description="Standby medical emergencies (+4 ambulances).",
                ),
            ],
        ),
        "tower_failure": Scenario(
            scenario_id="tower_failure",
            name="Complete gNB Tower Failure",
            mode="city",
            version=1,
            description="Complete failure (0% capacity) at Kalinga Nagar tower forcing demand reassociation.",
            duration_ticks=64,
            start_hour=14,
            seed=42,
            events=[
                ScenarioEvent(
                    event_id="evt-fail-kalinga",
                    event_type="tower_failure",
                    target_tower_id="gnb-kalinga-nagar",
                    target_zone_id="sum_hospital",
                    start_tick=14,
                    ramp_ticks=1,
                    end_tick=46,
                    parameter_deltas={"capacity_factor": 0.0},
                    description="Kalinga Nagar gNB goes offline (0% capacity); demand reassociates to 2 nearest working towers.",
                ),
                ScenarioEvent(
                    event_id="evt-fail-amb",
                    event_type="ambulance_burst",
                    target_zone_id="sum_hospital",
                    start_tick=18,
                    ramp_ticks=3,
                    end_tick=50,
                    parameter_deltas={"ambulances": 5},
                    description="SUM Hospital ambulance surge during Kalinga Nagar outage (+5 ambulances).",
                ),
            ],
        ),
    }


def validate_scenario(
    scenario: Scenario,
    zones: list[Zone],
    stations: list[BaseStation],
) -> list[str]:
    """Validate tower IDs, zone IDs, time ranges, and event parameters (PRD Section 10.4)."""
    errors: list[str] = []
    zone_ids = {z.zone_id for z in zones}
    tower_ids = {s.station_id for s in stations}

    if scenario.duration_ticks < 4 or scenario.duration_ticks > 2000:
        errors.append("duration_ticks must be between 4 and 2000")

    for evt in scenario.events:
        if evt.target_zone_id and evt.target_zone_id not in zone_ids:
            errors.append(f"Event {evt.event_id}: unknown zone_id '{evt.target_zone_id}'")
        if evt.target_tower_id and evt.target_tower_id not in tower_ids:
            errors.append(f"Event {evt.event_id}: unknown tower_id '{evt.target_tower_id}'")
        if evt.start_tick >= scenario.duration_ticks:
            errors.append(f"Event {evt.event_id}: start_tick ({evt.start_tick}) >= duration_ticks ({scenario.duration_ticks})")
        if evt.end_tick is not None and evt.end_tick < evt.start_tick:
            errors.append(f"Event {evt.event_id}: end_tick ({evt.end_tick}) < start_tick ({evt.start_tick})")
        if evt.event_type in ("tower_damage", "tower_failure") and not evt.target_tower_id:
            errors.append(f"Event {evt.event_id}: {evt.event_type} requires target_tower_id")
        if evt.event_type in ("tower_damage", "tower_failure"):
            cf = evt.parameter_deltas.get("capacity_factor", 0.0 if evt.event_type == "tower_failure" else 0.6)
            if cf < 0.0 or cf > 1.5:
                errors.append(f"Event {evt.event_id}: capacity_factor ({cf}) out of [0, 1.5]")
    return errors
