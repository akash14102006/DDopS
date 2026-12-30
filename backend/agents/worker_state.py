"""Guard a single-writer AppSail worker and prepare offline SQLite restores."""
from contextlib import ExitStack, closing
from pathlib import Path
import os
import re
import sqlite3
import uuid

FILES = {"runs.db": ("runs", "events", "inbox", "seen", "inputs"),
         "checkpoints.db": ("checkpoints", "writes"), "groq.db": ("requests",)}


def existing(root, name, mode="ro"):
    path = root / name
    if not path.is_file() or path.is_symlink():
        raise ValueError("Worker database unavailable")
    return sqlite3.connect(path.as_uri() + "?mode=" + mode, uri=True, timeout=3)


def validate(root, identity):
    if not re.fullmatch("[0-9a-f]{32}", identity):
        raise ValueError("Worker store identity required")
    with ExitStack() as stack:
        databases = {}
        for name, tables in FILES.items():
            db = stack.enter_context(closing(existing(root, name)))
            databases[name] = db
            if db.execute("PRAGMA quick_check").fetchall() != [("ok",)]:
                raise ValueError("Worker integrity check failed")
            if db.execute("SELECT id, component FROM ddops_store").fetchall() != [(identity, name)]:
                raise ValueError("Wrong worker database")
            for table in tables:
                db.execute(f"SELECT 1 FROM {table} LIMIT 0")
        pending = databases["runs.db"].execute("SELECT id FROM runs WHERE state='awaiting_review'")
        for (run,) in pending:
            if not databases["checkpoints.db"].execute(
                    "SELECT 1 FROM checkpoints WHERE thread_id=? LIMIT 1", (run,)).fetchone():
                raise ValueError("Pending review without a checkpoint")


def acquire(env, app):
    path = Path(env.get("DDOPS_HOME", ""))
    if not path.is_absolute():
        raise ValueError("External worker store required")
    root = path.resolve(strict=True)
    if root.is_relative_to(app.resolve()) or not root.is_dir():
        raise ValueError("Refusing application-local worker data")
    # Keep the dedicated SQLite writer transaction alive for the process lifetime.
    # SQLite releases the lock even on an unclean process exit.
    lock = existing(root, "worker-lock.db", "rw")
    try:
        lock.execute("PRAGMA busy_timeout=0")
        lock.execute("BEGIN IMMEDIATE")
        validate(root, env.get("DDOPS_WORKER_STORE_ID", ""))
        return root, lock
    except BaseException:
        lock.close()
        raise


def snapshot(source, destination):
    """Operator-only. Quiesce the worker first. Never modify the source tables."""
    source = source.resolve(strict=True)
    destination = destination.resolve()
    if destination.is_relative_to(source):
        raise ValueError("Use a separate protected directory")
    identity = uuid.uuid4().hex
    with ExitStack() as stack:
        def hold(name):
            db = stack.enter_context(closing(existing(source, name, "rw")))
            db.execute("BEGIN IMMEDIATE")
            return db

        if (source / "worker-lock.db").exists():
            hold("worker-lock.db")
        runs = hold("runs.db")
        if runs.execute("SELECT 1 FROM runs WHERE state IN ('queued','running') LIMIT 1").fetchone():
            raise ValueError("Drain active work before taking a snapshot")
        sources = (runs, hold("checkpoints.db"), hold("groq.db"))
        # Check provenance while all writers are fenced, before stamping a new identity.
        marker = source / "store-id"
        pinned = [db.execute("SELECT 1 FROM sqlite_schema WHERE name='ddops_store'").fetchone()
                  for db in sources]
        if any(pinned) or marker.exists() or marker.is_symlink() or (source / "worker-lock.db").exists():
            if not all(pinned) or marker.is_symlink() or not marker.is_file():
                raise ValueError("Incomplete worker identity")
            validate(source, marker.read_text(encoding="ascii"))
        destination.mkdir(mode=0o700, exist_ok=False)
        for name in FILES:
            with closing(existing(source, name)) as reader, closing(sqlite3.connect(destination / name)) as out:
                reader.backup(out)
                with out:
                    out.execute("CREATE TABLE IF NOT EXISTS ddops_store(id TEXT PRIMARY KEY, component TEXT)")
                    out.execute("DELETE FROM ddops_store")
                    out.execute("INSERT INTO ddops_store VALUES (?,?)", (identity, name))
        validate(destination, identity)
        with closing(sqlite3.connect(destination / "worker-lock.db")) as lock:
            lock.execute("CREATE TABLE single_writer (id INTEGER PRIMARY KEY)")
        # The operator reads this from protected storage, never from logs.
        with (destination / "store-id").open("x", encoding="ascii") as marker:
            marker.write(identity)
    return identity


if __name__ == "__main__":
    import argparse
    parser = argparse.ArgumentParser(description="Prepare a fresh private worker restore from a drained source")
    parser.add_argument("source", type=Path)
    parser.add_argument("destination", type=Path)
    args = parser.parse_args()
    os.umask(0o077)
    snapshot(args.source, args.destination)
    print("Verified offline copy. Keep the restore directory private.")
