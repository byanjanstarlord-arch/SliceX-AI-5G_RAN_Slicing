# SliceX AI — 5G RAN Slicing & Emergency Connectivity Platform

**AI-powered 5G Radio Access Network (RAN) slicing, predictive emergency connectivity protection, Bhubaneswar City Digital Twin replay, and lockstep Cell-Level Network Simulation workbench.**

> **Core Closed Loop:** **DETECT → FORECAST → OPTIMISE → PROTECT**

![SliceX AI Landing Overview](docs/images/hero-landing-overview.jpg)
*SliceX AI public overview visualizing a shared `100 Mbps` 5G gNB physical trunk dynamically partitioned across `URLLC` (`SUM Hospital`), `eMBB` (`ITER Campus`), `mMTC` (`Rasulgarh IoT`), and an active emergency ambulance (`UE-URLLC-1`).*

---

## Table of Contents

- [Why SliceX AI](#why-slicex-ai)
- [5G RAN Slicing Architecture](#5g-ran-slicing-architecture)
- [Platform Showcase](#platform-showcase)
  - [1. Bhubaneswar City Digital Twin — Judge Presentation Mode](#1-bhubaneswar-city-digital-twin--judge-presentation-mode)
  - [2. Quantile Forecast Cones, Tower Allocations & SLA Heatmaps](#2-quantile-forecast-cones-tower-allocations--sla-heatmaps)
  - [3. Cell-Level Network Lab (Real-Time Lockstep Simulation)](#3-cell-level-network-lab-real-time-lockstep-simulation)
  - [4. Network & AI Model Analytics](#4-network--ai-model-analytics)
- [Reproducible Benchmarks & Model Performance](#reproducible-benchmarks--model-performance)
- [Architecture Overview](#architecture-overview)
- [Local Setup & Execution](#local-setup--execution)
- [Repository Structure](#repository-structure)
- [Project Lineage & Credits](#project-lineage--credits)
- [Scientific Integrity & TRL 4 Scope Boundaries](#scientific-integrity--trl-4-scope-boundaries)

---

## Why SliceX AI

Emergency responders, ambulances, and mission-critical V2X links share the same 5G gNB radio hardware as consumer 4K video streams and massive IoT sensor fleets. Traditional allocation approaches struggle under disaster and congestion surges:

- **Static Slicing (`25% / 60% / 15%`)** strands unused radio bandwidth when one slice is idle and cannot scale URLLC capacity during sudden multi-ambulance emergencies.
- **Reactive Dynamic Slicing** adjusts quotas only *after* congestion or delay spikes have already occurred—one control tick too late for strict `10 ms` URLLC delay budgets.
- **SliceX AI** closes a strictly causal (`<= t - 1`) loop: classifying emerging network regimes, forecasting P50/P90/P95/P99 demand quantiles, solving a constrained 15-variable HiGHS Linear Program, enforcing a deterministic M/M/1 URLLC safety floor, and steering elastic eMBB load to neighboring towers (while never steering URLLC).

---

## 5G RAN Slicing Architecture

SliceX AI separates two independent simulation experiences—the **Bhubaneswar City Digital Twin** (`slicex/city/`) and the **Cell-Level Network Lab** (`slicex/engine/ab_runner.py`)—while executing both through one shared discrete-event SimPy queueing engine (`NetworkSliceSimulator`, `25` subframes × `20 ms`, `1,500 B` finite-buffer FIFO queues) and one shared `BaseAllocator` interface (`static`, `dynamic`, `slicex_ai`).

![One Physical Infrastructure, Three Isolated Logical Slices](docs/images/ran-slicing-architecture.png)
*Logical slice isolation over a shared `100 Mbps` nominal 5G gNB (`slicex/models/slice_types.py`).*

| Slice | Service Type | SST / 5QI / Priority | Target Delay (Max) | Target Reliability | Min–Max Bounds (100 Mbps Tower) | Static Share |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: |
| **URLLC** | Emergency & Critical | `SST 2` · `5QI 82` · `P1` | `5 ms` (`10 ms`) | `99.999%` | `20 – 90 Mbps` | `25%` |
| **eMBB** | Enhanced Broadband | `SST 1` · `5QI 6` · `P2` | `30 ms` (`80 ms`) | `99%` | `30 – 90 Mbps` | `60%` |
| **mMTC** | Massive IoT | `SST 3` · `5QI 9` · `P3` | `100 ms` (`300 ms`) | `95%` | `10 – 80 Mbps` | `15%` |

---

## Platform Showcase

### 1. Bhubaneswar City Digital Twin — Judge Presentation Mode

The City Digital Twin (`/app/judge-mode`) models **6 synthetic Bhubaneswar zones** (`SUM Hospital`, `NH-16 Corridor`, `Patia-Infocity IT Park`, `ITER Campus & Jagamohan Nagar`, `City Centre`, and `Rasulgarh IoT Hub`) served by **10 gNB sites** (`100 Mbps` nominal each) on a schematic `1000 × 800 m` grid (`SCHEMATIC CITY MODEL — NOT TO SCALE`).

![Bhubaneswar City Digital Twin Judge Presentation Mode](docs/images/judge-mode-city-twin.jpg)
*Side-by-side synchronized replay in Judge Presentation Mode comparing Static (`25/60/15`, `55.6%` continuity, `2/6` slice outages) against SliceX AI (`100.0%` single-seed `cyclone_day` continuity, `0/6` slice outages, `171.9 Mbps` eMBB neighbor steering).*

- **Built-in City Scenarios (6):** `cyclone_day`, `ambulance_burst`, `streaming_congestion`, `iot_burst`, `population_surge`, `tower_failure`—plus custom versioned scenarios created in `/app/configure`.
- **Neighbor eMBB Steering:** Offloads elastic eMBB demand across neighboring cells at an explicit `1.25 Mbps` capacity cost per `1 Mbps` steered; **URLLC traffic is never steered**.

---

### 2. Quantile Forecast Cones, Tower Allocations & SLA Heatmaps

Inside Judge Mode, every tick exposes full causal explainability (`<= t - 1` observations) so judges and operators can inspect *why* the allocator chose a specific safety floor or quantile risk target.

![Quantile Forecast Cone, Per-Tower Allocation, and Emergency SLA Heatmap](docs/images/judge-mode-forecast-sla.jpg)
*Top-left: Causal `P50` / `P90` / `P95` / `P99` URLLC quantile forecast cone vs. realized demand at `SUM Hospital` (`T+35` inspection). Top-right: Stacked per-tower slice allocations across all 10 gNBs with `20 Mbps` baseline and dynamic safety floor. Bottom: Zone-by-time Emergency SLA heatmap (`72/72` passing ambulance ticks).*

- **Event Classifier:** `RandomForestClassifier` (`300` balanced trees, `7` event states, `13` strictly causal relative features).
- **Demand Forecaster:** `XGBRegressor` (`350` trees, depth `6`, `33` features, scale-invariant delta target over `P50`/`P90`/`P95`/`P99`).
- **Optimizer & Safety Floor:** `15`-variable HiGHS Linear Program (`scipy.optimize.linprog(method="highs")`) paired with a deterministic M/M/1 URLLC safety controller and ordered donor reclamation (`eMBB` first, `mMTC` second).

---

### 3. Cell-Level Network Lab (Real-Time Lockstep Simulation)

The Cell-Level Network Lab (`/app/lab`) runs `DualLockstepABEngine` (`slicex/engine/ab_runner.py`), executing **Static**, **Dynamic**, and **SliceX AI** side-by-side in lockstep on identical seeded UE arrivals, mobility trajectories, handovers, and RF faults across `3`, `10`, or `20` gNBs (`X1`–`X10`), streaming live telemetry over `/ws/telemetry`.

![Cell-Level Network Lab Live Lockstep Canvas](docs/images/cell-level-network-lab.jpg)
*Live `X6 Combined Crisis + Failover` (`10 gNBs`, `Seed 42`) run comparing Static (`14.2 ms · LOST`), Dynamic (`8.6 ms · ALIVE`), and SliceX AI (`3.7 ms · ALIVE`) with auto-tracking ambulance cell (`gNB-3`), `gNB-6 OFFLINE (KILLED)`, `36 Mbps` corridor route pre-reservation, and live fault injection switches.*

- **Handover & Route Pre-Reservation:** Evaluates `36 Mbps` next-tower corridor reservation (`2 ms` assumed make-before-break vs. `18 ms` interruption without reservation).
- **Interactive Fault Injection:** Live toggle switches for `URLLC Emergency Burst (+28 Mbps)`, `eMBB 4K Crowd Surge (+75 Mbps)`, `mMTC Storm`, `Noisy Neighbour`, and individual tower kill/restore actions.

---

### 4. Network & AI Model Analytics

The Analytics view (`/app/analytics`) surfaces promoted model artifacts from `models/model_metrics.json`, runs live multi-seed breaking-point stress sweeps (ambulance count `5..40` and `SUM Hospital` tower damage `20%..100%`), and documents the formal metric formulas.

![Network & AI Model Analytics Dashboard](docs/images/network-ai-analytics.jpg)
*Promoted model cards (`RF Event Classifier`, `City XGBoost Quantile Forecaster`, `Cell-Lab Quantile Forecaster`), measured stress sweeps (`2 seeds`), and the Formal Metric Definitions & Units Catalog.*

---

## Reproducible Benchmarks & Model Performance

All metrics below are measured directly from saved multi-seed experiment outputs in `experiments/` and `models/model_metrics.json`, never substituted from external/static estimates.

![Reproducible Multi-Seed Evidence and X1-X10 Benchmark Chart](docs/images/research-multi-seed-evidence.png)
*Public Research section (`/research`) displaying measured multi-seed outputs (`experiments/verified_benchmark_results.json`, `5 seeds`) alongside explicit eMBB/SLA/fairness trade-offs.*

### City Twin Multi-Seed Benchmark (`experiments/city_benchmark.json`, `3 seeds`)

| Scenario | Static Continuity | Dynamic Continuity | SliceX AI Continuity | SliceX AI URLLC P95 Delay |
| :--- | :---: | :---: | :---: | :---: |
| `cyclone_day` | `55.56%` | `71.29%` | **`96.76%`** | `3.68 ms` |
| `ambulance_burst` | `39.06%` | `65.63%` | **`95.31%`** | `3.77 ms` |
| `streaming_congestion` | `100.00%` | `100.00%` | `100.00%` | `2.92 ms` |
| `iot_burst` | `100.00%` | `100.00%` | `100.00%` | `2.94 ms` |
| `population_surge` | `68.75%` | `80.21%` | **`99.48%`** | `3.53 ms` |
| `tower_failure` | `46.88%` | `76.04%` | **`94.79%`** | `3.57 ms` |

### Cell-Level `X1`–`X10` Aggregate (`experiments/verified_benchmark_results.json`, `5 seeds`, `10 gNBs`)

| Metric | Static | Dynamic | SliceX AI | Notes / Explicit Trade-Offs |
| :--- | :---: | :---: | :---: | :--- |
| **Emergency Continuity** | `37.78%` | `64.31%` | **`80.88%`** | Higher URLLC ambulance SLA pass rate across `X1`–`X10` |
| **Longest Outage** | `22.88 s` | `1.42 s` | **`0.78 s`** | Shorter worst consecutive ambulance outage |
| **URLLC Packet Loss** | `14.92%` | `3.60%` | **`1.43%`** | Lower URLLC drops under burst/failover |
| **eMBB Throughput** | `265.5 Mbps` | `262.9 Mbps` | `258.9 Mbps` | Donor slice yields bandwidth to protect URLLC |
| **Overall SLA Compliance** | `88.76%` | `91.32%` | `79.31%` | Trade-off from aggressive URLLC donor reclamation |
| **Jain Fairness Index** | `0.9682` | `0.9950` | `0.9930` | Near-parity fairness across slices |

### Promoted Model Artifacts (`models/model_metrics.json`, version `v20261129_141318`)

| Artifact | Algorithm | Key Measured Metrics |
| :--- | :--- | :--- |
| **City Event Classifier** | `RandomForestClassifier` (`300` trees, balanced) | Held-out Val Accuracy `99.74%` · Held-out Cyclone Acc `96.87%` · Cyclone Macro F1 `77.26%` |
| **City Quantile Forecaster** | `XGBRegressor` (`reg:quantileerror`, `350` trees, depth `6`) | Held-out Cyclone URLLC `P99` coverage `97.3%` (`P50` MAE `0.86 Mbps`), eMBB `P99` `98.4%`, mMTC `P99` `98.5%` |
| **Cell-Lab Quantile Forecaster** | `GradientBoostingRegressor` (`quantile`, `120` trees, depth `4`) | URLLC `P99` coverage `99.1%` (`P50` MAE `1.08 Mbps`) |

---

## Architecture Overview

1. **Public Overview & Educational Walkthrough (`/`, `/problem`, `/solution`, `/technology`, `/research`, `/model-boundaries`)**
   - Explains 5G RAN slicing contention, the closed-loop pipeline, paired-seed evidence, and TRL 4 scope boundaries.
2. **Operations Workbench (`/app`, `/app/judge-mode`, `/app/lab`, `/app/configure`, `/app/slices`, `/app/decisions`, `/app/evaluation`, `/app/analytics`, `/app/artifacts`, `/app/system`, `/app/learn`)**
   - Unified React + TypeScript + Vite SPA communicating with FastAPI REST routes (`/api/*`) and live WebSocket telemetry (`/ws/telemetry`).
3. **Single-Process Runtime ([run.py](run.py), [slicex/api/app.py](slicex/api/app.py))**
   - Serves the API, WebSocket hub, Swagger docs (`/docs`), and built Vite SPA (`frontend/dist`) from one `uvicorn` worker (`workers=1`) so the in-memory Cell-Level Lab state and WebSocket subscribers remain coherent.

---

## Local Setup & Execution

### 1. Python Environment

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m pip install --no-deps --no-build-isolation -e .
```

### 2. Frontend Build

```powershell
cd frontend
npm install
npm run typecheck
npm run build
cd ..
```

### 3. Train Models & Export Offline Judge Artifacts

```powershell
.\.venv\Scripts\python.exe -m slicex.city.ml.train --traces 105 --ticks 58 --seed 2026
.\.venv\Scripts\python.exe -m slicex.city.export_demo
```

### 4. Run Single-Process Server (API + WebSocket + Built SPA)

```powershell
.\.venv\Scripts\python.exe run.py
```

Open `http://127.0.0.1:8000` (Swagger API docs at `http://127.0.0.1:8000/docs`).  
To bind a different host or port (for example, if port `8000` is already occupied), set `HOST`, `PORT`, and `ALLOWED_ORIGINS` before running `run.py`:

```powershell
$env:HOST = "127.0.0.1"
$env:PORT = "8002"
$env:ALLOWED_ORIGINS = "http://localhost:5173,http://127.0.0.1:5173,http://localhost:8002,http://127.0.0.1:8002"
.\.venv\Scripts\python.exe run.py
```

### 5. Reproducible Benchmarking & Verification

```powershell
# Multi-seed City Twin benchmark (6 scenarios) & stress sweeps
.\.venv\Scripts\python.exe -m slicex.city.benchmark --seeds 10
.\.venv\Scripts\python.exe -m slicex.city.stress --seeds 5

# Multi-seed Cell-Level X1-X10 benchmark + X2/X5/X6 ablations
.\.venv\Scripts\python.exe -m benchmarks.run_benchmark --seeds 30

# Automated unit, physics conservation, ML, persistence & API tests
.\.venv\Scripts\python.exe -m pytest -v
```

### 6. Docker Deployment

[Dockerfile](Dockerfile) and [docker-compose.yml](docker-compose.yml) define a multi-stage container build (`node:22-alpine` frontend stage + `python:3.12-slim` single-process runtime):

```bash
docker compose up --build
```

*(Note: Docker CLI was not installed on the original Windows build host, so container build/up was not executed locally.)*

---

## Repository Structure

```text
SliceX/
├── run.py                      # Single-process Uvicorn launcher (API + WS + built SPA)
├── slicex/
│   ├── ai/                     # Cell-level quantile forecaster
│   ├── algorithms/             # Static, Dynamic, HiGHS LP, Safety Controller, SliceX AI
│   ├── api/                    # FastAPI app, City/Lab REST routes, schemas, WebSocket hub
│   ├── city/                   # Bhubaneswar City Twin topology, scenarios, steering, ML pipeline
│   ├── engine/                 # SimPy subframe FIFO engine, DualLockstepABEngine, RNG, metrics
│   ├── evaluation/             # Paired statistics, CI95, ablations, reference isolation
│   ├── models/                 # Typed config, slice profiles, entities, units
│   └── persistence/            # SQLite run/scenario store, provenance hashing, CSV/PDF reports
├── benchmarks/                 # X1-X10 cell-level scenarios and paired benchmark runner
├── frontend/                   # React 19 + TypeScript + Vite + Tailwind + Recharts SPA
├── models/                     # Trained .joblib artifacts and model_metrics.json manifest
├── experiments/                # Saved multi-seed City & Cell benchmark JSON/CSV outputs
├── tests/                      # Automated unit, conservation, fairness, ML, persistence & API tests
├── docs/                       # Architecture decisions, fairness policy, assumptions & README images
└── Slicesim/ & examples/       # Preserved untouched original SliceSim (2019) reference code
```

---

## Project Lineage & Credits

- **Original SliceSim Simulator (2019):** Credited in the project reference guide to *Abdurrahman Dilmaç* and *Muhammed Emin Güre*, Boğaziçi University (2019), advised by *Prof. Tuna Tuğcu*. Preserved untouched in [Slicesim/](Slicesim/) and [examples/](examples/).
- **Earlier SliceSim Study (2021–22):** Credited to *Prateek Patil*, *Adnan Ladji*, *Yash Mahale*, and *Suraj Baddi*, KLE Technological University (2021–22).
- **SliceX AI Engine, City Twin, Quantile + LP Optimizer, Safety Controller & Benchmarks:** Credited to *Team SliceNet*, cleanly rebuilt with full test and provenance verification.

---

## Scientific Integrity & TRL 4 Scope Boundaries

For full engineering details, see [docs/ARCHITECTURE_AND_DECISIONS.md](docs/ARCHITECTURE_AND_DECISIONS.md), [docs/BENCHMARK_FAIRNESS.md](docs/BENCHMARK_FAIRNESS.md), and [docs/MODEL_ASSUMPTIONS_AND_BOUNDARIES.md](docs/MODEL_ASSUMPTIONS_AND_BOUNDARIES.md).

- **Evidence Provenance:** Newly measured runs record git commit, seeds, config hash, and `data_origin` (`simulated_single_run`, `simulated_multi_seed`, or `offline_saved_simulation_output`). Historical PRD Section 30 numbers are isolated under `source_reference` (`source_reference_prd_section_30`) and never substituted for measured outputs.
- **TRL 4 Simulation Scope:**
  - Discrete-event SimPy queueing (`20 ms` subframes, `1,500 B` packets); not a 3GPP PHY/MAC/HARQ or physical channel emulator.
  - Bhubaneswar zone coordinates and populations are synthetic; eMBB city scaling includes an explicit `/ 1000` aggregation factor.
  - O-RAN Near-RT RIC xApp / Non-RT RIC rApp mapping describes logical control-loop separation rather than a connected hardware RIC.
