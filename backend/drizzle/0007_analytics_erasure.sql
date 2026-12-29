-- Keep the deletion handle separate from event history. Never store an address or a provider secret here.
CREATE TABLE analytics_erasure(
 id TEXT PRIMARY KEY,
 actor TEXT NOT NULL,
 scope TEXT NOT NULL,
 subject TEXT UNIQUE,
 attempted INTEGER NOT NULL,
 requested INTEGER,
 confirmed INTEGER,
 receipt TEXT,
 CHECK(confirmed IS NULL OR (requested IS NOT NULL AND receipt IS NOT NULL AND subject IS NULL))
);
CREATE INDEX erasure_queue ON analytics_erasure(requested,confirmed);
INSERT OR IGNORE INTO analytics_erasure(id,actor,scope,subject,attempted)
 SELECT lower(hex(randomblob(16))),actor,scope,subject,max(accepted) FROM product_events
 WHERE accepted IS NOT NULL GROUP BY subject;
