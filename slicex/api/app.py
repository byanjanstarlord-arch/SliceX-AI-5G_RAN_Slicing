"""FastAPI application entrypoint serving /api, /ws/telemetry, /docs, and built React SPA."""

from __future__ import annotations

import asyncio
import logging
import os
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from slicex.api.city_routes import router as city_router
from slicex.api.lab_routes import router as lab_router
from slicex.api.state import AppStateManager
from slicex.api.ws import live_lab_ticker
from slicex.api.ws import router as ws_router

logger = logging.getLogger("slicex.api")


@asynccontextmanager
async def lifespan(app: FastAPI):
    mgr = AppStateManager()
    app.state.manager = mgr
    mgr._loop_task = asyncio.create_task(live_lab_ticker(mgr))
    try:
        yield
    finally:
        mgr.shutdown()


def create_app() -> FastAPI:
    app = FastAPI(
        title="SliceX AI — 5G RAN Slicing & Emergency Connectivity API",
        version="2.0.0",
        docs_url="/docs",
        lifespan=lifespan,
    )

    allowed_raw = os.environ.get(
        "ALLOWED_ORIGINS",
        "http://localhost:5173,http://127.0.0.1:5173,http://localhost:8000,http://127.0.0.1:8000",
    )
    allowed = [o.strip() for o in allowed_raw.split(",") if o.strip()]
    app.add_middleware(
        CORSMiddleware,
        allow_origins=allowed,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @app.exception_handler(Exception)
    async def _safe_exception_handler(_request: Request, exc: Exception) -> JSONResponse:
        logger.exception("Unhandled API error: %s", type(exc).__name__)
        return JSONResponse(
            status_code=500,
            content={"error": "internal_server_error", "message": "An unexpected simulation or server error occurred."},
        )

    app.include_router(city_router)
    app.include_router(lab_router)
    app.include_router(ws_router)

    # Serve built Vite frontend if present (single-process production/Docker serving)
    dist_dir = Path("frontend/dist")
    if dist_dir.exists() and (dist_dir / "index.html").exists():
        assets_dir = dist_dir / "assets"
        if assets_dir.exists():
            app.mount("/assets", StaticFiles(directory=assets_dir), name="assets")
        demo_dir = dist_dir / "demo"
        if demo_dir.exists():
            app.mount("/demo", StaticFiles(directory=demo_dir), name="demo")

        @app.get("/{full_path:path}", include_in_schema=False)
        async def serve_spa(full_path: str):
            candidate = dist_dir / full_path
            if full_path and candidate.exists() and candidate.is_file():
                return FileResponse(candidate)
            return FileResponse(dist_dir / "index.html")

    return app


app = create_app()
