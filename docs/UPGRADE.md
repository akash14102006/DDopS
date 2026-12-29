
## Account foundation · 2026-12-29

Target is FedEx/DDopS, Node 24.15 and LangGraph. The other Python delivery lab and its historical benchmarks are separate. Local only. No deployment or production data tests.
Baseline e6fcce2. Four local SQLite snapshots in ignored backend/data/backup-1798561285641 passed integrity_check. About 4.3 GiB available of 16 GiB.
VERIFIED_LOCAL · From backend, node --test tests/accounts.test.mjs passed three isolated tests. Terms, verification, reset, replay denial, revocation, consent withdrawal, TOTP and recovery. Mail captured inside the test process only.
PARTIAL · Identity and privacy jobs. BLOCKED_CREDENTIALS · SMTP, Google and PostHog. BLOCKED_REVIEW · Legal approval and vendor erasure.
