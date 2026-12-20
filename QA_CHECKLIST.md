# TaskPilot AI — End-to-End QA Checklist

## Automated checks
- [x] API rejects empty notes.
- [x] API rejects notes above 16,000 characters.
- [x] API sanitizes AI output and rejects invented source evidence.
- [x] API does not expose upstream provider details.
- [x] Action dates are accepted only when the supporting source quote includes an explicit year.
- [x] Saved action data is recovered safely from valid, incomplete, corrupt and non-array local storage.
- [x] Browser storage failures are surfaced to the user.
- [x] Production build succeeds.

## Manual browser acceptance run
Use http://localhost:5173.

1. **Empty state**
   - Confirm the register starts empty on a clean browser profile.
   - Confirm Analyse notes is disabled until text is entered.

2. **Capture and analysis**
   - Paste: "We moved the demo review to 6 January. Thandi will investigate the sign-in issue next week. Please send the revised test notes to Kabelo by 8 January."
   - Analyse.
   - Expected: the rescheduled demo is not an action; Thandi owns the investigation; Kabelo is only the recipient; both ambiguous deadlines remain blank; evidence quotes are visible.

3. **Suggestion review**
   - Change one action title and owner.
   - Set a date and change priority.
   - Approve only that suggestion.
   - Expected: only the approved action enters the register; the other suggestion remains pending.

4. **Reject and reanalyse**
   - Reject the remaining suggestion.
   - Confirm it disappears.
   - Confirm a new analysis cannot replace suggestions while they are awaiting review.

5. **Register editing**
   - Edit action title, owner, date and priority.
   - Mark it complete, then mark it open again.
   - Switch All, Open, Needs date and Done filters.
   - Delete a test action.
   - Expected: counts, completion percentage and visible rows update immediately.

6. **Persistence**
   - Refresh the page.
   - Expected: approved actions and all edits remain; rejected suggestions do not reappear.

7. **Failure handling**
   - Temporarily disconnect internet and attempt an analysis.
   - Expected: a clear error is shown, no unreviewed suggestion is approved, and the page remains usable.
   - Restore internet before continuing.

## Release gate
Do not describe the end-to-end user journey as manually verified until the browser acceptance run above has been completed. Automated tests do not replace browser interaction testing.

## Executive workspace and calendar acceptance checks

- [ ] Executive overview counts match the action register.
- [ ] Assign an action to Operations, then verify the department workload updates.
- [ ] Change an action due date and verify its calendar marker moves to the new date.
- [ ] Mark a due-date action complete and verify the agenda reflects its completed status.
- [ ] Navigate previous/next month and return to Today.
- [ ] Select a date and create a meeting, review, milestone and reminder.
- [ ] Confirm each event appears on its selected date and under its chosen department.
- [ ] Remove a calendar event and confirm it disappears.
- [ ] Refresh the browser and verify calendar events and action assignments persist.
- [ ] Confirm mobile layout remains usable at narrow widths.

Important: these are manual browser checks and are not yet marked as passed. Automated tests and the production build do not replace this acceptance run.

## Neon authentication and tenant-security checks

- [x] Neon Auth development branch is configured for email/password and six-digit email verification.
- [x] API verifies bearer tokens using the Neon Auth JWKS and configured issuer.
- [x] Application uses the restricted `taskpilot_app` role; it does not have `BYPASSRLS`.
- [x] RLS is enabled and forced on all organisation-owned application tables.
- [x] Organisation API requests set a transaction-local verified identity context.
- [x] Automated integration test verifies no organisation data is visible without identity context.
- [x] Automated integration test verifies an unrelated user cannot read another organisation's tasks.
- [x] Automated integration test rejects cross-organisation department references.
- [x] Automated integration test verifies contributors cannot delete actions and owners can.
- [x] Automated integration test verifies tasks, calendar events and audit writes under RLS.

## Manual account and company-workspace acceptance — still required

- [ ] Create a real account through the browser and verify the email OTP.
- [ ] Sign out and sign back in with the same account.
- [ ] Create a company workspace and confirm the six departments load.
- [ ] Add an action and verify it persists after refresh and a second sign-in.
- [ ] Create a second company workspace and verify the workspace switcher loads independent data.
- [ ] Confirm a member with contributor role cannot delete company actions.
- [ ] Confirm calendar events persist and remain associated with the selected department.
- [ ] Confirm no account can see a company it has not joined.

The automated database tests pass against the development branch. The browser account flow and full multi-user acceptance have not yet been manually verified.
