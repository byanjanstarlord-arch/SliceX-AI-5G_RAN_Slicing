import { useCallback, useEffect, useRef, useState } from "react";
import { api, telemetryWsUrl } from "../lib/api";
import { LabTelemetryFrame } from "../types/slicex";

export type WsStatus = "connecting" | "connected" | "reconnecting" | "offline";

export function useTelemetrySocket(enabled: boolean) {
  const [frame, setFrame] = useState<LabTelemetryFrame | null>(null);
  const [status, setStatus] = useState<WsStatus>("connecting");
  const [lastUpdatedAt, setLastUpdatedAt] = useState<string | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const retryRef = useRef<number>(0);
  const timerRef = useRef<number | null>(null);

  const fetchSnapshotFallback = useCallback(async () => {
    try {
      const snap = await api.getLabSnapshot();
      setFrame(snap);
      setLastUpdatedAt(new Date().toISOString());
    } catch {
      setStatus("offline");
    }
  }, []);

  useEffect(() => {
    if (!enabled) return;
    let unmounted = false;

    const connect = () => {
      if (unmounted) return;
      setStatus(retryRef.current > 0 ? "reconnecting" : "connecting");
      const ws = new WebSocket(telemetryWsUrl());
      wsRef.current = ws;

      ws.onopen = () => {
        if (unmounted) return;
        retryRef.current = 0;
        setStatus("connected");
      };

      ws.onmessage = (ev) => {
        if (unmounted) return;
        try {
          const msg = JSON.parse(ev.data);
          if (msg.type === "telemetry_snapshot" && msg.data) {
            setFrame(msg.data as LabTelemetryFrame);
            setLastUpdatedAt(new Date().toISOString());
          }
        } catch {
          // ignore malformed frames
        }
      };

      ws.onerror = () => {
        ws.close();
      };

      ws.onclose = () => {
        if (unmounted) return;
        const delayMs = Math.min(8000, 800 * Math.pow(1.6, retryRef.current));
        retryRef.current += 1;
        setStatus(retryRef.current > 3 ? "offline" : "reconnecting");
        fetchSnapshotFallback();
        timerRef.current = window.setTimeout(connect, delayMs);
      };
    };

    connect();
    const hb = window.setInterval(() => {
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ action: "ping" }));
      }
    }, 10000);

    return () => {
      unmounted = true;
      window.clearInterval(hb);
      if (timerRef.current) window.clearTimeout(timerRef.current);
      if (wsRef.current) wsRef.current.close();
    };
  }, [enabled, fetchSnapshotFallback]);

  const requestSnapshot = useCallback(() => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ action: "snapshot" }));
    } else {
      fetchSnapshotFallback();
    }
  }, [fetchSnapshotFallback]);

  return { frame, setFrame, status, lastUpdatedAt, requestSnapshot };
}
