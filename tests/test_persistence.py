"""Persistence, immutable scenario versioning, and ReportLab PDF/CSV generation tests."""

from slicex.city import builtin_city_scenarios, compare_city
from slicex.models import SimulationConfig
from slicex.persistence import (
    SliceXDatabase,
    build_provenance_block,
    generate_city_comparison_csv,
    generate_city_comparison_pdf,
)


def test_immutable_scenario_versions_and_reports(tmp_path) -> None:
    db = SliceXDatabase(tmp_path / "test_slicex.db")
    sc1 = builtin_city_scenarios()["cyclone_day"]
    v1 = db.save_scenario_version(sc1)
    assert v1.version == 1

    # Editing scenario creates v2 without mutating v1
    sc2 = sc1.model_copy(deep=True)
    sc2.description = "Updated description"
    v2 = db.save_scenario_version(sc2)
    assert v2.version == 2

    loaded_v1 = db.get_scenario_version(sc1.scenario_id, version=1)
    loaded_v2 = db.get_scenario_version(sc1.scenario_id, version=2)
    assert loaded_v1 is not None and loaded_v2 is not None
    assert loaded_v1["scenario"]["description"] != loaded_v2["scenario"]["description"]

    cmp_res = compare_city(sc1)
    prov = build_provenance_block([sc1.seed], SimulationConfig(), sc1.model_dump())

    sx = cmp_res["runs"]["slicex_ai"]
    db.save_simulation_run(
        run_id=sx["run_id"],
        mode="city",
        scenario_id=sc1.scenario_id,
        scenario_version=1,
        trace_hash=cmp_res["trace_hash"],
        allocator="slicex_ai",
        seed=sc1.seed,
        status="completed",
        provenance=prov,
        metrics=sx["metrics"],
        data_origin="simulated_single_run",
        decision_records=sx["decision_records"],
    )
    loaded_run = db.get_run(sx["run_id"])
    assert loaded_run is not None
    assert loaded_run["trace_hash"] == cmp_res["trace_hash"]

    csv_text = generate_city_comparison_csv(cmp_res)
    assert "trace_hash" in csv_text and "gnb-sum-hospital" in csv_text

    pdf_path, sha = generate_city_comparison_pdf(cmp_res, prov, tmp_path / "report.pdf")
    assert pdf_path.exists()
    assert pdf_path.stat().st_size > 1500
    assert len(sha) == 64
