"""Phase 8 tests: FastAPI REST endpoints, validation, reports, and WebSocket /ws/telemetry."""

import json

from fastapi.testclient import TestClient

from slicex.api.app import create_app


def test_rest_endpoints_and_websocket_telemetry(tmp_path, monkeypatch) -> None:
    monkeypatch.setenv("SLICEX_DB_PATH", str((tmp_path / "api_test.db").as_posix()))
    monkeypatch.setenv("SLICEX_REPORTS_DIR", str((tmp_path / "reports").as_posix()))
    monkeypatch.setenv("SLICEX_EXPERIMENTS_DIR", str((tmp_path / "experiments").as_posix()))

    app = create_app()
    with TestClient(app) as client:
        # Health & status
        st = client.get("/api/status")
        assert st.status_code == 200
        assert st.json()["status"] == "healthy"

        # Swagger docs
        docs = client.get("/docs")
        assert docs.status_code == 200

        # City zones & scenarios
        z = client.get("/api/city/zones")
        assert z.status_code == 200
        assert len(z.json()["zones"]) == 6
        assert len(z.json()["stations"]) == 10
        assert "NOT TO SCALE" in z.json()["map_label"]

        sc = client.get("/api/city/scenarios")
        assert sc.status_code == 200
        assert len(sc.json()["builtin"]) == 6

        # Precomputed Cyclone Day compare + PDF/CSV reports
        cmp_res = client.post("/api/city/compare", json={"scenario_id": "cyclone_day", "seed": 42})
        assert cmp_res.status_code == 200
        cid = cmp_res.json()["comparison_id"]
        assert "static" in cmp_res.json()["runs"]
        assert "slicex_ai" in cmp_res.json()["runs"]

        csv_res = client.get(f"/api/city/report/{cid}.csv")
        assert csv_res.status_code == 200
        assert "trace_hash" in csv_res.text

        pdf_res = client.get(f"/api/city/report/{cid}")
        assert pdf_res.status_code == 200
        assert pdf_res.headers["content-type"] == "application/pdf"
        assert len(pdf_res.content) > 1500

        # Slice profiles validation error handling (422, no traceback leak)
        slices_get = client.get("/api/slices")
        assert slices_get.status_code == 200
        bad_profs = slices_get.json()["profiles"]
        bad_profs["URLLC"]["guaranteed_min_mbps"] = 80.0
        bad_res = client.post("/api/slices", json={"profiles": bad_profs, "tower_capacity_mbps": 100.0})
        assert bad_res.status_code == 422

        # Cell lab controls & fault injection
        step_res = client.post("/api/control/step")
        assert step_res.status_code == 200
        assert step_res.json()["tick"] >= 1

        fault_res = client.post("/api/faults", json={"fault": "noisy_neighbour", "enabled": True})
        assert fault_res.status_code == 200
        assert fault_res.json()["snapshot"]["fault_state"]["noisy_neighbour"] is True

        tog_res = client.post("/api/base-station/cell-gNB-1/toggle")
        assert tog_res.status_code == 200
        assert tog_res.json()["toggle_result"]["active"] is False

        # WebSocket telemetry snapshot recovery + heartbeat ping
        with client.websocket_connect("/ws/telemetry") as ws:
            msg = json.loads(ws.receive_text())
            assert msg["type"] == "telemetry_snapshot"
            assert "allocators" in msg["data"]
            assert set(msg["data"]["allocators"].keys()) == {"static", "dynamic", "slicex_ai"}
            ws.send_text(json.dumps({"action": "ping"}))
            pong = json.loads(ws.receive_text())
            assert pong["type"] == "pong"
