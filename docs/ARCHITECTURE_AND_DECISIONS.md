# SliceX AI — Architecture & Engineering Decisions

## 1. System Architecture
SliceX AI is built as a clean, single-engine platform powering two distinct simulation experiences:
- **Bhubaneswar City Digital Twin (`slicex/city/`)**: Aggregate zone-level 6-zone, 10-gNB traffic model (`ZoneTrafficModel`), timed overlapping scenario events, immutable `TraceTick` trace generation, Random Forest event classifier, XGBoost quantile demand forecaster, eMBB traffic steering (`1.25 Mbps` target cost per Mbps moved), and deterministic replay across Static, Dynamic, and SliceX AI.
- **Cell-Level Network Lab (`slicex/engine/ab_runner.py`, `benchmarks/`)**: Live 3-way `DualLockstepABEngine` executing Static, Dynamic, and SliceX AI in lockstep on identical per-tick UE mobility, UE traffic generation, fault injections, ambulance route pre-reservation, and X1–X10 benchmarks.
- **Shared Network Engine (`slicex/engine/simulator.py`, `simpy_channel.py`)**: Single authoritative implementation of `NetworkSliceSimulator.step()` and finite-buffer 25-subframe SimPy FIFO queues with tail-drop, deadline-drop, backlog carry-over, isolation leak, and explicit conservation enforcement.

## 2. Legacy Preservation & Attribution
- The untouched original SliceSim simulator (`Slicesim/`, `examples/`) is preserved verbatim at repository root.
- **Credits**:
  - Original SliceSim simulator: Abdurrahman Dilmaç and Muhammed Emin Güre, Boğaziçi University (2019), advised by Prof. Tuna Tuğcu.
  - Earlier SliceSim study: Prateek Patil, Adnan Ladji, Yash Mahale, and Suraj Baddi, KLE Technological University, Hubballi (2021–22).
  - SliceX AI architecture, City Twin, AI/LP/Safety pipeline, benchmarks, and dashboard: Team SliceNet.

## 3. Documented Engineering Decisions (Source Gaps Resolved Explicitly)
Where `SliceX_AI_Complete_PRD_v2.0.pdf` and `SliceX AI - Architecture and Prototype.pdf` intentionally leave numeric coefficients configurable rather than hardcoded as universal facts, this implementation centralizes them in typed configuration (`slicex/models/config.py`) and records them in every run's `provenance` block:

1. **ED-01 — LP Objective Weights (`slicex/models/config.py`)**:
   - PRD Section 15.3 specifies `minimize sum_i w_i u_i + lambda_s sum_i s_i + lambda_c sum_i (d_i+ + d_i-)` with `w_URLLC` largest, without fixing numeric values in PDF.
   - Configured defaults: `w_urllc = 100.0`, `w_embb = 10.0`, `w_mmtc = 4.0`, `lambda_s = 0.5`, `lambda_c = 0.25`. Equal-weights ablation sets `w_urllc = w_embb = w_mmtc = 10.0`. All coefficients are user-inspectable and recorded in provenance.
2. **ED-02 — SimPy Finite Buffer Sizes & Subframe Burst Shape (`slicex/engine/simpy_channel.py`)**:
   - Each 0.5 s radio window is partitioned into 25 subframes of 20 ms, evaluated at 5 ms arrival/service micro-resolution so URLLC's 10 ms deadline rule resolves accurately inside subframes.
   - Default finite buffer limits: URLLC `2.0 Mbit` (~166 packets of 1,500 B), eMBB `15.0 Mbit` (1,250 packets), mMTC `10.0 Mbit` (~833 packets). Configurable via `SliceProfile`.
   - Subframe arrival burst shape: configurable deterministic 25-subframe weights (`burst_shape_peak_factor`, default mild bell/pulse peak `1.4x` around mid-tick summing to `1.0`).
3. **ED-03 — AR(1) Seeded Burst Noise Bounds (`slicex/city/traffic_model.py`)**:
   - PRD Section 9.3 specifies `0.7 * prev_burst + fresh noise (~7-12%)`.
   - Configured explicitly as `ar1_rho = 0.70`, `noise_std = 0.09` (9%, Gaussian), clipped to `[-0.35, 0.65]` so `multiplier = clip(1.0 + state, 0.65, 1.65)`.
4. **ED-04 — Slice Maximum Bounds (`slicex/models/slice_types.py`)**:
   - On a 100 Mbps nominal tower, guaranteed minimums are `URLLC=20, eMBB=30, mMTC=10 Mbps`. Maximums scale proportionally to tower usable capacity `C`: `urllc_max = C * 0.85` (or `C - embb_min - mmtc_min` when feasible, capped by `max_share`), configurable per slice profile. When `C < sum(mins)`, minimums scale proportionally (`scale = C / sum(mins)`) and the shortfall is recorded explicitly.
5. **ED-05 — City Twin Queue Coupling (`slicex/city/runner.py`)**:
   - City Twin steps the exact same `NetworkSliceSimulator.step()` (with its 0.5 s / 25-subframe SimPy packet queue representing the operational radio slot at that minute's demand and allocation), carrying backlog between ticks (or bounded backlog state) and applying identical noisy-neighbour/isolation-leak rules.
6. **ED-06 — Frontend Technology Stack**:
   - Uses React + Vite + TypeScript + Recharts + Lucide Icons + HTML5 Canvas/SVG topology rendering + Framer Motion (selective, `prefers-reduced-motion` aware), directly matching PRD Section 6.4 and Section 25.
