# TaskPilot AI — enterprise architecture

## Product direction

TaskPilot is a multi-organisation work-coordination application. It combines note capture, human-reviewed AI actions, department ownership, an executive overview and an operational calendar. AI suggestions are never silently approved.

## Tenant model

- An organisation is the tenant boundary.
- A user identity may belong to multiple organisations.
- Membership connects a user to an organisation and carries a role and optional department.
- Departments, tasks, calendar events and audit records are scoped to an organisation.
- Composite foreign keys prevent department and linked-task references from crossing tenant boundaries.
- Authentication credentials remain with Neon Auth; TaskPilot stores the verified identity subject and profile only.

## Roles and current permissions

| Role | Intended product access | Current enforcement |
|---|---|---|
| owner | Full organisation configuration, membership and workspace access | Can create a workspace; can delete actions; can manage departments and organisation settings at database-policy level |
| executive | Organisation-wide visibility and management reporting | Can delete actions and manage organisation/department records |
| department_manager | Manage work and events for permitted department(s) | Membership role exists; department-specific restrictions remain to be implemented |
| contributor | View permitted shared work and manage assigned work | Active membership required; task updates are currently shared across active members |

Do not represent the role model as fully complete. Assignment to a specific member and department-scoped access controls are still required.

## Core records

- Organisation: company or business tenant.
- App user: Neon Auth subject and profile.
- Membership: user's relationship and role inside an organisation.
- Department: operational team belonging to one organisation.
- Task: accountable work item with optional owner, department and due date.
- Calendar event: scheduled commitment; may link to a task.
- Audit event: trace of important changes and actor.

## Authentication and API

1. Neon Auth handles email/password registration, verification and sessions.
2. The browser sends a bearer token to the API.
3. The API verifies the JWT signature using the branch JWKS and validates the configured issuer.
4. The API derives the identity subject from the verified token. It never trusts a browser-supplied user ID.
5. Organisation API database work runs through `withUserContext`: a database transaction sets the verified identity in the transaction-local `taskpilot.auth_subject` context, performs the operation, then commits or rolls back.
6. The browser never receives the PostgreSQL connection string or Groq API key.

## Database tenant isolation

- Neon project: `taskpilot-ai`.
- Development branch: the current integration target.
- Production branch: preserved and not modified.
- Application database role: `taskpilot_app`, with read/write grants and `BYPASSRLS = false`.
- The API does not connect as `taskpilot_owner`.
- RLS is enabled and forced on `app_users`, `organisations`, `organisation_memberships`, `departments`, `tasks`, `calendar_events` and `audit_events`.
- Security-definer helper functions resolve the current user and active organisation membership. They use a fixed search path and execution is granted to the application role, not PUBLIC.
- Audit rows are readable by active organisation members and inserted by the API; the application has no audit update/delete policy.
- All organisation reads and writes are also scoped in the API. RLS is the additional database-enforced boundary.

## Calendar integration contract

- Task due dates are displayed as derived calendar entries; do not create duplicate task-deadline rows.
- User-created meetings, reviews, milestones and reminders are persistent calendar event records.
- An event may reference a task only within the same organisation.
- A task date change must immediately change its derived calendar position.
- Completion state comes from the linked task, not a second independently editable status.
- Timed events store an explicit timezone; all-day events are date-oriented.
- External calendar sync and notifications are not implemented yet.

## Audit and workflow

- Organisation creation, task creation/update/deletion and calendar event creation/deletion are recorded.
- AI suggestions retain source evidence and require explicit user approval.
- Task and calendar data are persisted in Neon; local storage is only a browser cache and legacy-import source.
- Legacy local actions are imported once into the first company workspace, not copied into every empty organisation.

## Security requirements still outstanding

1. Build organisation invitation, membership management and role-change workflows.
2. Enforce department-manager and contributor assignment boundaries at the API and database policy layers.
3. Add rate limiting for authentication-sensitive and AI endpoints.
4. Add account recovery and production email configuration.
5. Review audit retention, privacy and export requirements.
6. Add security tests for every role and cross-tenant read, write, update and delete operation.
7. Perform an independent security review before production customer data is accepted.
8. Configure production secrets, allowed origins, deployment, backups, monitoring and incident recovery.

## Current implementation boundary

The development branch has Neon Auth, organisation APIs, a restricted application role and RLS policies applied. The production branch is untouched. This is a working development foundation, not a production launch.

The original `db/migrations/001_organisation_foundation.sql` file is a historical proposal and does not match the live schema. The deployed development schema is documented in `db/schema/live-baseline.md`; the RLS migration is recorded in `db/migrations/002_tenant_rls_security.sql`.
