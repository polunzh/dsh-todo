import test from "node:test";
import assert from "node:assert/strict";
import { emptyState } from "../../lib/domain/store.js";
import { previewImport } from "../src/import-plan.js";

const task = (id, title) => ({
  id, title, note: "", due: null, priority: null, projectId: null, labels: [],
  parentId: null, recurrence: null, focusMinutes: null, done: false,
  doneAt: null, createdAt: 1_000, updatedAt: 1_000, order: 1024, pomodoros: 0,
});

test("import preview counts a local library against an empty account", () => {
  const local = emptyState();
  local.tasks.push(task("task-local", "Local task"));
  local.settings.focusMinutes = 45;
  const preview = previewImport(local, emptyState(), { cloudIsNew: true });
  assert.deepEqual(preview.local, { tasks: 1, projects: 0, sessions: 0 });
  assert.deepEqual(preview.cloud, { tasks: 0, projects: 0, sessions: 0 });
  assert.deepEqual(preview.merged, { tasks: 1, projects: 0, sessions: 0 });
  assert.deepEqual(preview.conflicts, []);
});

test("import preview reports field conflicts on matching ids without changing either source", () => {
  const local = emptyState();
  const cloud = emptyState();
  local.tasks.push(task("task-shared", "From Mac"));
  cloud.tasks.push(task("task-shared", "From phone"));
  const preview = previewImport(local, cloud);
  assert.deepEqual(preview.merged, { tasks: 1, projects: 0, sessions: 0 });
  assert.deepEqual(preview.conflicts, [{ kind: "task", id: "task-shared", fields: [{
    field: "title", localValue: "From Mac", remoteValue: "From phone",
  }] }]);
  assert.equal(local.tasks[0].title, "From Mac");
  assert.equal(cloud.tasks[0].title, "From phone");
});

test("import preview rejects invalid and oversized input before it can be committed", () => {
  const local = emptyState();
  local.tasks = [task("duplicate", "One"), task("duplicate", "Two")];
  assert.throws(() => previewImport(local, emptyState()), /invalid-import/);
  local.tasks = Array.from({ length: 5_001 }, (_, index) => task(`task-${index}`, "Title"));
  assert.throws(() => previewImport(local, emptyState()), /import-limit/);
});
