import { createAccountState, applyOperation } from "./operations.js";

const encode = (value) => JSON.stringify(value);
const decode = (value) => JSON.parse(value);

export async function createAccount(db, { id, appleSubject, now = Date.now(), timeZone = "UTC" }) {
  if (!id || !appleSubject) throw new TypeError("id and appleSubject are required");
  const fresh = createAccountState();
  await db.prepare(
    "INSERT INTO accounts (id, apple_subject, revision, time_zone, settings_json, created_at, updated_at) VALUES (?, ?, 0, ?, ?, ?, ?)",
  ).bind(id, appleSubject, timeZone, encode(fresh.state.settings), now, now).run();
  return id;
}

export async function loadAccount(db, accountId) {
  const row = await db.prepare("SELECT id, revision, time_zone, settings_json, timer_json FROM accounts WHERE id = ?")
    .bind(accountId).first();
  if (!row) return null;
  const [tasks, projects, sessions, fields, operations, tombstones, completions] = await Promise.all([
    db.prepare("SELECT data_json FROM tasks WHERE account_id = ?").bind(accountId).all(),
    db.prepare("SELECT data_json FROM projects WHERE account_id = ?").bind(accountId).all(),
    db.prepare("SELECT data_json FROM sessions WHERE account_id = ? ORDER BY started_at").bind(accountId).all(),
    db.prepare("SELECT entity_kind, entity_id, field, revision FROM field_revisions WHERE account_id = ?").bind(accountId).all(),
    db.prepare("SELECT op_id, fingerprint, response_json FROM operation_results WHERE account_id = ?").bind(accountId).all(),
    db.prepare("SELECT entity_id, revision FROM tombstones WHERE account_id = ?").bind(accountId).all(),
    db.prepare("SELECT task_id, revision, result_json FROM completions WHERE account_id = ?").bind(accountId).all(),
  ]);
  const account = createAccountState();
  account.revision = row.revision;
  account.timeZone = row.time_zone;
  account.state.settings = { ...account.state.settings, ...decode(row.settings_json) };
  account.state.tasks = tasks.results.map(({ data_json }) => decode(data_json));
  account.state.projects = projects.results.map(({ data_json }) => decode(data_json));
  account.state.sessions = sessions.results.map(({ data_json }) => decode(data_json));
  account.timer = row.timer_json === null ? null : decode(row.timer_json);
  for (const item of fields.results) account.fieldRevisions[`${item.entity_kind}:${item.entity_id}:${item.field}`] = item.revision;
  for (const item of operations.results) account.opResults[item.op_id] = { fingerprint: item.fingerprint, response: decode(item.response_json) };
  for (const item of tombstones.results) account.tombstones[item.entity_id] = item.revision;
  for (const item of completions.results) account.completions[item.task_id] = { revision: item.revision, result: decode(item.result_json) };
  return account;
}

function changedRows(before, after) {
  const old = new Map(before.map((item) => [item.id, encode(item)]));
  const next = new Map(after.map((item) => [item.id, encode(item)]));
  const changed = after.filter((item) => old.get(item.id) !== next.get(item.id));
  const deleted = before.filter((item) => !next.has(item.id)).map((item) => item.id);
  return { changed, deleted };
}

function deltaOf(before, after) {
  const tasks = changedRows(before.state.tasks, after.state.tasks);
  const projects = changedRows(before.state.projects, after.state.projects);
  const sessions = changedRows(before.state.sessions, after.state.sessions);
  return {
    tasks: tasks.changed,
    deletedTaskIds: tasks.deleted,
    projects: projects.changed,
    deletedProjectIds: projects.deleted,
    sessions: sessions.changed,
    deletedSessionIds: sessions.deleted,
    ...(encode(before.state.settings) === encode(after.state.settings) ? {} : { settings: after.state.settings }),
    ...(encode(before.timer) === encode(after.timer) ? {} : { timer: after.timer }),
  };
}

function addRowDiff(statements, db, table, accountId, before, after) {
  const delta = changedRows(before, after);
  for (const item of delta.changed) {
    const sql = table === "sessions"
      ? "INSERT INTO sessions (account_id, id, started_at, data_json) VALUES (?, ?, ?, ?) ON CONFLICT(account_id, id) DO UPDATE SET started_at=excluded.started_at, data_json=excluded.data_json"
      : `INSERT INTO ${table} (account_id, id, data_json) VALUES (?, ?, ?) ON CONFLICT(account_id, id) DO UPDATE SET data_json=excluded.data_json`;
    statements.push(table === "sessions"
      ? db.prepare(sql).bind(accountId, item.id, item.startedAt, encode(item))
      : db.prepare(sql).bind(accountId, item.id, encode(item)));
  }
  for (const id of delta.deleted) statements.push(db.prepare(`DELETE FROM ${table} WHERE account_id = ? AND id = ?`).bind(accountId, id));
}

function addMetadataDiff(statements, db, table, accountId, before, after) {
  for (const [key, value] of Object.entries(after)) {
    if (encode(before[key]) === encode(value)) continue;
    if (table === "field_revisions") {
      const [kind, id, field] = key.split(":");
      statements.push(db.prepare("INSERT INTO field_revisions (account_id, entity_kind, entity_id, field, revision) VALUES (?, ?, ?, ?, ?) ON CONFLICT(account_id, entity_kind, entity_id, field) DO UPDATE SET revision=excluded.revision")
        .bind(accountId, kind, id, field, value));
    } else if (table === "tombstones") {
      statements.push(db.prepare("INSERT INTO tombstones (account_id, entity_id, revision) VALUES (?, ?, ?) ON CONFLICT(account_id, entity_id) DO UPDATE SET revision=excluded.revision")
        .bind(accountId, key, value));
    } else if (table === "completions") {
      statements.push(db.prepare("INSERT INTO completions (account_id, task_id, revision, result_json) VALUES (?, ?, ?, ?) ON CONFLICT(account_id, task_id) DO UPDATE SET revision=excluded.revision, result_json=excluded.result_json")
        .bind(accountId, key, value.revision, encode(value.result)));
    }
  }
  for (const key of Object.keys(before)) {
    if (Object.hasOwn(after, key)) continue;
    if (table === "tombstones") statements.push(db.prepare("DELETE FROM tombstones WHERE account_id = ? AND entity_id = ?").bind(accountId, key));
  }
}

export async function commitOperation(db, accountId, operation, context = {}) {
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const before = await loadAccount(db, accountId);
    if (!before) throw new Error("account-not-found");
    const after = structuredClone(before);
    const response = applyOperation(after, operation, context);
    if (response.status === "duplicate") return response;
    const newResult = after.opResults[operation.opId];
    const isStateChange = after.revision !== before.revision;
    if (!isStateChange) {
      const inserted = await db.prepare(
        "INSERT INTO operation_results (account_id, op_id, fingerprint, response_json) SELECT ?, ?, ?, ? WHERE (SELECT revision FROM accounts WHERE id = ?) = ? ON CONFLICT(account_id, op_id) DO NOTHING",
      ).bind(accountId, operation.opId, newResult.fingerprint, encode(newResult.response), accountId, before.revision).run();
      if (inserted.meta.changes === 1) return response;
      continue;
    }
    const delta = deltaOf(before, after);
    const statements = [
      db.prepare("INSERT INTO changes (account_id, revision, entity_kind, entity_id, data_json) VALUES (?, ?, ?, ?, ?)")
        .bind(accountId, after.revision, operation.kind, operation.entityId, encode(delta)),
      db.prepare("UPDATE accounts SET revision = ?, settings_json = ?, timer_json = ?, updated_at = ? WHERE id = ? AND revision = ?")
        .bind(after.revision, encode(after.state.settings), after.timer === null ? null : encode(after.timer), context.now ?? Date.now(), accountId, before.revision),
    ];
    addRowDiff(statements, db, "tasks", accountId, before.state.tasks, after.state.tasks);
    addRowDiff(statements, db, "projects", accountId, before.state.projects, after.state.projects);
    addRowDiff(statements, db, "sessions", accountId, before.state.sessions, after.state.sessions);
    addMetadataDiff(statements, db, "field_revisions", accountId, before.fieldRevisions, after.fieldRevisions);
    addMetadataDiff(statements, db, "tombstones", accountId, before.tombstones, after.tombstones);
    addMetadataDiff(statements, db, "completions", accountId, before.completions, after.completions);
    statements.push(db.prepare("INSERT INTO operation_results (account_id, op_id, fingerprint, response_json) VALUES (?, ?, ?, ?)")
      .bind(accountId, operation.opId, newResult.fingerprint, encode(newResult.response)));
    try {
      const results = await db.batch(statements);
      if (results[1].meta.changes === 1) return response;
    } catch (error) {
      const latest = await db.prepare("SELECT revision FROM accounts WHERE id = ?").bind(accountId).first();
      if (latest?.revision !== before.revision) continue;
      throw error;
    }
  }
  throw new Error("sync-write-contention");
}

export async function listChanges(db, accountId, afterRevision, limit = 100) {
  const n = Math.min(500, Math.max(1, Math.trunc(limit)));
  const rows = await db.prepare("SELECT revision, entity_kind, entity_id, data_json FROM changes WHERE account_id = ? AND revision > ? ORDER BY revision LIMIT ?")
    .bind(accountId, afterRevision, n).all();
  return rows.results.map((row) => ({ revision: row.revision, kind: row.entity_kind, entityId: row.entity_id, delta: decode(row.data_json) }));
}
