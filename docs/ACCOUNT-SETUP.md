# Connect verified accounts

Use the local Windows checkout. Keep secrets out of Git, chat, issue reports and screenshots. Work only with authorized test accounts on free plans. Stop if a provider requires a purchase or billing details.

## 1 · Local configuration

1. Run `npm run setup` from the repository root. Use Node 24.22.1 or later on the 24.x line.
2. Edit **backend/.env** locally. Use [.env.example](../backend/.env.example) as a list of names. Add only populated settings. Preserve existing keys. Production ignores this file.
3. Set `DDOPS_CONTACT` to a monitored privacy address. Review [the release gates](ENTERPRISE.md) before inviting people.
4. Keep the existing `DDOPS_MFA_KEY`. A new installation needs a unique 32-byte base64 key. From **backend** the following adds one only if the key is absent. Restrict access to your OS account and back it up separately from SQLite.

```powershell
node -e "const f=require('node:fs'),p='.env'; if(f.existsSync(p)&&/^\s*DDOPS_MFA_KEY\s*=/m.test(f.readFileSync(p,'utf8')))throw Error('Key entry exists'); f.appendFileSync(p,'\nDDOPS_MFA_KEY='+require('node:crypto').randomBytes(32).toString('base64')+'\n')"
```

5. Restart with `npm start` from the project root after changing settings. Check [configuration flags](http://127.0.0.1:8787/api/account/policy). A configured flag indicates local setup only. Validate each provider separately.

### Encrypted provider settings on Windows

* For the local Google, Brevo, US PostHog and Groq combination, run `./backend/scripts/set-providers.ps1` in a private PowerShell window at the repository root. Enter all fields at the masked prompts. Never pass keys as command arguments.
* Use the Google web client, Brevo SMTP login and key, a separate verified From address, the US PostHog project token and numeric ID, and your Groq key. Keep only approval switches and other local settings in the ignored environment file. Test with your own authorized account.
* Windows [DPAPI](https://learn.microsoft.com/en-us/windows/win32/api/dpapi/nf-dpapi-cryptprotectdata) protects the settings under the current Windows user in `%LOCALAPPDATA%\DDopS`. Replacing credentials retains one encrypted previous version. Processes running as that user can decrypt them. Never share the folder or include it in an upload.
* The account service loads the encrypted profile before using account-provider environment settings. Set `DDOPS_NO_LOCAL_KEYS=1` to skip the Windows account profile. The Groq worker separately prioritizes a server key or configured vault over its own DPAPI file. Local provider files do not travel with deployments.
* Restart after rotation. Revoke exposed values at each provider. Verify the app name shown by Google and use a dedicated project for DDopS.

## 2 · Email verification and reset

1. In [Brevo SMTP settings](https://app.brevo.com/settings/keys/smtp) or your authorized SMTP service, verify a sender you control. Complete the provider's domain authentication steps. Check SPF, DKIM and DMARC before public use.
2. Set `SMTP_HOST=smtp-relay.brevo.com`, `SMTP_PORT=587` for Brevo. Leave `SMTP_TLS` unset for mandatory STARTTLS. For implicit TLS use port 465. Set `SMTP_USER` to the SMTP login, `SMTP_PASSWORD` to a dedicated SMTP key and `SMTP_FROM` to the verified sender.
3. Review the sender, recipients, data processing terms and free limits. Enable `DDOPS_MAIL_APPROVED=1` only after approval. Restart.
4. At [DDopS](http://127.0.0.1:8787/) register an authorized test address. Open the message on the same machine and enter the original password. Links expire in 15 minutes. Check spam and delivery logs if absent.
5. DDopS checks SMTP authentication on startup. If `mailState` is `ip_blocked`, review the blocked request under **Brevo → Settings → Security → Authorized IPs**. Authorize only the known outbound IP and restart. Keep IP restrictions enabled. See [Brevo SMTP diagnostics](https://help.brevo.com/hc/en-us/articles/115000188150-Troubleshooting-Issues-with-Brevo-SMTP).
6. Test **Forgot password**. Verify the prior session and old password no longer work. A successful SMTP handoff alone does not confirm delivery.

## 3 · Google sign-in

1. In [Google Auth Platform](https://console.cloud.google.com/auth/overview) select your project. Configure branding, audience and test users. Use only OpenID and email.
2. [Create a Web application client](https://console.cloud.google.com/auth/clients/create). Register the exact redirect URI `http://127.0.0.1:8787/api/account/callback`. Match the actual port and IP. For an approved deployment use its exact HTTPS origin.
3. Save `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` on the server. Restart. Choose Google with a verified test address distinct from password accounts. Check sign-in, cancel and sign-out.
4. Accounts use the [OpenID subject](https://developers.google.com/identity/openid-connect/openid-connect). A matching email never merges accounts. The first grant requires a password and an enrolled DDopS authenticator.

### Adding a password to a verified Google account

After the new web build is deployed with durable storage and mail delivery verified, sign in with Google. From **Settings → Security**, use **Email password setup link**. Open the one-time link in the signed-in browser within five minutes of sign-in. Only an eligible personal Viewer can start this flow. Adding a password revokes previous sessions. Sign in with the new password, set up the authenticator and save the recovery codes offline. After enrollment use password and MFA. This does not grant administration. Never send a link, secret, password or MFA code in chat.

### Google settings for the Zoho development app

| Field | Value |
| --- | --- |
| App name | DDopS |
| Logo | [120 × 120 PNG](DDopS-120.png) |
| Application homepage | https://ddops-50049432039.development.catalystappsail.in/about |
| Privacy policy | https://ddops-50049432039.development.catalystappsail.in/privacy |
| Terms of Service | https://ddops-50049432039.development.catalystappsail.in/terms |
| Authorized JavaScript origin | https://ddops-50049432039.development.catalystappsail.in |
| Authorized redirect URI | https://ddops-50049432039.development.catalystappsail.in/api/account/callback |

Add the exact callback under **Clients → Web application**. Keep the local callback for local development. Begin a new sign-in from the intended environment. Open the hosted app from the hosted URL. A local callback points to the visitor’s own machine.

For a shared Google project, check other clients before changing branding or removing existing domains. Use only domains you control for verification. If the provider domain cannot be verified, map your own verified domain and update the server's pinned origin, Google client, branding links and tests together. See [Google branding requirements](https://support.google.com/cloud/answer/15549049?hl=en-GB).

## 4 · Workspace access

1. Sign in with the verified password account. Open [Account](http://127.0.0.1:8787/#account), accept current terms and enroll an authenticator. Save recovery codes privately.
2. The authorized database host operator follows the [first grant procedure](#first-grant) below. Cloud project ownership gives no DDopS role.
3. Sign in with the next code. Invite verified teammates by email with the least privilege required. Each signs in, accepts the invitation and signs in again. New accounts start in isolated viewer workspaces.
4. Check the team list and audit events. Use a disposable test account to check revocation. No shared password or default administrator exists.

### First grant

* Use a private terminal on the **actual database host** after migration 0008 and a tested backup. Confirm that no previous administrator or prior grant exists, including historical records from before retention. If uncertain, stop and recover ownership. Never rehearse on a copy and promote the copy.
* Verify the intended account ID, its original personal scope, and the exact destination with the owner independently. The only shared workspace in this installation is `local`. The command accepts a Viewer in that workspace or a single-member personal workspace explicitly approved for enrollment. A new sign-in grants no access.
* The database host administrator controls write access to the database, the operator login and its private home directory. Place a short-lived JSON approval in `~/.ddops/bootstrap-approval.json` outside Git. Only the operator may read or modify it. On Windows restrict NTFS permissions. On Unix use mode 0600. Never put credentials in this file.

| JSON field | Required value |
| --- | --- |
| operator | Exact OS username on the database host |
| environment | `local` or `catalyst-in-development` |
| database | Canonical absolute path of the running service's SQLite file |
| store | Installation ID from `SELECT id FROM bootstrap_store` on that database |
| source, target | Exact current account scope and immutable user ID |
| tenant | `local` |
| expires | UTC epoch milliseconds within one hour of the command |

* From **backend**, run `node scripts/bootstrap-admin.mjs --dry-run`. This opens the existing database read-only. Eligibility checks the designation, MFA enrollment, server key availability and current terms. Only an eligible designation prints a masked email, immutable account ID and workspace for owner confirmation. A fresh factor is validated only on apply.
* After an eligible result, recheck the private designation. Run `node scripts/bootstrap-admin.mjs --apply`, type `GRANT` and have the account holder enter their own fresh code privately. Remove the approval. Check the protected bootstrap audit. The grant ends all prior sessions and invalidates pending links. Sign in again and check Operations with the new administrator. Check that a separate Viewer is still denied.
* Hosted use requires a trusted operator channel, the pinned DDopS Development origin, AppSail runtime configuration, an absolute durable `DB_FILE` and a matching `DDOPS_WEB_STORE_ID`. The web bundle excludes the command. This procedure is currently blocked on AppSail. Never expose a provisioning URL or place an approval in the deployment archive.
* The first grant stays sealed. With a working administrator use the handoff below. If access is lost, recover the existing administrator through the approved identity recovery process or a verified protected backup under owner review. Reconcile later revocations before reconnecting. Never delete the seal or roll back solely to reopen the grant.

### Transfer administration before leaving

* The last administrator cannot close their account until another person takes over. Invite a reviewer or operator who has verified email, accepted current terms and enrolled an authenticator on a password account.
* On the protected database host stop the local server. From **backend**, run `node scripts/transfer-admin.mjs` in a private terminal with both people present. Enter both addresses, check the successor, then type `TRANSFER`. Each person enters their own fresh authenticator code. Keep the terminal off camera.
* The previous admin becomes a viewer. Both accounts lose their sessions, pending links and issued invitations. Restart the server and sign in again. Confirm the audit events and new permissions before requesting deletion.

## 5 · Optional PostHog

1. Open [project settings](https://posthog.com/docs/settings/projects). Select an approved free project, confirm region, retention and deletion process. Leave replay and autocapture off.
2. Set `POSTHOG_PROJECT_TOKEN` to the project token. Set `POSTHOG_HOST` to `https://us.i.posthog.com` or `https://eu.i.posthog.com`. Never substitute a personal API key.
3. Only after privacy and transfer approval, set `DDOPS_ANALYTICS_APPROVED=1` and restart. Each person must opt in separately.
4. Check a consenting test user's sign-in in the project and the local admin view. Withdraw consent and confirm later events stop. Local withdrawal cannot recall a request already sent. Resolve remote deletion with the vendor and record evidence.

## 6 · Groq and spending

* [Rotate exposed keys](https://console.groq.com/keys) and replace the server-side credential. This checkout already detects a configured credential. No key is required for the offline evaluation.
* Check the actual [organization limits](https://console.groq.com/settings/limits), project plan and [local quotas](usage.md) before selecting a hosted model. Keep automatic Groq calls off. Do not enable `DDOPS_AUTO_GROQ=1` without authorization.
* A configured model can still fail provider authentication. Only a real provider receipt establishes usage. The console remains authoritative for charges.

### Check the designated Google login before enrollment

On the protected operator host, select the approved identity store and current private approval just as for a dry run. From `backend`, run `node scripts/bootstrap-admin.mjs --check-google`. Enter the intended Google email privately at the hidden prompt. Keep the address out of command arguments, history and chat.

The check compares the verified active Viewer at the pinned ID and scope, and requires an existing linked Google identity. A match establishes which account to enroll. It grants no access and makes no changes. A mismatch can also mean the original account is missing. Preserve the database and reconcile the owner record before proceeding. Never substitute a new signup. Enrollment, a fresh second factor and the standard audited grant are still required.
