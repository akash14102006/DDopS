"""Zoho AppSail entry point for the isolated DDopS evidence worker."""
import os
import sys
from pathlib import Path

root = Path(__file__).resolve().parent
sys.path.insert(0, str(root / "vendor"))
if not os.environ.get("X_ZOHO_CATALYST_LISTEN_PORT"):
    raise RuntimeError("AppSail only")
from worker_state import acquire

if os.getenv("DDOPS_STORAGE")=="postgres":
    if not os.getenv("DDOPS_WORKER_POSTGRES") or not os.getenv("DDOPS_WORKER_STORE_ID"):
        raise RuntimeError("Pinned PostgreSQL worker required")
    store = root/"state"
else:
    store, writer_lock = acquire(os.environ, root)
os.environ.update(DDOPS_HOME=str(store), DDOPS_BRIDGE="1",
                  DDOPS_SERVICE="ddops-website", DDOPS_DEEP="0",
                  DDOPS_MODEL="", FEDEX_ENABLED="false")
if len(os.environ.get("DDOPS_SERVICE_KEY","")) < 40:
    raise RuntimeError("Service credential required")

import uvicorn
from server import app

uvicorn.run(app, host="0.0.0.0", port=int(os.environ["X_ZOHO_CATALYST_LISTEN_PORT"]),
            access_log=False, proxy_headers=False)
