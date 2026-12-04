import test from "node:test";
import assert from "node:assert/strict";
import { createAccountState, applyOperation } from "../src/operations.js";

const now = Date.UTC(2026, 11, 4, 9);
let sequence = 0;
const op = (kind, entityId, payload = {}, baseRevision = 0) => ({
  opId: `operation-${++sequence}`,
  deviceId: "device-a",
  kind,
  entityId,
  baseRevision,
  payload,
});
const apply = (account, operation) => applyOperation(account, operation, { now, today: "2026-12-04" });

test("two offline task creates from one revision both survive", () => {
  const account = createAccountState();
  assert.equal(apply(account, op("task.create", "task-alpha", { title: "A" })).status, "applied");
  assert.equal(apply(account, op("task.create", "task-bravo", { title: "B" })).status, "applied");
  assert.deepEqual(account.state.tasks.map((task) => task.title), ["A", "B"]);
  assert.equal(account.revision, 2);
});

test("distinct fields merge and the same field reports a conflict", () => {
  const account = createAccountState();
  apply(account, op("task.create", "task-alpha", { title: "Original" }));
  assert.equal(apply(account, op("task.patch", "task-alpha", { fields: { title: "Edited on phone" } }, 1)).status, "applied");
  assert.equal(apply(account, op("task.patch", "task-alpha", { fields: { note: "Edited on desktop" } }, 1)).status, "applied");
  const conflict = apply(account, op("task.patch", "task-alpha", { fields: { title: "Desktop title" } }, 1));
  assert.equal(conflict.status, "conflict");
  assert.deepEqual(conflict.conflicts.map(({ field, localValue, remoteValue }) => [field, localValue, remoteValue]), [
    ["title", "Desktop title", "Edited on phone"],
  ]);
  assert.equal(account.state.tasks[0].note, "Edited on desktop");
});

test("retrying a conflicted operation returns the same conflict", () => {
  const account = createAccountState();
  apply(account, op("task.create", "task-alpha", { title: "Original" }));
  apply(account, op("task.patch", "task-alpha", { fields: { title: "Phone" } }, 1));
  const edit = op("task.patch", "task-alpha", { fields: { title: "Desktop" } }, 1);
  const first = apply(account, edit);
  const second = apply(account, edit);
  assert.equal(first.status, "conflict");
  assert.deepEqual(second, first);
});

test("retrying an operation returns the original result without a new revision", () => {
  const account = createAccountState();
  const create = op("task.create", "task-alpha", { title: "A" });
  const first = apply(account, create);
  const second = apply(account, create);
  assert.equal(second.status, "duplicate");
  assert.equal(second.revision, first.revision);
  assert.equal(account.revision, 1);
  assert.equal(account.state.tasks.length, 1);
});

test("two completions of a recurring task create one next occurrence", () => {
  const account = createAccountState();
  apply(account, op("task.create", "task-weekly", { title: "Review", due: { date: "2026-12-04" }, recurrence: { freq: "weekly", interval: 1 } }));
  const first = apply(account, op("task.complete", "task-weekly", {}, 1));
  const second = apply(account, op("task.complete", "task-weekly", {}, 1));
  assert.equal(first.status, "applied");
  assert.equal(second.status, "applied");
  assert.equal(account.state.tasks.length, 2);
  assert.equal(first.result.next.id, second.result.next.id);
});

test("a retried session id and a stale task edit cannot duplicate data", () => {
  const account = createAccountState();
  apply(account, op("task.create", "task-alpha", { title: "A" }));
  const session = { startedAt: now - 25 * 60_000, endedAt: now, minutes: 25 };
  apply(account, op("session.record", "session-alpha", session, 1));
  apply(account, op("session.record", "session-alpha", session, 1));
  assert.equal(account.state.sessions.length, 1);
  apply(account, op("task.delete", "task-alpha", {}, account.revision));
  const stale = apply(account, op("task.patch", "task-alpha", { fields: { title: "Old edit" } }, 1));
  assert.equal(stale.status, "deleted");
  assert.equal(account.state.tasks.length, 0);
});

test("deleting a project with its tasks tombstones those tasks", () => {
  const account = createAccountState();
  apply(account, op("project.create", "project-work", { name: "Work" }));
  apply(account, op("task.create", "task-work", { title: "Review", projectId: "project-work" }, 1));
  apply(account, op("project.delete", "project-work", { mode: "tasks-delete" }, 2));
  const stale = apply(account, op("task.patch", "task-work", { fields: { title: "Old edit" } }, 2));
  assert.equal(stale.status, "deleted");
});
