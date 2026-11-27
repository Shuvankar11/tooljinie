"""Backwards-compatible entrypoint re-exporting the FastAPI app from main.py."""

import os
from main import app  # noqa: F401

if __name__ == "__main__":
    import uvicorn

    port_str = os.environ.get("SERVER_PORT") or os.environ.get("PORT") or "8000"
    uvicorn.run(app, host="0.0.0.0", port=int(port_str))
