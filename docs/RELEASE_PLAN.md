# TaskPilot AI — release plan to 8 January 2027

**Planning date:** 23 December 2026  
**Target:** Submit a credible, runnable, publicly documented application before the Innoverse deadline on 8 January 2027.  
**Constraint:** Use the existing free-tier stack; do not introduce paid dependencies or infrastructure.

## Release principle

The strongest submission is a reliable, secure, independently runnable product with evidence. Do not trade core correctness for a long feature list.

## P0 — required for the application release

1. Stabilise AI extraction across the three sample scenarios and the extended operations scenario.
2. Complete browser acceptance for note capture, review, approval, rejection, editing, persistence and failure handling.
3. Verify task ownership, department boundaries, organisation isolation and audit writes.
4. Complete browser acceptance for employee invitation, verified-email acceptance, revocation, role/department changes and suspension/reactivation.
5. Prepare a Vercel-compatible deployment for the React/Vite frontend and Express API using the existing Neon Auth, Neon PostgreSQL and Groq services.
6. Verify a preview deployment end-to-end before promoting any production deployment.
7. Complete the README, scenario evidence, architecture notes and a short demo walkthrough.
8. Prepare the CV and application links for submission.

## P1 — implement only after P0 is stable

- Executive audit-history screen and audit filtering.
- Account recovery UX and rate limiting.
- Better operational empty states and responsive polish.
- Automated invitation email delivery; defer WhatsApp, Slack and Teams until the core release is accepted and a sending domain/provider is configured.

The database and API now include secure invitations, organisation memberships, role and department administration, suspension/reactivation, department scoping and active/inactive member directory support. Do not rebuild these foundations. Finish browser acceptance and regression tests instead.

## P2 — explicitly defer until after submission

- ServiceNow integration and IntegrationHub workflows.
- External calendar synchronisation.
- Email/push notification delivery.
- Document and media attachments.
- Advanced analytics and AI agent orchestration.

These remain valid product directions but are not release blockers for the Innoverse application.

## Suggested schedule

| Window | Focus | Exit condition |
|---|---|---|
| 27–28 Dec | Browser acceptance for note review and membership lifecycle | Capture, review, approve/reject, persistence, invitation acceptance and access controls verified |
| 29–30 Dec | Fix release blockers and deploy Vercel preview | Frontend, API, auth, database and Groq work in preview |
| 31 Dec–2 Jan | Preview regression and security hardening | No release-blocking defects; tenant and role tests pass |
| 3–5 Jan | Documentation, demo and portfolio evidence | Reproducible setup, current screenshots and concise walkthrough |
| 6–7 Jan | Final smoke test and application pack | Verified links, CV and submission materials ready |
| 8 Jan | Submission deadline | Submit before the deadline; do not plan development work for the final hours |

## Free-tier guardrails

- Keep Neon PostgreSQL and Neon Auth on the existing free-tier project/branch setup.
- Keep Groq calls server-side; never expose the API key in browser code.
- Use Vercel Hobby only if the deployed app and function limits support the tested workflow.
- Avoid paid email, monitoring, storage or integration services.
- Do not use the Neon production branch for development or integration tests.
- Do not add secrets to Git, screenshots, logs or public documentation.

## Release gates

A feature is not complete because it renders. It must be tested at the relevant layer:

- AI extraction: live provider response and source-grounding checks.
- API/database: automated role and tenant tests.
- User journey: browser-based end-to-end acceptance.
- Deployment: live preview verification with production-like environment variables.
- Documentation: setup steps and limitations match the actual implementation.

No public claim should imply that ServiceNow integration, invitation delivery or production readiness exists until those capabilities are implemented and verified.
