"""Project-selected 5G slice profiles and validation (PRD Section 7.2)."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field, model_validator

SliceId = Literal["URLLC", "eMBB", "mMTC"]
SLICE_ORDER: tuple[SliceId, ...] = ("URLLC", "eMBB", "mMTC")


class SliceProfile(BaseModel):
    """Typed slice configuration keeping priority, SST, 5QI, and ARP strictly separate."""

    slice_id: SliceId
    display_name: str
    service_type: str
    # Distinct metadata fields per PRD 7.2 / FR-SL-002
    project_priority: int = Field(ge=1, le=10, description="Project scheduling priority (1 = highest)")
    sst: int = Field(ge=0, le=255, description="3GPP Slice/Service Type (SST)")
    five_qi: int = Field(ge=1, le=255, description="Project-selected 5QI metadata")
    arp_priority: int = Field(ge=1, le=15, description="Allocation and Retention Priority level")
    arp_preempt_capable: bool = False
    arp_preempt_vulnerable: bool = True

    # Delay & reliability SLA targets
    target_delay_ms: float = Field(gt=0)
    max_tolerable_delay_ms: float = Field(gt=0)
    target_reliability: float = Field(gt=0, le=1.0)

    # Bandwidth bounds & splits (on nominal 100 Mbps reference tower; minimums scale down if tower smaller)
    guaranteed_min_mbps: float = Field(ge=0)
    max_allocation_mbps: float = Field(gt=0)
    static_share: float = Field(ge=0.0, le=1.0)

    # Queue/radio abstraction parameters
    propagation_baseline_ms: float = Field(ge=0)
    buffer_limit_mbit: float = Field(gt=0)
    traffic_profile: str = ""
    is_project_selected_simulation_value: bool = True

    @model_validator(mode="after")
    def _validate_bounds(self) -> SliceProfile:
        if self.target_delay_ms > self.max_tolerable_delay_ms:
            raise ValueError(
                f"{self.slice_id}: target_delay_ms ({self.target_delay_ms}) > max_tolerable_delay_ms ({self.max_tolerable_delay_ms})"
            )
        if self.guaranteed_min_mbps > self.max_allocation_mbps:
            raise ValueError(
                f"{self.slice_id}: guaranteed_min_mbps ({self.guaranteed_min_mbps}) > max_allocation_mbps ({self.max_allocation_mbps})"
            )
        return self


def default_slice_profiles() -> dict[SliceId, SliceProfile]:
    """Return the PRD Section 7.2 project-selected simulation slice profiles."""
    return {
        "URLLC": SliceProfile(
            slice_id="URLLC",
            display_name="URLLC — Emergency & Critical",
            service_type="Ultra-Reliable Low-Latency Communications",
            project_priority=1,
            sst=2,
            five_qi=82,
            arp_priority=1,
            arp_preempt_capable=True,
            arp_preempt_vulnerable=False,
            target_delay_ms=5.0,
            max_tolerable_delay_ms=10.0,
            target_reliability=0.99999,
            guaranteed_min_mbps=20.0,
            max_allocation_mbps=90.0,
            static_share=0.25,
            propagation_baseline_ms=1.2,
            buffer_limit_mbit=2.0,
            traffic_profile="Ambulances (8.5 Mbps HD video + telemetry) and always-on critical V2X/hospital traffic",
        ),
        "eMBB": SliceProfile(
            slice_id="eMBB",
            display_name="eMBB — Enhanced Broadband",
            service_type="Enhanced Mobile Broadband",
            project_priority=2,
            sst=1,
            five_qi=6,
            arp_priority=5,
            arp_preempt_capable=False,
            arp_preempt_vulnerable=True,
            target_delay_ms=30.0,
            max_tolerable_delay_ms=80.0,
            target_reliability=0.99,
            guaranteed_min_mbps=30.0,
            max_allocation_mbps=90.0,
            static_share=0.60,
            propagation_baseline_ms=10.0,
            buffer_limit_mbit=15.0,
            traffic_profile="4K video streams, VR, cloud gaming, and mobile broadband users",
        ),
        "mMTC": SliceProfile(
            slice_id="mMTC",
            display_name="mMTC — Massive IoT",
            service_type="Massive Machine-Type Communications",
            project_priority=3,
            sst=3,
            five_qi=9,
            arp_priority=10,
            arp_preempt_capable=False,
            arp_preempt_vulnerable=True,
            target_delay_ms=100.0,
            max_tolerable_delay_ms=300.0,
            target_reliability=0.95,
            guaranteed_min_mbps=10.0,
            max_allocation_mbps=80.0,
            static_share=0.15,
            propagation_baseline_ms=20.0,
            buffer_limit_mbit=10.0,
            traffic_profile="Periodic IoT sensor reports (4,000 bits/report payload + signalling)",
        ),
    }


def validate_slice_profiles(
    profiles: dict[SliceId, SliceProfile],
    tower_capacity_mbps: float = 100.0,
) -> tuple[bool, list[str]]:
    """Validate aggregate slice profile constraints before simulation (FR-SL-004)."""
    errors: list[str] = []
    for sid in SLICE_ORDER:
        if sid not in profiles:
            errors.append(f"Missing required slice profile: {sid}")
    if errors:
        return False, errors

    static_sum = sum(profiles[sid].static_share for sid in SLICE_ORDER)
    if abs(static_sum - 1.0) > 1e-4:
        errors.append(f"Static shares must sum to 1.00 (got {static_sum:.4f})")

    min_sum = sum(profiles[sid].guaranteed_min_mbps for sid in SLICE_ORDER)
    if min_sum > tower_capacity_mbps + 1e-6:
        errors.append(
            f"Aggregate guaranteed minimums ({min_sum:.2f} Mbps) exceed tower capacity ({tower_capacity_mbps:.2f} Mbps)"
        )

    max_sum = sum(profiles[sid].max_allocation_mbps for sid in SLICE_ORDER)
    if max_sum < tower_capacity_mbps - 1e-6:
        errors.append(
            f"Aggregate max allocations ({max_sum:.2f} Mbps) are below tower capacity ({tower_capacity_mbps:.2f} Mbps)"
        )

    priorities = [profiles[sid].project_priority for sid in SLICE_ORDER]
    if len(set(priorities)) != len(priorities):
        errors.append("Project scheduling priorities must be unique across slices")

    return len(errors) == 0, errors
