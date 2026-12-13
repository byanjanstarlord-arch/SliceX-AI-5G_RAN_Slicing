"""Phase 4 tests: temporal leakage prevention, model registry checksum/fallback, and trained model inference."""

import numpy as np

from slicex.ai import extract_cell_tower_features
from slicex.city.ml import (
    CLASSIFIER_FEATURE_NAMES,
    FORECASTER_FEATURE_NAMES,
    ModelRegistry,
    predict_rule_based_quantiles,
)
from slicex.city.ml.features import (
    extract_tower_forecaster_features,
    extract_zone_classifier_features,
)
from slicex.city.scenarios import builtin_city_scenarios
from slicex.city.traffic_model import ZoneTrafficModel
from slicex.city.twin import build_city_trace
from slicex.city.zones import default_city_stations, default_city_zones


def test_temporal_feature_cutoff_no_future_leakage() -> None:
    zones = default_city_zones()
    stations = default_city_stations()
    sc = builtin_city_scenarios()["cyclone_day"]
    trace_orig, _ = build_city_trace(sc, zones, stations)
    tm = ZoneTrafficModel()

    # Mutate future ticks >= 15 drastically
    trace_mut = [t.model_copy(deep=True) for t in trace_orig]
    for t_idx in range(15, len(trace_mut)):
        trace_mut[t_idx].tower_demands["gnb-sum-hospital"]["URLLC"] = 9999.0
        trace_mut[t_idx].zone_snapshots["sum_hospital"].demand_mbps["URLLC"] = 9999.0

    # Predicting tick 15 uses ONLY trace[:15] -> features MUST be byte-identical
    x1 = extract_zone_classifier_features(trace_orig[:15], zones[0], tm, trace_orig[15].hour_of_day)
    x2 = extract_zone_classifier_features(trace_mut[:15], zones[0], tm, trace_mut[15].hour_of_day)
    assert np.array_equal(x1, x2)
    assert len(x1) == len(CLASSIFIER_FEATURE_NAMES) == 13

    f1, l1 = extract_tower_forecaster_features(trace_orig[:15], "gnb-sum-hospital", zones, trace_orig[15].hour_of_day)
    f2, l2 = extract_tower_forecaster_features(trace_mut[:15], "gnb-sum-hospital", zones, trace_mut[15].hour_of_day)
    assert np.array_equal(f1, f2)
    assert l1 == l2
    assert len(f1) == len(FORECASTER_FEATURE_NAMES) == 33


def test_rule_based_fallback_factors_and_missing_registry_fallback(tmp_path) -> None:
    fb = predict_rule_based_quantiles({"URLLC": 20.0, "eMBB": 40.0, "mMTC": 10.0})
    assert fb["URLLC"]["p50"] == 20.0
    assert fb["URLLC"]["p90"] == 22.0
    assert fb["URLLC"]["p95"] == 23.5
    assert fb["URLLC"]["p99"] == 25.0

    reg = ModelRegistry(tmp_path / "missing_models")
    clf, _, clf_warn = reg.load_city_classifier()
    fc, _, fc_warn = reg.load_city_forecaster()
    cell_fc, _, cell_warn = reg.load_cell_forecaster()
    assert clf_warn is not None and fc_warn is not None and cell_warn is not None

    pred_clf = clf.predict_batch(np.ones((2, 13)))
    assert all(p.is_fallback for p in pred_clf)

    res_fc = fc.predict_batch(["g1"], np.ones((1, 33)), {"g1": {"URLLC": 10.0, "eMBB": 20.0, "mMTC": 5.0}})
    assert res_fc.source == "fallback"

    vec, obs = extract_cell_tower_features([], {"URLLC": 1, "eMBB": 5, "mMTC": 2}, 1.0, False)
    res_cell = cell_fc.predict_batch(["g1"], vec.reshape(1, -1), {"g1": obs})
    assert res_cell.source == "fallback"
