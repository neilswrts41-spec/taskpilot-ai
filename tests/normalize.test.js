import test from "node:test";
import assert from "node:assert/strict";
import { isValidDate, normalizeActionItems } from "../server/normalize.js";

test("accepts real ISO calendar dates", () => {
  assert.equal(isValidDate("2026-12-23"), true);
  assert.equal(isValidDate("2027-01-06"), true);
});
test("rejects malformed and impossible dates", () => {
  for (const value of ["", "2026-2-03", "2026-02-30", "not-a-date", null, 20261223]) assert.equal(isValidDate(value), false);
});
test("normalizes safe action fields and defaults missing information", () => {
  const result = normalizeActionItems([
    { title: "  Investigate duplicate imports  ", owner: "", dueDate: "2026-12-23", priority: "High", confidence: "Medium" },
    { title: "Send revised notes to Kabelo", owner: "Unassigned", dueDate: "next week", priority: "Urgent", confidence: "Unknown" }
  ]);
  assert.deepEqual(result, [
    { title: "Investigate duplicate imports", owner: "Unassigned", department: "Unassigned", dueDate: "", priority: "High", confidence: "Medium", sourceQuote: "" },
    { title: "Send revised notes to Kabelo", owner: "Unassigned", department: "Unassigned", dueDate: "", priority: "Medium", confidence: "Low", sourceQuote: "" }
  ]);
});
test("drops empty titles and non-array model output", () => {
  assert.deepEqual(normalizeActionItems([{ title: " " }, { owner: "Sam" }]), []);
  assert.deepEqual(normalizeActionItems(null), []);
});

test("maps departments only when the verified source identifies the department", () => {
  const notes = "1. Administration:\n- Update supplier records.\n\n2. Human Resources:\n- Prepare the staff schedule.\n\n3. Operations:\n- Investigate equipment maintenance.";
  const [valid, mismatched, absent] = normalizeActionItems([
    { title: "Update supplier records", department: "administration", sourceQuote: "Update supplier records." },
    { title: "Prepare the staff schedule", department: "Operations", sourceQuote: "Prepare the staff schedule." },
    { title: "Investigate equipment maintenance", department: "Unassigned", sourceQuote: "Investigate equipment maintenance." }
  ], notes, ["Administration", "Human Resources", "Operations"]);
  assert.equal(valid.department, "Administration");
  assert.equal(mismatched.department, "Human Resources");
  assert.equal(absent.department, "Operations");
});

test("keeps an owner suggestion only when the source supports responsibility", () => {
  const notes = "Sarah must complete the supplier documentation. James will investigate the equipment issue.";
  const [grounded, invented] = normalizeActionItems([
    { title: "Complete supplier documentation", owner: "Sarah", sourceQuote: "Sarah must complete the supplier documentation." },
    { title: "Investigate equipment issue", owner: "Michael", sourceQuote: "James will investigate the equipment issue." }
  ], notes);
  assert.equal(grounded.owner, "Sarah");
  assert.equal(invented.owner, "Unassigned");
});
test("requires explicit responsibility evidence before retaining a named owner", () => {
  const notes = "Sarah must complete the supplier documentation. James will investigate the equipment issue. Michael attended the meeting and received the report.";
  const [assigned, unsupported] = normalizeActionItems([
    { title: "Complete supplier documentation", owner: "Sarah", sourceQuote: "Sarah must complete the supplier documentation." },
    { title: "Review the report", owner: "Michael", sourceQuote: "Michael attended the meeting and received the report." }
  ], notes);
  assert.equal(assigned.owner, "Sarah");
  assert.equal(unsupported.owner, "Unassigned");
});

test("accepts explicit passive owner evidence", () => {
  const notes = "The supplier pack is to be completed by Thandi.";
  const [action] = normalizeActionItems([
    { title: "Complete supplier pack", owner: "Thandi", sourceQuote: "The supplier pack is to be completed by Thandi." }
  ], notes);
  assert.equal(action.owner, "Thandi");
});
test("limits untrusted model-generated field lengths", () => {
  const evidence = "y".repeat(80);
  const [item] = normalizeActionItems([
    { title: "x".repeat(300), owner: "y".repeat(100), sourceQuote: evidence }
  ], evidence);
  assert.equal(item.title.length, 240);
  assert.equal(item.owner, "Unassigned");
});
test("keeps source evidence only when it exactly appears in original notes", () => {
  const notes = "Thandi will investigate the sign-in issue next week.";
  const [valid, invented] = normalizeActionItems([
    { title: "Investigate sign-in", sourceQuote: "Thandi will investigate the sign-in issue" },
    { title: "Schedule demo", sourceQuote: "Schedule a demo tomorrow" }
  ], notes);
  assert.equal(valid.sourceQuote, "Thandi will investigate the sign-in issue next week.");
  assert.equal(invented.sourceQuote, "");
});
test("derives ISO due dates from exact verified source evidence, even when the model date is blank", () => {
  const [yearless, grounded, blankModelDate, americanFormat] = normalizeActionItems([
    { title: "Send report", dueDate: "2026-01-08", sourceQuote: "Send report by 8 January" },
    { title: "Send report", dueDate: "2026-12-22", sourceQuote: "Send report by 22 December 2026" },
    { title: "Finish supplier documents", dueDate: "", sourceQuote: "Sarah must finish supplier documents by 23 December 2026" },
    { title: "Prepare schedule", dueDate: "", sourceQuote: "Prepare schedule by December 28, 2026" }
  ], "Send report by 8 January. Send report by 22 December 2026. Sarah must finish supplier documents by 23 December 2026. Prepare schedule by December 28, 2026.");
  assert.equal(yearless.dueDate, "");
  assert.equal(grounded.dueDate, "2026-12-22");
  assert.equal(blankModelDate.dueDate, "2026-12-23");
  assert.equal(americanFormat.dueDate, "2026-12-28");
});

test("preserves explicit not-yet-started work with its department and source evidence", () => {
  const notes = "**1. Administration**\n- The new filing procedure has not yet started.";
  const [action] = normalizeActionItems([], notes, ["Administration", "Human Resources"]);
  assert.equal(action.title, "Start the new filing procedure");
  assert.equal(action.department, "Administration");
  assert.equal(action.owner, "Unassigned");
  assert.equal(action.dueDate, "");
  assert.equal(action.sourceQuote, "The new filing procedure has not yet started.");
});

test("uses the exact source line as the deadline authority when the model date conflicts", () => {
  const [conflict] = normalizeActionItems([
    { title: "Send report", dueDate: "2026-12-24", sourceQuote: "Send report" }
  ], "- Send report by 22 December 2026.");
  assert.equal(conflict.dueDate, "2026-12-22");
  assert.equal(conflict.sourceQuote, "Send report by 22 December 2026.");
});

test("recovers a deadline omitted from a shortened but verifiable model quote", () => {
  const notes = "1. Administration:\n- Sarah must complete the outstanding supplier documentation by 23 December 2026.";
  const [action] = normalizeActionItems([
    { title: "Complete supplier documentation", owner: "Sarah", department: "Administration", dueDate: "", sourceQuote: "Sarah must complete the outstanding supplier documentation" }
  ], notes, ["Administration"]);
  assert.equal(action.dueDate, "2026-12-23");
  assert.equal(action.sourceQuote, "Sarah must complete the outstanding supplier documentation by 23 December 2026.");
  assert.equal(action.department, "Administration");
});

test("does not carry a department across a blank section boundary", () => {
  const notes = "Administration\n- Update supplier records.\n\nGeneral discussion\n- The filing procedure has not yet started.";
  const [action] = normalizeActionItems([], notes, ["Administration", "Human Resources"]);
  assert.equal(action.title, "Start the filing procedure");
  assert.equal(action.department, "Unassigned");
});

test("maps the configured HR abbreviation to the canonical Human Resources department", () => {
  const notes = "HR\n- Prepare the January staff schedule.";
  const [action] = normalizeActionItems([
    { title: "Prepare staff schedule", sourceQuote: "Prepare the January staff schedule." }
  ], notes, ["Human Resources", "Administration"]);
  assert.equal(action.department, "Human Resources");
});

test("does not infer an abbreviation when its canonical department is not configured", () => {
  const notes = "HR\n- Prepare the January staff schedule.";
  const [action] = normalizeActionItems([
    { title: "Prepare staff schedule", sourceQuote: "Prepare the January staff schedule." }
  ], notes, ["Administration"]);
  assert.equal(action.department, "Unassigned");
});

test("maps HR abbreviation for deterministically recovered not-yet-started work", () => {
  const notes = "HR\n- The onboarding checklist has not yet started.";
  const [action] = normalizeActionItems([], notes, ["Human Resources"]);
  assert.equal(action.department, "Human Resources");
});
