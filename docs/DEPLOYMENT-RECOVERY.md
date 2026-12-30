# DDopS deployment recovery · 29 December 2026 UTC

**Release held.** No upload, forced restart, hosted restore, privilege grant or security-setting change. The worker continues serving requests. The owner approved one text-only support ticket. See [the follow-up](#second-loss-and-preservation).

## What the hosted checks established

Zoho Catalyst India · DDopS · Development · AppSail. The web service serves the Node API and website. The Slate entry site does not send mail. No Catalyst Function was involved.

| Service | Active deployment | Last successful deployment UTC | Read-only check |
| --- | --- | --- | --- |
| ddopsagent · Python 3.12 | 45026000000216006 | Dec 24 17:00:58 | Authenticated health 200, queue 0, FedEx disabled |
| ddops · Node 24 | 45026000000210039 | Dec 29 18:45:22 | Readiness 200, account policy 200, SMTP blocked |

The CLI listed the same deployment IDs before and after. Entry points were `python3 catalyst_worker.py` and `node cloud.mjs`. Catalyst did not supply deployed commit or ZIP digests. The web release was assembled around d2e8817. The worker revision remains unknown. The [baseline CI run](https://github.com/akash14102006/DDopS/actions/runs/52589849288) passed. Source baseline for this recovery was 4350494.

* 19:03 UTC — three pending reviews. Most recent run ID digest prefix `447a995f9a89`. No completed run was returned.
* 19:16:34 — the same authenticated history route returned zero. Operations, observer, MCP and graph requests without credentials returned 401.
* 19:16:56 — two newer pending reviews created at 19:16:41–42. At 19:17:19 the history of `5a783304e985` included planner, specialist, diagnosis, judge and reporter. Its output contained seven evidence items. Both history and detail returned 200. The two automatic runs followed access checks. Their cause and any model usage were not established.
* None of those observations verifies a new build or proves permanent loss. The worker uses instance-local SQLite under `state` in [the entry point](../backend/agents/catalyst_worker.py). The web server defaults to `data/ddops.db`. Separate instances or a recycle could change what is visible. Ask for instance records and recoverability before any release.

## Worker archive investigation

Catalyst CLI 1.27.2 returned `VIRUS_DETECTED` during Development AppSail upsert. No new deployment ID, HTTP code, request ID, exact rejection time or inner scanner stage was retained. The archives below were identified by the file streams used for upload. Times are file modification times. The provider has not confirmed the received hashes.

| File | Source association | Bytes | SHA-256 |
| --- | --- | ---: | --- |
| A · 18:39:12 | 0edf40d source | 23,581,172 | `86a73cb0191aef61dd6218c6aeb2b2f2226bf55f192c8ac0dabf29c415ebcd1a` |
| B · 18:44:07 | d2f262d packaging | 22,828,109 | `78f8883d6be6176c5da432fc6b1c349f33f402ee6897b512bd6ebe6dbb9d6851` |
| CLI temporary ZIP | packaging client | 22,162,721 | unavailable |
| Fresh local ZIP | f0c0e9c build rules | 22,093,288 | `7f5141968bdbdfdce34eb1980cd3448ce476506bca4399ccb8702331f17471b6` |

A and B are owner-restricted read-only copies outside Git. Both hashes were rechecked. No rejected content was executed or installed. A prior Defender custom scan of A's path with remediation disabled reported no threats. The time, versions at scan and contemporaneous digest are unknown. Recovery inventory found engine 1.1.26110.12 and definitions 1.469.20.0. This cannot establish a false positive.

| Rank for investigation | Evidence | Needed to resolve |
| --- | --- | --- |
| 1 · common content or provider rule | A and B contain the same eight Python sources, 67 distributions and 16 Linux shared libraries. | Zoho member hash, signature, scan stage and received digest |
| 2 · build or runtime mismatch | Windows staged Linux x86-64 wheels. The exact accepted image, ABI and bundle are unavailable. | Provider image details and accepted revision manifest |
| 3 · Windows launchers | A contained 14 Windows executables. B contained none and was rejected too. | Cannot explain both rejections on its own |

The older local worker directory is only a comparison candidate. Six source files differ, including the launcher, server, graph, Groq client, ledger and observatory. Its vendor tree differed from A in the Windows commands and 14 pip inventories. No accepted archive was authenticated. Inspection found no local environment, application credentials, state database or cache in A or B. The public certifi CA bundle was present.

For all 67 fresh wheels, the release filename and SHA-256 matched non-yanked PyPI JSON metadata. Both retained archives matched the compared import files. pip rewrote RECORD, added INSTALLER and REQUESTED, and staged console scripts separately. No package is identified as malicious. The new [lock](../backend/scripts/catalyst-linux.txt), [packer](../backend/scripts/pack-worker.ps1) and [verifier](../backend/scripts/worker_release.py) enforce hashes, reviewed sources, allowed paths, Linux library architecture and an empty state directory. Installer-generated inventories are not byte-identical to wheel inventories. The candidate remains offline. ZIP timestamps can change its digest on a rebuild.

## Email and access

**SMTP.** The Node outbox uses Nodemailer with TLS required and TLS 1.2 minimum. At 19:16:37 the hosted policy still returned `ip_blocked`. [The classifier](../backend/scripts/outbox.mjs) assigns this only for Brevo relay code 525. The hosted response lacks the event time or sender IP. Authentication was rejected before any inbox test. No independent evidence confirms a trusted egress address, sender authorization or mailbox delivery. No change to credentials or trust was justified.

* de17fa2 adds an admin-only diagnostic timestamp and code, coalesces authentication checks and delays blocked rechecks from 30 minutes up to six hours per process. A credential rejection does not schedule automatic authentication. The check sends no email. A running link job cannot be replaced by another request. Health diagnostics are in memory.
* Match a Brevo [unauthorized IP event](https://help.brevo.com/hc/en-us/articles/5740111683858-Authorize-and-block-IP-addresses-for-API-and-SMTP-security) by UTC time to independently confirmed web service egress. Keep blocking enabled. Do not trust a laptop, inbound address or shared range. If no exclusive stable address is supported, keep this blocked pending a supported free arrangement.
* After authorization and a safe release, verify SMTP authentication, sender acceptance, actual delivery to an authorized test mailbox, HTTPS origin, link expiry and single use for verification and reset. The deployed build checks at startup. Do not restart it without recovery protection.

**Administration.** [Account creation](../backend/scripts/accounts.mjs#L51) assigns a private scope. The server validates sessions, role, terms and MFA before [operations](../backend/scripts/accounts.mjs#L129) or [management](../backend/scripts/accounts.mjs#L300). The account UI only renders Operations for administrators. Catalyst ownership gives no application role. No authorized read of hosted administrator count was available.

* The previous email-based command opened the default local database and checked only current admins. b6c9eca adds an [installation and tenant seal](../backend/drizzle/0008_admin_bootstrap.sql), a read-only preflight, explicit designation, fresh MFA, immediate transaction, session invalidation and protected grant audit. See [operator instructions](ACCOUNT-SETUP.md#first-grant). No route grants roles.
* Existing admins and retained bootstrap events seal their tenants during migration. Historical grants that disappeared before migration require owner reconciliation. Independent SQLite copies cannot enforce a global seal. Verify a single authoritative store, a supported operator path, backups, target ID and source scope before use. Keep the approval outside the repository. Never enter factors in chat.

## Reproduction and tests

From **backend** on Windows, Node 24.15 and Python 3.12. Use isolated local tests only. The build produces an ignored directory and adjacent ZIP. The original ZIPs are never inputs to these commands.

```powershell
.\scripts\pack-worker.ps1
node scripts/pack-catalyst.mjs https://ddops-50049432039.development.catalystappsail.in
node tests/account.browser.mjs
npm test
npm --prefix graph test
npm --prefix observer test
Push-Location agents
.\.venv\Scripts\python.exe -m unittest test_groq test_integration test_package
Pop-Location
```

For each exact retained path, resolve the file and use `Get-FileHash -Algorithm SHA256 -LiteralPath $artifact`. The restricted archive directory and support draft remain on the recovery host. Authorized CLI reads used the India Development AppSail listing, GET health, runs, individual history and detail, readiness and account policy. Do not place bearer credentials in shell history.

| Local verification | Outcome |
| --- | --- |
| Node | 48 passed. Includes two independent writers, one grant, replay and conflict denials, existing administrator, wrong tenant and unverified account, denied invite with no team change, session refresh and safe admin read. |
| Python | 21 passed. Includes package guard, queue, worker authorization, restart and gateway checks. No hosted inference claim. |
| Graph | 10 passed |
| Chrome and isolated TLS SMTP | Signup, verification, reset, revocation and deletion lockout passed. Seven protected routes returned 403. Operations stayed hidden and forbidden after refresh. |
| Observer | Real local HTTP to OpenTelemetry, SQLite, MCP and website passed, including write denial. |
| Packaging | Fresh worker ZIP passed local verification. Node bundle includes migration 0008 and excludes the privileged command. No hosted promotion. |

## Release gates

The approved text of `ZOHO-SUPPORT.md` was submitted once without attachments through the configured local SMTP sender. Await [Catalyst support](https://docs.catalyst.zoho.com/en/contact/) for verdict review. Use [AppSail guidance](https://docs.catalyst.zoho.com/en/serverless/help/appsail/help-guides/python/flask/) for the runtime. Do not send archives without separate approval.

1. Resolve missing history, confirm durable state for accounts, grants, jobs and checkpoints, and test restoration with the provider. [Local backup coverage](../backend/tests/grants.test.mjs) checks a reopened snapshot and integrity. A hosted rollback has not been tested.
2. Obtain scanner clearance or a proven corrective fix and identify the previously accepted immutable artifact. Preserve it and route a Development candidate separately only within authorization and free limits. Verify deployed revision, imports and health before any traffic change.
3. Require a real authorized investigation on that revision. Follow planner, specialists, judge, citations and report, retry the same job ID safely and exercise approved checkpoint resume. Verify mail and isolated roles on the same durable store.
4. If health, history, isolation or queue checks fail, stop promotion. Keep or restore routing to the verified prior release, preserve new writes, reconcile pending jobs and approvals, then repeat read-only checks. Never restore a stale database over active accounts. If routing or restoration is unavailable, hold release and involve the provider.

## Second loss and preservation

**29 December 2026 · UTC · India Development**

| Time | Read-only evidence |
| --- | --- |
| 19:28:41 | Worker deployment 45026000000216006 served two pending reviews, queue 0. The earlier ID digest was absent. |
| 19:28:59 | Copied authenticated list, detail and history for both visible runs. Verified run linkage. Encrypted the copy for the current Windows account, decrypted it and compared its bytes. Two reports and 64 events preserved. |
| 19:33:52 | Brevo accepted one approved local SMTP message to Catalyst support. The private receipt is in the recovery directory. This is separate from hosted mail delivery. |
| 19:34:05–25 | Same deployment, health 200, queue 0. The list returned zero. Both previously captured IDs returned 404 on direct detail reads. Web readiness remained 200 and SMTP policy returned `ip_blocked`. |

**Recovery scope.** Local SQLite inspection covered 21 current and 15 backup run rows, corresponding web indexes, events and checkpoints. Neither these nor 20 local log files matched the one recorded digest prefix of the original three. The other two original IDs are unknown. The local deployment log contained no matching rejection event. The newest saved pair is distinct from the original three.

The encrypted read-only file is `history-20261229-192859.dpapi` in the owner's protected recovery directory. Its SHA-256 is `27148003c9aa6113bb057f8c2ff890566ba1476c395283e6181c210f9b04294d`. Retain under the investigation data policy. The snapshot lacks LangGraph checkpoint writes, actor grants, sessions and the authoritative review ledger. It must never be imported as executable work or a live approval. Recover the original database sets before resuming anything.

**Cause and confidence.** The previous launcher assigned `DDOPS_HOME` to the unpacked service's state folder. The worker opens SQLite files there. Node also defaulted to its own local file. The authenticated Catalyst CLI listed zero Data Store tables and zero Stratus buckets, with neither service configured for external SQLite storage. [AppSail's instance lifecycle](https://docs.catalyst.zoho.com/en/serverless/help/appsail/appsail-basics/) includes scale-down of inactive instances after five minutes. That fits the observed gap. No provider instance log confirms the particular termination or routing event. A blank instance and permanent deletion are different outcomes.

The service-only [run list](../backend/agents/server.py#L415) orders up to 100 records without tenant or retention filters. Startup changes interrupted work state and clears associated deduplication entries. No application cleanup of the runs table was found. The client originally imposed its 300-row limit before authorization. That independent defect could hide older authorized chats in a busy workspace, but cannot explain these direct worker 404s.

### Recovery changes

* **fd731bf** · [Worker restore](../backend/agents/worker_state.py). The new launcher requires external state. It checks the installation ID in all three SQLite files, expected tables, SQLite integrity, pending checkpoint coverage and an exclusive worker lock. No silent empty initialization. The guard requires an actual persistent disk with SQLite locking support. A directory name alone provides no durability.
* **c7a498a** · Hosted Node requires an existing verified account and investigation database outside the application directory. A configured database path previously disabled the investigation bridge. The hosted service now retains the remote bridge without launching a local worker.
* **7e73cf4** · Apply role, ownership and removal filters before the history limit. Tested with 305 newer inaccessible rows.
* **77507be** · A verified, explicitly designated candidate can be previewed privately before approval. The eligible dry run shows only masked email, account ID and destination. No hosted account inventory or first grant has been obtained. No owner identity was inferred from the SMTP sender or cloud login.

### Protected restore procedure

1. Obtain provider-supported durable storage, consistent backups of **both** services and instance records. Confirm exclusive access and SQLite compatibility. The current AppSail environment has no verified mount. Never put these databases in an uploaded package. Do not point the new launchers at the current environment.
2. In isolated recovery storage, keep original records untouched. Drain writers and reconcile the web run IDs, pending decisions and worker checkpoints. Use a fresh destination outside the source. From **backend**, run `python agents/worker_state.py <drained-worker-copy> <private-restore-directory>` using protected absolute paths. The offline command copies runs, checkpoints and Groq ledger with SQLite backup under write locks. It refuses a pre-existing destination or active work. Preserve the original state until validation. Discard incomplete outputs if a check fails.
3. Pin the worker's external directory with `DDOPS_HOME` and the protected restore marker with `DDOPS_WORKER_STORE_ID`. For Node, migrate a **separate restored copy** using the repository migrations, check store identity and audit continuity, then configure absolute `DB_FILE` and `DDOPS_WEB_STORE_ID` from that store. Never manufacture a new installation identity to pass a failed check. Never initialize a fresh first grant as part of restoration.
4. Test a second cold start, matching identifiers, checkpoint resumption, grant revocation, replay denial and recovery after drive loss before routing traffic. The guard protects against a missing store. It cannot provide AppSail storage or distributed SQLite replication. No hosted restore was attempted.

### Provider access

Codex listed plugin skills without callable Catalyst or Brevo account actions. Direct Brevo MCP initialization returned 401 and requested OAuth. The signed-in Catalyst CLI supplied AppSail, Data Store and Stratus reads. No provider MCP tool result, blocked-IP list, scanner signature or instance log was obtained. The console's cloud owner is separate from a verified DDopS identity.

The hosted SMTP relay, port, sender and authentication settings matched those used for the accepted local submission. The hosted policy is the last recorded authentication result. It does not reveal the current egress address. [Brevo's 525 guidance](https://help.brevo.com/hc/en-us/articles/115000188150-Troubleshooting-Issues-with-Brevo-SMTP) requires the correct outbound address. No allowlist change, external signup or reset was performed.

The fresh guarded worker candidate is 22,095,228 bytes, SHA-256 `921de439b11f6832ff23f0351a40079dd68018b7d2c82a327b4b790d7ff6714e`. Local validation succeeded. No upload or provider clearance. The private support submission covered the original rejected archives only.

### Follow-up tests

The commands in [Reproduction and tests](#reproduction-and-tests) passed with 51 Node, 21 Python and 10 graph tests. Chrome with an isolated TLS inbox, local HTTP → OpenTelemetry → SQLite → MCP, and `npm run test:worker` passed. From **backend/agents**, `python blind.py` passed 18 isolated evaluation cases. Isolated tests never count as hosted incidents or inbox delivery.

The Python test reopened a snapshot, checked event history, rejected a second writer, resumed a real LangGraph checkpoint, refused duplicate work and a duplicate decision, and preserved the original pending state. Node reopened a backup twice. A locally launched AppSail web bundle refused to create a blank identity database without a pin. These checks do not establish safe hosted storage or successful deployment.

## Cloud evidence archive · 29 December 2026 UTC

Catalyst Development worker logs place the two history resets next to shutdown and startup on the same release.

| Shutdown UTC | Startup UTC | Observation |
| --- | --- | --- |
| 19:13:49 | 19:16:33 | The next worker history read returned zero records. |
| 19:33:59 | 19:34:05 | The second saved pair disappeared from live history. |

The application kept SQLite files inside the instance. Replacement loses that state. At 20:14 UTC the authenticated worker still returned an empty list, health 200, queue empty and FedEx disabled. Web readiness and policy returned 200. Provider snapshots would be needed to locate the three original investigations. No automatic reconstruction is safe.

The private operator used an authenticated India CLI session to write and read the Development Data Store table `DDopsRecovery` with unique `SnapshotKey` and `Payload`. Four **later** investigations with 128 events were retrieved successfully even while live history was empty. Repeating the first save created zero duplicates. The archive contains review evidence only. A saved pending review conveys no authority to approve or resume it.

* On the protected Windows profile, from the repository root, use `./backend/scripts/cloud-history.ps1 -Mode capture` to preserve available settled worker history. Use `-Mode verify -Archive <protected-file>` to compare a saved source with cloud records. Use `-Mode restore` to authenticate the archive and create a fresh operator-only DPAPI file. Never print the decrypted records or overwrite the live database.
* Preserve the operator profile and recovery key. Loss of the key prevents decryption. Establish separate protected key recovery and approve archive retention before general rollout. No key belongs in source, logs or deployment archives.
* The optional hosted sync needs `DDOPS_HISTORY_ENABLED=1`, the verified Development project in `DDOPS_HISTORY_PROJECT` and the same protected 32-byte key in Base64 in `DDOPS_HISTORY_KEY`. Leave it disabled until a durable web database, verified project context and restricted table access are available. It uses eligible authenticated reads, bounded retries and a verified receipt. It cannot guarantee capture before a cold start.
* A provider-approved durable primary store for identities, the web index and worker checkpoints is still required. Test recovery under replacement before releasing. Do not switch the live worker to this archive as a database.

## Provider and access checks

Catalyst and Brevo account MCP actions were unavailable in this session. The authorized console and CLI provided the deployment and history checks. Brevo showed active blocking and a Zoho-owned address near deployment time. Shared ownership and timing cannot establish exclusive egress. The web policy still reported `ip_blocked`. Keep the IP restrictions in place until the actual dedicated source is confirmed. The existing support submission has no verified scanner clearance. No duplicate ticket or deployment was sent.

The owner confirmed one verified personal Viewer. The private designation is stored outside Git. This account uses Google sign-in and lacks an enrolled DDopS authenticator. The first grant requires a durable pinned identity database, password, MFA, fresh factor and audited approval. Keep the personal account isolated. Never promote another account or bypass the grant checks.

## Overnight recovery · 30 December 2026 IST

Brevo logged the existing Zoho support message as delivered. No ticket number or scan clearance was located. The authenticated Catalyst CLI still listed the same two successful deployments. No upload or forced restart. Brevo MCP returned an active sender. The web policy changed from blocked to ready on the latest read. A readiness result cannot confirm delivery. Keep SMTP restrictions unchanged until the operator can identify trusted egress.

From the repository root run `./backend/scripts/cloud-history.ps1 -Mode inspect` to check the last encrypted operator restore, Catalyst report rows, the shared index and the worker window. Read-only inspection fails on an incomplete baseline or an inconsistent index. The worker only lists its latest 100 runs. Run capture only for new settled records and keep prior restore files. A Windows file handle serializes operator writes. A process exit releases the handle.

The updated website can read a verified archived report when live detail fails and the original authorized web row remains. It checks current access before and after reading. Archived results are read-only. No identity, vote or executable checkpoint is restored. A new local multi-process test verifies SQLite migrations and revocation across two processes and a restart on the same host. Multi-host AppSail persistence remains unverified.

### Preserve the web database before migration

From **backend**, set `DB_FILE` to the verified source and use `node scripts/backup.mjs <fresh-private-destination>`. For a Catalyst store the operator must also supply the expected `DDOPS_WEB_STORE_ID`. Use an access-controlled, encrypted destination outside the working tree. The command writes a SQLite file that contains private account data. Never commit or package it.

The operator command opens the source read-only and uses SQLite online backup so the source does not run application migrations. It checks integrity, table names and the existing store pin. Existing destinations and SQLite sidecars are rejected. Quarantine any incomplete output. Do not use a legacy unpinned copy for hosted authentication. Reconcile recent revocations and current worker state before any authorized restore.

### Interrupted archive publication

The writer reserves a unique opaque key for each run and state before creating new report rows. A reservation alone cannot be opened as evidence. If the write stops, retry the same content. A different payload for that version fails closed. Preserve the source and conflicting evidence for operator review. Never clear a reservation to force a retry. Existing verified records require no rewrite.

The web sync checks account access, chat visibility and its lease before publishing and acknowledging the result. A cloud write already in flight can finish after revocation. A stale process cannot record success over a newer attempt. Authoritative access checks still apply on every report read. The operator CLI and web writer must use compatible release versions before enabling concurrent publication.

## Recovery follow-up · 30 December 2026 IST

If the worker returns 404 or disappears between detail and history reads, a retry checks the existing index. If only the publication claim remains, the writer can insert a missing index after verifying the encrypted report, its run and state, nonempty history and the current lease. Empty histories, mismatches and incomplete payloads cannot create evidence. A retry never recreates an account or grants review access. A missing primary web row still requires authoritative restoration.

For a previously pinned worker backup, keep the original `store-id` beside all three database files. The offline copy tool verifies the source identities under writer locks before creating a new directory. Quarantine mixed sets. Preserve the original directory and obtain a consistent snapshot from the same installation.

The revised offline worker ZIP is 22,095,404 bytes. SHA-256 is `2bfb587721532ea2a5b6f78c69fd4c14d968047ff48997cb551adda06fbd661e`. Local package verification checked the nine source files and dependencies from the 67 locked wheels. This candidate has no provider verdict.

## Investigating a rejected sign-in

On 30 December the hosted web service logged a stop at 06:09:46 and startup at 09:35:59 IST. The access log shows an anonymous account check at 09:38:22 and a password login returning 401 at 09:38:33. No signup or verification appeared between that startup and login. The previous build's error precedes the MFA check and session creation. It cannot identify the failed credential check. Never infer account loss solely from a restart.

After the updated release, use the support reference from the sign-in page to find `password_login_denied` in restricted AppSail application logs. Match the request UUID to `security_events.request_id`. Only server logs include the check that failed. Keep account data and provider responses private.

* **Account absent or changed** · Confirm the pinned database and deployment first. Reconcile backups and revocations before any restore. Do not recreate an owner or change a role to resolve a login issue.
* **Google only** · Use Continue with Google with the original provider account. Set a DDopS password in Settings → Security after a fresh sign-in on the updated build. A matching email address alone never links accounts.
* **Verification required** · Use the original signup password with the one-time verification link. A generic 202 response to resend or reset gives no delivery guarantee. Match the request to Brevo events.
* **Password or factor rejected** · Use the password reset flow or a fresh authenticator or recovery code as appropriate. Keep every secret out of support correspondence.

## PostgreSQL development rehearsal

Only the empty, free Singapore development project was approved. **Do not attach the running Catalyst services, import live records or exercise live accounts there.** The CLI identity is separate from the application roles. The private development credentials and pins are protected with Windows DPAPI for the current user. Keep them outside Git and release bundles.

| Owner | Current state | Opt-in store |
| --- | --- | --- |
| Web | SQLite in the service file system | `ddops_web` stores accounts, Google subjects, password hashes, sessions, MFA ciphertext, team approvals, jobs and leases, audit, investigation access, votes and archive receipts |
| Worker | `runs.db`, `groq.db`, `checkpoints.db` | `ddops_worker` stores inbox, run state, inputs, events, model attempts and LangGraph checkpoints |
| Recovery | Catalyst Data Store and protected local snapshots | Existing encrypted archive remains independent. It cannot restore identities or resume an erased review by itself |
| Observer | Local telemetry store and read-only MCP | Unchanged. PostgreSQL does not replicate raw observer captures |

### Run the isolated test

Install the locked backend packages and Python worker requirements. Point `DDOPS_PG_BIN` to a PostgreSQL binary directory containing `initdb` and `pg_ctl`. As an unprivileged OS user, run `python postgres/check.py` from `backend` with the worker virtual environment active. The test starts its own password-protected loopback cluster on a temporary port. It creates isolated test identities and a review, closes the cluster and removes only its temporary directory. No external inbox or model is used.

### Stage a future approved target

1. Separate each environment. For a fresh direct PostgreSQL endpoint, create unprivileged login roles `ddops_web_app` and `ddops_worker_app` without memberships, schema creation or role administration. Keep the schema owner separate. Use TLS with hostname validation. Do not use a transaction pooler for session locks.
2. Only the offline schema owner receives `DDOPS_MIGRATION_URL` and both 32-character lowercase hexadecimal installation pins. Use existing verified snapshot pins for an authorized migration. Run `python postgres/migrate.py` twice and verify the same installation. Never change a snapshot pin to force a match.
3. Before a cutover, freeze all writers, drain jobs, verify consistent snapshots, preserve encryption keys and prove a restore in isolation. From `backend`, `python postgres/import_store.py WEB_SNAPSHOT WORKER_DIRECTORY` compares keys, values and counts. Even comparison sends queries to the target. **Never point this at an unapproved destination.** Only an approved offline development copy may use `--apply-offline-development`. Run twice and require all source rows matched. Conflicts roll back. Existing SQLite checkpoint threads or writes block application pending separate conversion review. Keep those sources and the original worker intact.
4. Use `DDOPS_STORAGE=postgres` on both services. The web service receives only `DDOPS_WEB_POSTGRES` and `DDOPS_WEB_STORE_ID`. The worker receives only `DDOPS_WORKER_POSTGRES` and `DDOPS_WORKER_STORE_ID`. Use direct connection URIs without query options or fragments. Keep the existing MFA encryption key. Remove conflicting SQLite and alternate ledger settings. Keep FedEx disabled. The web adapter serializes transactions on one bounded connection per process. The worker permits one active investigation writer and a checkpoint pool of up to three connections. If the writer connection dies, stop the failed instance before replacement. No silent fallback or automatic replay of a disconnected transaction.
5. Require service-side TLS checks, a staged login, an isolated Viewer denial, a cross-instance investigation read, checkpoint resume and one report after replacement. Confirm provider backups, free allowances and restore time before releasing. For rollback before writes, restore the prior configuration. After any new writes, freeze both sides, preserve both snapshots and reconcile post-cutover changes before routing back. Never point traffic at an older snapshot while newer records exist.

### Administrator controls

The web role cannot insert bootstrap audit records. For an approved offline PostgreSQL rehearsal only, an operator can provision a dedicated `ddops_web_bootstrap` login with the grants in `backend/postgres/operator.sql`. Use an isolated operator session with `DDOPS_STORAGE=postgres`, `DDOPS_BOOTSTRAP_POSTGRES`, `DDOPS_WEB_STORE_ID` and the correct protected MFA key. Exclude application and migration credentials. The existing private approval must pin the database as `postgresql://HOST[:PORT]/DATABASE` without credentials and match the installation, user, operator, scope and expiry. Use the existing interactive dry run before any grant and revoke operator access afterwards. No administrator credential belongs in AppSail. No real grant is approved for the empty Singapore project.

### Pending Zoho follow-up · draft only

Please confirm receipt and status of the AppSail Development review submitted on December 29 UTC for the India project ending 0001. The last working Python deployment ends in 6006. The rejected upsert returned VIRUS_DETECTED without a replacement deployment ID. Please identify the matching scan, archive digest, flagged path, detection category and supported remediation. Can the pre-loss instance volumes from December 29 around 19:03–19:17 UTC be preserved and recovered? Please also confirm whether the Development mail sender has a stable, dedicated outbound IP. No credentials, customer records or attachments are included.

## Hosted rehearsal and production decision

The manual [staging workflow](../.github/workflows/staging.yml) uses a temporary GitHub-hosted Linux runner. HTTP listeners bind to loopback. Only a main-branch run at the reviewed commit receives a matching development profile from the restricted environment. Supply it only for the duration of one approved rehearsal, then remove it. Never use a production profile. GitHub's [environment controls](https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/manage-environments) and [encrypted secret API](https://docs.github.com/en/rest/actions/secrets) are separate from Catalyst settings.

The runner creates a new isolated Viewer with an invalid external recipient domain. The real signup queue delivers to an in-process TLS receiver. It checks the same signed-in session on a second web server and a replacement process, then checks revocation. The worker takes a real denied request from the observer and resumes the review after process replacement. The test rejects action and retains its development records. Never supply production database credentials or customer evidence. The existing AppSail services and Brevo require independent verification.

#### Optional model verification

Default to evidence only. For a separately approved single run, bind the development profile to the reviewed SHA, set its inference flag and supply REHEARSAL_GROQ as a temporary encrypted environment secret. No provider key goes to the web server or the replacement worker. The initial worker caps requests at two per minute, five hours and day. Use only the runner's own denied request. Remove both temporary secrets on completion or failure and verify the environment is empty. A rerun with inference requires fresh authorization.

[Hosted run 52755386231](https://github.com/akash14102006/DDopS/actions/runs/52755386231) passed on 598f543. The account support reference and telemetry trace use different headers. Match X-Trace-ID to MCP, then match the HTTP span to request.finished and the PostgreSQL child by span ID.

| Check | Observed |
| --- | --- |
| Identity | Verification via private TLS receiver, Viewer restrictions, workspace request, duplicate refusal, withdrawal and logout across processes |
| Request | HTTP 401, trace 3885d1b6364e22059127297ba503f5ac, 4xx counter increased from 2 to 3 |
| Groq diagnosis | HTTP 200, 648 input and 137 output tokens, 402 ms |
| Groq judge | HTTP 200, 483 input and 81 output tokens, 238 ms |
| Recovery | One report after duplicate submission. Replacement resumed review, recorded rejection and refused a second decision. No SQLite fallback. |
| Reconciliation | Two distinct provider IDs matched persisted usage after refresh. Estimated USD 0.00027075 at configured rates. Billing unknown. Zero remaining staging secrets. |

The public India builds still use instance-local state. Preserve any surviving records before replacing either service. Leave the separate Singapore production database empty pending explicit approval. The signed-in public Viewer saw the older account page. Verify authenticator enrollment on durable storage before applying any administrator grant.

| Decision point | Required evidence | Stop or rollback action |
| --- | --- | --- |
| Before a production copy | Written approval of destination, region, retention, outage window, unresolved records and access list. Approved scanner result for the exact artifact. | Keep both active deployments unchanged. Never reuse the development database for production. |
| Freeze and reconcile | Drain incoming writes and background jobs. Snapshot each instance and archive, preserve the key versions separately and restore a copy. Match actor, scope, session, run, event and checkpoint identities. | Resume the old writer only after confirming no new target writes. Leave all snapshots intact. |
| Before routing | Run the importer in compare mode against the approved isolated copy. Require a reviewed migration path for every pending SQLite checkpoint, no conflicts and a second identical reconciliation. | Abort on any unsupported checkpoint, missing owner, unknown key version or count difference. The development importer has no production apply mode. |
| Canary | Validate TLS, login, MFA, tenant denial, mail delivery, review resumption, one final report and backup restore from the intended host. Keep FedEx disabled. | Stop on lost sessions, duplicate work, authorization errors or storage health failure. Do not auto-fallback to SQLite. |
| After accepting writes | Record cutover time and the last committed IDs. Keep one writer, retain old snapshots read-only and monitor queue age, failures and event counts. | Freeze new writes. Snapshot the target and reconcile every new identity, review, event, grant and session revocation. Restore to a separate target, verify and obtain operator approval before routing. If reconciliation fails, remain in maintenance mode. |

## Restore verification boundaries

The PostgreSQL CI test now stops its own private server after the first real LangGraph review pause, copies the closed data directory and starts the restored copy under the same PostgreSQL build. It verifies row counts and ordered content digests for every application table, switches back to the original before writes, checks it again, then resumes review on the restored copy. The run must end with exactly one finished reporter event. This tests a cold restore under controlled conditions. Managed Neon restore, Catalyst recovery of lost instances and reverse migration after production writes still require separate verification.

The December 30 inspection found four settled worker reports beyond the six in the encrypted recovery archive. A same-project capture and protected restore verified ten indexed reports and 320 events. The four visible reports had no pending capture after reconciliation. None of the archived records predates the first loss. Do not substitute them for the missing three.

### Singapore project boundary

The operator approved only an empty **ddops-production** PostgreSQL 17 project in AWS Singapore. The authenticated Neon CLI reported a free organization, a 1024 MiB branch limit and 21,600 seconds of history. [Neon's free plan](https://neon.com/pricing) lists 100 CU-hours per project each month and a restore window of up to six hours or 1 GB of changes. This window cannot replace a separate backup. No production schema, credentials in deployment settings or cross-region records were authorized. Keep the development project and its pins separate.

Run `python postgres/check.py` from `backend` with `DDOPS_PG_BIN` pointing to a PostgreSQL installation. Set `DDOPS_REQUIRE_DUMP=1` for the full restore check. CI requires the client tools. This check streams an isolated cluster's custom-format dump through memory, restores it in one transaction to a new database in that cluster and compares table counts and content hashes. Cluster roles already exist there. Rehearse role creation, encrypted backup handling and an independent managed restore before any cutover.

On 30 December the worker listing returned zero visible reports twice. The ten indexed reports remained independently readable in Catalyst. A new protected local restore matched ten reports and 320 events. An empty listing does not prove deletion. Preserve the archive and keys, and request the earlier instance snapshots or pre-loss exports before attempting reconciliation.

### Access and release checks · 30 December

| Check | Evidence | Remaining gate |
| --- | --- | --- |
| Routing | The deployed India web bundle still includes the combined account page. Authenticated personal Viewers now open a separate access request page in source. | Verify /access, /dashboard and /settings/security on a durable development deployment. An invitation remains mandatory. |
| Data | Neon development has 39 web and 11 worker tables. A new web process and a new worker process both read their own committed probes. Cleanup removed only those probes. | Production has zero application tables. Use a separately authorized migration with a tested restore before any live transfer. |
| Archive | The latest read-only inspection matched ten encrypted reports and 320 events. The worker returned zero visible reports, no pending capture and no record before the loss. | Obtain an earlier export or provider snapshot. The listing alone cannot distinguish instance replacement, filtering or deletion. |
| Web release | The web and Python services have distinct AppSail targets. The bundled history module imported and cloud startup rejected unpinned storage. | Rehearse compatible API versions and rollback with durable storage. Target only the approved service. |
| Worker release | Run the worker packer with an optional -WheelCache directory of the exact pinned wheels. Package verification rejects unexpected or missing content. | Zoho must still inspect the package. Preserve the rejected archive and the running worker. |
| Identity | Google-only password setup is available in source after fresh authentication. The Brevo connector reports delivery of the support message. | Confirm hosted SMTP egress and separate inbox delivery. Require private password setup, MFA and the audited grant on the authoritative account. |

From backend, build both projects and run `node tests/account.browser.mjs` followed by `node tests/account.browser.mjs --with-worker`. The connected check packages a fresh web copy and uses its local entry point, Python virtual environment, isolated TLS mail sink and private database. It opens a real investigation, reloads the report and downloads it. Neither browser check proves AppSail delivery or a hosted model call.

### Release audit · 30 December 2026

| Check | Result | Next step |
| --- | --- | --- |
| Catalyst | Only Development exists. The Node and Python services still use the previous builds without PostgreSQL or store pins. | Verify managed Node 24.22.1 or later on 24.x. Preserve both stores. Require migration approval before live transfer. |
| Worker | The MCP 1.30.0 package passed local integrity checks. Size 26,364,622 bytes. SHA-256 cf603e1b22d1e456f26ffbd96d95973937125776c548afdb6dfb40ee5ce6b1b3. | Obtain the provider scan decision. The dependency advisories do not establish the cause of VIRUS_DETECTED. |
| History | Encrypted restores matched 14 reports and 448 events. Two were visible on the last live read. | Retain every snapshot. Obtain an earlier export for the three missing originals. |
| Mail | SMTP reported ready. No matching Brevo event appeared for the hosted password reset. | Preserve IP restrictions. Confirm trusted egress and trace the request in the deployed build. |
| Administration | An isolated browser verified MFA and access controls. The designated user has no confirmed hosted grant. | Recheck identity, complete private MFA enrollment and audit the grant on durable storage. |

**Mail troubleshooting after deployment**

In restricted Catalyst logs, match X-Request-ID to account_mail_request. A queued outcome has a job digest. Match it to account_mail_attempt for attempt number, state and SMTP error code when provided. SMTP acceptance does not establish inbox delivery. Check Brevo and the recipient. Older builds lack these diagnostics. Keep email addresses, links, credentials and raw SMTP replies out of support tickets.

**Telemetry under load**

The automatic scanner coalesces bursts. An exhausted MCP budget returns HTTP 429 without restarting the server. An actual disconnect returns 503 and triggers rediscovery. Check both paths with backend/tests/observer-recovery.test.mjs. Verify the trace, completion log and request counter together after recovery.

### Investigating a reset on the older build

HTTP 202 is a generic receipt. A ready SMTP connection is separate from a queued reset. The older build cannot reconstruct the decision from an HTTP log. Never restart the affected instance to gather this evidence.

If an authorized, consistent web SQLite snapshot exists, inspect a protected copy on the operator machine. Do not upload the snapshot or use the development database as a substitute. Use Node 24.24 with the backend dependencies installed. Set DDOPS_WEB_STORE_ID from the independent record for that instance. From backend, run the following with the absolute path to the copy and the actual start and end timestamps. The example covers 18:50 IST on 30 December.

```sh
node scripts/inspect-reset.mjs /absolute/path/to/snapshot.db 2026-12-30T18:49:00+05:30 2026-12-30T18:52:00+05:30
```

Enter only the approved test address at the hidden terminal prompt. The check uses the interval from the start inclusive to the end exclusive, up to 24 hours. Run it separately for each time window and each retained instance. It opens a read-only connection and does not submit mail. Keep the result private.

* The account status applies to the snapshot. Email, password and verification status can change. The job counts refer to the account currently associated with that address.
* A retained reset job establishes queue activity in that interval. An accepted job means the SMTP server accepted it. Check the provider and mailbox separately. Two requests within one minute can share a single job because repeated requests are suppressed.
* No matching jobs leaves the reset unresolved. Account cleanup, seven-day completed-job retention, an instance replacement or a different database can erase the evidence. A report archive contains investigation history and cannot substitute for account storage.
* After release, use the displayed support reference in restricted logs. A request logged as no_password needs password setup. For not_verified, check signup and verification. For cooldown or already_running, follow the original job. For queued, correlate its job digest with account_mail_attempt. Change IP policy only if the provider identifies a blocked, verified application egress address.

### Password recovery after a Brevo IP rejection

For SMTP 525, confirm the sending address with Catalyst and match it to Brevo's blocked IP record before authorizing it. Keep IP protection enabled. The queue waits for successful SMTP authentication and allows at most three attempts within the original job lifetime. Never replay an expired link. For a new request, match its private support reference to the queue outcome and confirm delivery in Brevo and the inbox. HTTP 202 alone confirms neither account eligibility nor delivery.
