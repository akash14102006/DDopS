CREATE TABLE IF NOT EXISTS ai_review_sync (
 run TEXT PRIMARY KEY REFERENCES ai_votes(run),
 acknowledged INTEGER, revision TEXT, attempts INTEGER NOT NULL DEFAULT 0, last_attempt INTEGER
);
