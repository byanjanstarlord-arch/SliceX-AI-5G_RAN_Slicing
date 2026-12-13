# Source Audit & Legacy Baseline Record

## 1. Preserved Legacy Artifacts
- `Slicesim/` and `examples/` contain an untouched copy of the original SliceSim codebase (Boğaziçi University, 2019: Abdurrahman Dilmaç & Muhammed Emin Güre, advised by Prof. Tuna Tuğcu; earlier study by Prateek Patil, Adnan Ladji, Yash Mahale & Suraj Baddi, KLE Technological University, 2021–22).
- `SliceX AI` (`slicex/`, `benchmarks/`, `frontend/`) is a **clean rebuild** aligned to `SliceX_AI_Complete_PRD_v2.0.pdf`, `SliceX AI - Architecture and Prototype.pdf`, and `SliceX AI - Judge Prep Guide.pdf` (Team SliceNet).

## 2. Original SliceSim Behavior & Known Limitations Recorded During Audit
1. **CLI-coupled execution**: `Slicesim/__main__.py` redirects `sys.stdout` globally and runs module-level code on import.
2. **Unseeded randomness**: Calls `random.seed()` with no argument, preventing deterministic trace reproduction.
3. **KDTree startup bug**: `KDTree.last_run_time = 0` skips initial association at `t = 0`.
4. **Static partitioning only**: `Slice.ratios` are fixed per base station; `threshold` in YAML is unused ("future work").
5. **Legacy QoS class numbering**: Uses project-defined `qos_class` (`URLLC=1, mMTC=2, eMBB=3` in README vs `5/2/1` in `examples/slicing.yaml`). SliceX AI keeps scheduling priority (`1/2/3`), SST (`2/1/3`), 5QI (`82/6/9`), and ARP metadata strictly separated.
6. **Input YAML quirks**: `examples/slicing.yaml` contains `BS_10` typo `MTC` instead of `mMTC` and `BS_19` `capacity_bandwidth: 50` bps outlier.
7. **Prior work figures**: Earlier SliceSim study figures (`83%/64%` connected clients, `43.79/173.69 Gbps`) belong strictly to that prior work and are never presented as SliceX AI measurements.
