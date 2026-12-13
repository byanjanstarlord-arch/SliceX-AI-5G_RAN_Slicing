"""Canonical unit conversions for SliceX AI.

Canonical simulation units (PRD Section 7.3):
- Bandwidth / capacity / demand / allocation / throughput: Mbps (megabits/sec, 10^6 bits/s)
- Data volume / backlog / queue contents: Mbit (megabits, 10^6 bits)
- Packet size: bytes (1,500 bytes = 12,000 bits = 0.012 Mbit)
- Queue & delay timings: milliseconds (ms)
- City simulation step: 1.0 simulated minute (radio queue evaluation window 0.5 s)
- Cell simulation step: 0.5 simulated seconds (25 x 20 ms subframes)
"""

from __future__ import annotations

BYTES_PER_PACKET_DEFAULT = 1500
BITS_PER_BYTE = 8
BITS_PER_MBIT = 1_000_000.0


def bytes_to_bits(num_bytes: float) -> float:
    return float(num_bytes) * BITS_PER_BYTE


def bits_to_mbit(bits: float) -> float:
    return float(bits) / BITS_PER_MBIT


def bytes_to_mbit(num_bytes: float) -> float:
    return bytes_to_bits(num_bytes) / BITS_PER_MBIT


def mbit_to_bits(mbit: float) -> float:
    return float(mbit) * BITS_PER_MBIT


def packet_size_mbit(packet_bytes: int = BYTES_PER_PACKET_DEFAULT) -> float:
    """Convert packet size in bytes to Mbit (1,500 B -> 0.012 Mbit)."""
    return bytes_to_mbit(packet_bytes)


def mbps_to_mbit_per_duration(mbps: float, duration_s: float) -> float:
    """Volume in Mbit transferred over duration_s seconds at rate mbps."""
    if duration_s < 0:
        raise ValueError("duration_s must be non-negative")
    return float(mbps) * float(duration_s)


def mbit_over_duration_to_mbps(mbit: float, duration_s: float) -> float:
    """Average rate in Mbps for mbit transferred over duration_s seconds."""
    if duration_s <= 0:
        raise ValueError("duration_s must be positive")
    return float(mbit) / float(duration_s)


def transmission_time_ms(packet_bytes: int, rate_mbps: float) -> float:
    """Time in ms to transmit one packet of packet_bytes at rate_mbps."""
    if rate_mbps <= 0:
        return float("inf")
    mbit = bytes_to_mbit(packet_bytes)
    return (mbit / float(rate_mbps)) * 1000.0


def mmtc_reports_to_mbps(devices: float, reports_per_s: float, bits_per_report: float = 4000.0) -> float:
    """Convert mMTC device count * reports/s * bits/report into canonical Mbps."""
    if devices < 0 or reports_per_s < 0 or bits_per_report < 0:
        raise ValueError("mMTC traffic parameters must be non-negative")
    return (float(devices) * float(reports_per_s) * float(bits_per_report)) / BITS_PER_MBIT


def mb_per_s_to_mbps(mb_per_s: float) -> float:
    """Explicit helper converting megabytes/sec (MB/s) to megabits/sec (Mbps)."""
    return float(mb_per_s) * BITS_PER_BYTE
