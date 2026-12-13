"""Training CLI (`python -m slicex.city.ml.train`) for City & Cell AI models (PRD Sections 14 & 25)."""

from __future__ import annotations

import argparse
import json
import platform
import subprocess
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import joblib
import numpy as np
import sklearn
import xgboost
from sklearn.metrics import (
    accuracy_score,
    classification_report,
    confusion_matrix,
    mean_pinball_loss,
)

from slicex.ai.cell_forecaster import (
    CELL_FEATURE_NAMES,
    CellQuantileForecaster,
    extract_cell_tower_features,
)
from slicex.city.ml.dataset import generate_training_corpus
from slicex.city.ml.event_classifier import CityEventClassifier
from slicex.city.ml.features import (
    CLASSIFIER_FEATURE_NAMES,
    EVENT_CLASSES,
    FORECASTER_FEATURE_NAMES,
)
from slicex.city.ml.forecaster import QUANTILES, CityDemandForecaster
from slicex.city.ml.registry import compute_sha256
from slicex.models.entities import ModelArtifactMetadata
from slicex.models.slice_types import SLICE_ORDER, SliceId
from slicex.version import MODEL_FEATURE_SCHEMA_VERSION


def _git_commit() -> str:
    try:
        res = subprocess.run(["git", "rev-parse", "--short", "HEAD"], capture_output=True, text=True, check=False)
        return res.stdout.strip() or "uncommitted"
    except Exception:
        return "unknown"


def _whole_trace_split(trace_ids_list: list[str], val_fraction: float = 0.2, seed: int = 42) -> tuple[set[str], set[str]]:
    rng = np.random.default_rng(seed)
    shuffled = list(trace_ids_list)
    rng.shuffle(shuffled)
    n_val = max(1, int(round(len(shuffled) * val_fraction)))
    val_set = set(shuffled[:n_val])
    train_set = set(shuffled[n_val:])
    assert train_set.isdisjoint(val_set)
    return train_set, val_set


def _generate_cell_training_data(n_episodes: int = 48, ticks: int = 45, seed: int = 777) -> tuple[np.ndarray, dict[SliceId, np.ndarray], dict[SliceId, np.ndarray], dict[SliceId, np.ndarray], np.ndarray]:
    """Generate whole-episode synthetic cell-level traces for GradientBoosting quantile ladder."""
    rng = np.random.default_rng(seed)
    X_rows: list[np.ndarray] = []
    y_delta: dict[SliceId, list[float]] = {sl: [] for sl in SLICE_ORDER}
    y_abs: dict[SliceId, list[float]] = {sl: [] for sl in SLICE_ORDER}
    last_obs_map: dict[SliceId, list[float]] = {sl: [] for sl in SLICE_ORDER}
    ep_ids: list[str] = []

    for ep in range(n_episodes):
        ep_id = f"cell_ep_{ep:03d}"
        history: list[dict[SliceId, float]] = []
        base_u = float(rng.uniform(4.0, 14.0))
        base_e = float(rng.uniform(25.0, 65.0))
        base_m = float(rng.uniform(4.0, 18.0))
        surge_t = int(rng.integers(10, ticks - 10))
        surge_slice = SLICE_ORDER[int(rng.integers(0, 3))]
        noisy = bool(rng.random() < 0.25)
        cap_f = 1.0 if rng.random() > 0.2 else float(rng.uniform(0.5, 0.85))

        for t in range(ticks):
            step_u = base_u + (float(rng.uniform(10.0, 28.0)) if surge_slice == "URLLC" and t >= surge_t else 0.0)
            step_e = base_e + (float(rng.uniform(20.0, 75.0)) if surge_slice == "eMBB" and t >= surge_t else 0.0)
            step_m = base_m + (float(rng.uniform(15.0, 50.0)) if surge_slice == "mMTC" and t >= surge_t else 0.0)
            dem = {
                "URLLC": max(0.5, step_u * float(rng.uniform(0.82, 1.24))),
                "eMBB": max(2.0, step_e * float(rng.uniform(0.85, 1.20))),
                "mMTC": max(0.5, step_m * float(rng.uniform(0.80, 1.28))),
            }
            if t >= 1:
                counts = {
                    "URLLC": int(max(1, round(dem["URLLC"] / 4.0))),
                    "eMBB": int(max(5, round(dem["eMBB"] / 1.5))),
                    "mMTC": int(max(5, round(dem["mMTC"] * 2.0))),
                }
                vec, last = extract_cell_tower_features(history, counts, cap_f, noisy)
                X_rows.append(vec)
                ep_ids.append(ep_id)
                for sl in SLICE_ORDER:
                    y_abs[sl].append(dem[sl])
                    last_obs_map[sl].append(last[sl])
                    y_delta[sl].append(dem[sl] - last[sl])
            history.append(dem)

    return (
        np.vstack(X_rows),
        {sl: np.asarray(y_delta[sl], dtype=float) for sl in SLICE_ORDER},
        {sl: np.asarray(y_abs[sl], dtype=float) for sl in SLICE_ORDER},
        {sl: np.asarray(last_obs_map[sl], dtype=float) for sl in SLICE_ORDER},
        np.asarray(ep_ids, dtype=object),
    )


def train_all_models(
    output_dir: str | Path = "models",
    n_traces: int = 105,
    ticks_per_trace: int = 58,
    seed: int = 2026,
) -> dict[str, Any]:
    """Train Random Forest classifier, City XGBoost forecaster, and Cell GradientBoosting forecaster."""
    t_start = time.perf_counter()
    out_path = Path(output_dir)
    out_path.mkdir(parents=True, exist_ok=True)
    version_tag = datetime.now(timezone.utc).strftime("v%Y%m%d_%H%M%S")

    # 1. Generate City Twin dataset & split strictly by whole trace
    clf_ds, fc_ds, trace_ids, cyc_clf_ds, cyc_fc_ds = generate_training_corpus(
        n_traces=n_traces, seed=seed, ticks_per_trace=ticks_per_trace
    )
    train_traces, val_traces = _whole_trace_split(trace_ids, val_fraction=0.20, seed=seed)

    clf_tr_mask = np.isin(clf_ds.trace_ids, list(train_traces))
    clf_va_mask = np.isin(clf_ds.trace_ids, list(val_traces))
    fc_tr_mask = np.isin(fc_ds.trace_ids, list(train_traces))
    fc_va_mask = np.isin(fc_ds.trace_ids, list(val_traces))

    # 2. Train Random Forest event classifier
    rf = CityEventClassifier.create_estimator(seed=seed)
    rf.fit(clf_ds.X[clf_tr_mask], clf_ds.y[clf_tr_mask])

    val_pred = rf.predict(clf_ds.X[clf_va_mask])
    cyc_pred = rf.predict(cyc_clf_ds.X)
    val_acc = float(accuracy_score(clf_ds.y[clf_va_mask], val_pred))
    cyc_acc = float(accuracy_score(cyc_clf_ds.y, cyc_pred))
    present_labels = [c for c in EVENT_CLASSES if c in set(cyc_clf_ds.y) or c in set(cyc_pred)]
    cm_cyc = confusion_matrix(cyc_clf_ds.y, cyc_pred, labels=list(EVENT_CLASSES)).tolist()
    rep_cyc = classification_report(
        cyc_clf_ds.y, cyc_pred, labels=present_labels, output_dict=True, zero_division=0
    )

    clf_file = out_path / f"city_event_classifier_{version_tag}.joblib"
    joblib.dump({"model": rf, "features": CLASSIFIER_FEATURE_NAMES}, clf_file, compress=3)
    clf_sha = compute_sha256(clf_file)

    # 3. Train City Twin XGBoost quantile forecaster
    xgb_models: dict[tuple[SliceId, str], Any] = {}
    X_tr = fc_ds.X[fc_tr_mask]
    X_va = fc_ds.X[fc_va_mask]
    for sl in SLICE_ORDER:
        for qk, q_alpha in QUANTILES.items():
            reg = CityDemandForecaster.create_regressor(quantile_alpha=q_alpha, seed=seed)
            y_target = fc_ds.y_delta_t5[sl][fc_tr_mask] if qk == "p50_t5" else fc_ds.y_delta[sl][fc_tr_mask]
            reg.fit(X_tr, y_target)
            xgb_models[(sl, qk)] = reg

    fc_wrapper = CityDemandForecaster(xgb_models, version_tag)
    # Evaluate on held-out traces and held-out Cyclone Day
    cyc_fc_ids = [f"tower_{k}" for k in range(len(cyc_fc_ds.X))]
    cyc_last_map = {
        cyc_fc_ids[i]: {sl: float(cyc_fc_ds.last_obs[sl][i]) for sl in SLICE_ORDER}
        for i in range(len(cyc_fc_ds.X))
    }
    cyc_preds = fc_wrapper.predict_batch(cyc_fc_ids, cyc_fc_ds.X, cyc_last_map)

    va_fc_ids = [f"va_{k}" for k in range(len(X_va))]
    va_last_map = {
        va_fc_ids[i]: {sl: float(fc_ds.last_obs[sl][fc_va_mask][i]) for sl in SLICE_ORDER}
        for i in range(len(X_va))
    }
    va_preds = fc_wrapper.predict_batch(va_fc_ids, X_va, va_last_map)

    city_eval: dict[str, Any] = {"heldout_val": {}, "heldout_cyclone": {}}
    for split_name, preds_obj, abs_dict, ids_list, mask in [
        ("heldout_val", va_preds, fc_ds.y_abs, va_fc_ids, fc_va_mask),
        ("heldout_cyclone", cyc_preds, cyc_fc_ds.y_abs, cyc_fc_ids, slice(None)),
    ]:
        split_res: dict[str, Any] = {}
        for sl in SLICE_ORDER:
            y_true = abs_dict[sl][mask]
            p50 = np.array([preds_obj.forecasts_by_tower[tid][sl]["p50"] for tid in ids_list])
            p90 = np.array([preds_obj.forecasts_by_tower[tid][sl]["p90"] for tid in ids_list])
            p95 = np.array([preds_obj.forecasts_by_tower[tid][sl]["p95"] for tid in ids_list])
            p99 = np.array([preds_obj.forecasts_by_tower[tid][sl]["p99"] for tid in ids_list])
            last_arr = np.array([
                (fc_ds.last_obs[sl][fc_va_mask][i] if split_name == "heldout_val" else cyc_fc_ds.last_obs[sl][i])
                for i in range(len(y_true))
            ])
            mae_ml = float(np.mean(np.abs(y_true - p50)))
            mae_naive = float(np.mean(np.abs(y_true - last_arr)))
            split_res[sl] = {
                "p50_mae_mbps": round(mae_ml, 4),
                "last_value_mae_mbps": round(mae_naive, 4),
                "pinball_p50": round(float(mean_pinball_loss(y_true, p50, alpha=0.50)), 4),
                "pinball_p90": round(float(mean_pinball_loss(y_true, p90, alpha=0.90)), 4),
                "pinball_p99": round(float(mean_pinball_loss(y_true, p99, alpha=0.99)), 4),
                "coverage_p50": round(float(np.mean(y_true <= p50)), 4),
                "coverage_p90": round(float(np.mean(y_true <= p90)), 4),
                "coverage_p95": round(float(np.mean(y_true <= p95)), 4),
                "coverage_p99": round(float(np.mean(y_true <= p99)), 4),
            }
        city_eval[split_name] = split_res

    fc_file = out_path / f"city_demand_forecaster_{version_tag}.joblib"
    joblib.dump({"models": xgb_models, "features": FORECASTER_FEATURE_NAMES}, fc_file, compress=3)
    fc_sha = compute_sha256(fc_file)

    # 4. Train separate Cell-Level GradientBoosting quantile ladder
    c_X, c_delta, c_abs, c_last, c_ep = _generate_cell_training_data(seed=seed)
    unique_eps = sorted(set(c_ep.tolist()))
    c_tr_eps, c_va_eps = _whole_trace_split(unique_eps, val_fraction=0.2, seed=seed)
    c_tr_mask = np.isin(c_ep, list(c_tr_eps))
    c_va_mask = np.isin(c_ep, list(c_va_eps))

    cell_models: dict[tuple[SliceId, str], Any] = {}
    for sl in SLICE_ORDER:
        for qk, q_alpha in (("p50", 0.50), ("p90", 0.90), ("p95", 0.95), ("p99", 0.99)):
            gbr = CellQuantileForecaster.create_regressor(quantile=q_alpha, seed=seed)
            gbr.fit(c_X[c_tr_mask], c_delta[sl][c_tr_mask])
            cell_models[(sl, qk)] = gbr

    cell_wrapper = CellQuantileForecaster(cell_models, version_tag)
    c_va_ids = [f"cell_{k}" for k in range(int(np.sum(c_va_mask)))]
    c_va_last = {
        c_va_ids[i]: {sl: float(c_last[sl][c_va_mask][i]) for sl in SLICE_ORDER}
        for i in range(len(c_va_ids))
    }
    cell_preds = cell_wrapper.predict_batch(c_va_ids, c_X[c_va_mask], c_va_last)
    cell_eval: dict[str, Any] = {}
    for sl in SLICE_ORDER:
        y_true = c_abs[sl][c_va_mask]
        p99 = np.array([cell_preds.forecasts_by_tower[tid][sl]["p99"] for tid in c_va_ids])
        p50 = np.array([cell_preds.forecasts_by_tower[tid][sl]["p50"] for tid in c_va_ids])
        cell_eval[sl] = {
            "p50_mae_mbps": round(float(np.mean(np.abs(y_true - p50))), 4),
            "coverage_p99": round(float(np.mean(y_true <= p99)), 4),
        }

    cell_file = out_path / f"cell_quantile_forecaster_{version_tag}.joblib"
    joblib.dump({"models": cell_models, "features": CELL_FEATURE_NAMES}, cell_file, compress=3)
    cell_sha = compute_sha256(cell_file)

    elapsed_s = round(time.perf_counter() - t_start, 2)
    git_sha = _git_commit()
    lib_versions = {
        "python": platform.python_version(),
        "scikit-learn": sklearn.__version__,
        "xgboost": xgboost.__version__,
        "numpy": np.__version__,
    }
    now_iso = datetime.now(timezone.utc).isoformat()

    # Check promotion policy against existing manifest if present
    manifest_path = out_path / "model_metrics.json"
    promotion_clf = "promoted"
    promotion_fc = "promoted"
    if manifest_path.exists():
        try:
            old = json.loads(manifest_path.read_text(encoding="utf-8"))
            old_cyc_acc = old.get("models", {}).get("city_event_classifier", {}).get("evaluation_metrics", {}).get("heldout_cyclone_accuracy", 0.0)
            if cyc_acc + 1e-4 < float(old_cyc_acc):
                promotion_clf = "rejected"
        except Exception:
            pass

    clf_meta = ModelArtifactMetadata(
        model_id="city_event_classifier",
        model_role="city_event_classifier",
        version=version_tag,
        algorithm="RandomForestClassifier(n_estimators=300, class_weight='balanced')",
        checksum_sha256=clf_sha,
        feature_schema_version=MODEL_FEATURE_SCHEMA_VERSION,
        feature_names=CLASSIFIER_FEATURE_NAMES,
        training_trace_ids=sorted(train_traces),
        training_rows=int(np.sum(clf_tr_mask)),
        git_commit=git_sha,
        trained_at_utc=now_iso,
        library_versions=lib_versions,
        evaluation_metrics={
            "heldout_val_accuracy": round(val_acc, 4),
            "heldout_cyclone_accuracy": round(cyc_acc, 4),
            "heldout_cyclone_confusion_matrix": cm_cyc,
            "heldout_cyclone_labels": list(EVENT_CLASSES),
            "heldout_cyclone_classification_report": rep_cyc,
            "dataset_total_rows": int(len(clf_ds.X)),
            "dataset_traces": n_traces,
        },
        promotion_status=promotion_clf,  # type: ignore[arg-type]
        artifact_path=str(clf_file.as_posix()),
    )

    fc_meta = ModelArtifactMetadata(
        model_id="city_quantile_forecaster",
        model_role="city_quantile_forecaster",
        version=version_tag,
        algorithm="XGBRegressor(objective='reg:quantileerror', n_estimators=350, max_depth=6)",
        checksum_sha256=fc_sha,
        feature_schema_version=MODEL_FEATURE_SCHEMA_VERSION,
        feature_names=FORECASTER_FEATURE_NAMES,
        training_trace_ids=sorted(train_traces),
        training_rows=int(np.sum(fc_tr_mask)),
        git_commit=git_sha,
        trained_at_utc=now_iso,
        library_versions=lib_versions,
        evaluation_metrics={
            **city_eval,
            "dataset_total_rows": int(len(fc_ds.X)),
            "dataset_traces": n_traces,
        },
        promotion_status=promotion_fc,  # type: ignore[arg-type]
        artifact_path=str(fc_file.as_posix()),
    )

    cell_meta = ModelArtifactMetadata(
        model_id="cell_quantile_forecaster",
        model_role="cell_quantile_forecaster",
        version=version_tag,
        algorithm="GradientBoostingRegressor(loss='quantile', n_estimators=120, max_depth=4)",
        checksum_sha256=cell_sha,
        feature_schema_version=MODEL_FEATURE_SCHEMA_VERSION,
        feature_names=CELL_FEATURE_NAMES,
        training_trace_ids=sorted(c_tr_eps),
        training_rows=int(np.sum(c_tr_mask)),
        git_commit=git_sha,
        trained_at_utc=now_iso,
        library_versions=lib_versions,
        evaluation_metrics=cell_eval,
        promotion_status="promoted",
        artifact_path=str(cell_file.as_posix()),
    )

    manifest = {
        "schema_version": MODEL_FEATURE_SCHEMA_VERSION,
        "trained_at_utc": now_iso,
        "training_duration_s": elapsed_s,
        "split_policy": "whole_trace_disjoint",
        "heldout_scenario": "cyclone_day",
        "models": {
            "city_event_classifier": clf_meta.model_dump(),
            "city_quantile_forecaster": fc_meta.model_dump(),
            "cell_quantile_forecaster": cell_meta.model_dump(),
        },
    }
    manifest_path.write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    return manifest


def main() -> None:
    parser = argparse.ArgumentParser(description="Train SliceX AI models")
    parser.add_argument("--output-dir", default="models")
    parser.add_argument("--traces", type=int, default=105)
    parser.add_argument("--ticks", type=int, default=58)
    parser.add_argument("--seed", type=int, default=2026)
    args = parser.parse_args()
    manifest = train_all_models(args.output_dir, n_traces=args.traces, ticks_per_trace=args.ticks, seed=args.seed)
    print(json.dumps(
        {
            "training_duration_s": manifest["training_duration_s"],
            "classifier_cyclone_acc": manifest["models"]["city_event_classifier"]["evaluation_metrics"]["heldout_cyclone_accuracy"],
            "urllc_cyclone_p99_cov": manifest["models"]["city_quantile_forecaster"]["evaluation_metrics"]["heldout_cyclone"]["URLLC"]["coverage_p99"],
            "city_rows": manifest["models"]["city_quantile_forecaster"]["evaluation_metrics"]["dataset_total_rows"],
        },
        indent=2,
    ))


if __name__ == "__main__":
    main()
