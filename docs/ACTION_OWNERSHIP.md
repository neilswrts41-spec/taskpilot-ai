# Action ownership and accountability

## Product rule

A TaskPilot action must never acquire an accountable owner merely because a person's name appears in meeting notes, because they attended a meeting, received a message, were copied, or belong to the relevant department.

AI output is a proposal. The application must keep a proposed owner separate from a confirmed task owner.

## Ownership states

- **Suggested** — AI found a possible owner and supporting source evidence. This is not an assignment.
- **Confirmed** — an authorised user explicitly selected an active organisation member. The task stores that member's organisation-scoped user ID.
- **Unassigned** — no owner was confirmed. The action remains visible and requires follow-up. A user must explicitly approve it as unassigned; the application must not silently choose the approver or a department member.

A suggestion that does not match an active organisation member cannot be assigned as free text. An authorised user must select a real member from the directory.

## AI evidence requirements

The analysis prompt must distinguish responsibility from mere mention. The normalisation layer independently checks that the named candidate appears in the verified source sentence with an explicit responsibility construction. If the source does not support responsibility, the owner is normalised to Unassigned.

The source quote remains attached to the proposed action so a reviewer can inspect the evidence. A department is not a substitute for a person accountable for delivery.

## Approval and persistence

- The owner selector starts at Unassigned, including when AI found a directory match.
- A directory match is shown as an opt-in choice that the reviewer must explicitly select.
- Approving without selecting a member is labelled **Approve as unassigned** and leaves the task's owner user ID and owner label null.
- AI-captured actions approved by contributors must not be silently assigned to the approving contributor. Manual contributor-created tasks may retain the existing self-assignment behaviour.
- Only an active member of the same organisation can be assigned. Existing role and department restrictions remain enforced by the API.
- Free-text owner labels are rejected for owner/executive task creation and are no longer accepted in task updates. Legacy local tasks are imported as unassigned rather than trusting historic free-text labels.

## Audit requirements

Task creation audit details record whether the task was assigned or unassigned and the confirmed member ID, if any. Ownership updates record the actor, timestamp, changed field, resulting ownership state and selected member ID in the audit event details.

## Acceptance scenarios

1. **Explicit owner:** Notes say “Sarah must complete the supplier documentation.” AI may suggest Sarah. The selector remains unassigned until a reviewer selects Sarah from the active member directory.
2. **Mere mention:** Notes say “Sarah attended the meeting and received the report.” Sarah must not be retained as the owner.
3. **Ambiguous team ownership:** Notes say “The Operations team should handle this.” No individual is assigned. The action remains unassigned unless a reviewer selects a member.
4. **No owner:** An action is extracted with no owner candidate. The reviewer can approve it explicitly as unassigned; the task remains visible for follow-up.
5. **Contributor approval:** A contributor approving an AI-captured action with no selected owner does not become its owner automatically.
6. **Invalid identity:** A free-text name or a member from another organisation cannot be persisted as the task owner.
7. **Audit:** Confirming or clearing an owner records the acting user, timestamp, ownership field and resulting member ID.

## Release gate

Do not promote this feature to production until the unit tests, organisation API integration tests, browser acceptance tests and tenant/role regression checks pass. The integration suite requires the dedicated CI test database; a local run that skips this suite is not evidence that API ownership behaviour passed.
