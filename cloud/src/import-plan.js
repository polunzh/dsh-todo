import { LIMITS, isId, normalizeState, STATE_VERSION } from "../../lib/domain/store.js";

const collections = [
  ["tasks", "task", LIMITS.tasks],
  ["projects", "project", LIMITS.projects],
  ["sessions", "session", LIMITS.sessions],
];
const sharedSettings = ["focusMinutes", "shortBreakMinutes", "longBreakMinutes", "longBreakEvery", "autoStartNext", "dailyGoal", "funWidget"];

function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.keys(value).sort().map((key) => [key, canonical(value[key])]));
  }
  return value;
}

function same(a, b) {
  return JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));
}

function validate(state) {
  if (!state || typeof state !== "object" || state.version !== STATE_VERSION ||
      !state.settings || typeof state.settings !== "object") throw new Error("invalid-import");
  for (const [key, , limit] of collections) {
    if (!Array.isArray(state[key])) throw new Error("invalid-import");
    if (state[key].length > limit) throw new Error("import-limit");
    const ids = new Set();
    for (const item of state[key]) {
      if (!item || !isId(item.id) || ids.has(item.id)) throw new Error("invalid-import");
      ids.add(item.id);
    }
  }
  const normalized = normalizeState(state);
  for (const [key] of collections) {
    if (normalized[key].length !== state[key].length) throw new Error("invalid-import");
    const normalizedById = new Map(normalized[key].map((item) => [item.id, item]));
    for (const item of state[key]) {
      if (!same(item, normalizedById.get(item.id))) throw new Error("invalid-import");
    }
  }
  return normalized;
}

function changedFields(local, remote) {
  const fields = new Set([...Object.keys(local), ...Object.keys(remote)]);
  fields.delete("id");
  return [...fields].filter((field) => !same(local[field], remote[field]))
    .map((field) => ({ field, localValue: local[field] ?? null, remoteValue: remote[field] ?? null }));
}

export function previewImport(localState, cloudState, { cloudIsNew = false } = {}) {
  const local = validate(localState);
  const cloud = validate(cloudState);
  const preview = { local: {}, cloud: {}, merged: {}, conflicts: [] };
  for (const [key, kind, limit] of collections) {
    preview.local[key] = local[key].length;
    preview.cloud[key] = cloud[key].length;
    const remoteById = new Map(cloud[key].map((item) => [item.id, item]));
    preview.merged[key] = remoteById.size + local[key].filter((item) => !remoteById.has(item.id)).length;
    if (preview.merged[key] > limit) throw new Error("import-limit");
    for (const item of local[key]) {
      const remote = remoteById.get(item.id);
      if (!remote) continue;
      const fields = changedFields(item, remote);
      if (fields.length) preview.conflicts.push({ kind, id: item.id, fields });
    }
  }
  const settings = changedFields(
    Object.fromEntries(sharedSettings.map((key) => [key, local.settings[key]])),
    Object.fromEntries(sharedSettings.map((key) => [key, cloud.settings[key]])),
  );
  if (settings.length && !cloudIsNew) preview.conflicts.push({ kind: "settings", id: "account", fields: settings });
  return preview;
}
