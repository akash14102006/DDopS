import {createHash} from 'node:crypto'

const documents={
 'Terms of service': 'Use DDopS only for systems and information you have permission to investigate. Your organization controls its evidence. You retain your rights in submissions and allow processing for the requested service. An AI assessment can be wrong. Check the cited records before deciding. Approval records a human decision. DDopS does not execute production fixes.',
 'Privacy policy': 'We use your email, profile and identity proof to maintain access. Session and security records support abuse prevention. Your workspace processes operational events, files, questions and evidence for investigations. Members with permission may see shared records. Use Account to correct your profile, export your data or request deletion.',
 'Cookies and tracking': 'A first-party session cookie keeps you signed in for up to eight hours. A short-lived cookie binds Google sign-in to this browser. Workspace preferences and the last investigation may be stored locally. Optional product analytics starts only after opt-in. We do not enable replay, automatic click capture or marketing trackers.',
 'Acceptable use': 'Keep credentials, confidential personal information and unauthorized tracking numbers out of questions and uploads. Never use a plugin to change a system or widen an access grant. Report unexpected access immediately.',
 'Retention and deletion': 'Expired account sessions, challenges and verification codes are removed during maintenance. Active accounts remain while in use. Deletion immediately disables sign-in and creates a review request. Shared evidence, legal holds, backup copies and vendor erasure require separate review. Final retention schedules and response deadlines await owner approval.',
 'Service providers': 'Google handles optional sign-in. The configured mail provider processes addresses and security notices. Groq receives selected questions, skill instructions and filtered evidence on hosted inference. PostHog receives consented events under an opaque ID when enabled. Zoho hosts the existing development deployment. Map tiles and external walkthroughs can disclose network information when opened. Contract terms, regions and a data processing agreement require operator review.',
 'Contact and grievances': 'Submit a correction, grievance or deletion request from Account. External support and privacy contacts require operator confirmation before release.'
}
export const policies={version:'2026-12-29.1',status:'Draft for local evaluation · no approved effective date',documents}
policies.hash=createHash('sha256').update(JSON.stringify(policies)).digest('hex')
export const current=policies.hash
