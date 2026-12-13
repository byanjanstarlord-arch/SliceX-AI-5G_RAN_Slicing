"""Model registry, checksum verification, feature schema validation, and safe fallback loading."""

from __future__ import annotations

import hashlib
import json
from pathlib import Path
from typing import Any

import joblib

from slicex.ai.cell_forecaster import CELL_FEATURE_NAMES, CellQuantileForecaster
from slicex.city.ml.event_classifier import CityEventClassifier
from slicex.city.ml.features import CLASSIFIER_FEATURE_NAMES, FORECASTER_FEATURE_NAMES
from slicex.city.ml.forecaster import CityDemandForecaster
from slicex.models.entities import ModelArtifactMetadata
from slicex.version import MODEL_FEATURE_SCHEMA_VERSION


def compute_sha256(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


class ModelRegistry:
    """Loads versioned ML artifacts with checksum & feature schema checks, falling back safely."""

    def __init__(self, models_dir: str | Path = "models") -> None:
        self.models_dir = Path(models_dir)

    def load_metrics_manifest(self) -> dict[str, Any]:
        manifest_path = self.models_dir / "model_metrics.json"
        if not manifest_path.exists():
            return {"status": "missing", "models": {}}
        try:
            return json.loads(manifest_path.read_text(encoding="utf-8"))
        except Exception as exc:
            return {"status": "corrupt", "error": str(exc), "models": {}}

    def load_city_classifier(self) -> tuple[CityEventClassifier, ModelArtifactMetadata | None, str | None]:
        manifest = self.load_metrics_manifest()
        meta_raw = manifest.get("models", {}).get("city_event_classifier")
        if not meta_raw:
            return CityEventClassifier(None, "rule_fallback"), None, "Model metadata missing; using fallback."
        meta = ModelArtifactMetadata(**meta_raw)
        path = Path(meta.artifact_path)
        if not path.is_absolute():
            path = self.models_dir.parent / path if not path.exists() else path
        if not path.exists():
            return CityEventClassifier(None, "rule_fallback"), meta, f"Artifact {path} missing; using fallback."
        if meta.feature_schema_version != MODEL_FEATURE_SCHEMA_VERSION or meta.feature_names != CLASSIFIER_FEATURE_NAMES:
            return CityEventClassifier(None, "rule_fallback"), meta, "Feature schema mismatch; using fallback."
        if compute_sha256(path) != meta.checksum_sha256:
            return CityEventClassifier(None, "rule_fallback"), meta, "Checksum mismatch; using fallback."
        try:
            bundle = joblib.load(path)
            return CityEventClassifier(bundle["model"], meta.version), meta, None
        except Exception as exc:
            return CityEventClassifier(None, "rule_fallback"), meta, f"Load failed ({exc}); using fallback."

    def load_city_forecaster(self) -> tuple[CityDemandForecaster, ModelArtifactMetadata | None, str | None]:
        manifest = self.load_metrics_manifest()
        meta_raw = manifest.get("models", {}).get("city_quantile_forecaster")
        if not meta_raw:
            return CityDemandForecaster(None, "rule_fallback"), None, "Model metadata missing; using fallback."
        meta = ModelArtifactMetadata(**meta_raw)
        path = Path(meta.artifact_path)
        if not path.is_absolute():
            path = self.models_dir.parent / path if not path.exists() else path
        if not path.exists():
            return CityDemandForecaster(None, "rule_fallback"), meta, f"Artifact {path} missing; using fallback."
        if meta.feature_schema_version != MODEL_FEATURE_SCHEMA_VERSION or meta.feature_names != FORECASTER_FEATURE_NAMES:
            return CityDemandForecaster(None, "rule_fallback"), meta, "Feature schema mismatch; using fallback."
        if compute_sha256(path) != meta.checksum_sha256:
            return CityDemandForecaster(None, "rule_fallback"), meta, "Checksum mismatch; using fallback."
        try:
            bundle = joblib.load(path)
            return CityDemandForecaster(bundle["models"], meta.version), meta, None
        except Exception as exc:
            return CityDemandForecaster(None, "rule_fallback"), meta, f"Load failed ({exc}); using fallback."

    def load_cell_forecaster(self) -> tuple[CellQuantileForecaster, ModelArtifactMetadata | None, str | None]:
        manifest = self.load_metrics_manifest()
        meta_raw = manifest.get("models", {}).get("cell_quantile_forecaster")
        if not meta_raw:
            return CellQuantileForecaster(None, "cell_rule_fallback"), None, "Cell model metadata missing; using fallback."
        meta = ModelArtifactMetadata(**meta_raw)
        path = Path(meta.artifact_path)
        if not path.is_absolute():
            path = self.models_dir.parent / path if not path.exists() else path
        if not path.exists():
            return CellQuantileForecaster(None, "cell_rule_fallback"), meta, f"Artifact {path} missing; using fallback."
        if meta.feature_schema_version != MODEL_FEATURE_SCHEMA_VERSION or meta.feature_names != CELL_FEATURE_NAMES:
            return CellQuantileForecaster(None, "cell_rule_fallback"), meta, "Cell feature schema mismatch; using fallback."
        if compute_sha256(path) != meta.checksum_sha256:
            return CellQuantileForecaster(None, "cell_rule_fallback"), meta, "Checksum mismatch; using fallback."
        try:
            bundle = joblib.load(path)
            return CellQuantileForecaster(bundle["models"], meta.version), meta, None
        except Exception as exc:
            return CellQuantileForecaster(None, "cell_rule_fallback"), meta, f"Load failed ({exc}); using fallback."
