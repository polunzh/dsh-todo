import { loadAccount } from "./db.js";
import { previewImport } from "./import-plan.js";

const TTL = 10 * 60 * 1000;
const RESULT_TTL = 30 * 24 * 60 * 60 * 1000;
const SHARED_SETTINGS = ["focusMinutes", "shortBreakMinutes", "longBreakMinutes", "longBreakEvery", "autoStartNext", "dailyGoal", "funWidget"];

function fail(code) { throw new Error(code); }

async function digest(state) {
  const data = new TextEncoder().encode(JSON.stringify(state));
  const bytes = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function chunks(items) {
  const result = [];
  let current = [];
  let size = 2;
  for (const item of items) {
    const encoded = JSON.stringify(item);
    if (current.length && size + encoded.length + 1 > 60_000) {
      result.push(JSON.stringify(current));
      current = [];
      size = 2;
    }
    current.push(item);
    size += encoded.length + 1;
  }
  if (current.length) result.push(JSON.stringify(current));
  return result;
}

export async function previewStateImport(db, accountId, deviceId, state, now = Date.now()) {
  const account = await loadAccount(db, accountId);
  if (!account) fail("account-not-found");
  const preview = previewImport(state, account.state, { cloudIsNew: account.revision === 0 });
  const previewToken = crypto.randomUUID();
  await db.prepare("DELETE FROM import_previews WHERE expires_at <= ?").bind(now).run();
  await db.prepare("INSERT INTO import_previews (token, account_id, device_id, base_revision, source_hash, expires_at) VALUES (?, ?, ?, ?, ?, ?)")
    .bind(previewToken, accountId, deviceId, account.revision, await digest(state), now + TTL).run();
  return { ...preview, revision: account.revision, previewToken };
}

export async function commitStateImport(db, accountId, deviceId, body, now = Date.now()) {
  if (!body || typeof body !== "object" || Array.isArray(body)) fail("invalid-import");
  const { state, previewToken, mode } = body;
  if (typeof previewToken !== "string" || !["merge", "adopt-cloud"].includes(mode)) fail("invalid-import");
  const saved = await db.prepare("SELECT base_revision, source_hash, expires_at, consumed_at, committed_revision, mode FROM import_previews WHERE token = ? AND account_id = ? AND device_id = ?")
    .bind(previewToken, accountId, deviceId).first();
  if (!saved || saved.expires_at <= now || saved.source_hash !== await digest(state)) fail("invalid-import-preview");
  if (saved.consumed_at !== null) {
    if (saved.mode !== mode) fail("invalid-import-preview");
    return { revision: saved.committed_revision, status: "duplicate" };
  }
  const account = await loadAccount(db, accountId);
  if (!account || account.revision !== saved.base_revision) fail("preview-stale");
  const preview = previewImport(state, account.state, { cloudIsNew: account.revision === 0 });
  if (mode === "merge" && preview.conflicts.length) fail("import-conflicts");
  if (mode === "adopt-cloud") {
    const result = await db.prepare("UPDATE import_previews SET consumed_at = ?, committed_revision = ?, mode = ?, expires_at = ? WHERE token = ? AND consumed_at IS NULL AND EXISTS (SELECT 1 FROM accounts WHERE id = ? AND revision = ?)")
      .bind(now, account.revision, mode, now + RESULT_TTL, previewToken, accountId, account.revision).run();
    if (result.meta.changes !== 1) fail("preview-stale");
    return { revision: account.revision, status: "applied" };
  }

  const revision = account.revision + 1;
  const statements = [];
  for (const [table, items] of [["projects", state.projects], ["tasks", state.tasks], ["sessions", state.sessions]]) {
    for (const chunk of chunks(items)) {
      const sql = table === "sessions"
        ? "INSERT OR IGNORE INTO sessions (account_id, id, started_at, data_json) SELECT ?, json_extract(value, '$.id'), json_extract(value, '$.startedAt'), value FROM json_each(?) WHERE EXISTS (SELECT 1 FROM accounts WHERE id = ? AND revision = ?) AND EXISTS (SELECT 1 FROM import_previews WHERE token = ? AND consumed_at IS NULL)"
        : `INSERT OR IGNORE INTO ${table} (account_id, id, data_json) SELECT ?, json_extract(value, '$.id'), value FROM json_each(?) WHERE EXISTS (SELECT 1 FROM accounts WHERE id = ? AND revision = ?) AND EXISTS (SELECT 1 FROM import_previews WHERE token = ? AND consumed_at IS NULL)`;
      statements.push(db.prepare(sql).bind(accountId, chunk, accountId, account.revision, previewToken));
      if (table !== "sessions") {
        statements.push(db.prepare("INSERT OR IGNORE INTO field_revisions (account_id, entity_kind, entity_id, field, revision) SELECT ?, ?, json_extract(item.value, '$.id'), field.key, ? FROM json_each(?) AS item, json_each(item.value) AS field WHERE field.key != 'id' AND EXISTS (SELECT 1 FROM accounts WHERE id = ? AND revision = ?) AND EXISTS (SELECT 1 FROM import_previews WHERE token = ? AND consumed_at IS NULL)")
          .bind(accountId, table === "tasks" ? "task" : "project", revision, chunk, accountId, account.revision, previewToken));
      }
    }
  }
  const mergedSettings = { ...account.state.settings };
  if (account.revision === 0) {
    for (const key of SHARED_SETTINGS) mergedSettings[key] = state.settings[key];
    const shared = Object.fromEntries(SHARED_SETTINGS.map((key) => [key, state.settings[key]]));
    statements.push(db.prepare("INSERT OR IGNORE INTO field_revisions (account_id, entity_kind, entity_id, field, revision) SELECT ?, 'settings', 'account', key, ? FROM json_each(?) WHERE EXISTS (SELECT 1 FROM accounts WHERE id = ? AND revision = ?) AND EXISTS (SELECT 1 FROM import_previews WHERE token = ? AND consumed_at IS NULL)")
      .bind(accountId, revision, JSON.stringify(shared), accountId, account.revision, previewToken));
  }
  const accountUpdateIndex = statements.length;
  statements.push(db.prepare("UPDATE accounts SET revision = ?, settings_json = ?, updated_at = ? WHERE id = ? AND revision = ? AND EXISTS (SELECT 1 FROM import_previews WHERE token = ? AND consumed_at IS NULL)")
    .bind(revision, JSON.stringify(mergedSettings), now, accountId, account.revision, previewToken));
  statements.push(db.prepare("INSERT INTO changes (account_id, revision, entity_kind, entity_id, data_json) SELECT ?, ?, 'import', ?, ? WHERE EXISTS (SELECT 1 FROM accounts WHERE id = ? AND revision = ?) AND NOT EXISTS (SELECT 1 FROM changes WHERE account_id = ? AND revision = ?) AND EXISTS (SELECT 1 FROM import_previews WHERE token = ? AND consumed_at IS NULL)")
    .bind(accountId, revision, previewToken, JSON.stringify({ reset: true }), accountId, revision, accountId, revision, previewToken));
  statements.push(db.prepare("UPDATE import_previews SET consumed_at = ?, committed_revision = ?, mode = 'merge', expires_at = ? WHERE token = ? AND consumed_at IS NULL AND EXISTS (SELECT 1 FROM changes WHERE account_id = ? AND revision = ? AND entity_kind = 'import' AND entity_id = ?)")
    .bind(now, revision, now + RESULT_TTL, previewToken, accountId, revision, previewToken));
  const results = await db.batch(statements);
  if (results[accountUpdateIndex].meta.changes !== 1) fail("preview-stale");
  return { revision, status: "applied" };
}
