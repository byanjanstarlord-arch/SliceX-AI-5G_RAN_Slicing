"""WebSocket live telemetry handler and background simulation loop (/ws/telemetry)."""

from __future__ import annotations

import asyncio
import json
from typing import Any

from fastapi import APIRouter, WebSocket, WebSocketDisconnect

router = APIRouter()


async def broadcast_snapshot(mgr: Any, snapshot: dict[str, Any]) -> None:
    """Broadcast combined lockstep telemetry snapshot to all connected WebSocket clients."""
    if not mgr.ws_clients:
        return
    payload = json.dumps({"type": "telemetry_snapshot", "data": snapshot})
    stale: list[WebSocket] = []
    for ws in list(mgr.ws_clients):
        try:
            await ws.send_text(payload)
        except Exception:
            stale.append(ws)
    for ws in stale:
        mgr.ws_clients.discard(ws)


async def live_lab_ticker(mgr: Any) -> None:
    """Background coroutine advancing DualLockstepABEngine while running=True."""
    while True:
        interval = 0.25
        snap_to_send: dict[str, Any] | None = None
        with mgr.lab_lock:
            interval = max(0.1, float(mgr.lab_engine.playback_interval_s))
            if mgr.lab_engine.running:
                snap_to_send = mgr.lab_engine.step()

        if snap_to_send is not None:
            await broadcast_snapshot(mgr, snap_to_send)
        await asyncio.sleep(interval if snap_to_send is not None else 0.25)


@router.websocket("/ws/telemetry")
async def ws_telemetry(websocket: WebSocket) -> None:
    await websocket.accept()
    mgr = websocket.app.state.manager
    mgr.ws_clients.add(websocket)

    try:
        # Send immediate full snapshot upon connect/reconnect for recovery
        with mgr.lab_lock:
            snap = mgr.lab_engine.latest_snapshot or mgr.lab_engine.step()
        await websocket.send_text(json.dumps({"type": "telemetry_snapshot", "data": snap}))

        while True:
            try:
                raw = await asyncio.wait_for(websocket.receive_text(), timeout=15.0)
                msg = json.loads(raw)
                action = msg.get("action")
                if action == "ping":
                    await websocket.send_text(json.dumps({"type": "pong"}))
                elif action == "snapshot":
                    with mgr.lab_lock:
                        cur = mgr.lab_engine.latest_snapshot or mgr.lab_engine.step()
                    await websocket.send_text(json.dumps({"type": "telemetry_snapshot", "data": cur}))
            except TimeoutError:
                await websocket.send_text(json.dumps({"type": "heartbeat"}))
    except WebSocketDisconnect:
        mgr.ws_clients.discard(websocket)
    except Exception:
        mgr.ws_clients.discard(websocket)
