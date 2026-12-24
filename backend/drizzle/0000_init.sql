CREATE TABLE cases (
 id TEXT PRIMARY KEY, scope TEXT NOT NULL, external_id TEXT NOT NULL, digest TEXT NOT NULL,
 title TEXT NOT NULL, service TEXT NOT NULL, priority TEXT NOT NULL, source TEXT NOT NULL,
 opened INTEGER NOT NULL, updated INTEGER NOT NULL, state TEXT NOT NULL,
 verdict TEXT NOT NULL, family TEXT NOT NULL, affected INTEGER NOT NULL,
 version INTEGER NOT NULL DEFAULT 1, signature TEXT NOT NULL, body TEXT NOT NULL, analysis TEXT NOT NULL,
 UNIQUE(scope,source,external_id)
);
--> statement-breakpoint
CREATE INDEX case_time ON cases(scope,opened DESC);
--> statement-breakpoint
CREATE INDEX case_memory ON cases(scope,service,family,state);
--> statement-breakpoint
CREATE TABLE history (
 seq INTEGER PRIMARY KEY AUTOINCREMENT, case_id TEXT NOT NULL REFERENCES cases(id),
 actor TEXT NOT NULL, action TEXT NOT NULL, note TEXT NOT NULL, at INTEGER NOT NULL,
 revision INTEGER NOT NULL, UNIQUE(case_id,revision)
);
--> statement-breakpoint
CREATE TABLE limits (bucket TEXT PRIMARY KEY, count INTEGER NOT NULL, expires INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE keys (digest TEXT PRIMARY KEY,scope TEXT UNIQUE NOT NULL,created INTEGER NOT NULL);
