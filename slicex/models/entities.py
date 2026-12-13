"""Core typed domain entities for SliceX AI (PRD Section 7.1)."""

from __future__ import annotations

import math
from typing import Any, Literal

from pydantic import BaseModel, Field

from slicex.models.slice_types import SliceId

DeviceType = Literal[
    "4k_video",
    "gaming",
    "vr",
    "crowd",
    "iot_sensor",
    "connected_vehicle",
    "smartphone",
    "ambulance",
]

LinkState = Literal["ALIVE", "DEGRADED", "LOST", "UNCOVERED"]
ZoneType = Literal["hospital", "campus", "iot_hub", "city_centre", "it_park", "highway"]
AllocatorName = Literal["static", "dynamic", "slicex_ai"]
EventClass = Literal[
    "normal",
    "emergency",
    "streaming_burst",
    "iot_burst",
    "population_surge",
    "tower_failure",
    "combined",
]


class BaseStation(BaseModel):
    """5G gNB / tower site model shared between City Twin and Cell-Level Lab."""

    station_id: str
    name: str
    x: float
    y: float
    nominal_capacity_mbps: float = Field(default=100.0, gt=0)
    capacity_factor: float = Field(default=1.0, ge=0.0, le=2.0)
    coverage_radius_m: float = Field(default=280.0, gt=0)
    noisy_neighbour: bool = False
    active: bool = True
    supported_slices: list[SliceId] = Field(default_factory=lambda: ["URLLC", "eMBB", "mMTC"])
    zone_id: str | None = None
    pre_reserved_urllc_mbps: float = Field(default=0.0, ge=0.0)
    current_associations: list[str] = Field(default_factory=list)
    previous_allocation: dict[SliceId, float] = Field(
        default_factory=lambda: {"URLLC": 25.0, "eMBB": 60.0, "mMTC": 15.0}
    )

    def usable_capacity_mbps(self, noisy_factor: float = 0.86) -> float:
        if not self.active or self.capacity_factor <= 0.0:
            return 0.0
        base = self.nominal_capacity_mbps * self.capacity_factor
        return base * noisy_factor if self.noisy_neighbour else base

    def distance_to(self, x: float, y: float) -> float:
        return math.hypot(self.x - x, self.y - y)


class MobilityProfile(BaseModel):
    pattern: Literal["waypoint", "random_walk", "commute", "stationary"] = "random_walk"
    speed_mps: float = Field(default=2.0, ge=0.0)
    heading_rad: float = 0.0
    step_std_m: float = Field(default=3.0, ge=0.0)


class TrafficProfile(BaseModel):
    mean_mbps: float = Field(default=1.0, ge=0.0)
    burst_probability: float = Field(default=0.1, ge=0.0, le=1.0)
    burst_multiplier: float = Field(default=2.0, ge=1.0)


class UE(BaseModel):
    """User Equipment (UE) entity used primarily in the Cell-Level Lab."""

    ue_id: str
    device_type: DeviceType
    slice_id: SliceId
    x: float
    y: float
    mobility: MobilityProfile = Field(default_factory=MobilityProfile)
    traffic: TrafficProfile = Field(default_factory=TrafficProfile)
    serving_gnb_id: str | None = None
    next_target_gnb_id: str | None = None
    route_waypoints: list[tuple[float, float]] = Field(default_factory=list)
    route_progress: float = Field(default=0.0, ge=0.0, le=1.0)
    link_state: LinkState = "ALIVE"
    current_demand_mbps: float = Field(default=0.0, ge=0.0)
    handover_in_progress: bool = False
    handover_interruption_ms: float = Field(default=0.0, ge=0.0)


class Zone(BaseModel):
    """Bhubaneswar schematic city zone with editable illustrative parameters."""

    zone_id: str
    name: str
    zone_type: ZoneType
    x: float
    y: float
    width: float
    height: float
    home_towers: list[str]
    population: int = Field(ge=0)
    active_share: float = Field(ge=0.0, le=1.0)
    streams_4k: int = Field(ge=0)
    iot_devices: int = Field(ge=0)
    reports_per_s: float = Field(ge=0.0)
    ambulances: int = Field(ge=0)
    tod_curve: list[float] = Field(min_length=24, max_length=24)
    is_synthetic: bool = True


class ScenarioEvent(BaseModel):
    """Timed scenario perturbation for City Twin or Cell-Level Lab."""

    event_id: str
    event_type: Literal[
        "ambulance_burst",
        "streaming_burst",
        "iot_burst",
        "population_surge",
        "tower_damage",
        "tower_failure",
        "noisy_neighbour",
    ]
    target_zone_id: str | None = None
    target_tower_id: str | None = None
    start_tick: int = Field(ge=0)
    ramp_ticks: int = Field(default=1, ge=1)
    end_tick: int | None = Field(default=None, ge=0)
    parameter_deltas: dict[str, float] = Field(default_factory=dict)
    description: str = ""


class Scenario(BaseModel):
    """Versioned scenario definition."""

    scenario_id: str
    name: str
    mode: Literal["city", "cell"]
    version: int = 1
    description: str
    duration_ticks: int = Field(default=72, ge=1, le=2000)
    start_hour: int = Field(default=14, ge=0, le=23)
    seed: int = 42
    events: list[ScenarioEvent] = Field(default_factory=list)
    metadata: dict[str, Any] = Field(default_factory=dict)


class ReassociationRecord(BaseModel):
    zone_id: str
    failed_tower_id: str
    target_towers: list[str]
    reassigned_share: float
    unmet_share: float = 0.0


class ZoneSnapshot(BaseModel):
    zone_id: str
    population: float
    active_users: float
    streams_4k: float
    iot_devices: float
    reports_per_s: float
    ambulances: float
    burst_multiplier: float
    tod_factor: float
    demand_mbps: dict[SliceId, float]
    serving_towers: list[str]
    true_event_label: EventClass


class TraceTick(BaseModel):
    """Immutable per-tick city trace consumed identically by all allocators."""

    tick: int
    simulated_time_min: float
    hour_of_day: int
    tower_demands: dict[str, dict[SliceId, float]]
    tower_capacity_factors: dict[str, float]
    tower_noisy_neighbour: dict[str, bool]
    zone_serving_towers: dict[str, list[str]]
    zone_snapshots: dict[str, ZoneSnapshot]
    reassociations: list[ReassociationRecord] = Field(default_factory=list)
    emergency_declared: bool = False


class QueueState(BaseModel):
    """Per-tower, per-slice SimPy queue result with strict conservation fields."""

    tower_id: str
    slice_id: SliceId
    tick: int
    start_backlog_mbit: float
    arrivals_mbit: float
    served_mbit: float
    dropped_buffer_mbit: float
    dropped_deadline_mbit: float
    end_backlog_mbit: float
    arrivals_packets: int
    served_packets: int
    dropped_buffer_packets: int
    dropped_deadline_packets: int
    mean_delay_ms: float
    p95_delay_ms: float
    p99_delay_ms: float
    mm1_reference_delay_ms: float | None
    delivered_throughput_mbps: float
    packet_loss_rate: float
    conservation_error_mbit: float


class SafetyOverrideRecord(BaseModel):
    tower_id: str
    tick: int
    lp_urllc_mbps: float
    required_floor_mbps: float
    deficit_mbps: float
    shifted_from_embb_mbps: float
    shifted_from_mmtc_mbps: float
    pre_allocation: dict[SliceId, float]
    post_allocation: dict[SliceId, float]
    remaining_deficit_mbps: float
    feasible: bool
    reason: str
    explanation: str


class AllocationDecision(BaseModel):
    tower_id: str
    tick: int
    usable_capacity_mbps: float
    targets_mbps: dict[SliceId, float]
    actual_demand_mbps: dict[SliceId, float]
    previous_allocation_mbps: dict[SliceId, float]
    raw_lp_allocation_mbps: dict[SliceId, float]
    final_allocation_mbps: dict[SliceId, float]
    policy_name: str
    risk_target_reasons: dict[SliceId, str] = Field(default_factory=dict)
    lp_status: str = "not_applicable"
    lp_objective_value: float | None = None
    lp_objective_terms: dict[str, float] = Field(default_factory=dict)
    lp_slack: dict[str, dict[SliceId, float]] = Field(default_factory=dict)
    lp_solve_time_ms: float = 0.0
    safety_override: SafetyOverrideRecord | None = None
    required_floor_mbps: float = 0.0
    fallback_used: bool = False
    fallback_reason: str | None = None
    feasible: bool = True
    infeasible_reason: str | None = None
    explanation: str = ""


class SteeringAction(BaseModel):
    tick: int
    source_tower_id: str
    target_tower_id: str
    steered_mbps: float
    target_cost_mbps: float
    source_headroom_before_mbps: float
    source_headroom_after_mbps: float = 0.0
    target_headroom_before_mbps: float
    target_headroom_after_mbps: float
    reason: str


class DecisionRecord(BaseModel):
    """Judge Mode & Decision Explorer record schema (PRD Section 21.3)."""

    decision_id: str
    tick: int
    simulated_time: str
    zone_id: str
    tower_id: str
    usable_capacity_mbps: float = 0.0
    event_detected: dict[str, Any]
    forecast: dict[str, Any]
    risk_target: dict[str, Any]
    previous_allocation: dict[SliceId, float]
    lp_allocation: dict[str, Any]
    safety_action: dict[str, Any]
    final_allocation: dict[SliceId, float]
    steering_action: dict[str, Any] | None = None
    outcome: dict[str, Any]
    explanation: str


class IsolationLeakRecord(BaseModel):
    tower_id: str
    tick: int
    unserved_embb_mmtc_mbps: float
    triggering_overflow_mbps: float
    leaked_mbit: float
    cap_reached: bool


class SimulationEvent(BaseModel):
    event_id: str
    tick: int
    simulated_time_s: float
    event_class: Literal[
        "Mobility",
        "Traffic",
        "Admission",
        "Allocation",
        "Queue",
        "Infrastructure",
        "City",
        "SLA",
    ]
    event_type: str
    entity_id: str
    payload: dict[str, Any] = Field(default_factory=dict)
    severity: Literal["info", "warning", "critical"] = "info"


class ModelArtifactMetadata(BaseModel):
    model_id: str
    model_role: Literal["city_event_classifier", "city_quantile_forecaster", "cell_quantile_forecaster"]
    version: str
    algorithm: str
    checksum_sha256: str
    feature_schema_version: str
    feature_names: list[str]
    training_trace_ids: list[str] = Field(default_factory=list)
    training_rows: int = 0
    git_commit: str = "unknown"
    trained_at_utc: str
    library_versions: dict[str, str] = Field(default_factory=dict)
    evaluation_metrics: dict[str, Any] = Field(default_factory=dict)
    promotion_status: Literal["promoted", "rejected", "baseline_fallback"] = "promoted"
    artifact_path: str
