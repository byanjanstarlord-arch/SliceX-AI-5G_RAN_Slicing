"""Centralized simulation, physics, LP, safety, and ML configuration."""

from __future__ import annotations

from pydantic import BaseModel, Field


class PhysicsConstants(BaseModel):
    """Module-level shared physics constants applied identically to all allocators."""

    nominal_tower_capacity_mbps: float = Field(default=100.0, gt=0)
    packet_size_bytes: int = Field(default=1500, gt=0)
    cell_tick_duration_s: float = Field(default=0.5, gt=0)
    subframes_per_tick: int = Field(default=25, ge=1)
    subframe_duration_ms: float = Field(default=20.0, gt=0)
    micro_slots_per_subframe: int = Field(default=4, ge=1)
    burst_shape_peak_factor: float = Field(default=1.15, ge=1.0, le=3.0)

    # Noisy-neighbour & cross-slice isolation leak assumptions (PRD 11.3, 11.4)
    noisy_neighbour_usable_factor: float = Field(default=0.86, gt=0, le=1.0)
    isolation_leak_threshold_mbps: float = Field(default=4.0, ge=0)
    isolation_leak_rate_mbit_per_mbps: float = Field(default=0.012, ge=0)
    isolation_leak_cap_mbit_per_tick: float = Field(default=0.85, ge=0)

    # Ambulance handover & pre-reservation assumptions (PRD 16.6)
    ambulance_pre_reserve_mbps: float = Field(default=36.0, ge=0)
    handover_break_with_prereserve_ms: float = Field(default=2.0, ge=0)
    handover_break_without_prereserve_ms: float = Field(default=18.0, ge=0)

    # Emergency continuity SLA thresholds (PRD 12.3)
    urllc_sla_max_delay_ms: float = Field(default=10.0, gt=0)
    urllc_sla_max_loss_rate: float = Field(default=0.005, ge=0, le=1.0)  # < 0.5%

    # City AR(1) burst parameters (PRD 9.3)
    city_ar1_rho: float = Field(default=0.70, ge=0.0, lt=1.0)
    city_ar1_noise_std: float = Field(default=0.09, ge=0.0, le=0.5)
    city_ar1_clip_low: float = Field(default=0.65, gt=0.0)
    city_ar1_clip_high: float = Field(default=1.65, gt=1.0)

    # City eMBB steering (PRD 16.5)
    embb_steering_cost_factor: float = Field(default=1.25, ge=1.0)
    embb_steering_start_tick: int = Field(default=3, ge=0)
    embb_steering_max_fraction: float = Field(default=0.45, ge=0.0, le=1.0)


class LPConfig(BaseModel):
    """Configurable LP objective weights and risk target thresholds (PRD 15.3)."""

    w_urllc: float = Field(default=100.0, gt=0)
    w_embb: float = Field(default=10.0, gt=0)
    w_mmtc: float = Field(default=4.0, gt=0)
    lambda_surplus: float = Field(default=0.5, ge=0)
    lambda_churn: float = Field(default=0.25, ge=0)
    urllc_p90_surge_threshold_mbps: float = Field(default=19.0, ge=0)
    backlog_drain_factor: float = Field(default=1.15, ge=1.0)
    dynamic_urllc_headroom: float = Field(default=1.05, ge=1.0)
    dynamic_embb_weight: float = Field(default=1.8, gt=0)
    dynamic_mmtc_weight: float = Field(default=1.0, gt=0)


class AblationFlags(BaseModel):
    """Ablation toggles allowing single-component removal experiments (PRD 18.3, 19.3)."""

    no_forecast: bool = False
    median_only_forecast: bool = False
    no_safety_controller: bool = False
    no_route_prereservation: bool = False
    equal_slice_weights: bool = False
    no_embb_steering: bool = False
    rule_based_forecast: bool = False


class SimulationConfig(BaseModel):
    """Top-level configuration bundled with every simulation run."""

    physics: PhysicsConstants = Field(default_factory=PhysicsConstants)
    lp: LPConfig = Field(default_factory=LPConfig)
    ablations: AblationFlags = Field(default_factory=AblationFlags)
    warmup_ticks: int = Field(default=4, ge=0)
    conservation_tolerance_mbit: float = Field(default=1e-6, gt=0)
