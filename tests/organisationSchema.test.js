import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const schema = await readFile(new URL("../db/migrations/001_organisation_foundation.sql", import.meta.url), "utf8");

test("enterprise schema defines organisation-owned records", () => {
  for (const table of ["departments","organisation_memberships","tasks","calendar_events","audit_events"]) {
    const block = schema.split("CREATE TABLE " + table + " (")[1]?.split(");")[0] || "";
    assert.ok(block.length > 0, table + " table exists");
    assert.ok(block.includes("organisation_id UUID NOT NULL"), table + " is tenant-scoped");
  }
});

test("membership roles and states are constrained", () => {
  assert.ok(schema.includes("'owner','executive','department_manager','contributor'"));
  assert.ok(schema.includes("'invited','active','suspended'"));
});

test("tasks and events constrain status and event types", () => {
  assert.ok(schema.includes("'open','in_progress','blocked','done','cancelled'"));
  assert.ok(schema.includes("'meeting','milestone','review','reminder','other'"));
});

test("calendar events can only link tasks within the same organisation", () => {
  assert.ok(schema.includes("FOREIGN KEY (organisation_id, linked_task_id)"));
  assert.ok(schema.includes("REFERENCES tasks(organisation_id, id)"));
});

test("schema avoids cascading nullable tenant identifiers", () => {
  assert.ok(!schema.includes("ON DELETE SET NULL"));
});
