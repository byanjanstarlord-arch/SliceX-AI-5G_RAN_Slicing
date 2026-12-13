# SliceX AI — Model Assumptions & Boundaries

This software is a **TRL 4 software simulation and research workbench**. It does **not** connect to or control a live 5G radio access network, 5G Core, or O-RAN RIC.

## Explicit Model Boundaries
1. **Abstract Resource Units**: Tower capacity and slice quotas are modelled in Mbps (with 20 ms subframe FIFO queues and 1,500-byte packets), not physical PRB allocation every 0.5–1 ms.
2. **Propagation & Radio Channel**: Uses fixed per-slice propagation baselines (`URLLC: 1.2 ms`, `eMBB: 10.0 ms`, `mMTC: 20.0 ms`), not 3GPP PHY/MAC/HARQ, fading, or MCS adaptation.
3. **Synthetic City & Traffic**: The 6-zone, 10-gNB Bhubaneswar city map (`1000 × 800 m`) is schematic and **NOT TO SCALE**. Populations, 4K streams, IoT sensors, and ambulance counts are illustrative synthetic defaults, not operator or census telemetry.
4. **eMBB ÷ 1000 Aggregation Scale**: eMBB city formula `(4K_streams × 25 Mbps + other_active × 0.5 Mbps) ÷ 1000` represents realistic aggregate cell pressure inside a 100 Mbps simulated gNB.
5. **Handover & Route Pre-Reservation Assumptions**: `36 Mbps` next-tower URLLC reservation and `2 ms` (with pre-reservation) vs `18 ms` (without) make-before-break interruption durations are model assumptions, not field radio measurements.
6. **Noisy-Neighbour & Isolation Leak**: `86%` usable capacity under noisy-neighbour interference and `0.012 Mbit/Mbps` spillover above `4 Mbps` unserved `eMBB + mMTC` (capped at `0.85 Mbit/tick`) are model assumptions applied identically to all three allocators.
7. **Core Network**: 5G Core (AMF/SMF/UPF/PCF/NSSF) and slice admission control are outside scope; emergency declaration signals are assumed to arrive from the core.
8. **O-RAN Mapping**: The proposed mapping to Near-RT RIC xApp (10 ms–1 s loop over E2) and Non-RT RIC rApp (policy/retraining over A1) is architectural guidance only, not an implemented E2/A1 interface.
9. **Safety & Capacity Limits**: The deterministic safety controller enforces the URLLC floor only within physical tower capacity; when capacity is insufficient (e.g., severe multi-tower cascade or extreme ambulance overload), SliceX AI reports infeasibility and SLA degradation honestly.
