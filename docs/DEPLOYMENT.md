# TaskPilot AI — Vercel deployment

## Deployment shape

TaskPilot AI keeps its existing stack:

- React + Vite frontend.
- Express API, exported from the root Vercel entry point.
- Neon Auth for sign-in and JWT identity.
- Neon PostgreSQL for tenant-scoped application data.
- Groq for server-side note analysis.

The Vite build is written to dist/ and copied into public/ by scripts/prepare-vercel.mjs. Vercel serves public assets through its CDN. The root Express entry point handles API requests and returns the built index.html for client-side routes such as /dashboard.

This avoids adding a paid hosting provider or a second backend.

## Required Vercel project settings

- Root directory: repository root.
- Build command: npm run build.
- Output directory: leave unset; the Express deployment serves generated public assets.
- Install command: npm install (default).
- Node.js runtime: use the Vercel-supported Node.js runtime.
- First deployment: configure environment variables before deploying. Vercel documents that the first deployment of a new project goes to production even when the CLI command does not include --prod.

## Environment variables

Configure these in both Preview and Production environments. Use the correct Neon development/staging branch for Preview and the intended release branch for Production.

| Variable | Scope | Purpose |
|---|---|---|
| VITE_NEON_AUTH_URL | Public build-time variable | Neon Auth client URL used by the browser |
| DATABASE_URL | Server only | Connection string for the restricted taskpilot_app database role |
| NEON_AUTH_BASE_URL | Server only | Neon Auth issuer/base URL used for JWT verification |
| NEON_AUTH_JWKS_URL | Server only | Neon Auth JWKS endpoint used to verify JWT signatures |
| GROQ_API_KEY | Server only | Groq API credential; never prefix with VITE_ |
| GROQ_MODEL | Server only, optional | Model override; defaults to the configured project model |
| APP_ORIGINS | Server only, optional | Comma-separated allowed browser origins for cross-origin use |

Never use the Neon owner/superuser connection for DATABASE_URL. The application must connect with the restricted taskpilot_app role. Never put GROQ_API_KEY, DATABASE_URL, NEON_AUTH_BASE_URL or NEON_AUTH_JWKS_URL into a VITE_ variable.

Do not copy the local .env.taskpilot or .env.test files into Vercel or Git.

## Preview-first deployment sequence

1. Import the public GitHub repository into the personal Vercel Hobby account.
2. Confirm the root directory and build settings.
3. Add all required Preview environment variables, pointing to the development/staging Neon branch.
4. Add Production environment variables separately, but do not promote until Preview passes.
5. Deploy a preview and verify:
   - GET / returns the application shell.
   - GET /dashboard works on a direct visit/refresh.
   - GET /api/health returns { "ok": true }.
   - GET /api/health/database returns a healthy response.
   - Sign-in and session verification work.
   - Note analysis returns grounded suggestions.
   - Review, approval and rejection persist correctly after refresh.
   - Tenant and role boundaries remain enforced.
6. Inspect Vercel function logs for runtime errors and request duration.
7. Promote only after the preview acceptance checklist passes.

## Free-tier guardrails

- Keep Vercel on the Hobby plan unless a real product requirement proves it cannot support the workload.
- No custom function-duration override is currently configured in `vercel.json`. Keep request handling within the limits of the active Vercel plan; do not rely on long-running synchronous requests for future background work.
- Keep Neon and Groq on their existing free-tier allocations and monitor quotas.
- Avoid paid email delivery, file storage, analytics or third-party middleware before the application deadline.
- Do not run integration tests against the production Neon branch.

## Local smoke test

After npm run build, run the Vercel entry-point smoke check. It verifies the Express health route and a direct client-side route such as /dashboard against the generated public/index.html.

The smoke test does not replace a real Vercel preview deployment. The live preview must still be checked with the Vercel environment variables and browser session.

## Official references

- [Deploy an Express app on Vercel](https://vercel.com/docs/frameworks/backend/express)
- [Vite on Vercel](https://vercel.com/docs/frameworks/frontend/vite)
- [Vercel function duration limits](https://vercel.com/docs/functions/configuring-functions/duration)
- [Vercel project configuration](https://vercel.com/docs/project-configuration/vercel-json)
