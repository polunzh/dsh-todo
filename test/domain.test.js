import test from "node:test";
import assert from "node:assert/strict";

import { emptyState, createTask, createProject, toggleTask, recordSession, summary } from "../lib/domain/store.js";

test("pure domain applies task, recurrence and session rules to an in-memory state", () => {
  const state = emptyState();
  const now = Date.UTC(2026, 11, 4, 9);
  const opts = { state, now, today: "2026-12-04" };
  const task = createTask({ title: "Weekly review", recurrence: { freq: "weekly", interval: 1 }, due: { date: "2026-12-04" } }, opts);
  assert.equal(state.tasks.length, 1);
  assert.equal(task.title, "Weekly review");

  const result = toggleTask({ id: task.id, done: true }, opts);
  assert.equal(result.next.due.date, "2026-12-11");
  assert.equal(state.tasks.length, 2);

  const session = recordSession({ id: "session-001", taskId: result.next.id, startedAt: now - 25 * 60_000, endedAt: now, minutes: 25 }, opts);
  assert.equal(session.session.id, "session-001");
  assert.equal(summary(opts).pomodoro.totalSessions, 1);
});

test("recording an existing session id does not count it twice", () => {
  const state = emptyState();
  const now = Date.UTC(2026, 11, 4, 9);
  const opts = { state, now, today: "2026-12-04" };
  const input = { id: "session-001", startedAt: now - 25 * 60_000, endedAt: now, minutes: 25 };
  recordSession(input, opts);
  recordSession(input, opts);
  assert.equal(state.sessions.length, 1);
});

test("client-provided task ids are retained for offline sync", () => {
  const state = emptyState();
  const task = createTask({ id: "offline-task-001", title: "Offline task" }, { state, now: 1_800_000_000_000, today: "2027-01-01" });
  assert.equal(task.id, "offline-task-001");
});

test("client-provided project ids are retained for offline sync", () => {
  const state = emptyState();
  const project = createProject({ id: "offline-project-001", name: "Work" }, { state, now: 1_800_000_000_000 });
  assert.equal(project.id, "offline-project-001");
});
