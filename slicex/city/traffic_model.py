"""ZoneTrafficModel: monotonic zone-to-slice demand formulas & seeded AR(1) burst (PRD Section 9)."""

from __future__ import annotations

import numpy as np

from slicex.models.config import PhysicsConstants
from slicex.models.entities import Zone, ZoneType
from slicex.models.slice_types import SliceId
from slicex.models.units import mmtc_reports_to_mbps


def critical_rate_per_1k(zone_type: ZoneType) -> float:
    """Always-on critical URLLC traffic per 1,000 population (PRD Section 9.1)."""
    if zone_type == "hospital":
        return 0.25
    if zone_type == "highway":
        return 0.12
    return 0.04


class ZoneTrafficModel:
    """Converts zone parameters, time-of-day, and seeded AR(1) burst into slice Mbps."""

    def __init__(self, physics: PhysicsConstants | None = None) -> None:
        self.physics = physics or PhysicsConstants()

    def compute_demand(
        self,
        zone_type: ZoneType,
        population: float,
        active_share: float,
        streams_4k: float,
        iot_devices: float,
        reports_per_s: float,
        ambulances: float,
        tod_factor: float,
        burst_multiplier: float = 1.0,
    ) -> dict[SliceId, float]:
        """Compute canonical per-slice demand in Mbps using exact PRD Section 9.1 equations."""
        population = max(0.0, float(population))
        active_share = max(0.0, min(1.0, float(active_share)))
        streams_4k = max(0.0, float(streams_4k))
        iot_devices = max(0.0, float(iot_devices))
        reports_per_s = max(0.0, float(reports_per_s))
        ambulances = max(0.0, float(ambulances))
        tod_factor = max(0.0, float(tod_factor))
        burst_multiplier = max(0.0, float(burst_multiplier))

        # URLLC: ambulances * 8.5 Mbps + always-on critical traffic scaled by time of day
        always_on_critical = (population / 1000.0) * critical_rate_per_1k(zone_type) * tod_factor
        urllc_mbps = (ambulances * 8.5 + always_on_critical) * burst_multiplier

        # eMBB: (4K streams * 25 Mbps + other active users * 0.5 Mbps) / 1000
        active_users = population * active_share * tod_factor
        other_active = max(0.0, active_users - streams_4k)
        embb_mbps = ((streams_4k * 25.0 + other_active * 0.5) / 1000.0) * burst_multiplier

        # mMTC: devices * reports/s * 4,000 bits/report converted to Mbps, scaled by tod & burst
        mmtc_mbps = mmtc_reports_to_mbps(iot_devices, reports_per_s, bits_per_report=4000.0) * tod_factor * burst_multiplier

        return {
            "URLLC": round(urllc_mbps, 6),
            "eMBB": round(embb_mbps, 6),
            "mMTC": round(mmtc_mbps, 6),
        }

    def compute_normal_baseline(self, zone: Zone, hour_of_day: int) -> dict[SliceId, float]:
        """Baseline expected demand at the given hour without scenario perturbations or burst."""
        tod = zone.tod_curve[int(hour_of_day) % 24]
        return self.compute_demand(
            zone_type=zone.zone_type,
            population=zone.population,
            active_share=zone.active_share,
            streams_4k=zone.streams_4k,
            iot_devices=zone.iot_devices,
            reports_per_s=zone.reports_per_s,
            ambulances=zone.ambulances,
            tod_factor=tod,
            burst_multiplier=1.0,
        )

    def next_ar1_burst(self, prev_state: float, rng: np.random.Generator) -> tuple[float, float]:
        """Advance AR(1) burst state: 0.70 * prev + N(0, noise_std), clipped explicitly."""
        rho = self.physics.city_ar1_rho
        noise = float(rng.normal(0.0, self.physics.city_ar1_noise_std))
        new_state = rho * float(prev_state) + noise
        mult = float(
            np.clip(
                1.0 + new_state,
                self.physics.city_ar1_clip_low,
                self.physics.city_ar1_clip_high,
            )
        )
        # Keep bounded AR(1) state consistent with clipped multiplier
        bounded_state = mult - 1.0
        return bounded_state, mult
