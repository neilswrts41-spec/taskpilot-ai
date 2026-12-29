# TaskPilot AI - GitHub Actions CI

## What this workflow checks

The workflow in `.github/workflows/ci.yml` runs for pushes to `main` and pull requests targeting `main`.

It performs these checks in order:

1. Installs the locked dependencies with `npm ci`.
2. Installs Playwright Chromium and its Linux dependencies.
3. Confirms that all required, isolated Neon test settings are present.
4. Builds the production application so build-dependent server tests can run.
5. Runs the complete Node.js test suite, including the organisation/tenant-isolation integration test.
6. Runs the Playwright browser checks.

The workflow does not deploy to Vercel.

## Neon CI environment

A dedicated, persistent, non-production Neon branch named `ci-test` has been created from TaskPilot's `development` branch.

The actual database name is `taskpilot` (not `neondb`).

The branch already contains these login roles:

- `taskpilot_app`: restricted application role. It does not bypass row-level security.
- `taskpilot_owner`: branch database owner. It has elevated privileges and bypasses row-level security; the integration test uses it only for fixture setup and cleanup.

Do not create another database role just to satisfy CI. Do not use Production credentials for either secret.

## Required GitHub Actions configuration

In the GitHub repository, open Settings > Secrets and variables > Actions. Add the two database connection strings under Secrets and the public Auth base URL under Variables.

| Setting | Exact source |
|---|---|
| `TASKPILOT_TEST_DATABASE_URL` | Connection string for database `taskpilot`, role `taskpilot_app`, branch `ci-test` |
| `TASKPILOT_TEST_DATABASE_ADMIN_URL` | Connection string for database `taskpilot`, role `taskpilot_owner`, branch `ci-test` |
| `TASKPILOT_TEST_NEON_AUTH_URL` (Actions variable) | Neon Auth base URL for branch `ci-test`; public client endpoint, not a credential |

The workflow pins the matching public JWKS verification endpoint for `ci-test` directly in `.github/workflows/ci.yml`; it does not need a separate GitHub variable. This endpoint is public and is used by the backend to verify Auth tokens.

Use Neon Console's **Connect** panel or the connected Neon project to obtain the branch-specific connection strings. Select the named role and database shown above. The Auth URL is the `base_url` shown in the Neon Auth configuration for `ci-test`.

The integration test deliberately requires both database URLs. It uses `taskpilot_app` to exercise tenant isolation and RLS, and `taskpilot_owner` to create and clean up test fixtures. Both URLs must point to the same `ci-test` branch.

## Integration-test failure diagnostics

The integration test has bounded waits so a stalled operation fails with a useful error instead of leaving the workflow waiting indefinitely:

- Application database connections have a 15-second connection timeout. In CI only, they also have a 15-second PostgreSQL statement timeout and an 18-second client query timeout; normal non-CI runtime behavior is unchanged.
- Fixture/admin database connections have a 15-second connection timeout, a 20-second statement timeout and a 25-second client query timeout.
- Each HTTP request made by the integration test has a 20-second socket-inactivity timeout and a separate 20-second wall-clock deadline; failures report the method and route.
- The complete organisation integration test has an eight-minute test timeout, and GitHub Actions enforces a separate 10-minute timeout on the entire Node.js test-suite step.
- Before cleanup, the integration test waits for the final task-deletion audit event to become visible to the admin connection. This avoids racing fixture cleanup against the API transaction commit.
- Test diagnostics record API request start/completion, manager/employee fixture-membership setup, the final audit-commit wait, each cleanup operation and test-server shutdown. On failure, these identify the last completed operation.
- Test-server shutdown has a 10-second deadline and force-closes remaining test connections if necessary.

These limits are for automated verification and do not change the database role permissions or tenant access policies.

## Safety requirements

- Never use Production or Development credentials in GitHub Actions.
- Keep both database connection strings in GitHub Actions secrets; never commit them or print them in logs. Store the public Neon Auth base URL as an Actions variable.
- The privileged owner connection is restricted operationally to the dedicated isolated CI branch. Do not reuse it in the application runtime.
- Do not use local `.env`, `.env.taskpilot` or `.env.test` files in GitHub Actions.
- The workflow fails early if any required test configuration is missing; it must not silently skip the database integration test.

## First-run verification

After the workflow is committed and pushed and the two database secrets and Auth endpoint variable are configured:

1. Open the repository's **Actions** tab.
2. Open the **TaskPilot CI** run for the pushed commit.
3. Confirm the Node.js test suite, Playwright browser checks and production build all pass.
4. Confirm the organisation/tenant-isolation integration test reports as passed, not skipped.

Do not mark CI as green until an actual GitHub Actions run confirms it.

## Scope

This is continuous integration (CI), not continuous deployment (CD). It validates changes on GitHub but does not deploy or promote a Vercel release. Vercel Preview deployment and live acceptance checks remain a separate, controlled phase.

## Local integration-test setup

The organisation integration test loads `.env.test` before importing the API/database modules. It deliberately does not fall back to the developer database in `.env.taskpilot` when `DATABASE_URL` is missing.

For a local integration-test run, configure both `DATABASE_URL` and `DATABASE_ADMIN_URL` in `.env.test` using the `ci-test` branch connection strings and the roles listed above. Without both values, the integration test is skipped locally. GitHub Actions supplies both values through two repository secrets and the Auth base URL through one repository variable; its preflight check prevents the CI run from silently skipping the integration test.
