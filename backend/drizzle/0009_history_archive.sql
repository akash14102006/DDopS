-- One delivery receipt per worker lifecycle state. Never store a second copy of raw evidence here.
CREATE TABLE history_archive (
 run TEXT NOT NULL REFERENCES ai_runs(id) ON DELETE CASCADE,
 state TEXT NOT NULL,
 attempted INTEGER NOT NULL,
 attempts INTEGER NOT NULL DEFAULT 0,
 due INTEGER NOT NULL,
 receipt TEXT,
 verified INTEGER,
 PRIMARY KEY(run,state)
);
