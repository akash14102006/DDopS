
## Account foundation · 2026-12-29

Target is FedEx/DDopS, Node 24.15 and LangGraph. The other Python delivery lab and its historical benchmarks are separate. Local only. No deployment or production data tests.
Baseline e6fcce2. Four local SQLite snapshots in ignored backend/data/backup-1798561285641 passed integrity_check. About 4.3 GiB available of 16 GiB.
VERIFIED_LOCAL · From backend, node --test tests/accounts.test.mjs passed three isolated tests. Terms, verification, reset, replay denial, revocation, consent withdrawal, TOTP and recovery. Mail captured inside the test process only.
PARTIAL · Identity and privacy jobs. BLOCKED_CREDENTIALS · SMTP, Google and PostHog. BLOCKED_REVIEW · Legal approval and vendor erasure.

## Browser and API · 2026-12-29

VERIFIED_LOCAL · node tests/account.browser.mjs exercised mobile Chrome, TLS SMTP into an isolated receiver, signup, email verification, login, profile, session revocation, forgot/reset and deletion lockout. No external inbox delivery. Screenshot in ignored backend/data/account-mobile.png.
The initial suite found a sign-in file dependency in investigation.test.mjs. After migration to an isolated credential, that test passed. Public jury credentials and automatic admin links are disabled in this build.

## Local runtime · 2026-12-29

VERIFIED_LOCAL · 37 Node, 10 graph and 18 Python tests. Restored a test backup, recovered an expired outbox lease, separated tenants, denied revoked worker access and verified concurrent quota reservations. Windows checkpoint cleanup passed after closing the saver in tearDownModule. The updated npm production dependency audit reported zero known findings in backend.
VERIFIED_LOCAL · Website readiness, worker and Prometheus up. 20 local checks in groups of five passed, p50 88 ms and p95 335 ms. This is a smoke test. No saturation estimate.
PARTIAL · Offline blind detector and packet test passed 18/18, including nine healthy controls. Mean detector plus retrieval time 2.12 ms. No model inference or root-cause accuracy claim. Graphify code-only scan reported 636 nodes and 1,447 edges with no LLM spend. The legacy verifier JSON yielded zero nodes.

## Account closure

VERIFIED_LOCAL · Re-ran 37 Node tests and isolated Chrome with TLS mail capture. Unaffiliated profiles close after the notification job settles. Legal hold blocks erasure. Shared accounts and external copies still need review.

## Privacy receipts

VERIFIED_LOCAL · 38 Node tests and isolated Chrome passed after migration 0007. The server retains an opaque processor handle when forwarding analytics. Withdrawal stops queued events. A restricted database-host command records a manually verified ticket and removes the handle. BLOCKED_CREDENTIALS · Live PostHog ingestion and erasure.

## Local model and MCP

VERIFIED_LOCAL · From backend/agents, .venv/Scripts/python.exe check_local.py requested /api/me without a session and observed the expected 401. MCP returned a fresh trace and matching log. Three embedded Qwen stages responded with references in the packet. Trace specialist 197 input / 108 output tokens, diagnosis 406 / 59, judge 278 / 33. Total 881 / 200. Recorded model durations 15937, 13437, 14156 ms. LangGraph paused at human review. Isolated ledger, no hosted request, no remediation. This checks the access boundary and inference path, not incident accuracy.

## Access and navigation

VERIFIED_LOCAL · 38 Node tests passed. The isolated mobile browser reached the verified user's personal page automatically. A separate 390 px Chrome pass confirmed the email configuration warning and navigation from Privacy & terms back to sign-in on port 8787.

## Ownership transfer

VERIFIED_LOCAL · node --test tests/transfer.test.mjs passed against an in-memory database. Cross-workspace and invalid-factor attempts were rejected, both affected sessions were removed and the unrelated session survived. The local CLI was not applied to an existing account.

## Final local rerun

VERIFIED_LOCAL · Final Node run 39 passed, zero failed or skipped. Results and mobile screenshots are in docs/verification. The running account API reported MFA configured, Google, SMTP and analytics unconfigured. Worker queue empty, Groq configuration detected, FedEx disabled and Prometheus up. See docs/ENTERPRISE.md for unresolved gates. No cloud deployment or live provider verification.

## Encrypted provider configuration

VERIFIED_LOCAL · Current-user DPAPI readback, 41 Node tests and isolated TLS browser test passed. Chrome showed Google first with email unavailable. Site readiness returned 200. FedEx remained disabled.
VERIFIED_LIVE_PROVIDER · Groq model discovery returned 200 and listed the configured model. Google discovery and redirection to its account identifier page succeeded.
PARTIAL · Google consent, callback, app branding, hosted inference and opt-in US PostHog ingestion await confirmation. Brevo SMTP returned 525. Review the recognized server IP and restart after authorization. No email sent to an external inbox.

## Zoho development release

VERIFIED_LOCAL · Browser signup created a private Viewer. Seven protected routes returned 403. 41 Node tests and 19 Python tests passed. Local readiness recovered after restarting the listener on port 8787.
VERIFIED_LIVE_PROVIDER · AppSail web and Node API updated. Public About, Privacy and Terms returned 200. Unauthenticated account, observer, graph, MCP and investigation endpoints returned 401. The service denied a missing grant. Slate published the invitation instructions. GitHub CI passed on c822649.
PARTIAL · The existing Python service returned HTTP 200 with service authentication. Its Groq variable was configured. The updated archive was rejected with VIRUS_DETECTED, including after omitting Windows launchers. No new worker code is live. Ask Zoho support to review the flagged component. The host needs durable account storage and approved first-administrator provisioning. No user was promoted.
BLOCKED_REVIEW · Google returned redirect_uri_mismatch for the hosted callback. Brevo blocked SMTP with code 525. No end-user Google consent, live mail or analytics event was generated in these checks.

## Deployment recovery · 2026-12-29 19:17 UTC

**BLOCKED · Catalyst India Development.** Worker 45026000000216006 and web 45026000000210039 remained active. No release or restart. Worker 200, queue 0, FedEx disabled. History changed from three pending reviews to zero, then two new automatic reviews. The three earlier reviews have not been accounted for. Confirm persistence and rollback before modifying either service.

* **LOCAL VERIFIED ONLY** · f0c0e9c verifies 67 pinned wheel hashes and worker contents. The fresh ZIP was not uploaded. Two rejected originals were preserved read-only. The private support draft remains unsent. The scanner trigger is unknown.
* **BLOCKED** · Hosted SMTP still reports ip_blocked. de17fa2 passed bounded recheck, duplicate prevention and link tests against isolated infrastructure. No trusted egress match or external delivery.
* **LOCAL VERIFIED ONLY** · b6c9eca protects the first grant against races and replay. No hosted identity was promoted. Require an authoritative durable database, approved operator access and a designated verified user before applying.
* 48 Node, 21 Python and 10 graph tests passed, plus Chrome with isolated TLS mail and the local OpenTelemetry to MCP check. [Recovery evidence, commands and rollback gates](docs/DEPLOYMENT-RECOVERY.md).

## Persistence follow-up · 2026-12-29 UTC

* **BLOCKED** · Same Development deployment. History returned two reviews at 19:28. An encrypted readback-verified archive preserved both reports and 64 events before history returned zero at 19:34. Both detail lookups then returned 404. The three earlier reviews remain unlocated. No live restore or restart. Prioritize provider instance history and recovery before deployment.
* **LOCAL VERIFIED ONLY** · fd731bf guards worker storage and copies a drained SQLite set. c7a498a pins the web store and preserves its bridge. 7e73cf4 filters history before limiting the page. 77507be previews only explicitly designated, eligible verified accounts. No hosted administrator was identified or granted access.
* **BLOCKED** · One approved text-only Zoho ticket accepted by local SMTP at 19:33:52. Do not resend. Scanner clearance, durable storage and exclusive egress confirmation remain outstanding. Hosted SMTP still reported ip_blocked. No allowlist changes. No authenticated provider MCP actions available.
* Tests passed locally with 51 Node, 21 Python, 10 graph and 18 isolated evaluation cases, Chrome and TLS, worker runtime, OpenTelemetry and read-only MCP. FedEx remained disabled. [Recovery evidence and safe restore requirements](docs/DEPLOYMENT-RECOVERY.md#second-loss-and-preservation).

## Settings and cloud evidence · 2026-12-29 UTC

* **Verified locally** · 94c9a2a splits Settings into nine routes under `/settings/`. be36623 adds opt-in sign-in notifications. Run `npm run build` and `node tests/account.browser.mjs` in backend. Chrome tested every route at 320, 390, 820 and 1366 px. Screenshots stay in ignored backend/data/settings-shots. Isolated TLS mail, MFA enrollment, authorized admin access, seven Viewer denials, profile persistence, export, reset and account revocation passed.
* **Regression** · 56 Node, 10 graph, 21 Python and 18 isolated evaluation cases passed. The worker test saw the expected disabled sync response. The observer passed HTTP through OpenTelemetry, SQLite, MCP and the website.
* **Cloud archive verified** · 1b1dcaf and 476fbf2. Four later reports with 128 events restored to a private encrypted copy. The original three remain missing. Worker history was empty at 20:14 UTC. The in-app sync and new Settings have not been deployed.
* **Release held** · No durable authoritative storage, scanner clearance or verified dedicated mail egress. Designation confirmed privately. The Google-only Viewer has no DDopS MFA enrollment. No privilege changes or worker restart. [Recovery evidence and release gates](docs/DEPLOYMENT-RECOVERY.md#cloud-evidence-archive--29-december-2026-utc).

## Overnight continuation · 30 December 2026 IST

* **Verified on Catalyst** · Six later reports and 192 events survived another empty worker listing. Two independent operator clients and a new process verified the index. No original investigation was identified. The shared archive stores evidence, while primary account and LangGraph persistence still requires a durable store.
* **Provider checks** · Authenticated India CLI reads succeeded. Zoho MCP feature discovery returned USER_NOT_LOGGED_IN. Brevo account and sender MCP reads succeeded. SMTP policy changed to ready. Verification and reset require a separate authorized inbox. Brevo recorded delivery of the original support message. No scanner decision was found.
* **Local changes** · 85ebe7e, 8019d51 and df39b6e add read-only recovery, shared lookup and a live comparison against the private restore. 9f283c5 serializes migrations. 43bbd1d provides verified Google users a password setup path before MFA. The designated owner remains a Viewer.
* **Local verification** · 62 Node tests, 10 graph tests, 21 Python tests, 18 evaluation cases, Chrome with isolated TLS SMTP, worker and observer checks passed. No production release. See [progress](PROGRESS.md) and [recovery instructions](docs/DEPLOYMENT-RECOVERY.md).

## Read-only backup · 30 December 2026, 04:17 IST

* 8e3447b fixes a migration side effect in the operator backup command. The original local database passed read-only integrity checks. All 64 Node tests passed. See [backup instructions](docs/DEPLOYMENT-RECOVERY.md#preserve-the-web-database-before-migration).
* The worker returned no current runs. All six cloud reports and 192 events still match the protected restore. No original run identified, hosted state change, new scanner clearance, privilege grant or external reset test.

## Archive consistency · 30 December 2026, 06:08 IST

* 9c7fec9 protects new report versions against conflicting concurrent publication. b71f651 checks write ownership, session validity and visibility before accepting receipts. All 69 Node tests passed locally. [Interrupted publication](docs/DEPLOYMENT-RECOVERY.md#interrupted-archive-publication).
* Hosted read-only inspection still verified six reports and 192 events against the protected baseline. No visible worker history, no new capture and no hosted writes. No change to the primary database, active services, designated user, SMTP policy or FedEx.

## Recovery and sign-in · 30 December 2026 IST

* **Preservation** · Verified an offline reverse-applicable Git patch before editing the interrupted changes. 6bf4ada recovered missing receipts and rejected empty event writes. [GitHub CI 52676387969](https://github.com/akash14102006/DDopS/actions/runs/52676387969) passed. e2a0983 recovers a missing index only after authenticating the complete report and rechecking the lease. ce43e59 refuses mixed worker backups before creating a copy.
* **History** · The Development archive matched six encrypted reports and 192 events. No pending captures and zero visible worker runs. Six protected snapshots contained no records from before the first loss. No match for the known original digest was found in local run and checkpoint tables. The other two IDs remain unknown. Preserve all backups. Ask the provider for pre-loss instance snapshots.
* **Hosted** · Catalyst console access and authenticated India CLI reads succeeded. Deployment IDs remained 45026000000210039 (web) and 45026000000216006 (worker). Readiness, account policy and worker health returned 200. Queue empty and FedEx disabled. Zoho MCP returned USER_NOT_LOGGED_IN. Brevo MCP confirmed the existing support email was delivered. No scanner clearance. The signed-in CLI listed only the recovery table. A pinned, durable identity and checkpoint store is still required.
* **Sign-in** · The access log showed a password 401 on the current deployment. No Google start or callback appeared for that attempt in the inspected window. The operator reported using Google. The connection between these observations remains unconfirmed. d6443c7 adds restricted server diagnostics and 922b2bc adds an opaque support reference. Brevo account and sender reads succeeded. Hosted resend and forgot both returned 202, with no corresponding Brevo event found. Real delivery and the owner's private MFA enrollment remain open.
* **Release held** · No deploy, live restore, administrator grant, IP changes or worker restart. [Incident evidence and next checks](docs/DEPLOYMENT-RECOVERY.md#investigating-a-rejected-sign-in).
* **Tests** · 73 Node tests passed serially. A previous concurrent run missed the observer shutdown message. The observer passed alone and in the final suite. 10 graph tests, 21 Python tests, 18 isolated evaluations, worker smoke and HTTP → OpenTelemetry → SQLite → MCP checks passed. Isolated Chrome verified signup, a denied unverified login, link confirmation, login, logout, password reset, re-login, MFA, Viewer isolation and Settings. No hosted Google login or external inbox receipt was verified.

## Development persistence · 30 December 2026 IST

* **Neon Singapore** · Owner completed CLI authentication. Confirmed free plan and project region before creating the development schemas. ad96fbb, 89f719d, 24b3f46 and fd04c10 add pinned PostgreSQL storage. Two cold processes per adapter verified TLS, schema isolation and installation identity from the workstation, including the packaged Node adapter. Zero rows in the checked account, session, run, request, event and checkpoint tables. No live import. The hosted services are still on the prior release.
* **Rehearsal** · PostgreSQL 17.12 on loopback passed a migration rerun, comparison, two identical imports, conflict rollback, independent session reads, pin and outage rejection, Viewer denial, logout and reset. Two separate Python processes resumed one paused LangGraph review with one final reporter event. Another simultaneous writer was rejected. c394df4 exercised the isolated MFA grant, denied the app role, sealed the grant, revoked sessions and verified the audit record. Actual administrator enrollment and a live grant remain pending. Do not connect the designated account to the empty development project.
* **Google and email** · Owner reported successful hosted Continue with Google. ea0cf44 checks mouse, Enter and validation in isolated Chrome without exchanging a provider token. The previous password 401 remains unattributed. Hosted reload and repeat sign-in are unconfirmed. Brevo showed an active sender and no matching event for the separate inbox in the queried window. SMTP readiness alone cannot verify inbox delivery. No allowlist change.
* **Provider** · India Development CLI returned the running web and worker deployments ending 0039 and 6006. Readiness, policy and authenticated worker health returned HTTP 200. Queue empty, FedEx disabled. The app list exposed no usable configuration keys. Zoho MCP did not authenticate. No support verdict was available. The locally verified, unsubmitted worker candidate uses 71 locked wheels, 26,353,482 bytes, SHA-256 `fb34876c0509635d7b628ddc007124f440196e25fb5184fef5578afd5e54cc57`. No duplicate ticket, deployment or service restart.
* **Recovery** · Six later reports and 192 events matched the protected archive. No visible worker runs or original investigations recovered. Keep pre-loss snapshot retrieval open. Require explicit approval of any unresolved loss, an authorized data destination, tested backup and restore, provider clearance, staged service connectivity and hosted identity, email, review and isolation checks before cutover. [Rehearsal and rollback](docs/DEPLOYMENT-RECOVERY.md#postgresql-development-rehearsal).
* **Regression** · 73 Node and 10 graph tests, 21 worker tests, 18 blind evaluations, isolated Chrome and worker smoke checks passed locally. HTTP → OpenTelemetry → SQLite → MCP → website passed on trace `8a52af433643b57c8762fc7c57a1d5ab`. Nine account tests passed again after the operator changes.

## Stage 1 · Hosted persistence · 30 December 2026 IST

[Hosted rehearsal 52691687286](https://github.com/akash14102006/DDopS/actions/runs/52691687286) passed on 65aeddc. The existing Singapore development project held one verified rehearsal Viewer, zero remaining sessions, one rejected review, ten checkpoints and one completed reporter event. Verified via Neon MCP. No live transfer.
* GitHub-hosted Linux with loopback HTTP, two Node processes and a replacement, an isolated TLS receiver and two successive LangGraph workers. HTTP 401 trace `c6ce62a51e514094e738bd426d8c7fe0` matched a log and a PostgreSQL child span. Reused a session, revoked it across instances and rejected a duplicate review. No application SQLite fallback. 6f27920 registers PostgreSQL spans and associates authentication with its request.
* The temporary environment secret was removed and zero remained. The runner ended. This was a staging test outside AppSail. No public staging site or production copy. [Production migration gates and rollback](docs/DEPLOYMENT-RECOVERY.md#hosted-rehearsal-and-production-decision).

## Stage 2 · Catalyst review · 30 December 2026 IST

Authenticated CLI confirmed India Development, unchanged web …0039 and worker …6006, HTTP 200 readiness and worker health, queue 0 and FedEx disabled. The plugin inventory reported no installed Catalyst actions. MCP access remains unverified.
* The retained receipt has acceptance metadata only. No case inbox or provider verdict was accessible. No resend or upload. Independently matched the latest local candidate digest and all four added PostgreSQL wheels against non-yanked PyPI releases. This cannot establish scanner clearance. The existing [follow-up](docs/DEPLOYMENT-RECOVERY.md#pending-zoho-follow-up--draft-only) remains unsent.

## Stage 3 · Authentication · 30 December 2026 IST

A failed Google callback previously hid Google retry, signup and recovery actions. Restored the regular login form and added an opaque audit reference. Repeated state parameters now fail closed. All ten account tests and Chrome passed, including the rejected callback, signup, verification, login, logout, password reset and re-login. No external OAuth exchange was simulated.
* Prior owner-confirmed hosted Google sign-in stands. The earlier password rejection is still unattributed. No signed-in browser session or new hosted callback was supplied to verify the same identity across a fresh login.

## Stage 4 · Brevo delivery · 30 December 2026 IST

Hosted policy returned mail ready. Brevo MCP actions and authorized event API credentials were unavailable. The earlier 525 did not supply a verified dedicated IP. No trust change or reset on the owner account. No new private signup or inbox confirmation was available.
* Fixed the missing retry after transient SMTP startup failure. Four mail health tests passed. Credential denial still has no automatic retry. The isolated TLS checks do not prove external delivery. Live verification and reset require the approved separate signup and actual delivery receipts.

## Stage 5 · Administrator access · 30 December 2026 IST

Chrome decoded the locally generated authenticator QR and verified the code with the application. Isolated MFA, designated administrator access, Viewer denial, session revocation and recovery-code sign-in passed. No real grant or real MFA enrollment.
* Owner designation ending b9f2 is unchanged. The workstation SQLite database lacks that account and the bootstrap table. The local operator approval file is absent. No conclusion about hosted account existence follows from the local file. Require an authoritative durable account, private owner enrollment and fresh challenge before applying the grant. Do not use staging identities.

## Stage 6 · Release review · 30 December 2026 IST

Four newly visible settled reports were preserved in the existing encrypted Catalyst archive. A new protected restore matched all 10 indexed reports and 320 events. Four worker records visible, zero pending capture and zero pre-loss records. All three originals remain unresolved.
* 90d5f0a verified cold restoration, rollback before new writes and return to the restored PostgreSQL 17.12 cluster with matching data across 49 tables. A replacement worker resumed the stored review once. No managed production restore was attempted.
* Passed 75 Node tests, 10 graph tests, 21 Python tests, 18 blind cases, builds, Chrome with isolated SMTP, worker smoke, unpinned bundle rejection and observer trace `41b971806572b03f9e8df370eb45fcba`. The [staging commit CI](https://github.com/akash14102006/DDopS/actions/runs/52691628675) passed both jobs. Verify the push run for the final documentation revision separately.
* Release held for provider review, AppSail integration, authorized durable production storage and tested restore, unresolved loss disposition, real email and hosted identity checks, owner MFA and explicit production migration approval. Existing deployments unchanged. FedEx disabled.

## Stage 1 · Production blocker review · connections · 30 December 2026 IST

At 11:55 IST the GitHub connector confirmed both jobs on 0cb5574. No callable Catalyst, Brevo or Neon MCP actions appeared in this session. The authenticated CLI confirmed India Development services …0039 and …6006 and the existing Singapore development project in the free organization. Local SMTP verification timed out without a provider response. No OAuth credentials were exported and no roles or permissions changed.

## Stage 2 · Owner and jury access · 30 December 2026 IST

The deployed client requires an existing password to show authenticator setup. Its Google-only account path lacks password enrollment. The owner confirmed neither control appeared. Current source already requires a fresh Google session and private email proof to add a first password.
* 6108c21 limits invited judges to shared report times and states. Chrome completed the invite and join flow. 14 account and extension tests passed, including protected route denial. Viewer isolation is unchanged.
* The confirmed designation ends in b9f2. No hosted authoritative record, duplicate check or private MFA enrollment could be verified. No role grant. Once the approved release is live, sign in again with Google, request password setup in Security, finish in the same browser within five minutes, sign in with that password and enroll an authenticator before the protected grant.

## Stage 3 · Production storage · 30 December 2026 IST

Created the approved empty ddops-production project in the free organization, PostgreSQL 17 on AWS Singapore. Verified TLS and zero application tables. No live data moved. No deployment configuration changed.
* Catalyst returned zero visible worker rows twice. A separate protected restore matched all ten encrypted records and 320 events. None predates the loss. Preserve all copies. No earlier export or original three recovered.
* Local PostgreSQL 17.12 passed isolated migration, replay, conflict rollback, two web connections, takeover, revocation, MFA, grant sealing, cold restore and pre-write rollback across 49 tables, then replacement worker resume. The local embedded binaries lack pg_dump and pg_restore. CI must exercise logical restore before release. Managed restore and live migration still need separate approval.

## Stage 4 · Catalyst review · 30 December 2026 IST

The authenticated India CLI still lists web …0039 and worker …6006. Readiness, account policy and authenticated worker health each returned 200. Queue zero and FedEx disabled. The encrypted recovery table remains present.
* The retained worker archive SHA-256 fb34876c0509635d7b628ddc007124f440196e25fb5184fef5578afd5e54cc57 passed CRC checks for 3,681 entries. Local dependency and source comparison found 71 wheels and no missing or mismatched files. That does not establish scanner approval. No inbox or support ticket action is available to read a reply. The earlier request was delivered. No repeat submission, scanner bypass, deployment or restart.

## Stage 5 · Authentication and mail · 30 December 2026 IST

The owner reported successful hosted Google sign-in earlier. The current hosted account policy reports Google, MFA and mail enabled. This does not verify inbox delivery. The approved separate account has not been registered.
* Local Brevo STARTTLS verification stopped during connection (ETIMEDOUT, CONN, no SMTP response). That does not identify a hosted IP block. No allowlist change and no message sent. Private signup, email verification and reset still require the approved inbox. Never accept terms or collect passwords on behalf of the owner.
* GitHub job 163083195190 verified PostgreSQL signup, verification, password reset, replay denial, MFA, grant sealing and both logical and cold restores across 49 tables. Both jobs passed on 6273a73. These checks use isolated infrastructure.

## Stage 6 · Application validation · 30 December 2026 IST

78 Node tests, 10 graph tests, 21 Python tests and 18 blind evaluations passed. Builds, isolated worker smoke, private Chrome account tests, observer integration and unpinned release rejection passed. [CI on 6273a73](https://github.com/akash14102006/DDopS/actions/runs/52695806179) confirmed logical and cold restore equality across 49 tables. Verify the final push separately.
* bd711f8 derives available models from worker health and disables submission on disconnect. The candidate selector with the hosted worker health response offered Groq GPT-OSS 20B and evidence only. Worker MCP reported not_checked. No hosted inference was claimed. No live delivery source was enabled.
* 0dbab3e routes the administrator telemetry page directly through the observer. Chrome opened trace b10ee2f597865d4ea8afea6fef8e3956 and its request.finished log with the investigation worker disconnected. A separate isolated HTTP request generated trace 9693eb886530f977438cd8de0f4288ae, log 7, database child 6 and a counter change from 1 to 2. Both targeted observer tests passed. No user session or active server was restarted.
* Chrome covered desktop and mobile settings, admin invitation, read-only jury, Viewer restrictions, email verification and reset in the isolated TLS sink, account deletion, admin navigation, attachment menus, delivery search, alerts, connections, graph and observability navigation. The disconnected test verifies navigation, not live graph population or billing. Agent, report, retrieval, usage and review-path regressions ran in isolation.
* Release held. Resume with provider review, earlier recovery artifacts, separate mailbox registration, hosted persistent storage and verified private owner enrollment. Monitor the recovery archive and keep production empty until an approved migration and tested managed rollback. Do not replace the hosted worker or link any owner based on an email match.

## Workspace recovery · 30 December 2026 IST

* India Development still serves web …0039 and worker …6006. Playwright returned 401 for /settings/security (06a927ff610472e28729eede5cb0c512) and /dashboard (82015a885cd318caefadd2b57e56d140). The 613,710-character app.js, SHA-256 b1da6517f22f68e6625743675e9a5f497e195bc2fe2d4ef996b00fcabd036f58, contains the combined privacy page and lacks setup-link. No authoritative hosted commit metadata. The repository default also sent verified personal Viewers to settings.
* Added private membership requests to SQLite and the PostgreSQL initializer. An MFA administrator reviews requests. Approval issues an invitation only. Existing join checks still enforce identity, active issuer and session revocation. All ten account tests passed. Isolated PostgreSQL 17.12 passed role isolation, migration replay, restart, rollback and a cold restore across 50 tables. Existing projects require the additive migration before release. No live copy or grant.

* Neon MCP confirmed 49 development tables before the additive change, zero production tables, one development worker investigation and ten checkpoints. Applied 0011 only to the confirmed development project in one transaction. No requests exist. The web role has read access and the worker has none. The designated owner is absent in the development rehearsal. This does not establish hosted India identity status.
* Chrome verified the new Viewer access request, reload and withdrawal flow, administration pages, login, isolated TLS mail sink, MFA and jury restrictions. Workspace access no longer defaults to the profile editor. Browser observer trace 7760a45f64411aa15e4f9751898016b4 had a matching log and counter.
* The authenticated Brevo connector found an active sender and delivery of the previous support request. No test inbox events. Local SMTP now reached authorization and returned 525 with an IP policy message. No IP or credential configuration changed.

* PostgreSQL channel recovery now reconnects on the next independent request. Losing a connection during a write fails that transaction without retry. A private PostgreSQL cluster test disconnected its own session mid-write, verified that the write rolled back, rechecked the installation pin and loaded the original Viewer session through a new connection. No hosted process was interrupted.

Worker authorization | Rechecked queued jobs against current grants. Jury access stays read-only after role changes. 21 Python tests and all 18 blind cases passed locally.

Workspace navigation | Added independent deep links and role-checked workspace pages. Chrome passed the route, back navigation, attachment, access request, MFA, jury and disconnected-state checks at desktop and narrow widths. Browser request 2e1db6a48ad52d3014c8909e790b3f12 had a matching trace and request.finished log plus a nonzero website counter. The selector exposes the available shared workspace and personal account. Multi-organization membership is not in the current account schema.

* Connected browser check | Ran `node tests/account.browser.mjs --with-worker` in backend with a fresh local copy of the AppSail web package, loopback Python worker, private data directory and TLS mail sink. Created a real evidence-only investigation from test website requests. LangGraph returned 17 distinct event labels including planner, log, metric, trace, diagnosis, judge and reporter. Reload returned the persisted awaiting_review report and the download succeeded. Browser trace 47351b58f0ba1b29aee4712640b47c2f matched request.finished and the website counter. This check used no live user records, provider emails or cloud model calls.

* Release candidates | Rebuilt the worker offline from 71 pinned Linux wheels. Candidate ZIP 26,353,474 bytes, SHA-256 67f3d1ade7173f1ad90169b756e09d434225be4583ef038100215fdeb4f25bfc passed local integrity checks only. Web bundle imported hostedHistory and rejected unpinned storage on the Catalyst entry point. No upload, replacement, scan exception or migration. Worker clearance still requires Zoho. Web can target the separate ddops service once its durable store, identity, worker compatibility and rollback checks pass.

* Final local checks for 0f2ea7d | 81 Node tests, 10 graph tests, 21 Python tests and 18 blind evaluations passed. Worker smoke passed including disabled sync. MCP trace 82f0b548ae9718f9972c30fa5d2daaad passed the full website flow. Chrome matched trace 3b6dbddc44cc494e6c47aa24b675fbb1 and reloaded a report. Automatic runs now show the correlated operation and trace prefix. 41 desktop and 41 mobile screenshots are outside Git.
* Neon development confirmed 39 web and 11 worker tables, one account, ten checkpoints and no workspace requests. Separate web and worker process restart probes passed and cleaned up. Production remains empty. Read-only Catalyst inspection matched ten protected reports and 320 events, zero currently visible, no original match or pre-loss record. Local copies did not yield a verified original. No archive edits.
* Groq | A separate local gateway check of a non-sensitive HTTP outcome returned 200 from openai/gpt-oss-20b. One request, 299 input and 77 output tokens, 859 ms. Estimated USD 0.00007855 at configured rates. Actual billing unknown. No hosted inference claim.
* Release held | Check the Actions run for the pushed SHA. Require provider review, hosted durable identity, authorized SMTP egress, mailbox verification and private MFA before granting access. No live migration or deployment, and FedEx remains disabled.

### 30 December · Hosted access and storage review
* The India AppSail web and worker builds predate the current source. The signed-in Viewer reached the combined account page with no password or authenticator setup. A later dashboard request required sign-in. Runtime logs showed repeated service starts. Neither service had durable PostgreSQL configured. Instance replacement can lose local sessions. This does not prove deletion of an account or the three original investigations.
* Read-only Catalyst history inspection again matched ten protected reports and 320 events. The current worker listed zero visible reports. No original match or pre-loss copy surfaced. Keep encrypted archives unchanged and request an earlier snapshot. No live records were copied.
* Brevo had one authorized Zoho address and another blocked address without verified AppSail ownership. No allowlist change. Support email delivery was recorded, with no clearance found. No repeat submission. The separate inbox still needs registration and verification. Owner MFA and the first grant remain pending.
* GitHub staging 52754497647 exposed a trace lookup mismatch after account checks passed. Account routes use X-Request-ID for support. The server now supplies the actual OpenTelemetry ID separately in X-Trace-ID. The local browser, MCP trace lookup and spoofed-header regression passed.
* Revision 598f543 passed 81 Node, 10 graph, 21 Python and 18 blind cases locally. Disabled FedEx sync returned 503. Local website trace 8d32673d634bd9b6998e7ec7d00aa819 was retrieved through MCP. GitHub CI 52755356325 passed both jobs, including 50-table logical restore, cold restore, rollback before writes and worker replacement.

* Hosted staging [52755386231](https://github.com/akash14102006/DDopS/actions/runs/52755386231) passed on 598f543. The same Viewer session worked on a peer and a replacement. Withdrawal and logout propagated. MCP matched HTTP 401 trace 3885d1b6364e22059127297ba503f5ac to its log and PostgreSQL child. The 4xx counter rose from 2 to 3.
* Groq returned HTTP 200 twice for openai/gpt-oss-20b. Diagnosis used 648 input and 137 output tokens in 402 ms. Judge used 483 and 81 in 238 ms. Usage after worker replacement and refresh matched both receipts. Neon readback confirmed two provider IDs, 1,349 tokens, estimated USD 0.00027075, 20 checkpoints, 68 events and zero active sessions. One report, one rejection, no remediation. Both temporary GitHub secrets were removed and the environment count verified at zero.
* This was an isolated GitHub runner with Neon development and a private mail receiver. No AppSail release, administrator grant, live migration or FedEx activation.

### 30 December · Release review after ae447bf

* Pushed 0069f03. [GitHub CI 52766004358](https://github.com/akash14102006/DDopS/actions/runs/52766004358) passed security, agents and workspace. CI restored all 50 tables, verified rollback before writes and resumed the LangGraph checkpoint after worker replacement.
* Node 24.24.0 on Windows passed 86 Node tests, 10 graph tests, 22 Python tests and 18 blind evaluations. Observer check 75be6a6b3b87c27c34b4ba0da21931a0 passed. Isolated Chrome runs returned MCP summaries with HTTP 200. Trace 5315331888bc8ff177e36952638f7c12 matched a log and counter. The browser verified MFA, session revocation, jury and Viewer restrictions, attachments, report reload and download. Desktop and mobile captures remain outside Git.
* Background scans exhausted the shared MCP read limit. The scheduler now coalesces bursts. Two consecutive reads after exhausting the 120-call allowance returned 429 on the original connection. Genuine tool outages still reconnect. The agent bridge selects an available default when local weights are absent.
* Updated the Python MCP dependency from 1.29.0 to 1.30.0 after five advisories. The 71 pinned Linux wheels, direct Python requirements and four JavaScript lockfiles passed dependency audits. The new AppSail launcher checks the patched Node 24 minimum and refuses missing durable storage. No provider scan verdict was inferred from these checks.
* Catalyst CLI returned only Development, with the prior web and worker deployments and no PostgreSQL configuration on either. Same-project encrypted captures preserved four additional reports across two checks. A protected Windows restore matched 14 reports, 448 events and all 14 index entries. The last two visible reports were automated reviews. Zero pending captures. No match to the known original or any record from before the loss.
* The separate password account reset received HTTP 202 at 18:50 IST. The user reported no message and Brevo returned no event. The original Google-only sign-in cannot use password reset until a password is set. Added private request and SMTP outcome correlation for the next release. No existing hosted request was retroactively classified.
* Release held. Zoho support email delivery was confirmed but no clearance found. Neon development retained 20 checkpoints, 68 events and the two previous Groq receipts. Production had zero user tables. No live data migration, AppSail replacement, new model call, MFA enrollment for the owner, administrator grant or FedEx activation.

## 2026-12-30 — Mail recovery branch

* Verified all 16 recovery manifest entries and imported seven commits. Fix ca3a606 retains a rejected SMTP 525 job for bounded retry after authorization. The isolated reset test verified one successful retry and password login.
* Passed 92 Node, 10 graph, 24 Python and 18 blind checks. GitHub run 52774825872 passed security, agents and workspace.
* Catalyst recorded two HTTP 202 reset responses at 18:47:33 and 18:50:41 IST. No signup or verification route in the queried window. No Brevo event for the alias. Neither account eligibility nor SMTP rejection can be inferred for those requests.
* No hosted replacement or migration. Preserve the authoritative account store before release. Provider approval and hosted delivery verification remain open. FedEx stays disabled.

## Workspace routing and recovery · 30 December 2026

* Development web deployment 45026000000210039 serves app.js SHA-256 b1da6517f22f68e6625743675e9a5f497e195bc2fe2d4ef996b00fcabd036f58. It routes personalWorkspace directly to Account & privacy. No source revision was attested. Worker deployment 45026000000216006 remains separate. Neither deployment has a PostgreSQL binding.
* Personal accounts now open /access, reviewers /investigations, administrators /dashboard and jury the restricted dashboard. Existing accounts have one scope (0005_identity.sql). No multi-membership selector or role escalation. Browser verified request, withdrawal, invitation, reset login, MFA and jury isolation on loopback only.
* Local checks passed 92 Node, 10 graph, 24 Python and 18 evaluations. Packaged browser run matched trace 30d15352d0102b0d2a490ccafbefdc3a, log and counter. LangGraph persisted a report awaiting review. No hosted inference asserted.
* Neon development web and worker both passed write, restart and cleanup. Read-only Catalyst inspection matched 14 encrypted reports, 448 events, 14 index entries. Live /runs returned zero. No known original or pre-loss record found. Do not overwrite the service or infer deletion.
* Hosted SMTP ready, sender active, no alias event. No migration, deployment, owner grant, mail resend, FedEx activation or transfer of live data.

## Google setup delivery · recovery branch

* Setup now checks authenticated SMTP before queueing and requires at least one minute left in the five-minute sign-in window. The queued job is bound to the original session. The link expires at sign-in plus five minutes. A rejected setup send revokes its proof. A 525 cooldown never extends enrollment.
* All 16 isolated account tests passed, including three new enrollment regressions. No hosted mailbox delivery inferred.

## Web release identification · 30 December 2026

* Hosted Chrome at 1366 and 390 px loaded the older client without overflow. Direct unauthenticated dashboard and security paths returned 401. Web SHA-256 remains b1da6517f22f68e6625743675e9a5f497e195bc2fe2d4ef996b00fcabd036f58.
* New shells and static responses include X-DDopS-Client-SHA256. Route tests verify it against the exact served client while retaining no-store and no-transform.
* Read-only archive recheck matched all 14 records and 448 events. Neon development restart probes passed for web and worker. No production data transfer or service replacement.

## Direct personal workspace
Verified personal accounts now land on /dashboard. Shared workspace permissions remain separate. A local Groq call returned 186 tokens. Browser tests covered personal, admin and jury routes. 18 targeted checks passed. Quotas use account IDs and rolling windows. Queue capacity applies per web process. Hosted deployment remains pending authoritative backup.

## Private history and Neon rehearsal

* Sent sanitized Zoho follow-up and verified Brevo delivery. No clearance or hosted account export confirmed. Public client remains b1da6517. Development only on Catalyst.
* Neon Singapore production has no user tables. Both projects list one main branch and no snapshots. Applied 0012 twice in development only. Worker denied access to personal reports. Web and worker restart checks passed.
* Private reports and observed activity trees are account and scope restricted. Local browser passed personal routes, access isolation, MFA, jury and 17 stages. Account suite passed 18 tests.
* Isolated Windows runner with Neon development reused a verified session across replacement and enforced logout. MCP correlated be6b81a1 with HTTP 401, matching log, database child and 4xx count 2 to 3. Worker resumed awaiting review. Provider verification failed because the two-call five-hour quota was already consumed. No retry or limit changes. Prior 3885d1b6 provider and request IDs match both stored events. No hosted cutover.

## 30 December 2026 · 17:09 UTC · Catalyst hosted verification

* Existing AppSail Development URL retained. Web 45026000000214134 serves 62c3cab, client SHA-256 a3fb10fa70bd29eab0d8f06b0796b1d3e22460b7bf1c64f6c6c832e9a75afd15. Worker 45026000000215006 accepted through normal deployment. No formal scanner clearance confirmed. CI 52798012062 passed.
* Corrected PostgreSQL aggregate ambiguity, evidence ordering and instance cursor handling. Dashboard, readiness and security routes returned 200. Anonymous identity returned 401. Google and MFA advertised. FedEx disabled.
* Production Neon and authenticated worker independently returned run fc1e506b awaiting review with a report and 17 distinct stages. Neon retained nine checkpoints. This evidence-only run made no model calls.
* Fresh authentication store. Zero accounts, account sessions, personal reports and worker requests. Only Google event was the denied no-consent check. No old identities imported. Keep encrypted archives private.
* Pending a traceable Google callback, verify personal report ownership, real inference receipts, isolation across two accounts and persistence after re-login and restart. Personal inference and shared LangGraph processing are separate paths. Earlier Groq receipts predate this worker deployment.

## Workspace restoration · 30 December 2026

The personal login branch introduced in 8208186 and extended in 9c3af48 bypassed the Action shell. The enterprise components were still present. Compare 0e2419c (dashboard), f3d533b (navigation), 5babfbb (graph) and 87e1276 (restoration). 548e027 combines account history and limits to avoid duplicate requests on navigation.

| Screen | Personal path after restoration | Shared workspace boundary |
| --- | --- | --- |
| Dashboard | Original Action dock, tray, profile menu, statistics and recent reports | Shared alerts and delivery details stay private |
| Chat | Original composer, specialists, files, skills and plugin menus | Private workflow uses Node LangGraph and one Groq call. Shared investigations retain the Python worker |
| Investigations and reports | Latest 50 scoped reports, event timings and JSON export | Shared review, chat management and decisions remain permission gated |
| Graph | Original Three.js renderer, report nodes, evidence links and trace IDs when collected | Personal data comes from PostgreSQL. Shared graph access remains restricted |
| Telemetry | Saved investigation activity and read-only MCP tools scoped to the signed-in account | Shared website logs and live feeds remain restricted |
| Usage | Original chart renderer, three completed-request charts, quotas and theme | Full provider ledger and organization controls remain restricted |
| Agents, workflows and models | Specialist links, completed personal runs and configured model | No fabricated agent stages or health receipts |
| Profile and security | Existing settings routes and MFA | No new admin grants |
| Delivery, alerts, tasks and integrations | No shared data exposed through personal routes | Existing authorized views retained. FedEx stays disabled |

The private input limit is 2,400 bytes for excerpts and 480 bytes for skill instructions. Account activity is opt-in. Never attach secrets.

### Seamless navigation · 4ab5ddf

* AppSail Development deployment 45026000000228016 retained the existing address and environment. All 32 hosted route shells returned HTTP 200 and client 86d602ecc049bbabef3bed859546f025fd10954fa6db46116959e85838059266. GitHub Actions 52805790185 passed all three jobs.
* Browser assertions retained the same tray, header title and main nodes through 15 menu routes and Back/Forward with zero duplicate history reads. Cache stays in memory for 30 seconds. Explicit refresh and successful investigation invalidate the cache. Account mismatch rejects private requests.
* Local browser with real Groq reported 936 tokens for the SQL investigation. Three MCP reads, report reload and graph population passed. 98 regression checks and 18 evaluations passed. MFA, jury restrictions and shared API denials passed.
* Hosted Neon had two verified Google scopes, two unexpired sessions and zero personal reports or model reservations after deployment. Authenticated hosted navigation and report persistence remain unverified. No change to the Python worker, FedEx configuration or account ownership.

## 30 December 2026 · Run history, monitoring and street map

* AppSail Development 45026000000214158, code a2d122e. Verified 33 hosted route shells including /run-history, /monitoring and /tracking-map. Versioned JS matched SHA-256 6843eb0124bd1c1906ef52776947ac2182ab107adbd9c3476142143e09129441. Anonymous private signal lookup returned 401. Readiness returned 200.
* Browser suite retained the same sidebar, header and main through 17 menus plus Back and Forward without additional history reads. Verified a real exported request in the private MCP panel locally. 98 regressions and 18 evaluations passed. Versioned asset assertions passed separately.
* Monitoring polls every six seconds while visible. Current instance only, last 15 minutes, up to 12 private requests. Server selects owner and trace. Street tiles and GPS require separate user actions. The map follows this device only. No FedEx tracking or location history.
* Hosted Neon now has a personal report joined to its verified owner and scope. Groq HTTP 200 with 155 input and 516 output tokens, recorded request trace, intake, diagnosis and review. No report body copied. Signed-in hosted clicks and actual device location still need browser confirmation.

## Personal agent · 30 December 2026

* AppSail Development 45026000000225018 runs e8e8969. Verified all 33 page shells, actual served JS SHA-256 b896f63955660ef2d2f2f9271711567dc6d6a6e93e96fa64648df757058edb39 and three Lottie responses with valid layers.
* Personal Groq requests use scripts/report-skill.mjs. The browser builds the table and collapsible execution log. Voice input requires a supported speech service and explicit permission. Review transcripts before submitting. No command execution or generated internal reasoning.
* Live MCP request evidence is included by default with a visible opt-out. The dashboard map is device-only. No location is inferred for a software incident.
* Isolated real Groq run used 481 tokens. Stream stages, answer placement, table, report reload, graph, isolation and MFA passed. 98 tests and 18 evaluations passed before final SQL instruction and spacing changes. Route suite and SQL prompt selection passed after those adjustments.
* Hosted Neon still contained only the prior report. A signed-in investigation on this build, provider streaming timing and physical microphone input remain unverified.

### 2026-12-30 — Personal evidence and LLM usage
61700f4 and c474337 shipped to existing AppSail Development deployment 45026000000222016. Hosted 33/33 shells and client SHA256 c7fde78d2b69e55d78cd55da09167b387334e9eee090e1ebaf3bd3a70327e38e matched. GitHub 52811777479 passed all three jobs. Local 98 tests and 18 evaluations passed before final spacing and resize changes. Final isolated browser run passed 390/1366 light and dark, real Groq 616 tokens, report reload, trace/log/counter and role isolation. Hosted signed-in flow remains unverified. No worker or FedEx configuration changes.
