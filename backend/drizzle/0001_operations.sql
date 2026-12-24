CREATE TABLE parcels(
 tenant TEXT NOT NULL, reference TEXT NOT NULL, area TEXT NOT NULL, route TEXT NOT NULL,
 status TEXT NOT NULL, lat REAL, lon REAL, due INTEGER NOT NULL, seen INTEGER NOT NULL,
 note TEXT NOT NULL, version INTEGER NOT NULL,
 PRIMARY KEY(tenant,reference)
);
--> statement-breakpoint
CREATE INDEX parcels_time ON parcels(tenant,seen DESC);
--> statement-breakpoint
CREATE TABLE scans(
 tenant TEXT NOT NULL, reference TEXT NOT NULL, seen INTEGER NOT NULL, payload TEXT NOT NULL,
 actor TEXT NOT NULL, PRIMARY KEY(tenant,reference,seen)
);
--> statement-breakpoint
CREATE TABLE ops(
 tenant TEXT NOT NULL, kind TEXT NOT NULL, id TEXT NOT NULL, changed INTEGER NOT NULL,
 body TEXT NOT NULL, PRIMARY KEY(tenant,kind,id)
);
--> statement-breakpoint
CREATE INDEX ops_list ON ops(tenant,kind,changed DESC);
--> statement-breakpoint
CREATE TABLE ledger(
 seq INTEGER PRIMARY KEY AUTOINCREMENT, tenant TEXT NOT NULL, actor TEXT NOT NULL,
 action TEXT NOT NULL, subject TEXT NOT NULL, at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX ledger_scope ON ledger(tenant,seq DESC);
