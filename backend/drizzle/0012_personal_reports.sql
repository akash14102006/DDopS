CREATE TABLE IF NOT EXISTS personal_reports(
 id TEXT PRIMARY KEY, actor TEXT NOT NULL REFERENCES accounts(id), scope TEXT NOT NULL,
 created BIGINT NOT NULL, model TEXT NOT NULL, tokens INTEGER, answer TEXT NOT NULL, evidence TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS private_history ON personal_reports(actor,scope,created);
