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
    { title: "Investigate duplicate imports", owner: "Unassigned", dueDate: "", priority: "High", confidence: "Medium", sourceQuote: "" },
    { title: "Send revised notes to Kabelo", owner: "Unassigned", dueDate: "", priority: "Medium", confidence: "Low", sourceQuote: "" }
  ]);
});
test("drops empty titles and non-array model output", () => {
  assert.deepEqual(normalizeActionItems([{ title: " " }, { owner: "Sam" }]), []);
  assert.deepEqual(normalizeActionItems(null), []);
});
test("limits untrusted model-generated field lengths", () => {
  const [item] = normalizeActionItems([{ title: "x".repeat(300), owner: "y".repeat(100) }]);
  assert.equal(item.title.length, 240);
  assert.equal(item.owner.length, 80);
});
test("keeps source evidence only when it exactly appears in original notes", () => {
  const notes = "Thandi will investigate the sign-in issue next week.";
  const [valid, invented] = normalizeActionItems([
    { title: "Investigate sign-in", sourceQuote: "Thandi will investigate the sign-in issue" },
    { title: "Schedule demo", sourceQuote: "Schedule a demo tomorrow" }
  ], notes);
  assert.equal(valid.sourceQuote, "Thandi will investigate the sign-in issue");
  assert.equal(invented.sourceQuote, "");
});
test("rejects model-inferred due dates unless the exact evidence quote includes a year", () => {
  const [yearless, grounded] = normalizeActionItems([
    { title: "Send report", dueDate: "2026-01-08", sourceQuote: "Send report by 8 January" },
    { title: "Send report", dueDate: "2026-12-22", sourceQuote: "Send report by 22 December 2026" }
  ], "Send report by 8 January. Send report by 22 December 2026.");
  assert.equal(yearless.dueDate, "");
  assert.equal(grounded.dueDate, "2026-12-22");
});
