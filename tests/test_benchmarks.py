"""Phase 7 tests: statistical evaluation, paired benchmarks, ablations, stress sweep, and provenance."""


from benchmarks.run_benchmark import run_x1_x10_benchmark
from slicex.city.benchmark import run_city_benchmark
from slicex.city.stress import run_city_stress_sweep
from slicex.evaluation import get_source_reference_tables, summarize_paired_samples


def test_paired_statistics_calculations() -> None:
    base = [50.0, 52.0, 48.0, 55.0, 51.0, 49.0]
    cand = [80.0, 82.0, 79.0, 85.0, 81.0, 78.0]
    res = summarize_paired_samples(base, cand, higher_is_better=True)
    assert res["n"] == 6
    assert res["absolute_delta"] > 25.0
    assert res["wilcoxon_p_value"] < 0.05
    assert res["paired_t_p_value"] < 0.001
    assert res["cohens_d"] > 1.0


def test_small_seed_benchmarks_and_stress_sweep_produce_provenance(tmp_path) -> None:
    cell_res = run_x1_x10_benchmark(
        num_seeds=2, num_gnbs=3, output_dir=tmp_path / "cell_exp", include_ablations=True, persist_db=False
    )
    assert len(cell_res["per_test"]) == 10
    assert len(cell_res["ablations_x2_x5_x6"]) == 6
    assert "git_commit" in cell_res["provenance"]
    assert (tmp_path / "cell_exp" / "verified_benchmark_results.json").exists()
    assert (tmp_path / "cell_exp" / "verified_benchmark_results.csv").exists()

    city_res = run_city_benchmark(num_seeds=1, output_dir=tmp_path / "city_exp", persist_db=False)
    assert len(city_res["scenarios"]) == 6
    assert (tmp_path / "city_exp" / "city_benchmark.json").exists()

    stress_res = run_city_stress_sweep(seeds_per_point=1, output_dir=tmp_path / "stress_exp", persist_db=False)
    assert len(stress_res["ambulance_sweep"]) == 8
    assert len(stress_res["sum_hospital_damage_sweep"]) == 5

    ref = get_source_reference_tables()
    assert ref["data_origin"] == "source_reference_prd_section_30"
