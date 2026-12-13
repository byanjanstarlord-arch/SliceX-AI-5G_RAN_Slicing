"""Single-process SliceX AI runner (`python run.py`) serving UI + API + WebSocket on one port."""

from __future__ import annotations

import os
import uvicorn


def main() -> None:
    host = os.environ.get("HOST", "0.0.0.0")
    port = int(os.environ.get("PORT", "8000"))
    log_level = os.environ.get("LOG_LEVEL", "info").lower()
    # Single worker required for shared in-memory Cell-Level Lab instance (PRD Section 28.2)
    uvicorn.run("slicex.api.app:app", host=host, port=port, workers=1, log_level=log_level)


if __name__ == "__main__":
    main()
