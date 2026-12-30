"""Exercise the actual worker saver without starting any external services."""
import os
import re
import sys
from pathlib import Path
from urllib.parse import urlsplit

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "agents"))
from langgraph.checkpoint.base import empty_checkpoint
from pg_worker import Store

phase, marker = sys.argv[1:]
if not re.fullmatch(r"dev-check-[a-f0-9]{32}", marker) or not __debug__:
    raise ValueError("Invalid probe")
if urlsplit(os.environ["DDOPS_WORKER_POSTGRES"]).hostname != (
    "ep-quiet-bonus-bs0jiumr.c-7.ap-southeast-1.aws.neon.tech"
):
    raise ValueError("Wrong development endpoint")

config = {"configurable": {"thread_id": marker, "checkpoint_ns": ""}}
store = Store()
try:
    status = store.writer.execute(
        "SELECT current_user AS role, has_schema_privilege('ddops_web','usage') AS cross_access"
    ).fetchone()
    assert status == {"role": "ddops_worker_app", "cross_access": False}
    versions = store.writer.execute("SELECT v FROM checkpoint_migrations ORDER BY v").fetchall()
    assert [row["v"] for row in versions] == list(range(len(store.saver.MIGRATIONS)))
    if phase == "write":
        assert store.saver.get(config) is None
        checkpoint = empty_checkpoint()
        checkpoint["channel_values"] = {"probe": [marker]}
        checkpoint["channel_versions"] = {"probe": "1"}
        store.saver.put(config, checkpoint, {"source": "input", "step": 0}, {"probe": "1"})
    elif phase == "restart":
        assert store.saver.get(config)["channel_values"] == {"probe": [marker]}
    elif phase == "cleanup":
        store.saver.delete_thread(marker)
        assert store.saver.get(config) is None
    else:
        raise ValueError("Unknown phase")
finally:
    store.close()
print("ok")
