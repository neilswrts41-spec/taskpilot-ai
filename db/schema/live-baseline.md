# TaskPilot AI live database baseline

This document describes the schema currently deployed to the Neon `taskpilot-ai` project's **development** branch. It is not a migration to replay.

## Tenant tables

- `app_users`: `id`, `auth_subject`, `email`, `display_name`, `created_at`, `updated_at`.
- `organisations`: `id`, `name`, `slug`, `timezone`, `created_at`, `updated_at`.
- `departments`: `id`, `organisation_id`, `name`, `code`, `is_active`, `description`, `created_at`.
- `organisation_memberships`: `id`, `organisation_id`, `user_id`, `department_id`, `role`, `status`, `created_at`, `updated_at`.
- `tasks`: `id`, `organisation_id`, `title`, `description`, `owner_user_id`, `owner_label`, `department_id`, `status`, `due_date`, `priority`, `confidence`, `confidence_label`, `source_quote`, `source_label`, `created_by`, `created_at`, `updated_at`, `completed_at`.
- `calendar_events`: `id`, `organisation_id`, `title`, `description`, `event_type`, `starts_at`, `ends_at`, `timezone`, `all_day`, `location`, `department_id`, `linked_task_id`, `created_by`, `created_at`, `updated_at`.
- `audit_events`: `id`, `organisation_id`, `actor_user_id`, `entity_type`, `entity_id`, `action`, `details`, `created_at`.
- `schema_migrations`: applied migration versions and timestamps.

## Integrity

- Department, membership, task and event foreign keys include `organisation_id` where cross-tenant references must be prevented.
- Membership roles: `owner`, `executive`, `department_manager`, `contributor`.
- Membership statuses: `invited`, `active`, `suspended`.
- Task statuses: `open`, `in_progress`, `blocked`, `done`, `cancelled`.
- Event types: `meeting`, `milestone`, `review`, `reminder`, `other`.

## Access model

- The API verifies Neon Auth JWTs against the branch JWKS.
- The API uses the non-owner `taskpilot_app` database role. It does not have `BYPASSRLS`.
- Every authenticated organisation API database operation runs inside a transaction and sets the transaction-local `taskpilot.auth_subject` context.
- PostgreSQL RLS is enabled and forced on `app_users`, `organisations`, `organisation_memberships`, `departments`, `tasks`, `calendar_events`, and `audit_events`.
- Security-definer helper functions resolve the verified user and active organisation membership. Execution is granted to the application role, not PUBLIC.
- Audit events are readable to active organisation members and insertable by the API; there are no application update/delete policies.

## Branch boundary

The RLS migration is applied to the development branch only. The production branch has not been changed. Do not point the local development app at the production branch.

## Migration history warning

`db/migrations/001_organisation_foundation.sql` is a historical provider-neutral proposal and does not match the live baseline. It is deliberately marked as non-executable. `db/migrations/002_tenant_rls_security.sql` records the RLS security migration applied to the development branch.
