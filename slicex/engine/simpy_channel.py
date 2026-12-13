"""SimPy discrete-event packet queue model per tower and slice (PRD Section 12).

Implements:
- 0.5 s radio window partitioned into 25 subframes of 20 ms each
- 1,500-byte packets (0.012 Mbit/packet)
- Finite FIFO buffer with tail drop on arrival overflow
- Deadline drop when waiting exceeds slice max_tolerable_delay_ms
- Backlog carry-over across simulation ticks
- Exact conservation invariant:
  start_backlog + arrivals == served + dropped_buffer + dropped_deadline + end_backlog
- Analytical M/M/1 sanity reference (never replaces SimPy delay)
"""

from __future__ import annotations

import math
from collections import deque
from dataclasses import dataclass

import simpy

from slicex.models.config import PhysicsConstants
from slicex.models.entities import QueueState
from slicex.models.slice_types import SliceProfile
from slicex.models.units import mbps_to_mbit_per_duration, packet_size_mbit, transmission_time_ms


class ConservationError(RuntimeError):
    """Raised when queue mass conservation is violated."""


@dataclass
class _QueueEntry:
    arrival_ms: float
    remaining_mbit: float


def build_subframe_burst_weights(num_subframes: int, peak_factor: float) -> list[float]:
    """Build deterministic subframe arrival weights summing to 1.0."""
    if num_subframes <= 1 or peak_factor <= 1.0:
        return [1.0 / max(1, num_subframes)] * max(1, num_subframes)
    raw = []
    for i in range(num_subframes):
        phase = (i / max(1, num_subframes - 1)) * math.pi
        weight = 1.0 + (peak_factor - 1.0) * (math.sin(phase) ** 2)
        raw.append(weight)
    total = sum(raw)
    return [w / total for w in raw]


class SimPySliceQueue:
    """Discrete-event SimPy FIFO queue for one (tower, slice) channel."""

    def __init__(
        self,
        tower_id: str,
        profile: SliceProfile,
        physics: PhysicsConstants,
        conservation_tolerance_mbit: float = 1e-6,
    ) -> None:
        self.tower_id = tower_id
        self.profile = profile
        self.physics = physics
        self.tolerance = conservation_tolerance_mbit
        self._fifo: deque[_QueueEntry] = deque()
        self._backlog_mbit: float = 0.0
        self._clock_ms: float = 0.0
        self._burst_weights = build_subframe_burst_weights(
            physics.subframes_per_tick, physics.burst_shape_peak_factor
        )

    @property
    def backlog_mbit(self) -> float:
        return max(0.0, self._backlog_mbit)

    def reset(self) -> None:
        self._fifo.clear()
        self._backlog_mbit = 0.0
        self._clock_ms = 0.0

    def step_tick(
        self,
        tick: int,
        demand_mbps: float,
        allocated_mbps: float,
        extra_arrivals_mbit: float = 0.0,
        extra_interruption_ms: float = 0.0,
    ) -> QueueState:
        """Execute one tick (25 subframes x 20 ms) inside a SimPy Environment."""
        demand_mbps = max(0.0, float(demand_mbps))
        allocated_mbps = max(0.0, float(allocated_mbps))
        extra_arrivals_mbit = max(0.0, float(extra_arrivals_mbit))

        tick_s = self.physics.cell_tick_duration_s
        n_subframes = self.physics.subframes_per_tick
        subframe_ms = self.physics.subframe_duration_ms
        n_micro = self.physics.micro_slots_per_subframe
        slot_ms = subframe_ms / n_micro
        slot_s = slot_ms / 1000.0
        pkt_mbit = packet_size_mbit(self.physics.packet_size_bytes)

        start_backlog = self._backlog_mbit
        tick_demand_mbit = mbps_to_mbit_per_duration(demand_mbps, tick_s) + extra_arrivals_mbit

        served_mbit = 0.0
        dropped_buffer_mbit = 0.0
        dropped_deadline_mbit = 0.0
        delay_samples_ms: list[tuple[float, float]] = []  # (delay_ms, weight_mbit)

        tx_ms = (
            transmission_time_ms(self.physics.packet_size_bytes, allocated_mbps)
            if allocated_mbps > 0.0
            else self.profile.max_tolerable_delay_ms + self.profile.propagation_baseline_ms
        )

        # Effective service rate reduced fractionally if a handover interruption occurs inside this tick
        interruption_ms = max(0.0, min(tick_s * 1000.0, float(extra_interruption_ms)))
        effective_service_ratio = max(0.0, 1.0 - (interruption_ms / (tick_s * 1000.0)))

        env = simpy.Environment(initial_time=self._clock_ms)

        def _process_tick():
            nonlocal served_mbit, dropped_buffer_mbit, dropped_deadline_mbit
            base_ms = float(env.now)
            for sf in range(n_subframes):
                sf_start_ms = base_ms + sf * subframe_ms
                sf_arrival_mbit = tick_demand_mbit * self._burst_weights[sf]
                slot_arrival_mbit = sf_arrival_mbit / n_micro

                for _m in range(n_micro):
                    now_ms = sf_start_ms + _m * slot_ms

                    # 1. Expire packets waiting beyond slice max_tolerable_delay_ms
                    while self._fifo:
                        head = self._fifo[0]
                        wait_at_slot = now_ms - head.arrival_ms
                        if wait_at_slot > self.profile.max_tolerable_delay_ms:
                            self._fifo.popleft()
                            dropped_deadline_mbit += head.remaining_mbit
                            self._backlog_mbit -= head.remaining_mbit
                        else:
                            break

                    # 2. Enqueue new arrivals with finite buffer tail-drop
                    if slot_arrival_mbit > 0.0:
                        space_mbit = max(0.0, self.profile.buffer_limit_mbit - self._backlog_mbit)
                        admitted = min(slot_arrival_mbit, space_mbit)
                        tail_dropped = slot_arrival_mbit - admitted
                        if tail_dropped > 0.0:
                            dropped_buffer_mbit += tail_dropped
                        if admitted > 0.0:
                            self._fifo.append(_QueueEntry(arrival_ms=now_ms, remaining_mbit=admitted))
                            self._backlog_mbit += admitted

                    # 3. Serve FIFO up to allocated slot service capacity
                    service_budget = allocated_mbps * slot_s * effective_service_ratio
                    backlog_ahead_served = 0.0
                    while self._fifo and service_budget > 1e-12:
                        head = self._fifo[0]
                        serve_now = min(head.remaining_mbit, service_budget)
                        if head.arrival_ms >= now_ms - 1e-9:
                            q_wait_ms = (
                                ((backlog_ahead_served + 0.5 * serve_now) / allocated_mbps) * 1000.0
                                if allocated_mbps > 0
                                else 0.0
                            )
                        else:
                            q_wait_ms = max(0.0, now_ms - head.arrival_ms) + (
                                ((0.5 * serve_now) / allocated_mbps) * 1000.0 if allocated_mbps > 0 else 0.0
                            )

                        total_delay = (
                            self.profile.propagation_baseline_ms
                            + q_wait_ms
                            + tx_ms
                            + (interruption_ms if sf == 0 and _m == 0 else 0.0)
                        )
                        delay_samples_ms.append((total_delay, serve_now))

                        head.remaining_mbit -= serve_now
                        service_budget -= serve_now
                        served_mbit += serve_now
                        self._backlog_mbit -= serve_now
                        backlog_ahead_served += serve_now
                        if head.remaining_mbit <= 1e-12:
                            self._fifo.popleft()

            yield env.timeout(n_subframes * subframe_ms)

        env.process(_process_tick())
        env.run()

        self._clock_ms = float(env.now)
        self._backlog_mbit = max(0.0, sum(item.remaining_mbit for item in self._fifo))
        end_backlog = self._backlog_mbit

        # Strict conservation check
        lhs = start_backlog + tick_demand_mbit
        rhs = served_mbit + dropped_buffer_mbit + dropped_deadline_mbit + end_backlog
        conservation_error = abs(lhs - rhs)
        if conservation_error > self.tolerance:
            raise ConservationError(
                f"Conservation violated on {self.tower_id}/{self.profile.slice_id} tick={tick}: "
                f"lhs={lhs:.9f}, rhs={rhs:.9f}, diff={conservation_error:.9e}"
            )

        # Weighted delay quantiles for served traffic (single sort pass)
        if delay_samples_ms:
            ordered = sorted(delay_samples_ms, key=lambda x: x[0])
            total_w = sum(w for _, w in ordered)
            if total_w > 1e-12:
                mean_delay = sum(d * w for d, w in ordered) / total_w
                p95_delay, p99_delay = _weighted_quantiles_sorted(ordered, total_w, (0.95, 0.99))
            else:
                mean_delay = ordered[-1][0]
                p95_delay = ordered[-1][0]
                p99_delay = ordered[-1][0]
        elif (dropped_buffer_mbit + dropped_deadline_mbit) > 0.0:
            # All arriving/queued traffic was dropped due to zero allocation or deadline expiration
            penalty_delay = self.profile.propagation_baseline_ms + self.profile.max_tolerable_delay_ms + 10.0
            mean_delay = penalty_delay
            p95_delay = penalty_delay
            p99_delay = penalty_delay
        else:
            # Zero traffic arrived and zero backlog
            mean_delay = self.profile.propagation_baseline_ms
            p95_delay = self.profile.propagation_baseline_ms
            p99_delay = self.profile.propagation_baseline_ms

        total_dropped = dropped_buffer_mbit + dropped_deadline_mbit
        loss_denom = tick_demand_mbit + start_backlog
        packet_loss_rate = (total_dropped / loss_denom) if loss_denom > 1e-12 else 0.0
        packet_loss_rate = min(1.0, max(0.0, packet_loss_rate))

        # Analytical M/M/1 reference sanity estimate (PRD 12.5)
        effective_demand_mbps = demand_mbps + (extra_arrivals_mbit / tick_s)
        effective_alloc_mbps = allocated_mbps * effective_service_ratio
        lam = effective_demand_mbps / pkt_mbit
        mu = effective_alloc_mbps / pkt_mbit
        if mu > lam and effective_alloc_mbps > 0:
            mm1_delay_ms: float | None = self.profile.propagation_baseline_ms + (1.0 / (mu - lam)) * 1000.0
        else:
            mm1_delay_ms = None

        delivered_mbps = served_mbit / tick_s

        return QueueState(
            tower_id=self.tower_id,
            slice_id=self.profile.slice_id,
            tick=tick,
            start_backlog_mbit=round(start_backlog, 8),
            arrivals_mbit=round(tick_demand_mbit, 8),
            served_mbit=round(served_mbit, 8),
            dropped_buffer_mbit=round(dropped_buffer_mbit, 8),
            dropped_deadline_mbit=round(dropped_deadline_mbit, 8),
            end_backlog_mbit=round(end_backlog, 8),
            arrivals_packets=int(round(tick_demand_mbit / pkt_mbit)),
            served_packets=int(round(served_mbit / pkt_mbit)),
            dropped_buffer_packets=int(round(dropped_buffer_mbit / pkt_mbit)),
            dropped_deadline_packets=int(round(dropped_deadline_mbit / pkt_mbit)),
            mean_delay_ms=round(mean_delay, 4),
            p95_delay_ms=round(p95_delay, 4),
            p99_delay_ms=round(p99_delay, 4),
            mm1_reference_delay_ms=round(mm1_delay_ms, 4) if mm1_delay_ms is not None else None,
            delivered_throughput_mbps=round(delivered_mbps, 6),
            packet_loss_rate=round(packet_loss_rate, 6),
            conservation_error_mbit=conservation_error,
        )


def _weighted_quantiles_sorted(
    ordered: list[tuple[float, float]], total_w: float, quantiles: tuple[float, ...]
) -> tuple[float, ...]:
    """Compute multiple weighted quantiles in one linear scan over sorted (val, weight) pairs."""
    targets = [q * total_w for q in quantiles]
    results = [ordered[-1][0]] * len(targets)
    t_idx = 0
    acc = 0.0
    for val, w in ordered:
        acc += w
        while t_idx < len(targets) and acc >= targets[t_idx]:
            results[t_idx] = val
            t_idx += 1
        if t_idx >= len(targets):
            break
    return tuple(results)


def _weighted_quantile(samples: list[tuple[float, float]], q: float) -> float:
    """Compute exact weighted quantile for (value, weight) pairs."""
    ordered = sorted(samples, key=lambda x: x[0])
    total_w = sum(w for _, w in ordered)
    if total_w <= 0:
        return ordered[-1][0]
    return _weighted_quantiles_sorted(ordered, total_w, (q,))[0]
