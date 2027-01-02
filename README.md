# TaskPilot AI

**THINK CLEAR. MOVE FORWARD.**

TaskPilot AI turns unstructured notes into reviewable actions, then connects those actions to departments, company workspaces and a shared operational calendar.

## Preview demo

**[Open the current TaskPilot AI Preview](https://taskpilot-evqj4lnnm-neilswrts41-8123s-projects.vercel.app)**

This is a development Preview connected to the Neon development branch. It is provided for demonstration and evaluation, not as a production service. Existing-user sign-in and the main screens have been opened in the browser; fresh-user registration, email OTP verification and first-workspace onboarding still require a complete manual acceptance pass. Do not use real customer or confidential business information.

## Early interface snapshots

These two captures are historical UI snapshots from 20–21 December 2026, before the latest AI extraction and review improvements. They are included as development history, not as current end-to-end acceptance evidence. Current live AI scenario results are recorded in [docs/SCENARIO_TESTING.md](docs/SCENARIO_TESTING.md).

### Early executive overview

![TaskPilot AI early executive overview](docs/screenshots/executive-overview.png)

### Early reports and insights

![TaskPilot AI early reports and insights](docs/screenshots/reports-and-insights.png)

## Current capabilities

- Register and sign in using Neon Auth email/password authentication.
- Verify new accounts using a six-digit email OTP.
- Create a company workspace with an owner membership and six starting departments.
- Belong to multiple organisation workspaces and switch between them.
- Analyse notes through the server-side Groq integration.
- Review AI suggestions before approving them into the action register.
- Retain AI owner candidates only when the source explicitly states responsibility; keep candidates separate from confirmed workspace-member assignments.
- Manage organisation members in Company Administration: invite by secure single-use link, accept only after verified-email authentication, assign roles and departments, and suspend/reactivate access.
- View active, suspended and pending-invitation records separately; pending invitations cannot be edited as active memberships.
- Record membership role, department and access changes in the organisation audit log.
- Store actions, owners, due dates, priority, confidence and source evidence in Neon PostgreSQL.
- Assign actions to departments and view organisation-wide workload.
- Create department-linked meetings, milestones, reviews and reminders.
- Display task deadlines as derived calendar entries, avoiding duplicate deadline records.
- Record key organisation, task and calendar changes in an audit table.

## Architecture

- Frontend: React 18 + Vite.
- API: Node.js + Express.
- Identity: Neon Auth (Better Auth integration), with email verification.
- Database: a separate Neon PostgreSQL project named `taskpilot-ai`.
- AI: Groq API called only from the server.
- Tenant model: organisation memberships and organisation-scoped records.
- Database access: restricted `taskpilot_app` role; the application does not use the database owner role.

## Run locally

Requires Node.js 20+ and npm.

1. Install dependencies: `npm install`.
2. Configure `.env` with `GROQ_API_KEY`, `GROQ_MODEL`, `PORT`, and the public `VITE_NEON_AUTH_URL`.
3. Configure `.env.taskpilot` with the development-branch `DATABASE_URL`, `NEON_AUTH_BASE_URL` and `NEON_AUTH_JWKS_URL`.
4. Run `npm run dev`.
5. Open `http://localhost:5173`.

The `.env.taskpilot` file must use the restricted `taskpilot_app` role, not the database owner. Never put database credentials or the Groq key in frontend code or commit local environment files.

## Database and tenant security

The development branch has the organisation schema, `002_tenant_rls_security`, `004_secure_organisation_invitations` and `005_admin_directory_inactive_members` changes applied. See `db/schema/live-baseline.md` and `docs/INVITATIONS.md` for the verified development baseline; the production branch remains untouched.

- The API verifies Neon Auth JWTs against the branch JWKS.
- Organisation API database operations run in a transaction with a transaction-local verified identity context.
- PostgreSQL row-level security is enabled and forced on user, organisation, membership, department, task, calendar and audit tables.
- Security-definer helper functions resolve the current application user and active organisation membership.
- Cross-organisation department references are rejected by database constraints.
- The application role does not have `BYPASSRLS`.

The Neon production branch has not been changed. Local development and integration tests must use the development branch.

See:
- `ARCHITECTURE.md` for tenant boundaries, permissions and remaining work.
- `db/schema/live-baseline.md` for the actual deployed development schema.
- `db/migrations/002_tenant_rls_security.sql` for the RLS migration.
- `docs/TENANT_ISOLATION_AND_ROLLBACK.md` for the 2 January 2027 restricted-role cross-organisation visibility checks and controlled transaction rollback evidence.

Important: `db/migrations/001_organisation_foundation.sql` is a historical proposal, not the live schema baseline. Do not execute it against the existing database.

## Tests and build

- `npm test` runs the unit/API tests and the Neon organisation-isolation integration test.
- `npm run build` verifies the production frontend bundle.
- Latest verification on the action-ownership branch: 36 local tests passed, the production build passed, and GitHub Actions run 10 passed the isolated Neon integration and Chromium browser checks. One local database integration test is skipped when isolated CI credentials are unavailable; the CI run is the authoritative integration result.
- `docs/SCENARIO_TESTING.md` records live Groq results for the three sample-note scenarios and an extended operations scenario. It distinguishes API-level checks from browser acceptance testing.

The integration test uses `.env.test` with a local-only `DATABASE_ADMIN_URL` for cleanup. That credential is used only by the test file; the application server uses `.env.taskpilot` and the restricted application role. If `.env.test` is absent, the database integration test is skipped.

## Current boundaries — development release, not production-ready

- Organisation owners can create workspaces. API and database role boundaries are implemented for owners, executives, department managers and contributors, including department-scoped access and task ownership checks.
- Secure invitation creation, revocation and acceptance are implemented. Invitations expire after seven days, store only token hashes, require the exact verified invited email, and create membership atomically. Delivery is manual link sharing; automated email, WhatsApp, Slack and Teams delivery are not implemented.
- Company Administration supports role and department changes plus suspension/reactivation, with safeguards for privileged roles and the last active owner.
- Audit events are written for key changes, including membership administration; the executive audit-history screen is not yet built.
- External calendar sync, notifications, document/media attachments and operational integrations are future milestones.
- Rate limiting, account recovery UX, production deployment configuration, backup/restore validation and an independent security review remain outstanding.
- Current RLS and API integration tests validate the development branch. They are not a substitute for an independent penetration test or production readiness review.

## AI behaviour

AI output is treated as a suggestion, never as a confirmed fact. Source quotes must match the original notes. Owner candidates are retained only when the verified source sentence explicitly attributes responsibility to that person. A mere mention, meeting attendance or receipt of information is not enough. The reviewer must explicitly select an active organisation member to confirm assignment. Department assignments must be supported by an explicit department heading or inline label and match the organisation's department allowlist. Dates require an explicit year in verified source evidence. Users must review each proposed action before approving it.

## Product direction

TaskPilot is being built as an independently functional, multi-organisation work-coordination product. A future ServiceNow integration is planned through REST APIs, OAuth 2.0 and IntegrationHub; that integration has not yet been implemented. The current Preview deployment is available for demonstration, but its full authentication and onboarding journey still requires manual browser acceptance. The production Neon branch remains untouched; do not describe this Preview as production-ready.

See `docs/RELEASE_PLAN.md` for the time-boxed release priorities and free-tier guardrails, and `docs/DEPLOYMENT.md` for the Vercel deployment shape and required environment variables.
