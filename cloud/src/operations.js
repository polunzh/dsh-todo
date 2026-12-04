/** Account-scoped operation engine. Storage adapters commit its result atomically. */
import {
  StoreError,
  createProject,
  createTask,
  deleteProject,
  deleteTask,
  emptyState,
  moveTask,
  recordSession,
  restoreTask,
  toggleTask,
  updateProject,
  updateSettings,
  updateTask,
} from "../../lib/domain/store.js";

const TASK_FIELDS = new Set(["title", "note", "due", "priority", "projectId", "labels", "parentId", "recurrence", "focusMinutes"]);
const PROJECT_FIELDS = new Set(["name", "color"]);
const SETTINGS_FIELDS = new Set(["focusMinutes", "shortBreakMinutes", "longBreakMinutes", "longBreakEvery", "autoStartNext", "dailyGoal", "funWidget"]);

export function createAccountState() {
  return {
    state: emptyState(),
    revision: 0,
    fieldRevisions: {},
    opResults: {},
    tombstones: {},
    completions: {},
    changes: [],
    timer: null,
  };
}

function fail(code, message) {
  throw new StoreError(code, message);
}

function fieldKey(kind, id, field) {
  return `${kind}:${id}:${field}`;
}

function validatePatch(fields, allowed) {
  if (!fields || typeof fields !== "object" || Array.isArray(fields) || !Object.keys(fields).length) {
    fail("invalid-body", "fields 必须包含要修改的字段");
  }
  for (const field of Object.keys(fields)) {
    if (!allowed.has(field)) fail("invalid-body", `不支持的字段: ${field}`);
  }
}

function conflictsFor(account, kind, id, fields, baseRevision, entity) {
  return Object.entries(fields)
    .filter(([field]) => (account.fieldRevisions[fieldKey(kind, id, field)] ?? 0) > baseRevision)
    .map(([field, localValue]) => ({
      field,
      localValue,
      remoteValue: entity[field],
      remoteRevision: account.fieldRevisions[fieldKey(kind, id, field)],
    }));
}

function recordResult(account, operation, fingerprint, response) {
  account.opResults[operation.opId] = { fingerprint, response: structuredClone(response) };
  return response;
}

function applied(account, operation, fingerprint, result, changedFields = []) {
  account.revision += 1;
  for (const [kind, id, field] of changedFields) {
    account.fieldRevisions[fieldKey(kind, id, field)] = account.revision;
  }
  const response = { opId: operation.opId, status: "applied", revision: account.revision, result };
  account.changes.push({ revision: account.revision, kind: operation.kind, entityId: operation.entityId, result });
  return recordResult(account, operation, fingerprint, response);
}

/** Mutates an in-memory account. D1 callers must apply to a clone, then commit the clone. */
export function applyOperation(account, operation, context = {}) {
  if (!account || typeof account !== "object" || !operation || typeof operation !== "object") {
    fail("invalid-body", "操作格式不对");
  }
  const { opId, kind, entityId, baseRevision, payload = {} } = operation;
  if (typeof opId !== "string" || !opId || typeof kind !== "string" || typeof entityId !== "string" || !entityId) {
    fail("invalid-body", "操作缺少 ID 或类型");
  }
  if (!Number.isInteger(baseRevision) || baseRevision < 0 || baseRevision > account.revision) {
    fail("invalid-body", "baseRevision 不合法");
  }
  const fingerprint = JSON.stringify([operation.deviceId, kind, entityId, baseRevision, payload]);
  const prior = account.opResults[opId];
  if (prior) {
    if (prior.fingerprint !== fingerprint) fail("op-id-reused", "操作 ID 已用于其他内容");
    return prior.response.status === "applied"
      ? { ...structuredClone(prior.response), status: "duplicate" }
      : structuredClone(prior.response);
  }
  const opts = { ...context, state: account.state };
  const task = () => account.state.tasks.find((item) => item.id === entityId);
  const project = () => account.state.projects.find((item) => item.id === entityId);

  if (kind === "task.create") {
    if (account.tombstones[entityId]) fail("deleted", "任务已删除");
    const result = createTask({ ...payload, id: entityId }, opts);
    return applied(account, operation, fingerprint, result, Object.keys(result).map((field) => ["task", entityId, field]));
  }
  if (kind === "task.patch") {
    if (account.tombstones[entityId]) return recordResult(account, operation, fingerprint, { opId, status: "deleted", revision: account.tombstones[entityId] });
    const current = task();
    if (!current) fail("not-found", "找不到这个任务");
    validatePatch(payload.fields, TASK_FIELDS);
    const conflicts = conflictsFor(account, "task", entityId, payload.fields, baseRevision, current);
    if (conflicts.length) return recordResult(account, operation, fingerprint, { opId, status: "conflict", conflicts });
    const result = updateTask({ id: entityId, ...payload.fields }, opts);
    return applied(account, operation, fingerprint, result, Object.keys(payload.fields).map((field) => ["task", entityId, field]));
  }
  if (kind === "task.complete") {
    if (account.tombstones[entityId]) return recordResult(account, operation, fingerprint, { opId, status: "deleted", revision: account.tombstones[entityId] });
    const earlier = account.completions[entityId];
    if (earlier) return recordResult(account, operation, fingerprint, { opId, status: "applied", revision: earlier.revision, result: earlier.result });
    const result = toggleTask({ id: entityId, done: true }, opts);
    const response = applied(account, operation, fingerprint, result, [["task", entityId, "done"], ["task", entityId, "doneAt"]]);
    account.completions[entityId] = { revision: response.revision, result };
    return response;
  }
  if (kind === "task.delete") {
    if (account.tombstones[entityId]) return recordResult(account, operation, fingerprint, { opId, status: "deleted", revision: account.tombstones[entityId] });
    const result = deleteTask({ id: entityId }, opts);
    const response = applied(account, operation, fingerprint, result);
    for (const item of result) account.tombstones[item.id] = response.revision;
    return response;
  }
  if (kind === "task.restore") {
    const result = restoreTask({ tasks: payload.tasks }, opts);
    const response = applied(account, operation, fingerprint, result);
    for (const item of result) delete account.tombstones[item.id];
    return response;
  }
  if (kind === "task.move") {
    const result = moveTask({ id: entityId, beforeId: payload.beforeId }, opts);
    return applied(account, operation, fingerprint, result, [["task", entityId, "order"]]);
  }
  if (kind === "project.create") {
    const result = createProject({ ...payload, id: entityId }, opts);
    return applied(account, operation, fingerprint, result, Object.keys(result).map((field) => ["project", entityId, field]));
  }
  if (kind === "project.patch") {
    const current = project();
    if (!current) fail("not-found", "找不到这个项目");
    validatePatch(payload.fields, PROJECT_FIELDS);
    const conflicts = conflictsFor(account, "project", entityId, payload.fields, baseRevision, current);
    if (conflicts.length) return recordResult(account, operation, fingerprint, { opId, status: "conflict", conflicts });
    const result = updateProject({ id: entityId, ...payload.fields }, opts);
    return applied(account, operation, fingerprint, result, Object.keys(payload.fields).map((field) => ["project", entityId, field]));
  }
  if (kind === "project.delete") {
    const result = deleteProject({ id: entityId, mode: payload.mode }, opts);
    const response = applied(account, operation, fingerprint, result);
    account.tombstones[entityId] = response.revision;
    for (const task of result.deletedTasks) account.tombstones[task.id] = response.revision;
    return response;
  }
  if (kind === "session.record") {
    const existing = account.state.sessions.find((item) => item.id === entityId);
    if (existing) return recordResult(account, operation, fingerprint, { opId, status: "applied", revision: account.revision, result: { session: existing } });
    const result = recordSession({ ...payload, id: entityId }, opts);
    return applied(account, operation, fingerprint, result);
  }
  if (kind === "settings.patch") {
    validatePatch(payload.fields, SETTINGS_FIELDS);
    const conflicts = conflictsFor(account, "settings", "account", payload.fields, baseRevision, account.state.settings);
    if (conflicts.length) return recordResult(account, operation, fingerprint, { opId, status: "conflict", conflicts });
    const result = updateSettings(payload.fields, opts);
    return applied(account, operation, fingerprint, result, Object.keys(payload.fields).map((field) => ["settings", "account", field]));
  }
  if (kind === "timer.set") {
    const knownRevision = payload.timerRevision ?? 0;
    if (knownRevision !== (account.timer?.revision ?? 0)) {
      return recordResult(account, operation, fingerprint, { opId, status: "conflict", conflicts: [{ field: "timer", localValue: payload.timer, remoteValue: account.timer, remoteRevision: account.timer?.revision ?? 0 }] });
    }
    const next = payload.timer === null ? null : { ...payload.timer, revision: account.revision + 1 };
    account.timer = next;
    return applied(account, operation, fingerprint, next);
  }
  fail("invalid-body", `不支持的操作: ${kind}`);
}
