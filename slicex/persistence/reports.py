"""Reproducible ReportLab PDF, CSV, and JSON report generation (PRD Section 22.7 & 24.1)."""

from __future__ import annotations

import csv
import hashlib
import io
import json
from pathlib import Path
from typing import Any

from reportlab.lib import colors
from reportlab.lib.pagesizes import letter
from reportlab.lib.styles import getSampleStyleSheet
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle


def _sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def generate_city_comparison_csv(comparison: dict[str, Any]) -> str:
    """Export per-tick, per-allocator city comparison timeline as CSV."""
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(
        [
            "comparison_id",
            "scenario_id",
            "seed",
            "trace_hash",
            "allocator",
            "tick",
            "simulated_time",
            "tower_id",
            "usable_capacity_mbps",
            "urllc_demand_mbps",
            "embb_demand_mbps",
            "mmtc_demand_mbps",
            "urllc_alloc_mbps",
            "embb_alloc_mbps",
            "mmtc_alloc_mbps",
            "urllc_p95_delay_ms",
            "urllc_loss_pct",
            "embb_delivered_mbps",
            "mmtc_delivered_mbps",
            "ambulance_sla_ok",
        ]
    )
    sc_id = comparison.get("scenario", {}).get("scenario_id", "")
    seed = comparison.get("scenario", {}).get("seed", "")
    thash = comparison.get("trace_hash", "")
    cmp_id = comparison.get("comparison_id", "")

    for alg_name, run_data in comparison.get("runs", {}).items():
        for t_row in run_data.get("timeline", []):
            for tid, tw in t_row.get("towers", {}).items():
                raw_d = tw.get("raw_demand_mbps", {})
                alloc = tw.get("allocation_mbps", {})
                writer.writerow(
                    [
                        cmp_id,
                        sc_id,
                        seed,
                        thash,
                        alg_name,
                        t_row.get("tick"),
                        t_row.get("simulated_time"),
                        tid,
                        tw.get("usable_capacity_mbps"),
                        raw_d.get("URLLC"),
                        raw_d.get("eMBB"),
                        raw_d.get("mMTC"),
                        alloc.get("URLLC"),
                        alloc.get("eMBB"),
                        alloc.get("mMTC"),
                        tw.get("urllc_p95_delay_ms"),
                        tw.get("urllc_loss_pct"),
                        tw.get("embb_delivered_mbps"),
                        tw.get("mmtc_delivered_mbps"),
                        t_row.get("ambulance_sla_ok"),
                    ]
                )
    return buf.getvalue()


def generate_city_comparison_pdf(
    comparison: dict[str, Any],
    provenance: dict[str, Any],
    out_path: str | Path,
) -> tuple[Path, str]:
    """Build a printable PDF report with metrics, trade-offs, decisions, and provenance."""
    target = Path(out_path)
    target.parent.mkdir(parents=True, exist_ok=True)
    buf = io.BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=letter, title="SliceX AI Simulation Report")
    styles = getSampleStyleSheet()
    story: list[Any] = []

    sc = comparison.get("scenario", {})
    story.append(Paragraph("SliceX AI — 5G RAN Slicing Simulation Report", styles["Title"]))
    story.append(
        Paragraph(
            f"Scenario: {sc.get('name', sc.get('scenario_id'))} (v{sc.get('version', 1)}) | "
            f"Seed: {sc.get('seed')} | Origin: {comparison.get('data_origin', 'simulated')}",
            styles["Normal"],
        )
    )
    story.append(
        Paragraph(
            f"Trace Hash: {comparison.get('trace_hash', '')[:24]}... | "
            f"Engine v{provenance.get('engine_version', '2.0.0')} | Git: {provenance.get('git_commit', 'unknown')}",
            styles["Normal"],
        )
    )
    story.append(Spacer(1, 12))

    # Summary KPI table
    story.append(Paragraph("1. Allocator Comparison Summary (Identical Immutable Trace)", styles["Heading2"]))
    table_data = [
        ["Allocator", "Emergency Continuity", "URLLC P95 Delay", "URLLC Loss", "eMBB Served", "mMTC Delivered", "Jain Fairness"]
    ]
    for alg_name, run_data in comparison.get("runs", {}).items():
        m = run_data.get("metrics", {})
        table_data.append(
            [
                alg_name,
                f"{m.get('emergency_continuity_pct', 0):.2f}%",
                f"{m.get('urllc_p95_delay_ms', 0):.2f} ms",
                f"{m.get('urllc_packet_loss_pct', 0):.3f}%",
                f"{m.get('embb_demand_served_pct', 0):.2f}%",
                f"{m.get('mmtc_delivered_pct', 0):.2f}%",
                f"{m.get('jain_fairness_index', 0):.4f}",
            ]
        )
    tbl = Table(table_data, repeatRows=1)
    tbl.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#18181b")),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("GRID", (0, 0), (-1, -1), 0.5, colors.grey),
                ("FONTSIZE", (0, 0), (-1, -1), 8.5),
                ("PADDING", (0, 0), (-1, -1), 5),
            ]
        )
    )
    story.append(tbl)
    story.append(Spacer(1, 12))

    # Key SliceX AI Decisions
    story.append(Paragraph("2. Notable SliceX AI Decisions & Overrides", styles["Heading2"]))
    sx_decisions = comparison.get("runs", {}).get("slicex_ai", {}).get("decision_records", [])
    notable = [d for d in sx_decisions if d.get("safety_action", {}).get("triggered") or d.get("steering_action")][:8]
    if not notable:
        notable = sx_decisions[:6]
    for d in notable:
        story.append(Paragraph(f"- {d.get('explanation', '')}", styles["Normal"]))
    story.append(Spacer(1, 12))

    # Model Boundaries & Attribution
    story.append(Paragraph("3. Model Assumptions, Boundaries & Provenance", styles["Heading2"]))
    story.append(
        Paragraph(
            "All values are produced by a TRL-4 software discrete-event simulation (SimPy 20 ms subframe queues, "
            "fixed per-slice propagation baselines, synthetic Bhubaneswar schematic topology NOT TO SCALE). "
            "Not a physical 3GPP PHY/MAC/HARQ radio interface or live O-RAN RIC.",
            styles["Normal"],
        )
    )
    story.append(Spacer(1, 6))
    story.append(
        Paragraph(
            f"Provenance: Python {provenance.get('python_version')} | Config Hash: {provenance.get('config_hash', '')[:20]} | "
            f"Models: {json.dumps(provenance.get('model_versions', {}))}",
            styles["Normal"],
        )
    )
    story.append(Spacer(1, 6))
    story.append(
        Paragraph(
            "Attribution: Original SliceSim baseline by Abdurrahman Dilmac & Muhammed Emin Gure (Bogazici University, 2019; "
            "advised by Prof. Tuna Tugcu). Earlier SliceSim study by Prateek Patil, Adnan Ladji, Yash Mahale & Suraj Baddi "
            "(KLE Technological University, 2021-22). SliceX AI engine, City Twin, ML/LP/Safety, and Dashboard by Team SliceNet.",
            styles["Normal"],
        )
    )

    doc.build(story)
    pdf_bytes = buf.getvalue()
    target.write_bytes(pdf_bytes)
    return target, _sha256_bytes(pdf_bytes)
