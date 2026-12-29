# TaskPilot AI — enterprise architecture

## Product direction

TaskPilot is a multi-organisation work-coordination application. It combines note capture, human-reviewed AI actions, department ownership, an executive overview and an operational calendar. AI suggestions are never silently approved.

## System architecture diagram

The visual system map below is a standalone SVG diagram designed for clear viewing in VS Code Markdown Preview and in the repository. The Mermaid source is retained underneath for future editing.

![TaskPilot AI enterprise system architecture](docs/taskpilot-architecture.svg)

### Editable diagram source

```mermaid
flowchart TB
    subgraph PEOPLE["People and workspaces"]
        OWNER["Owner / Executive"]
        MANAGER["Department Manager"]
        MEMBER["Contributor"]
        EXEC["Executive Command Centre"]
        DEPT["Department Workspaces<br/>Operations · Finance · HR · IT · Sales · Administration"]
        CAL["Shared Operational Calendar<br/>Meetings · Reviews · Milestones · Reminders"]
        NOTES["Note Capture and AI Suggestions"]
        APPROVAL["Human Review and Approval"]
    end

    subgraph APP["TaskPilot application"]
        WEB["React Web Application"]
        API["Backend API"]
        AUTHZ["JWT Verification<br/>Identity and organisation scope"]
        SERVICES["Organisation-aware services"]
        CTX["withUserContext<br/>Transaction-local auth subject"]
    end

    subgraph EXTERNAL["External services"]
        NEONAUTH["Neon Auth<br/>Registration · Verification · Sessions"]
        GROQ["Groq AI<br/>Suggestion generation"]
    end

    subgraph DATA["Neon PostgreSQL — tenant-isolated data"]
        RLS["Row-Level Security<br/>Forced RLS · least-privilege app role"]
        ORG[("Organisations")]
        USERS[("App Users")]
        MEMBERSHIPS[("Organisation Memberships")]
        DEPARTMENTS[("Departments")]
        TASKS[("Tasks")]
        EVENTS[("Calendar Events")]
        AUDIT[("Audit Events")]
    end

    OWNER --> EXEC
    MANAGER --> DEPT
    MEMBER --> DEPT
    EXEC --> WEB
    DEPT --> WEB
    CAL --> WEB
    NOTES --> WEB
    WEB <--> NEONAUTH
    WEB --> API
    API --> AUTHZ --> SERVICES --> CTX --> RLS
    RLS --- ORG
    RLS --- USERS
    RLS --- MEMBERSHIPS
    RLS --- DEPARTMENTS
    RLS --- TASKS
    RLS --- EVENTS
    RLS --- AUDIT

    SERVICES --> GROQ
    GROQ --> NOTES
    NOTES --> APPROVAL
    APPROVAL -->|Approved actions only| SERVICES

    TASKS -. "Due dates appear as derived calendar entries" .-> CAL
    EVENTS -. "May link to a same-organisation task" .-> TASKS
    SERVICES -->|Record important changes| AUDIT

    classDef people fill:#e8f0ff,stroke:#4777c8,color:#172b4d
    classDef app fill:#e8f5f2,stroke:#368b78,color:#153b34
    classDef data fill:#fff2df,stroke:#c68a35,color:#4a3214
    classDef external fill:#f1eaff,stroke:#8664bd,color:#34204f
    class OWNER,MANAGER,MEMBER,EXEC,DEPT,CAL,NOTES,APPROVAL people
    class WEB,API,AUTHZ,SERVICES,CTX app
    class RLS,ORG,USERS,MEMBERSHIPS,DEPARTMENTS,TASKS,EVENTS,AUDIT data
    class NEONAUTH,GROQ external
```

### Architecture boundaries

- The organisation is the tenant boundary. A user's membership determines their role and optional department within each organisation.
- The Executive Command Centre presents organisation-wide reporting from shared organisation records; department workspaces constrain operational work by role and department.
- The shared calendar combines persistent calendar events with task due dates derived from task records. Task deadlines are not duplicated as separate event records.
- AI may propose actions from notes, but a person must explicitly approve a suggestion before it becomes an operational action.
- Neon Auth owns credentials and sessions. The API verifies bearer tokens and derives identity from the verified JWT; browser-supplied user IDs are not trusted.
- Organisation database operations run inside a transaction that sets the verified identity in transaction-local context. Forced RLS provides an additional database-enforced tenant boundary.
- Important changes are written to audit records. The browser never receives database connection strings or the Groq API key.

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
| owner | Full organisation configuration, membership and workspace access | Can create a workspace, manage company settings and departments, view organisation reporting, assign active members, and delete actions |
| executive | Organisation-wide visibility and management reporting | Shares the organisation-management permissions enforced for owners |
| department_manager | Manage work and events for the assigned department | API enforces assigned-department visibility, task/event scope and assignment to members of that department |
| contributor | Manage assigned work within permitted scope | API limits task creation and updates to the contributor's own work; contributors cannot delete company actions or manage organisation settings |

The core membership workflows are implemented in Company Administration: secure invitations, verified-email acceptance, role/department changes and suspension/reactivation. Automated invitation delivery and an executive audit-history screen remain outstanding. Continue to treat the role model as requiring full browser acceptance and security regression testing before production use.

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

- Organisation creation, task creation/update/deletion, calendar event creation/deletion and membership administration changes are recorded.
- AI suggestions retain source evidence and require explicit user approval.
- Task and calendar data are persisted in Neon; local storage is only a browser cache and legacy-import source.
- Legacy local actions are imported once into the first company workspace, not copied into every empty organisation.

## Security requirements still outstanding

1. Complete browser acceptance for invitation creation, link sharing, verified-email acceptance, revocation, role/department changes and suspension/reactivation.
2. Expand role-based security tests to cover all API operations and cross-tenant read, write, update and delete attempts.
3. Add rate limiting for authentication-sensitive and AI endpoints.
4. Add account recovery and production email configuration; automated invitation delivery is not yet implemented.
5. Build an executive audit-history screen and review audit retention, privacy and export requirements.
6. Perform an independent security review before production customer data is accepted.
7. Configure production secrets, allowed origins, deployment, backups, monitoring and incident recovery.

## Current implementation boundary

The development branch has Neon Auth, organisation APIs, a restricted application role and RLS policies applied. The production branch is untouched. This is a working development foundation, not a production launch.

The original `db/migrations/001_organisation_foundation.sql` file is a historical proposal and does not match the live schema. The deployed development schema is documented in `db/schema/live-baseline.md`; the RLS migration is recorded in `db/migrations/002_tenant_rls_security.sql`.
