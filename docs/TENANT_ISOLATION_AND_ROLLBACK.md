# Tenant isolation and rollback verification

**Verification date:** 2 January 2027  
**Environment:** Neon development branch `br-still-band-b6bhx1ay`, database `taskpilot`  
**Application database role:** `taskpilot_app` (restricted; not the database owner)

## Executive summary

The development Preview's two sample workspaces were checked through the deployed UI. Database-level row-level security (RLS), API authentication boundaries, application authorization rules and transaction rollback were also exercised.

The checks support the conclusion that the tested organisation data is separated and that the tested API authorization paths reject cross-organisation access. They are development verification evidence, not a penetration test, backup/restore exercise or production security certification.

## Demo workspace acceptance

The two existing accounts were used; no additional account or mailbox was required.

| Workspace | Departments | Tasks | Calendar events |
|---|---:|---:|---:|
| NovaTech Solutions | 6 | 11 | 0 |
| The Testing Company | 6 | 12 | 6 |

The user checked both workspaces in the deployed Preview after switching accounts and confirmed that the expected departments, tasks and calendar records were displayed.

Post-test database counts remained unchanged.

## Database-level RLS isolation

The isolation checks used the restricted `taskpilot_app` role. For each read-only transaction, the transaction-local `taskpilot.auth_subject` context was set to the relevant existing authentication subject. The RLS helper functions resolved the application user and checked active organisation membership.

| Test identity | Own organisation visible | Own tasks visible | Other organisation and scoped records visible |
|---|---:|---:|---:|
| NovaTech Solutions identity | 1 | 11 | 0 |
| The Testing Company identity | 1 | 12 | 0 |

Each identity could see its own organisation and tasks. Queries targeting the other organisation's organisation, department, task and calendar-event records returned zero visible rows.

RLS and FORCE ROW LEVEL SECURITY were enabled on the inspected core tables: organisations, organisation_memberships, departments, tasks and calendar_events. The application role was confirmed not to have `BYPASSRLS`.

**Result: PASS for database-level SELECT isolation on the inspected tables.**

This check focused on read visibility. Write and role-specific API paths are covered separately below.

## API authentication boundary probes

Read-only HTTP requests were sent to the deployed Preview's organisation task endpoint for both known organisation IDs.

| Request | Result |
|---|---:|
| No Authorization header | HTTP 401 |
| Forged Bearer token | HTTP 401 |
| `/api/health` | HTTP 200 |

**Result: PASS for rejection of unauthenticated and forged-token requests on the tested route.**

These probes do not by themselves prove cross-tenant isolation for a valid authenticated session. That question was addressed by the application authorization integration test.

## Authenticated application/API authorization integration test

The integration test `organisation API isolates company data and links departments, tasks and calendar events` completed on 2 January 2027:

**Result: 1 passed, 0 failed, 0 skipped.**

The test used the application's explicit synthetic test-auth hook to provide authenticated test identities. Application database requests used the restricted `taskpilot_app` connection. A separate admin connection was used only for isolated fixture setup and cleanup.

Assertions covered:

- An authenticated outsider substituting the owner's organisation ID in a task request received HTTP 404 with the workspace access-denied response.
- The outsider could not create a task referencing a department from the other organisation (HTTP 400).
- After a test contributor membership was deliberately granted, access remained limited to the permitted organisation.
- Contributor attempts to access role-restricted settings, department writes and executive overview returned HTTP 403.
- Attempts to update another user's task or event returned HTTP 404.
- Department-manager attempts to create or assign work across department boundaries returned HTTP 403.

The test-generated owner and outsider organisation fixtures were cleaned up. A follow-up query confirmed that both fixture organisation IDs no longer existed.

**Interpretation:** the tested API authorization logic rejects the exercised organisation-ID substitution, role escalation and department-boundary attempts under the synthetic test-auth harness. This is not the same as a browser-to-API test using live Neon Auth JWTs from the two demo accounts.

## Controlled transaction rollback

A temporary task marker, `ROLLBACK-PROOF-20270102`, was inserted inside a PL/pgSQL exception subtransaction. The test deliberately raised an exception, causing that subtransaction to roll back.

- Temporary marker present after rollback: `false`.
- NovaTech Solutions task count: unchanged at 11.
- The Testing Company task count: unchanged at 12.
- NovaTech Solutions calendar-event count: unchanged at 0.
- The Testing Company calendar-event count: unchanged at 6.

**Result: PASS for controlled PostgreSQL transaction rollback.** No temporary test record remained and the sample workspace counts were unchanged.

This demonstrates transaction rollback. It does not demonstrate backup integrity, point-in-time recovery or disaster recovery.

## Test data hygiene note

A read-only name-pattern query identified 43 older organisations matching integration-test naming prefixes. These records predated the 2 January test run; the current test used different generated fixture IDs and cleaned up its own fixtures.

The 43 older records were not modified or deleted. They should be reviewed individually before any cleanup; deleting records solely on the basis of a name pattern would be unsafe.

## Overall result and scope

The following checks passed in the development environment:

- Both populated workspaces displayed their expected data in the deployed UI.
- Restricted-role database queries showed tenant-scoped read isolation for the inspected tables.
- Missing and forged API authentication were rejected on the tested route.
- The authenticated application/API integration test rejected the exercised tenant-ID substitution and role/department boundary violations.
- A deliberately failed transaction left no marker record and did not change the demo workspace counts.

The following work remains part of a production-hardening and broader acceptance programme:

- A live-JWT end-to-end cross-account API test using the two actual Neon Auth sessions.
- Complete fresh-user registration, email OTP and first-workspace browser acceptance.
- Broader security regression coverage across every API operation and every relevant read/write/delete policy path.
- Independent security review or penetration testing.
- Production configuration and a tested backup/restore and recovery procedure.

All checks described here were performed against the development environment. The Neon production branch remains untouched. No production data was changed.

## Release interpretation

TaskPilot has a functioning multi-organisation development Preview with positive evidence for the tenant isolation and authorization paths tested above. It is suitable for a controlled demonstration and technical evaluation within the stated scope. It should not be represented as a production-certified service until the production-hardening work is completed.
