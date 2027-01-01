# TaskPilot AI — AI scenario testing

**Original scenario run:** 23 December 2026
**Environment:** Local Express API with the configured Groq integration and organisation department allowlist.

## Test method and scope

The three committed sample-note files were sent through the real /api/analyze endpoint. Each request returned HTTP 200 and a live Groq response. The checks below record the returned actions and whether the extraction respected the source notes.

A separate weekly operations coordination scenario was also run to validate department headings, named owners and explicit deadlines.

These are **live API-level AI scenario checks**. They do not prove that the browser review flow, database persistence, multi-user access or production deployment has passed end-to-end acceptance testing. No suggested action was approved or written to the company task register during these checks.

## Scenario 1 — Project check-in

**Source:** samples/01-project-check-in.txt

**Observed result:** 3 proposed actions.

| Proposed action | Owner suggestion | Due date |
|---|---|---|
| Send the updated portfolio link to the mentor | Unassigned | Not resolved |
| Review landing-page copy | Lebo | Not resolved |
| Investigate duplicate task imports | Unassigned | Not resolved |

**Checks passed:**
- The rescheduled demo review was not incorrectly extracted as a task.
- Lebo was retained as the owner suggestion because the name appears in the source evidence.
- Dates without an explicit year were left blank.
- The investigation action was retained despite having no named owner or deadline.

## Scenario 2 — Ambiguous team meeting

**Source:** samples/02-ambiguous-team-meeting.txt

**Observed result:** 3 proposed actions.

| Proposed action | Owner suggestion | Due date |
|---|---|---|
| Look into the sign-in issue | Thandi | Not resolved |
| Check whether exports include archived records | Unassigned | Not resolved |
| Send revised test notes to Kabelo | Unassigned | Not resolved |

**Checks passed:**
- The tentative sign-in investigation was captured with Thandi as the evidence-backed owner suggestion.
- “Someone” was not converted into a fabricated employee.
- Kabelo was treated as the recipient of the notes, not their owner.
- “Next week” and “8 January” were not converted into guessed ISO dates.
- Weekly email reminders were excluded because the notes explicitly say the team did not agree to build them.

## Scenario 3 — Study planning

**Source:** samples/03-study-planning.txt

**Observed result:** 5 proposed actions.

- Finish the REST API lab before the next mentor session.
- Revisit OAuth and practise reading JSON responses.
- Ask the study partner to review the error-handling exercise.
- Book the exam date, based on the explicit statement that it has not yet been booked.
- Compare notes after the weekend.

**Checks passed:**
- Ambiguous relative timing was not converted into a calendar date.
- The study partner was not incorrectly assigned as the owner of the action to ask them for a review.
- No employee identity or department was invented.

## Extended scenario — Weekly operations coordination

**Observed result:** 6 proposed actions.

| Action | Owner suggestion | Department | Due date |
|---|---|---|---|
| Complete outstanding supplier documentation | Sarah | Administration | 23 December 2026 |
| Start the new filing procedure | Unassigned | Administration | Not specified |
| Finalise January staff training schedule | Michael | Human Resources | 28 December 2026 |
| Verify outstanding employee documentation | Unassigned | Human Resources | Not specified |
| Investigate outstanding equipment maintenance requests | James | Operations | 24 December 2026 |
| Review departmental progress at the next coordination meeting | Unassigned | Unassigned | Not specified |

The completed supplier database update and monthly operations report were excluded.

## Normalisation safeguards

- Owner candidates are retained only when the verified source sentence explicitly attributes responsibility to that person. A mere mention, attendance or receipt of information is not enough.
- Department assignments are derived from an explicit department heading or inline department/team label, and must match the organisation's department allowlist.
- Due dates are derived from verified source evidence and require an explicit year.
- Model-generated source quotes must be exact substrings of the original notes.
- Suggestions remain subject to human review and approval.

## Automated and build verification

All six test files were run across three commands on 23 December 2026:

- 27 deterministic normalisation, API, schema, task-store and Vercel entry-point tests passed.
- 1 Neon organisation-isolation integration test passed against the development branch.
- **Total: 28 passed, 0 failed.**
- The Vercel entry-point test verifies the Express health endpoint and direct client-side route fallback.
- The Neon integration test took approximately 164 seconds on the local machine; it was allowed to finish and its temporary test records were cleaned up by the test.
- The Vite production build passed: 239 modules transformed. The only build messages were non-blocking Rollup annotation warnings originating in the installed Zod dependency.
- git diff --check completed without whitespace errors.

## Verification refresh — 27 December 2026

The latest local verification was repeated after the membership-administration and invitation changes:

- 30 deterministic tests passed across API validation, invitation-token handling, normalisation, schema constraints, task storage and Vercel entry-point behaviour.
- The Neon organisation API integration test passed, including cross-tenant boundaries, contributor and department-manager permissions, membership role/department changes, suspension/reactivation, active/inactive directory visibility and last-owner protection.
- **Total: 31 passed, 0 failed, 0 skipped.**
- `npm run build` passed: 240 modules transformed; Vercel static assets were prepared successfully. Only non-blocking Rollup annotation warnings from the installed Zod dependency were emitted.
- Browser acceptance and a live Vercel preview have not yet been completed.

## Remaining release checks

- Complete browser-based acceptance testing for capture, review, approval, rejection, editing and persistence.
- Complete browser acceptance for the implemented invitation and membership-management experience.
- Verify production environment configuration and a Vercel preview deployment.
- Re-run the three scenarios through the deployed application and verify the full UI-to-database journey.

## Action-ownership release update - 1 January 2027

The action-ownership branch adds a stricter responsibility-evidence rule and a human confirmation step. The earlier live Groq scenario outputs above are historical observations from before that stricter rule; they must not be presented as proof that the revised owner-normalisation behaviour has passed live-provider scenario retesting.

Current automated evidence on commit 69c55984c8c2a3396a5b5769627e39562a648897:

- 36 local tests passed; one Neon integration test was skipped locally because isolated CI credentials are not present.
- GitHub Actions run 9 passed, including the isolated Neon organisation integration and Chromium browser checks.
- npm run build passed.
- The Vercel Preview deployment is READY and its home page and API health endpoint have returned HTTP 200 / healthy.
- Manual browser acceptance of fresh registration, email verification, sign-in, first-workspace onboarding and the full AI review-to-persistence journey remains outstanding.
