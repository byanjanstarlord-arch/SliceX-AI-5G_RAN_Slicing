"""Common typed allocator interface shared by Static, Dynamic, and SliceX AI."""

from __future__ import annotations

from abc import ABC, abstractmethod

from pydantic import BaseModel, Field

from slicex.models.config import SimulationConfig
from slicex.models.entities import AllocationDecision
from slicex.models.slice_types import SLICE_ORDER, SliceId, SliceProfile


class AllocationContext(BaseModel):
    """Inputs provided identically through the shared network engine."""

    tower_id: str
    tick: int
    usable_capacity_mbps: float
    nominal_capacity_mbps: float
    profiles: dict[SliceId, SliceProfile]
    previous_allocation_mbps: dict[SliceId, float]
    last_observed_demand_mbps: dict[SliceId, float]
    current_backlog_mbit: dict[SliceId, float]
    forecasts: dict[SliceId, dict[str, float]] = Field(default_factory=dict)
    forecast_source: str = "ml"
    actual_demand_mbps: dict[SliceId, float] = Field(default_factory=dict)
    urllc_surge_flagged: bool = False
    pre_reserved_urllc_mbps: float = 0.0
    tick_duration_s: float = 0.5
    config: SimulationConfig = Field(default_factory=SimulationConfig)


def compute_effective_bounds(
    usable_capacity_mbps: float,
    profiles: dict[SliceId, SliceProfile],
) -> tuple[dict[SliceId, float], dict[SliceId, float], float]:
    """Scale slice minimums proportionally if tower usable capacity is below sum of minimums.

    Returns (eff_min, eff_max, min_shortfall_mbps).
    """
    if usable_capacity_mbps <= 0.0:
        zeros = {s: 0.0 for s in SLICE_ORDER}
        return zeros, zeros, sum(profiles[s].guaranteed_min_mbps for s in SLICE_ORDER)

    raw_mins = {s: profiles[s].guaranteed_min_mbps for s in SLICE_ORDER}
    sum_mins = sum(raw_mins.values())
    if sum_mins > usable_capacity_mbps and sum_mins > 0:
        scale = usable_capacity_mbps / sum_mins
        eff_min = {s: raw_mins[s] * scale for s in SLICE_ORDER}
        shortfall = sum_mins - usable_capacity_mbps
    else:
        eff_min = dict(raw_mins)
        shortfall = 0.0

    eff_max = {
        s: min(profiles[s].max_allocation_mbps, usable_capacity_mbps)
        for s in SLICE_ORDER
    }
    for s in SLICE_ORDER:
        eff_max[s] = max(eff_max[s], eff_min[s])
    return eff_min, eff_max, shortfall


class BaseAllocator(ABC):
    """Abstract base class for all 5G RAN slice allocators."""

    name: str

    @abstractmethod
    def allocate(self, ctx: AllocationContext) -> AllocationDecision:
        """Compute per-slice Mbps allocations for one tower on one tick."""
