# DDopS release review

**Development evaluation** · Node 24.15, Python 3.12, Windows x64. [Connect accounts](ACCOUNT-SETUP.md) · [Test record](../CHECKPOINT.md) · [Runtime notes](UPGRADE.md)

The Zoho development website serves the new account flow. Shared login is retired. The agent service is still on its previous code revision. Rotate any credentials previously shared in chat. Never use real customer data in development.

## Release matrix

Each result applies only to the check named in that row. Google discovery and the sign-in page were reachable. Groq model discovery authenticated. No external account was created and no hosted inference was run in these checks.

| Control | Result | Evidence or release gate |
| --- | --- | --- |
| LEG · terms and tracking | VERIFIED_LOCAL | [Versioned documents](../backend/scripts/policies.mjs) and [acceptance checks](../backend/tests/accounts.test.mjs). Hash changes require new acceptance. |
| LEG · effective dates and DPA | BLOCKED_REVIEW | Confirm operator, jurisdiction, lawful purposes, grievance contact, contracts, regions and age restrictions. |
| AUTH · email, session and password | VERIFIED_LOCAL | [Browser test](../backend/tests/account.browser.mjs) and [API tests](../backend/tests/accounts.test.mjs). Verification, reset, invalidation, TOTP and recovery. |
| AUTH · Google | PARTIAL | [OIDC](../backend/scripts/credentials.mjs) uses state, PKCE, nonce, signed tokens, verified email and subject. The callback reached Google's identifier page. Confirm branding and complete a real sign-in before inviting users. No Apple integration. |
| MAIL · verification and alerts | PARTIAL | [Outbox](../backend/scripts/outbox.mjs) tested with a local TLS receiver. Brevo returned 525 for the server IP. Email registration and reset pause until the startup check passes. External delivery, DKIM, bounces and suppression remain unverified. |
| RBAC · isolation | PARTIAL | [Admin bootstrap](../backend/scripts/bootstrap-admin.mjs), [handoff](../backend/tests/transfer.test.mjs), scoped invitations, session versioning and [worker checks](../backend/agents/server.py). Investigations require local workspace access. No verification across AppSail instances. |
| SEC · abuse and dependencies | PARTIAL | Origin checks, bounded password hashing and request throttling. Backend npm production audit returned zero known findings after updates. Review Python, graph, observer, proxy, upload and OS controls separately. |
| PRIV · rights | PARTIAL | [Account API](../backend/scripts/accounts.mjs) supports profile, export, choice history, withdrawal and requests. Export requires a sign-in within five minutes. Shared data, restored copies and requests outside an active team need operator review. |
| PRIV · closure | VERIFIED_LOCAL | Isolated request revoked access, removed password and closed personal profile. [Erasure](../backend/scripts/erasure.mjs) rejects holds, missing tickets and duplicate confirmation. |
| ANA · product analytics | PARTIAL | US project configured locally. Opt-in server events only. Pending work is cancelled on withdrawal. Verify provider ingestion and erasure separately. No session replay. |
| LIM · request and token admission | VERIFIED_LOCAL | [Gateway tests](../backend/agents/test_groq.py) cover atomic reservations and scoped caps. Shared minute, five-hour and daily windows. |
| BUDGET · provider usage | PARTIAL | [Gateway](../backend/agents/groq_client.py) received HTTP 200 from model discovery with the configured model listed. Cost estimates depend on configured prices. No current provider receipt, billing check or external quota verification. |
| Q · queue and deadlines | PARTIAL | [Bridge](../backend/scripts/bridge.mjs), leased mail and analytics work, bounded retries, failed attempts and admin counts. Ambiguous SMTP deliveries require inspection. No distributed scheduler. |
| RES · fault recovery | VERIFIED_LOCAL | Expired job lease, MCP reconnect and SQLite restore tests. No regional failover drill. |
| CACHE · ranked playbooks | VERIFIED_LOCAL | [Cache](../backend/scripts/ranking-cache.mjs) expires entries after 60 seconds, bounds entries and combines concurrent reads. No sharing of model answers. |
| SCALE · capacity | PARTIAL | 20 local readiness checks at concurrency five. Median 88 ms, p95 335 ms. No capacity or availability guarantee. |
| OBS · evidence | VERIFIED_LOCAL | Website test connected OpenTelemetry, SQLite, MCP and the authorized dashboard. Local Prometheus scrape up. No external alert delivery test. |
| STATE · duplicate handling | PARTIAL | Review replay and restart tests, unique event IDs, hashed sessions and role checks. Cross-service recovery and a shared remote identity store remain open. |
| EVAL · regression | VERIFIED_LOCAL | [Offline checks](../backend/agents/blind.py) passed 9 detector cases and 9 healthy controls. [Local inference](../backend/agents/check_local.py) used three real Qwen calls on one website access check. |
| EVAL · diagnostic accuracy | NOT_RUN | Require independent cases, human labels, separate judge, evidence precision, retrieval recall, abstention, faithfulness and unsupported-claim scoring. |
| UI · operations | PARTIAL | [Account UI](../frontend/login.js) uses account, audit, team, queue, cache and evaluation records. Chrome mobile identity flow passed. Test all roles, accessibility and live provider states before release. |
| Deployment | PARTIAL | AppSail web and Node API and the Slate jury page are updated. Zoho rejected the new Python bundle during scanning. The prior worker answered authenticated health checks. Hosted per-step grants, durable storage, shared limits and failover remain unverified. |

## Data flow and ownership

Browser → Node session and role checks → SQLite and read-only MCP → LangGraph → evidence review → human decision. Optional mail and opt-in analytics leave through the server outbox. A hosted model can receive a question and selected evidence. The local model uses files on this machine.

| Records | Owner and purpose | Local handling |
| --- | --- | --- |
| Profile, password verifier, MFA | Identity administrator · account access | Pending profile expires after one day. Active until closure. Authenticator seeds use a separate encryption key. |
| Session and link digests | Identity administrator · authentication | Session 8 h, sign-in challenge 5 min, verification or reset 15 min, invite 24 h. Expired entries are swept. |
| Rights, consent, policy versions | Privacy lead · proof and redress | Review retention and legal basis before launch. No final automatic schedule. |
| Mail queue and recipients | Operations · account notices | Settled jobs expire after seven days. Recipient cleared on completion. Inspect dead jobs before resending. |
| Product events and processor IDs | Privacy lead · opt-in feature use | 30 days locally or earlier withdrawal. Deletion handle stays restricted pending vendor confirmation. |
| Security, admissions, evaluation | Security lead · detection and quality | 90 days, one day and 30 days respectively. A hold can suspend security cleanup. |
| Website evidence | Workspace operator · correlation | Observer prunes past 24 hours or 12,000 records during writes. Check [store policy](../backend/observer/store.cjs) for the current cutoff. |
| Chats, checkpoints, graph, indexes, usage | Team owner · investigations | Preserve shared records during profile closure. Approve class-specific expiry, anonymization and deletion propagation before real data. |
| Backups and external copies | Operator · recovery | Isolated local backups. Require encrypted retention schedule and restoration tombstones before hosting. |

**PostHog deletion** · Withdrawal cancels queued work. A transmission already in progress may arrive. On the protected database host, run `node scripts/erasure.mjs` from **backend**. The authorized operator uses the pending subject in the correct project, checks [PostHog data management](https://posthog.com/docs/data/persons), requests deletion of events including personless events, and waits for confirmation. Retain the vendor evidence securely. Enter only its ticket reference locally. The command removes the handle and records the operator's attestation. It cannot verify the provider itself. Review pending cases regularly. Never paste this output in a public channel.

**Holds** · `DDOPS_LEGAL_HOLD=1` suspends selected profile, audit and receipt cleanup. It does not preserve every record class. Secure a scoped evidence copy under approved instructions if required.

## Risks and response

* **Account takeover** · Password hashing uses Argon2id with per-password salts. Admin enrollment requires verified email and a fresh authenticator code. Review the compromised-password list, recovery and mail domain before release. See [NIST authentication guidance](https://pages.nist.gov/800-63-4/sp800-63b.html) and [OWASP password storage](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html).
* **Stolen sessions or delayed jobs** · Revoke affected sessions, check pending jobs and rotate compromised credentials. Review tenant membership, role changes, streams and issued notices. Never log raw cookies, link tokens, OTPs or credentials.
* **Unsafe evidence** · Treat prompts, plugins, uploads and logs as untrusted. Restrict tools to approved reads. Compare citations to original observations and leave operational changes with the human reviewer.
* **Data exposure** · Isolate the affected service, record the awareness time in UTC, preserve minimal restricted evidence and identify affected people, scopes and processors. Escalate to the designated privacy lead. Record notification decisions, containment, validation and follow-up.

### Applicability for owner and counsel

* Check the [Indian DPDP Act](https://www.indiacode.nic.in/bitstream/123456789/22037/1/a2023-22.pdf), [commencement notice](https://www.meity.gov.in/static/uploads/2025/11/c56ceae6c383460ca69577428d36828b.pdf) and [Rules](https://www.meity.gov.in/static/uploads/2025/11/53450e6e5dc0bfa85ebd78686cadad39.pdf). Confirm digital processing in India and any offering of goods or services to people in India. The notices phase commencement at publication, one year and 18 months. Verify current dates and amendments before launch. Once applicable, Rule 7 calls for notice to affected individuals and the Board without delay and detailed Board information within 72 hours unless extended.
* Check [GDPR Articles 2, 3, 33 and 34](https://eur-lex.europa.eu/eli/reg/2016/679/oj/eng/) for EU establishment, offering goods or services and monitoring. Where applicable, a processor informs the controller without undue delay. A controller must notify the authority unless risk is unlikely, without undue delay and where feasible within 72 hours of awareness. High risk may require individual notice without undue delay, subject to exceptions.
* Confirm operator identity, support address, children’s data restrictions, controller and processor roles, legal grounds by purpose, rights deadlines, countries, contracts, retention and notification contacts. Draft terms have no approved effective date.

## Deployment and recovery checklist

1. Restrict access to local data and secrets. Stop writes, drain workers, snapshot the application, agent runs, checkpoints and usage databases together. Test migrations on copies. Back up the MFA key separately.
2. Verify HTTPS origin, secure cookies, trust boundaries, disabled FedEx, free quotas, working sender, Google redirect and PostHog consent. Verify negative access tests for each role and a revoked session before starting queues.
3. On rollback, isolate the service. Restore consistent copies to a new directory. Run integrity checks and compare counts. Never restore public jury authentication. Reapply closures, consent changes and holds, invalidate old links and sessions, and reconcile provider receipts before enabling external work.
4. Verify a fresh trace and log, health metrics, one authorized investigation and a human review pause. Reopen only after approval. Rehearse full recovery including deletions before storing customer records.

## Reproduce local checks

Run from the repository root after setup. Browser tests use installed Chrome and an isolated TLS receiver. Use port 8787 for the final probe. It performs a genuine signed-out access check and creates a real website log. The inference ledger is temporary.

```powershell
npm test
npm --prefix backend run test:accounts
npm --prefix backend run evaluate
backend\agents\.venv\Scripts\python.exe backend\agents\check_local.py
```

[Node results](verification/node.txt) · [Provider sign-in](verification/signin-providers.png) · [Sign-in without SMTP](verification/login-local.png) · [Sign-in with isolated SMTP](verification/account-mobile.png) · [Legal notices](verification/legal-mobile.png)

The model check measures a single access boundary. Specialist, diagnosis and judge use the same local Qwen model. A second pass through that model cannot substitute for an independent evaluator.
