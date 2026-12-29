CREATE TABLE run_access(run TEXT PRIMARY KEY REFERENCES ai_runs(id), session TEXT NOT NULL, deadline INTEGER NOT NULL);
CREATE INDEX session_runs ON run_access(session);
CREATE TABLE runtime_evaluations(id TEXT PRIMARY KEY,at INTEGER,category TEXT,observations INTEGER,passed INTEGER,latency_ms REAL);
