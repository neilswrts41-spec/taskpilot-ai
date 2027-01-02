# TaskPilot AI

**THINK CLEAR. MOVE FORWARD.**

TaskPilot AI is a multi-organisation work-coordination platform that turns unstructured meeting notes into human-reviewed actions, then connects approved work to departments, accountable owners, deadlines and a shared operational calendar.

It is designed around a simple principle: AI can help organise work, but people remain responsible for approving decisions and assigning accountability.

## Preview demo

**[Open the TaskPilot AI Preview](https://taskpilot-ai-git-feature-acti-2df291-neilswrts41-8123s-projects.vercel.app)**

The hosted Preview is configured for demonstration and evaluation on the Neon development environment. It includes two populated company workspaces so that organisation switching, department work and tenant data separation can be explored without creating another account.

Use demonstration information only. This Preview is not a production service and must not be used for confidential or customer data.

## Product capabilities

- Email/password authentication through Neon Auth, including email verification for new accounts.
- Multiple company workspaces per user, with organisation switching.
- Company setup with six starting departments.
- AI-assisted note analysis through a server-side Groq integration.
- Human review of proposed actions before they enter the operational action register.
- Evidence-aware extraction: source quotations, responsibility candidates and dates are handled conservatively rather than silently treated as confirmed facts.
- Task management with owners, departments, due dates, priorities and status.
- Department-linked meetings, milestones, reviews and reminders.
- Shared operational calendar, including task deadlines as derived calendar entries rather than duplicated records.
- Company Administration for membership invitations, role and department changes, and access suspension/reactivation.
- Audit records for key organisation, task, calendar and membership changes.

## Demo workspaces

The Preview contains two separate sample organisations:

| Workspace | Departments | Tasks | Calendar events |
|---|---:|---:|---:|
| NovaTech Solutions | 6 | 11 | 0 |
| The Testing Company | 6 | 12 | 6 |

These records were checked in the deployed application by switching between the two existing accounts. The workspace data remains scoped to its organisation.

## Interface snapshots

The following captures show earlier interface iterations from 20–21 December 2026. They are retained as design history; current feature behaviour is represented by the hosted Preview and the scenario verification notes.

### Executive overview

![TaskPilot AI executive overview](docs/screenshots/executive-overview.png)

### Reports and insights

![TaskPilot AI reports and insights](docs/screenshots/reports-and-insights.png)

See [docs/SCENARIO_TESTING.md](docs/SCENARIO_TESTING.md) for the recorded AI note-analysis scenarios.

## Architecture

- **Frontend:** React 18 + Vite.
- **API:** Node.js + Express.
- **Identity:** Neon Auth (Better Auth integration), with JWT verification.
- **Database:** Neon PostgreSQL.
- **AI:** Groq API, called server-side only.
- **Tenant model:** organisation memberships and organisation-scoped records.
- **Database access:** restricted `taskpilot_app` role; the application does not connect as the database owner.

The organisation is the tenant boundary. API authorization and PostgreSQL row-level security work together to constrain access. The browser does not receive database connection strings or the Groq API key.

See [ARCHITECTURE.md](ARCHITECTURE.md) for the system design and role model.

## Tenant isolation and verification

The 2 January 2027 verification covered:

- Live UI checks of both existing workspaces and their expected sample records.
- Restricted-role PostgreSQL checks showing that each test identity could see its own organisation's records but not the other organisation's records in the inspected tenant tables.
- Rejection of unauthenticated and forged-token requests to the organisation tasks API.
- An authenticated API authorization integration test covering organisation-ID substitution, cross-organisation department references, role restrictions and department-scoped access.
- A controlled failed transaction proving that the temporary test record was rolled back and did not change the demo data.

The authenticated API integration test uses the application's synthetic test-auth harness; it is not a live-Neon-Auth-JWT browser-to-API test using the two demo accounts. The checks provide meaningful development-environment evidence, not a penetration-test or production-security certification.

Full test scope, outcomes and boundaries are documented in [docs/TENANT_ISOLATION_AND_ROLLBACK.md](docs/TENANT_ISOLATION_AND_ROLLBACK.md).

## Tests and build

- `npm test` runs the unit and API test suites.
- `npm run test:e2e` runs the Playwright browser checks.
- `npm run build` verifies the production frontend bundle.
- The local Playwright suite completed with **2 passed, 0 failed** after the local Vite server was started and verified.
- The targeted organisation API integration test completed with **1 passed, 0 failed, 0 skipped** against the development database, using the restricted application role for application requests and a separate admin connection for isolated fixture setup/cleanup.
- The recorded GitHub Actions validation run #13 completed successfully. See [GitHub Actions](https://github.com/neilswrts41-spec/taskpilot-ai/actions).

Test credentials belong in local environment files only. The application server uses the restricted `DATABASE_URL`; the admin connection is reserved for test fixture setup and cleanup. Never commit credentials or copy the database owner connection into the application environment.

## Local development

Requires Node.js 20+ and npm.

1. Install dependencies with `npm install`.
2. Configure the required local environment variables for the Groq server integration, Neon Auth and the development database.
3. Ensure `DATABASE_URL` uses the restricted `taskpilot_app` role.
4. Run `npm run dev`.
5. Open `http://localhost:5173`.

See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) for the deployment configuration and environment-variable responsibilities.

## Product and release boundaries

TaskPilot is a working development Preview with implemented multi-organisation workflows, AI-assisted action capture, department workspaces, membership administration and an operational calendar.

The following are deliberate next-stage product and operational work, not claims of existing functionality:

- Invitation acceptance is supported through secure, single-use links; link delivery is currently manual. Automated email, WhatsApp, Slack and Teams delivery are not implemented.
- External calendar synchronisation and third-party operational integrations are not implemented.
- Audit events are recorded; a dedicated executive audit-history screen is not yet part of the interface.
- Production deployment configuration, account-recovery experience, rate limiting, backup/restore validation and independent security review are part of production hardening.
- Fresh-user registration, email OTP verification and first-workspace onboarding should receive a complete browser acceptance pass before a public production launch.
- The Neon production branch has not been modified. The hosted Preview uses the development environment.

A future ServiceNow integration is planned through REST APIs, OAuth 2.0 and IntegrationHub. It is a roadmap direction, not an implemented integration.

## Project direction

TaskPilot demonstrates a practical approach to turning operational information into accountable work: capture context, extract proposed actions, review the evidence, assign responsibility and track delivery across company departments.

The goal is not to replace human judgement with AI. It is to give teams a clearer, more reliable way to move from discussion to execution.
