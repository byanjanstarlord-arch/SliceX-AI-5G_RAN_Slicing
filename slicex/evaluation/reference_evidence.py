"""Source-reported reference tables from PRD Section 30 / Judge Prep Guide.

CRITICAL INTEGRITY RULE:
These numbers represent the historical source PDF reference values only.
They are explicitly tagged `source_reference` and MUST NEVER be presented
as newly measured outputs from the rebuilt platform.
"""

from __future__ import annotations

from typing import Any


def get_source_reference_tables() -> dict[str, Any]:
    return {
        "data_origin": "source_reference_prd_section_30",
        "source_citation": "SliceX AI Complete PRD v2.0 (Section 30) & Judge Prep Guide (commit f7821f4)",
        "disclaimer": (
            "Source-reported reference benchmarks from the supplied PDFs. "
            "Compare against newly measured outputs below; never treat reference tables as live measurements."
        ),
        "city_cyclone_day_10seeds": [
            {"allocator": "Static slicing", "emergency_continuity_pct": 28.6, "emergency_p95_delay_ms": 20.4, "embb_demand_served_pct": 46.9, "mmtc_delivered_pct": 19.1},
            {"allocator": "Reactive Dynamic", "emergency_continuity_pct": 66.7, "emergency_p95_delay_ms": 10.6, "embb_demand_served_pct": 50.5, "mmtc_delivered_pct": 34.2},
            {"allocator": "SliceX AI", "emergency_continuity_pct": 98.9, "emergency_p95_delay_ms": 1.9, "embb_demand_served_pct": 57.2, "mmtc_delivered_pct": 32.9},
            {"allocator": "SliceX AI (rule-based forecast)", "emergency_continuity_pct": 97.2, "emergency_p95_delay_ms": 2.3, "embb_demand_served_pct": 57.2, "mmtc_delivered_pct": 32.9},
        ],
        "city_stress_ambulances_5seeds": [
            {"ambulances": 5, "static": 100.0, "dynamic": 98.1, "slicex_ai": 99.5},
            {"ambulances": 10, "static": 39.2, "dynamic": 75.1, "slicex_ai": 99.6},
            {"ambulances": 15, "static": 27.9, "dynamic": 66.1, "slicex_ai": 99.0},
            {"ambulances": 20, "static": 5.2, "dynamic": 52.6, "slicex_ai": 95.0},
            {"ambulances": 25, "static": 2.4, "dynamic": 28.4, "slicex_ai": 56.6},
        ],
        "cell_x1_x10_aggregate_30seeds": {
            "emergency_continuity_pct": {"static": 45.34, "dynamic": 59.74, "slicex_ai": 79.67},
            "longest_outage_s": {"static": 9.04, "dynamic": 4.71, "slicex_ai": 2.11},
            "urllc_p99_delay_ms": {"static": 16.75, "dynamic": 9.28, "slicex_ai": 5.06},
            "urllc_packet_loss_pct": {"static": 26.92, "dynamic": 4.15, "slicex_ai": 1.93},
            "embb_throughput_mbps": {"static": 161.23, "dynamic": 133.33, "slicex_ai": 121.15},
            "overall_sla_compliance_pct": {"static": 54.69, "dynamic": 60.43, "slicex_ai": 60.37},
            "jain_fairness_index": {"static": 0.957, "dynamic": 0.962, "slicex_ai": 0.937},
        },
        "cell_ablation_x2_x5_x6_30seeds": [
            {"variant": "Full SliceX AI", "continuity_pct": 77.06, "p95_urllc_delay_ms": 4.66},
            {"variant": "Median-only forecast (no P99)", "continuity_pct": 29.13, "p95_urllc_delay_ms": 7.43},
            {"variant": "No safety controller", "continuity_pct": 44.32, "p95_urllc_delay_ms": 8.14},
            {"variant": "No forecast (last observed demand)", "continuity_pct": 67.09, "p95_urllc_delay_ms": 7.48},
            {"variant": "No route pre-reservation", "continuity_pct": 77.06, "p95_urllc_delay_ms": 4.69},
            {"variant": "Equal slice weights", "continuity_pct": 77.06, "p95_urllc_delay_ms": 4.66},
        ],
        "cell_x1_x10_per_test_continuity": [
            {"test_id": "X1", "name": "Normal operation", "static": 99.44, "dynamic": 95.89, "slicex_ai": 99.44},
            {"test_id": "X2", "name": "Ambulance into congested cell", "static": 0.00, "dynamic": 60.98, "slicex_ai": 72.84},
            {"test_id": "X3", "name": "Surge waves", "static": 66.75, "dynamic": 79.74, "slicex_ai": 99.04},
            {"test_id": "X4", "name": "Single gNB failure", "static": 82.84, "dynamic": 77.25, "slicex_ai": 100.00},
            {"test_id": "X5", "name": "Moving ambulance handover", "static": 0.00, "dynamic": 62.46, "slicex_ai": 75.70},
            {"test_id": "X6", "name": "Combined crisis + failover", "static": 5.44, "dynamic": 12.98, "slicex_ai": 82.63},
            {"test_id": "X7", "name": "Stadium 4K surge", "static": 99.48, "dynamic": 96.15, "slicex_ai": 96.77},
            {"test_id": "X8", "name": "10,000-device IoT storm", "static": 99.48, "dynamic": 96.15, "slicex_ai": 99.17},
            {"test_id": "X9", "name": "Cascade 2-gNB outage", "static": 0.00, "dynamic": 14.56, "slicex_ai": 14.33},
            {"test_id": "X10", "name": "Noisy-neighbour interference", "static": 0.00, "dynamic": 1.27, "slicex_ai": 56.76},
        ],
    }
