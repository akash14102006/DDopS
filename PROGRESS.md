# DDopS overnight recovery

30 December 2026 · India Standard Time · Stop at 08:00

## 02:23 · Initial run

**In progress.** One thread owns this run. Before starting another run, check the last entry and active work. Skip overlapping work. Use the latest checkpoint and this log to resume. No production deployments, restarts, paid resources or FedEx calls.

### Evidence carried forward

* **Database** · Two additional reviews preserved. Catalyst now holds six encrypted reports with 192 events. All six postdate the first loss. Two concurrent clients and a new process independently verified the shared index. Primary web and worker databases are still instance-local. The original three remain unlocated.
* **Zoho** · Brevo transactional logs confirm delivery of the existing support request. No clearance or ticket number was visible. The guarded worker archive passed integrity checks with nine matching source files, 67 distributions and 16 Linux libraries. No redeploy.
* **Brevo** · One blocked Zoho-owned address. No verified project-specific outbound IP. The allowlist is unchanged. Hosted policy reported blocked SMTP.
* **Identity** · The approved owner remains a Viewer. A verified Google-only personal Viewer can add a password through a fresh sign-in and one-time email link in the new local build. The private MFA ceremony and admin grant remain pending. Concurrent local web processes shared revocation and preserved it on restart.
* **Tests** · 61 Node, 10 graph, 21 Python, 18 isolated evaluation cases, Chrome with a TLS test inbox, worker and observer checks passed locally. Browser tests covered all nine Settings routes. The disabled sync response was expected.

### 02:24 · Connector verification

Brevo MCP account and sender reads succeeded. The expected sender is active. No SMTP allowlist action appeared in the catalog. DDopS MCP tracking health returned zero alerts and API issues, with tracking unconfigured. Zoho MCP feature discovery returned USER_NOT_LOGGED_IN. Use the authenticated India CLI for provider reads when available. No secrets or report contents belong in this log.

### 02:25 · Hosted recheck

* The authenticated India CLI returned the existing successful deployments. Worker health, history, web readiness and policy all returned HTTP 200. Queue 0, FedEx disabled. Live history returned zero again. A separate read of the cloud index still verified six reports and 192 events.
* Google and MFA are configured. The mail policy now reports ready. No allowlist change was made by this run. Await an authorized separate test inbox before testing external verification and reset. Never send a reset to the owner as a probe.

### 02:26 · Recovery comparison

Added read-only `./backend/scripts/cloud-history.ps1 -Mode inspect`. It authenticated the latest protected baseline against the cloud index and checked the worker. Six matched, six indexed, 192 events, zero visible, zero pending capture. Eight archive tests passed. A held file lock prevented a concurrent archive writer. The worker endpoint returns a window of up to 100 rows. A missing row alone never proves deletion.

For later runs, inspect first. If pendingCapture is positive and the project and store match, preserve settled records with `-Mode capture`, verify, then use `-Mode restore` to write a fresh protected copy. Leave every old copy intact. If verification fails, preserve the old baseline and diagnose before writing. Do not restore archive contents into live grants or resume pending approvals.

### 02:27 · Tests and handoff

**Initial implementation complete.** 62 Node tests passed after the archive comparison change. The live worker and web service remain unchanged. No deployment, grant, SMTP permission change or external test email. The GitHub CI result for this push will be recorded separately.

Next run should inspect for newly settled reviews, check whether the approved test inbox or provider response is available, and work on durable storage and authenticated telemetry where independent progress is possible. Do not replay the completed checks without a state change or a new test target. Keep the 08:00 IST cutoff.

### 02:29 · Run closed

[GitHub CI 52612223189](https://github.com/akash14102006/DDopS/actions/runs/52612223189) passed both workspace and agents on e3791e0. No service changes. Next run may resume. Include the final morning report in this file on the last scheduled run.

## 04:14 · Recovery run

**In progress.** Previous run closed. No concurrent recovery process or outstanding edits. Checking cloud coverage and provider access before selecting the next fix.

### 04:15 · Cloud and connector checks

The protected backup still matches all six indexed reports and 192 events. Worker history returned zero runs, so there was nothing new to capture. Both existing deployments still serve HTTP 200, queue empty, FedEx disabled and SMTP policy ready. Zoho MCP discovery still needs authentication. India CLI reads succeeded. Brevo MCP confirmed an active sender and DDopS MCP reported no alerts or API issues.

Found that the web backup command opened its source through automatic migrations. This could change an older recovered database before preservation. Correcting the command and checking a read-only copy in isolation.

### 04:16 · Database preservation

8e3447b opens the source read-only, uses SQLite online backup and verifies integrity, schema and store identity on the copy. It rejects destination collisions and pre-existing SQLite sidecars. The local source passed a read-only integrity check with eight migrations. Five targeted backup and persistence tests passed, including committed WAL data, row ID preservation, competing writers, restart and revocation. The first isolated test had a Windows cleanup ordering failure. Closing its handle before cleanup resolved it. No live database was migrated or restored.

### 04:17 · Run closed

64 of 64 Node tests passed. The changed command only affects offline preservation. The original three reviews and a durable primary store remain unresolved. On the next run, check for a changed worker window, authorized test inbox or provider update. Review the archive write path for incomplete uploads or stale receipts if external blockers persist. No concurrent work is pending locally.

## 06:04 · Recovery run

**In progress.** Prior run closed, working tree clean and no concurrent recovery process. [GitHub CI 52630578074](https://github.com/akash14102006/DDopS/actions/runs/52630578074) passed both jobs. Checking archive coverage and stale receipts.

### 06:05 · Read-only verification

All six cloud reports and 192 events matched the encrypted baseline. The worker returned zero visible runs and no capture candidates. Existing deployment IDs were unchanged. Web readiness, worker health and policy returned HTTP 200, with mail ready and FedEx disabled. Brevo MCP confirmed the active sender. DDopS MCP reported zero tracking alerts and API issues. Zoho MCP still returned USER_NOT_LOGGED_IN. The authenticated CLI supplied the deployment and archive checks. No external reset test or support resubmission.

### 06:06 · Archive consistency

Reproduced two local failures. Conflicting publishers created two evidence rows for one run state, and an interrupted write allowed different content to claim the same version. The publisher now reserves a unique opaque key and verifies it before writing evidence. Only matching retries can continue. Existing indexed records need no writes. Eleven isolated archive tests passed. No hosted rows or services were modified.

### 06:07 · Access and recovery receipts

b71f651 restricts background archival to authorized records and checks the session, visibility, current state and write lease again after asynchronous reads. A late acknowledgement cannot replace a newer receipt. Thirteen targeted tests passed. Read-only cloud inspection with the revised code still matched six of six protected records and all 192 events. New publication logic has only been tested in isolation.

### 06:08 · Run closed

All 69 Node tests passed. No live changes or external messages. Next run should check for newly recoverable records or a provider response and cover any remaining recovery gaps. In particular, verify whether a completed cloud publication can be reconciled to its original authorized web row after a lost acknowledgement and worker recycle. Avoid rerunning unchanged suites unless a new fix requires them.

## 06:34 · Recovery run

**In progress.** Previous run closed, clean tree and no concurrent recovery process. [GitHub CI 52647512005](https://github.com/akash14102006/DDopS/actions/runs/52647512005) passed both jobs. Checking recovery after a lost cloud acknowledgement.

### 06:35 · Last development milestone

Catalyst CLI verified six of six indexed reports and 192 events against the encrypted baseline. Worker history was empty. No new capture or known original appeared. Brevo MCP returned the expected sender. Zoho MCP still returned USER_NOT_LOGGED_IN.

Reproduced a lost acknowledgement in isolation. When a worker returned 404 after cloud publication, the web receipt remained empty. The local change verifies the shared index and rechecks the web lease before recording a receipt. All 14 archive tests passed, including denial, revocation and read-only recovery. No live write. The execution environment stopped responding during review and resumed after the cutoff. The three changed source and test files remain uncommitted. The full suite has not run on those edits.

## Morning report · 30 December 2026 · Run closed

Report finalized at 09:30 IST after the interruption. Development ended before 08:00 IST. No deployment, worker restart, permission change or FedEx activation.

| Area | Verified | Remaining |
| --- | --- | --- |
| Recovery | Six later reports and 192 events match the encrypted backup. The latest worker window contained no runs. | The original three are still missing. Locate an older authoritative copy. Shared storage for accounts and worker checkpoints is still required. |
| Zoho | Hosted health checks returned HTTP 200. Authenticated CLI inspection worked. Brevo recorded support mail delivery. | No scanner clearance or ticket reference verified. Zoho MCP still needs authentication. Keep the existing worker running. |
| Email | Brevo sender active and hosted mail policy ready. | Trusted project egress and a separate authorized test inbox remain unconfirmed. External verification and reset delivery are untested. |
| Account | Google password setup tested locally. Viewer isolation and revocation preserved. | Owner remains a Viewer pending durable identity storage and private MFA enrollment. |

**Committed work.** 85ebe7e, 8019d51 and df39b6e cover read-only recovery, shared indexing and backup comparison. 9f283c5 and 8e3447b protect migrations and backups. 43bbd1d adds verified password setup. 9c7fec9 and b71f651 guard competing writes and stale receipts.

**Test boundary.** 69 Node tests passed before the final local change. [CI at a2607ac](https://github.com/akash14102006/DDopS/actions/runs/52647512005) passed both jobs. Earlier checks included 10 graph tests, 21 Python tests, 18 evaluations, a browser with isolated SMTP, the worker and the OpenTelemetry to MCP path.

**Next authorized session.** Review the pending receipt change, including empty worker event history, and run full regression before committing it. Keep the protected originals intact. No further overnight runs.

## 30 December · Resumed recovery

* **09:34 IST** · Preserved the interrupted patch. Reproduced the empty event race and repaired it in 6bf4ada. Six later reports and 192 events remain verified. The known original was absent from the local databases and no protected archive predates the loss.
* **09:43 IST** · ce43e59 rejects mixed worker databases. e2a0983 restores an interrupted index from authenticated evidence. Both deployment IDs remained unchanged. Hosted verification resend and password recovery returned generic HTTP 202. Brevo returned no matching delivery event.
* **09:57 IST** · d6443c7 and 922b2bc added server-only diagnostic reasons, public support references and browser regression coverage. The hosted password 401 has no confirmed connection to the reported Google attempt.
* **09:59 IST** · Final serial suite passed all 73 Node tests. The local release remains held pending authoritative primary persistence, provider clearance and hosted authentication checks. See [checkpoint](CHECKPOINT.md#recovery-and-sign-in--30-december-2026-ist). No hosted deployment or grant.

## 30 December · PostgreSQL development

* **10:38 IST** · Confirmed the free Singapore development target and installed version 1 with dedicated web and worker roles. Both adapters passed two independent cold reads with certificate verification. Zero rows in accounts, sessions, runs, events, checkpoints and requests. No operational data transferred.
* **10:43 IST** · Isolated PostgreSQL 17.12 passed migration replay, dry run, two imports, conflicting row refusal, login and session checks across web clients, and LangGraph review on a replacement worker. The test caught an incompatible outbox predicate. The corrected query passed the verification and reset flow.
* **10:45 IST** · 73 Node and 10 graph tests, 21 Python tests, 18 blind cases, Chrome and end-to-end observer checks passed. The participant confirmed hosted Google sign-in. The isolated browser verified separate Google and password actions. No live role change.
* **10:50 IST** · c394df4 and fd04c10 verified role separation and the one-time MFA grant in isolation. Packaged web and Python worker adapters completed two independent read-only connections each. The local 71-wheel worker candidate passed archive validation. Release and actual administrator grant remain held.

* **Stage 1 · Hosted persistence** · [Hosted rehearsal 52691687286](https://github.com/akash14102006/DDopS/actions/runs/52691687286) passed on 65aeddc. The existing Singapore development project held one verified rehearsal Viewer, zero remaining sessions, one rejected review, ten checkpoints and one completed reporter event. Verified via Neon MCP. No live transfer.

* **Stage 2 · Catalyst review** · Authenticated CLI confirmed India Development, unchanged web …0039 and worker …6006, HTTP 200 readiness and worker health, queue 0 and FedEx disabled. The plugin inventory reported no installed Catalyst actions. MCP access remains unverified.

* **Stage 3 · Authentication** · A failed Google callback previously hid Google retry, signup and recovery actions. Restored the regular login form and added an opaque audit reference. Repeated state parameters now fail closed. All ten account tests and Chrome passed, including the rejected callback, signup, verification, login, logout, password reset and re-login. No external OAuth exchange was simulated.

* **Stage 4 · Brevo delivery** · Hosted policy returned mail ready. Brevo MCP actions and authorized event API credentials were unavailable. The earlier 525 did not supply a verified dedicated IP. No trust change or reset on the owner account. No new private signup or inbox confirmation was available.

* **Stage 5 · Administrator access** · Chrome decoded the locally generated authenticator QR and verified the code with the application. Isolated MFA, designated administrator access, Viewer denial, session revocation and recovery-code sign-in passed. No real grant or real MFA enrollment.

* **Stage 6 · Release review** · Four newly visible settled reports were preserved in the existing encrypted Catalyst archive. A new protected restore matched all 10 indexed reports and 320 events. Four worker records visible, zero pending capture and zero pre-loss records. All three originals remain unresolved.

* **Stage 1 · Production blocker review · connections** · At 11:55 IST the GitHub connector confirmed both jobs on 0cb5574. No callable Catalyst, Brevo or Neon MCP actions appeared in this session. The authenticated CLI confirmed India Development services …0039 and …6006 and the existing Singapore development project in the free organization. Local SMTP verification timed out without a provider response. No OAuth credentials were exported and no roles or permissions changed.

* **Stage 2 · Owner and jury access** · The deployed client requires an existing password to show authenticator setup. Its Google-only account path lacks password enrollment. The owner confirmed neither control appeared. Current source already requires a fresh Google session and private email proof to add a first password.

* **Stage 3 · Production storage** · Created the approved empty ddops-production project in the free organization, PostgreSQL 17 on AWS Singapore. Verified TLS and zero application tables. No live data moved. No deployment configuration changed.

* **Stage 4 · Catalyst review** · The authenticated India CLI still lists web …0039 and worker …6006. Readiness, account policy and authenticated worker health each returned 200. Queue zero and FedEx disabled. The encrypted recovery table remains present.

* **Stage 5 · Authentication and mail** · The owner reported successful hosted Google sign-in earlier. The current hosted account policy reports Google, MFA and mail enabled. This does not verify inbox delivery. The approved separate account has not been registered.

* **Stage 6 · Application validation** · 78 Node tests, 10 graph tests, 21 Python tests and 18 blind evaluations passed. Builds, isolated worker smoke, private Chrome account tests, observer integration and unpinned release rejection passed. [CI on 6273a73](https://github.com/akash14102006/DDopS/actions/runs/52695806179) confirmed logical and cold restore equality across 49 tables. Verify the final push separately.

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
