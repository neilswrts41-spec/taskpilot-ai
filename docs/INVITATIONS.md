# Organisation invitations

## Current implementation

The local application code now includes:
- Owner/executive invitation creation, with executive invitations restricted to owners.
- Contributor, department-manager and executive invitation roles.
- A required active department for department managers.
- Seven-day expiry and revocation of pending invitations.
- 256-bit URL-safe invitation tokens; only SHA-256 token hashes are stored.
- A fragment-based invitation link so the token is not sent in normal HTTP requests or referrer headers.
- Acceptance only after the invitee authenticates with the exact invited email and Neon Auth confirms `emailVerified = true`.
- Atomic creation of the app user, active membership and audit record.
- Single-use acceptance enforced by locking and consuming the pending invitation record.
- No automatic email sending. An administrator copies and securely shares the one-time link.

## Database migration

The local migration is `db/migrations/004_secure_organisation_invitations.sql`.

It creates `public.organisation_invitations`, enables forced RLS, grants the application role only the required table operations, and adds two narrowly scoped SECURITY DEFINER functions. The verification helper is not executable by the application role; it is called only by the acceptance function. The acceptance function binds the supplied identity to the transaction-local authenticated subject.

**Migration 004 was applied successfully to the Neon `development` branch on 23 December 2026.** The production branch was not modified. Post-apply checks confirmed the invitation table, three forced-RLS policies, and both restricted SECURITY DEFINER functions. An isolated transactional acceptance test verified verified-email matching, active membership creation, invitation consumption, audit logging and single-use rejection; all test data was rolled back. Do not apply this migration again to development or apply it to production without a separate production-readiness review.

## Operational limits

- Email delivery is not configured. The copy-link workflow is for development and controlled testing only.
- The token is returned once at invitation creation. If it is lost, revoke the invitation and issue a new one.
- The invitation expires after seven days.
- A person must use the same verified email address that received the invitation.
- Existing suspended or active memberships are not silently reactivated by invitation acceptance.
- Integration tests that exercise the SQL function require migration 004 on an isolated development/test database.
