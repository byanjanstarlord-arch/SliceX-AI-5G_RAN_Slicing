# Benchmark Fairness & Statistical Integrity

## 1. Paired Trace Protocol
- **City Twin (`slicex/city/twin.py`, `runner.py`)**: A single immutable `TraceTick[]` sequence is pre-generated for `(scenario, scenario_version, seed)`. Static, Dynamic, and SliceX AI (and any ablations) replay that exact byte-identical trace.
- **Cell-Level Lab & X1–X10 (`slicex/engine/ab_runner.py`, `benchmarks/run_benchmark.py`)**: Each seed pre-generates one UE mobility realization, one UE traffic demand realization, and one fault/interference schedule from an independent input RNG. Allocators never consume RNG draws from the input generator.

## 2. Identical Radio Physics Constants
- `NOISY_NEIGHBOUR_USABLE_FACTOR = 0.86`
- `ISOLATION_LEAK_THRESHOLD_MBPS = 4.0`
- `ISOLATION_LEAK_RATE_MBIT_PER_MBPS = 0.012`
- `ISOLATION_LEAK_CAP_MBIT_PER_TICK = 0.85`

These constants live in `slicex/models/config.py` (`PhysicsConstants`) and apply identically to Static, Dynamic, and SliceX AI. Automated fairness tests (`tests/test_fairness.py`) verify at every paired tick that UE positions, tower capacities, usable capacities, and isolation-leak inputs are equal across all allocators.

## 3. Historical Fairness Audit Policy
As documented in the SliceX AI Judge Prep Guide (Section 15) and PRD Section 31.3, any physics asymmetry favoring one allocator invalidates benchmark claims. All outputs are strictly reproducible from saved provenance and never tuned or filtered to hide adverse outcomes (e.g., X9 cascade failure, reduced eMBB throughput, or lower Jain fairness).
