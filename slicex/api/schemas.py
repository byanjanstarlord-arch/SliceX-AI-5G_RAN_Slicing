"""Typed Pydantic v2 request/response schemas for SliceX AI REST & WebSocket APIs."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field

from slicex.models.config import AblationFlags
from slicex.models.entities import AllocatorName, BaseStation, Scenario, Zone
from slicex.models.slice_types import SliceId, SliceProfile


class CityCompareRequest(BaseModel):
    scenario_id: str = "cyclone_day"
    seed: int = Field(default=42, ge=0, le=100_000)
    duration_ticks: int | None = Field(default=None, ge=8, le=240)
    allocators: list[AllocatorName] = Field(default_factory=lambda: ["static", "dynamic", "slicex_ai"])
    # Optional bounded What-If overrides
    ambulances_override: int | None = Field(default=None, ge=0, le=60)
    sum_hospital_damage_pct: float | None = Field(default=None, ge=0.0, le=100.0)
    jagamohan_damage_pct: float | None = Field(default=None, ge=0.0, le=100.0)
    embb_scale: float = Field(default=1.0, ge=0.1, le=5.0)
    iot_scale: float = Field(default=1.0, ge=0.1, le=5.0)
    ablations: AblationFlags = Field(default_factory=AblationFlags)
    custom_scenario: Scenario | None = None
    custom_zones: list[Zone] | None = None
    custom_stations: list[BaseStation] | None = None


class CityPreviewRequest(BaseModel):
    scenario: Scenario
    zones: list[Zone] | None = None
    stations: list[BaseStation] | None = None


class SaveScenarioRequest(BaseModel):
    scenario: Scenario
    zones: list[Zone] | None = None
    stations: list[BaseStation] | None = None


class FaultToggleRequest(BaseModel):
    fault: Literal[
        "urllc_burst",
        "embb_surge",
        "mmtc_storm",
        "noisy_neighbour",
        "cascade_failure",
        "scripted_x6",
    ]
    enabled: bool


class CellScenarioSelectRequest(BaseModel):
    scenario_id: str = "X6"
    num_gnbs: Literal[3, 10, 20] = 10
    seed: int = Field(default=42, ge=0, le=100_000)
    pre_reservation_enabled: bool = True


class AllocatorSelectRequest(BaseModel):
    allocator: AllocatorName


class SpeedControlRequest(BaseModel):
    interval_s: float = Field(default=0.9, ge=0.1, le=5.0)


class AmbulanceControlRequest(BaseModel):
    progress: float | None = Field(default=None, ge=0.0, le=1.0)
    auto_drive: bool | None = None
    pre_reservation_enabled: bool | None = None


class SliceProfilesUpdateRequest(BaseModel):
    profiles: dict[SliceId, SliceProfile]
    tower_capacity_mbps: float = Field(default=100.0, gt=0)


class BenchmarkRunRequest(BaseModel):
    seeds: int = Field(default=5, ge=1, le=30)
    num_gnbs: Literal[3, 10, 20] = 10
    include_ablations: bool = True
