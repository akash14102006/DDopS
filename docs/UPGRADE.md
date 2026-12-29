
## Account foundation · 2026-12-29

Target is FedEx/DDopS, Node 24.15 and LangGraph. The other Python delivery lab and its historical benchmarks are separate. Local only. No deployment or production data tests.
Baseline e6fcce2. Four local SQLite snapshots in ignored backend/data/backup-1798561285641 passed integrity_check. About 4.3 GiB available of 16 GiB.
VERIFIED_LOCAL · From backend, node --test tests/accounts.test.mjs passed three isolated tests. Terms, verification, reset, replay denial, revocation, consent withdrawal, TOTP and recovery. Mail captured inside the test process only.
PARTIAL · Identity and privacy jobs. BLOCKED_CREDENTIALS · SMTP, Google and PostHog. BLOCKED_REVIEW · Legal approval and vendor erasure.

## Browser and API · 2026-12-29

VERIFIED_LOCAL · node tests/account.browser.mjs exercised mobile Chrome, TLS SMTP into an isolated receiver, signup, email verification, login, profile, session revocation, forgot/reset and deletion lockout. No external inbox delivery. Screenshot in ignored backend/data/account-mobile.png.
The initial suite found a sign-in file dependency in investigation.test.mjs. After migration to an isolated credential, that test passed. Public jury credentials and automatic admin links are disabled in this build.
