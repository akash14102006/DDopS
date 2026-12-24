CREATE TABLE IF NOT EXISTS ai_evidence (
 source TEXT NOT NULL, seq INTEGER NOT NULL, ref TEXT PRIMARY KEY, observed INTEGER NOT NULL,
 received INTEGER NOT NULL, trace TEXT, signal TEXT NOT NULL, run TEXT, body TEXT NOT NULL,
 expires INTEGER NOT NULL, UNIQUE(source,seq)
);
CREATE INDEX IF NOT EXISTS ai_trace ON ai_evidence(trace);
CREATE INDEX IF NOT EXISTS ai_time ON ai_evidence(observed);
CREATE TABLE IF NOT EXISTS ai_source(source TEXT PRIMARY KEY, watermark INTEGER, last_read INTEGER,last_event INTEGER, dropped INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS ai_runs(
 id TEXT PRIMARY KEY,actor TEXT NOT NULL,request_key TEXT NOT NULL,question TEXT NOT NULL,created INTEGER NOT NULL,
 target TEXT,version INTEGER NOT NULL,kind TEXT,state TEXT,payload TEXT,digest TEXT,UNIQUE(actor,request_key)
);
CREATE TABLE IF NOT EXISTS ai_votes(
 run TEXT PRIMARY KEY,version INTEGER,digest TEXT,actor TEXT,choice TEXT,reason TEXT,at INTEGER,previous TEXT
);
CREATE TABLE IF NOT EXISTS ai_cases(
 id TEXT PRIMARY KEY,fingerprint TEXT,category TEXT,operation TEXT,first_at INTEGER,last_at INTEGER,severity TEXT,state TEXT,version INTEGER
);
CREATE TABLE IF NOT EXISTS ai_attempts(id TEXT PRIMARY KEY,incident TEXT,trace TEXT,at INTEGER,reason TEXT);
