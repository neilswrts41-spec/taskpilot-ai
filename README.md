# TaskPilot AI

**THINK CLEAR. MOVE FORWARD.**

TaskPilot AI turns unstructured notes into reviewable actions, then connects those actions to departments, company workspaces and a shared operational calendar.

## Current capabilities

- Register and sign in using Neon Auth email/password authentication.
- Verify new accounts using a six-digit email OTP.
- Create a company workspace with an owner membership and six starting departments.
- Belong to multiple organisation workspaces and switch between them.
- Analyse notes through the server-side Groq integration.
- Review AI suggestions before approving them into the action register.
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

The development branch has the organisation schema and the `002_tenant_rls_security` migration applied.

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

Important: `db/migrations/001_organisation_foundation.sql` is a historical proposal, not the live schema baseline. Do not execute it against the existing database.

## Tests and build

- `npm test` runs the unit/API tests and the Neon organisation-isolation integration test.
- `npm run build` verifies the production frontend bundle.

The integration test uses `.env.test` with a local-only `DATABASE_ADMIN_URL` for cleanup. That credential is used only by the test file; the application server uses `.env.taskpilot` and the restricted application role. If `.env.test` is absent, the database integration test is skipped.

## Current boundaries — not yet production-ready

- The organisation owner can create a workspace, but a complete invitation and membership-management experience is still to be built.
- The initial role model exists. Fine-grained department-manager and contributor permissions still need to be completed; current task updates are available to active members, while action deletion is restricted to owners and executives.
- Audit events are written but the executive audit-history screen is not yet built.
- External calendar sync, notifications, document/media attachments and operational integrations are future milestones.
- Rate limiting, account recovery UX, production deployment configuration and a full security review remain outstanding.
- The current RLS and API integration tests validate the development branch. They are not a substitute for an independent penetration test or production readiness review.

## AI behaviour

AI output is treated as a suggestion, never as a confirmed fact. Source quotes must match the original notes. Owners and deadlines are not inferred when evidence is missing. Users must review each proposed action before approving it.

## Product direction

TaskPilot is being built as a practical multi-organisation executive work-coordination product, not a static demo. The next milestones are membership invitations and role permissions, audit visibility, stronger workflow controls, and a deployable customer onboarding path.
