"""Evaluation package exports."""

from slicex.evaluation.ablation import run_cell_ablations, run_city_ablations
from slicex.evaluation.reference_evidence import get_source_reference_tables
from slicex.evaluation.stats import compute_ci95, summarize_paired_samples

__all__ = [
    "compute_ci95",
    "get_source_reference_tables",
    "run_cell_ablations",
    "run_city_ablations",
    "summarize_paired_samples",
]
