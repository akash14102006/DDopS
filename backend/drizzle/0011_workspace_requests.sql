CREATE TABLE IF NOT EXISTS workspace_requests (
 actor TEXT PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
 scope TEXT NOT NULL CHECK(scope='local'),
 requested BIGINT NOT NULL,
 state TEXT NOT NULL CHECK(state IN ('pending','declined')),
 updated BIGINT NOT NULL
);
CREATE INDEX IF NOT EXISTS workspace_queue ON workspace_requests(scope,state,requested);
