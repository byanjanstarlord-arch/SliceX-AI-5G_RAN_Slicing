"""Random Forest event classifier wrapper (300 trees, balanced classes, 7 labels, 13 features)."""

from __future__ import annotations

import time
from dataclasses import dataclass

import numpy as np
from sklearn.ensemble import RandomForestClassifier

from slicex.city.ml.features import CLASSIFIER_FEATURE_NAMES, EVENT_CLASSES
from slicex.models.entities import EventClass


@dataclass
class ClassifierPrediction:
    label: EventClass
    probabilities: dict[str, float]
    confidence: float
    model_version: str
    inference_duration_ms: float
    is_fallback: bool


class CityEventClassifier:
    """City Twin Random Forest event detector inferred from relative traffic shape."""

    def __init__(self, model: RandomForestClassifier | None = None, model_version: str = "untrained") -> None:
        self.model = model
        if self.model is not None:
            # Avoid joblib thread-pool dispatch overhead during small-batch inference
            self.model.n_jobs = 1
        self.model_version = model_version
        self.feature_names = list(CLASSIFIER_FEATURE_NAMES)

    @classmethod
    def create_estimator(cls, seed: int = 42) -> RandomForestClassifier:
        return RandomForestClassifier(
            n_estimators=300,
            class_weight="balanced",
            random_state=seed,
            n_jobs=-1,
        )

    def predict_batch(self, X: np.ndarray, emergency_declared_hint: bool = False) -> list[ClassifierPrediction]:
        """Predict event class & probabilities for a batch of zones."""
        t0 = time.perf_counter()
        if self.model is None:
            # Rule-based fallback if model artifact missing
            elapsed = (time.perf_counter() - t0) * 1000.0
            preds: list[ClassifierPrediction] = []
            for row in X:
                label = _heuristic_event_from_features(row, emergency_declared_hint)
                probs = {c: (0.70 if c == label else 0.05) for c in EVENT_CLASSES}
                preds.append(
                    ClassifierPrediction(
                        label=label,
                        probabilities=probs,
                        confidence=0.70,
                        model_version="rule_fallback",
                        inference_duration_ms=round(elapsed / max(1, len(X)), 4),
                        is_fallback=True,
                    )
                )
            return preds

        if X.shape[1] != len(self.feature_names):
            raise ValueError(f"Expected {len(self.feature_names)} features, got {X.shape[1]}")

        proba_matrix = self.model.predict_proba(X)
        classes = list(self.model.classes_)
        elapsed = (time.perf_counter() - t0) * 1000.0
        per_item_ms = round(elapsed / max(1, len(X)), 4)

        results: list[ClassifierPrediction] = []
        for row_probs in proba_matrix:
            prob_map = {str(c): float(p) for c, p in zip(classes, row_probs)}
            best_idx = int(np.argmax(row_probs))
            best_label = str(classes[best_idx])
            results.append(
                ClassifierPrediction(
                    label=best_label,  # type: ignore[arg-type]
                    probabilities={c: round(prob_map.get(c, 0.0), 4) for c in EVENT_CLASSES},
                    confidence=round(float(row_probs[best_idx]), 4),
                    model_version=self.model_version,
                    inference_duration_ms=per_item_ms,
                    is_fallback=False,
                )
            )
        return results


def _heuristic_event_from_features(row: np.ndarray, emergency_hint: bool) -> EventClass:
    u_ratio, e_ratio, m_ratio = float(row[0]), float(row[1]), float(row[2])
    cap_factor = float(row[10])
    flags: list[EventClass] = []
    if cap_factor < 0.90:
        flags.append("tower_failure")
    if u_ratio > 1.8 or emergency_hint:
        flags.append("emergency")
    if e_ratio > 1.8:
        flags.append("streaming_burst")
    if m_ratio > 1.8:
        flags.append("iot_burst")
    if len(flags) >= 2:
        return "combined"
    if len(flags) == 1:
        return flags[0]
    if float(row[3]) > 1.45:
        return "population_surge"
    return "normal"
