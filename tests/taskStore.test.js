
import test from "node:test";
import assert from "node:assert/strict";
import { loadTasks, saveTasks } from "../src/taskStore.js";

function memoryStorage(initial = null, shouldThrow = false) {
  let value = initial;
  return {
    getItem() { if (shouldThrow) throw new Error("storage unavailable"); return value; },
    setItem(_key, next) { if (shouldThrow) throw new Error("quota exceeded"); value = next; },
    read() { return value; }
  };
}

test("loads valid tasks and repairs incomplete records", () => {
  const storage = memoryStorage(JSON.stringify([
    { id: "a1", title: "Review report", status: "done", priority: "High" },
    null,
    { title: "Send update", priority: "Urgent", status: "unknown" },
    { title: " " }
  ]));
  const tasks = loadTasks(storage);
  assert.equal(tasks.length, 2);
  assert.equal(tasks[0].status, "done");
  assert.equal(tasks[1].owner, "Unassigned");
  assert.equal(tasks[1].department, "Unassigned");
  assert.equal(tasks[1].priority, "Medium");
  assert.equal(tasks[1].status, "open");
});

test("recovers safely from corrupt or non-array saved data", () => {
  assert.deepEqual(loadTasks(memoryStorage("{bad json")), []);
  assert.deepEqual(loadTasks(memoryStorage(JSON.stringify({ title: "not a list" }))), []);
  assert.deepEqual(loadTasks(memoryStorage(null, true)), []);
});

test("saves task register and reports storage failures", () => {
  const storage = memoryStorage();
  assert.equal(saveTasks([{ id: "a1", title: "Test" }], storage), true);
  assert.deepEqual(JSON.parse(storage.read()), [{ id: "a1", title: "Test" }]);
  assert.equal(saveTasks([], memoryStorage(null, true)), false);
});
