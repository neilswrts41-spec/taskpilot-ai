# Tenant isolation and rollback verification

**Verification date:** 2 January 2027  
**Environment:** Neon development branch `br-still-band-b6bhx1ay`, database `taskpilot`  
**Application database role:** `taskpilot_app` (not the database owner)

## Purpose and scope

This record captures two controlled database-level checks against the existing development data:

1. Verify that each of two organisation identities can see its own organisation records but cannot read the other organisation's records through PostgreSQL row-level security (RLS).
2. Verify that a deliberately failed transaction leaves no test record behind and does not change the existing data counts.

These checks are not a penetration test, full application/API acceptance test, backup/restore exercise, or production security certification.

## Test 1 — Cross-organisation RLS isolation

The test used the restricted `taskpilot_app` role. For each read-only test transaction, the transaction-local `taskpilot.auth_subject` setting was set to the corresponding existing authenticated subject. The RLS helper `taskpilot_current_user_id()` resolves that subject to the application user; `taskpilot_has_org_access()` checks for an active membership.

### Expected visibility

| Test identity | Own organisation | Own tasks | Other organisation | Other organisation's departments/tasks/events |
|---|---:|---:|---:|---:|
| Neil Swarts — NovaTech Solutions | 1 | 11 | 0 | 0 |
| Given Tester 2 — The Testing Company | 1 | 12 | 0 | 0 |

### Results

- NovaTech identity returned only NovaTech Solutions and its 11 tasks.
- The Testing Company identity returned only The Testing Company and its 12 tasks.
- Direct queries targeting the other organisation's ID returned zero visible organisation, department, task and calendar-event rows for each identity.
- No data was inserted, updated or deleted during these isolation queries.

**Result: PASS for database-level SELECT isolation on the tested organisation, department, task and calendar-event tables.**

## Test 2 — Transaction rollback

A temporary task with the marker title `ROLLBACK-PROOF-20270102` was inserted inside a PL/pgSQL exception subtransaction. The test deliberately raised an exception, causing the subtransaction to roll back. A follow-up query checked for the marker and compared the organisation counts.

- Temporary marker present after rollback: `false`.
- NovaTech Solutions task count: unchanged at 11.
- The Testing Company task count: unchanged at 12.
- NovaTech Solutions calendar-event count: unchanged at 0.
- The Testing Company calendar-event count: unchanged at 6.

**Result: PASS for the controlled transaction rollback.** No test record remained.

## Supporting controls observed

- RLS and FORCE ROW LEVEL SECURITY were enabled on the inspected core tables: organisations, organisation_memberships, departments, tasks and calendar_events.
- The policies use the organisation-access helper for organisation-scoped reads and relevant writes.
- The `taskpilot_app` role was used for the isolation checks; a preliminary role query confirmed the two test accounts resolve through separate authentication subjects.

## Limitations and remaining checks

- The browser connector was unavailable in this verification session, so authenticated HTTP/API requests were not executed as each account. This document therefore does **not** claim that every API route has passed cross-account testing.
- The test exercises SELECT visibility. It does not independently exercise every INSERT, UPDATE or DELETE policy path.
- The rollback proof demonstrates PostgreSQL transaction rollback only. It does not prove backup integrity, point-in-time recovery, or disaster recovery.
- These checks were performed on the development branch. The Neon production branch remains untouched.
- No independent penetration test or production security review has been performed.

## Release interpretation

The database-level tenant isolation and controlled rollback checks passed on 2 January 2027. Keep the application classified as a development Preview/demo until the remaining authenticated browser/API acceptance, production configuration, backup/restore validation and independent security review are completed.


## Additional live acceptance checks — 2 January 2027

The existing two-account demo workspaces were checked through the deployed Preview UI:

- NovaTech Solutions account: 6 departments, 11 tasks, 0 calendar events displayed.
- The Testing Company account: 6 departments, 12 tasks, 6 calendar events displayed.
- The user confirmed the expected records were visible after switching between the two existing accounts. No new account or mailbox was required, and no records were changed during these checks.

Read-only deployed API boundary probes were also run against both known organisation IDs:

- `GET /api/organisations/{organisationId}/tasks` with no Authorization header returned HTTP 401 for each organisation.
- The same requests with a forged Bearer token returned HTTP 401 for each organisation.
- `/api/health` returned HTTP 200.

These probes confirm that unauthenticated and forged-session callers cannot read either workspace through this API route. They do **not** prove that an authenticated user cannot substitute the other organisation ID; that requires a valid session for each identity in an authenticated API test.

The local `tests/organisationApi.test.js` integration test was invoked on 2 January 2027 but skipped because the local `.env.test` contains `DATABASE_ADMIN_URL` and does not provide `DATABASE_URL` for the restricted application-role pool. No credentials were printed or changed. The full integration suite had previously passed in GitHub Actions against its isolated Neon test database (run #11, documented in project validation history). The direct restricted-role database RLS SELECT checks recorded above remain the evidence for cross-tenant database read isolation.

### Security-test conclusion and remaining boundary

Current evidence supports: live UI data separation for both existing accounts; database-level RLS SELECT isolation for the tested tenant tables; rollback of a deliberately failed transaction; and rejection of missing or forged API authentication. A fresh authenticated cross-tenant API ID-substitution test was not performed in this session. No production database, real workspace records, or application source code were modified by these checks.
