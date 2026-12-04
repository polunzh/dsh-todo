import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { getPlatformProxy } from "wrangler";
import { emptyState, createTask } from "../../lib/domain/store.js";
import { createHandler } from "../src/index.js";
import { createNonce, loginWithApple, createPairing, approvePairing, redeemPairing } from "../src/auth.js";
import { createAccount, loadAccount } from "../src/db.js";
import { previewStateImport, commitStateImport } from "../src/import.js";

test("desktop import previews, commits once, and rejects a stale preview", async () => {
  const platform = await getPlatformProxy({ configPath: "./wrangler.jsonc", persist: false, remoteBindings: false });
  try {
    const db = platform.env.DB;
    for (const name of ["0001_initial.sql", "0002_auth.sql", "0003_pairing.sql", "0004_rate_limits.sql", "0005_import_previews.sql"]) {
      const sql = await readFile(new URL(`../migrations/${name}`, import.meta.url), "utf8");
      for (const statement of sql.split(";").map((part) => part.trim()).filter(Boolean)) await db.prepare(statement).run();
    }
    const now = Date.UTC(2026, 11, 4);
    const nonce = await createNonce(db, now);
    const phone = await loginWithApple(db, { identityToken: "signed", nonce, deviceName: "iPhone", now, verify: async () => ({ sub: "owner", nonce }) });
    const pair = await createPairing(db, "MacBook", now);
    await approvePairing(db, phone.accountId, pair.userCode, now);
    const desktop = await redeemPairing(db, pair.deviceCode, now);
    const handler = createHandler({ now: () => now });
    const call = (path, token, body) => handler(new Request(`https://example.test${path}`, {
      method: body ? "POST" : "GET",
      headers: { Authorization: `Bearer ${token}`, ...(body ? { "Content-Type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    }), { DB: db });
    const local = emptyState();
    local.settings.focusMinutes = 45;
    createTask({ id: "task-local", title: "From Mac" }, { state: local, now });
    assert.equal((await call("/v1/import/preview", phone.accessToken, { state: local })).status, 403);
    const previewResponse = await call("/v1/import/preview", desktop.accessToken, { state: local });
    assert.equal(previewResponse.status, 200);
    const preview = await previewResponse.json();
    assert.equal(preview.local.tasks, 1);
    assert.equal(preview.revision, 0);
    const commitBody = { state: local, previewToken: preview.previewToken, mode: "merge" };
    const committed = await call("/v1/import/commit", desktop.accessToken, commitBody);
    assert.equal(committed.status, 200);
    assert.equal((await committed.json()).revision, 1);
    assert.equal((await (await call("/v1/import/commit", desktop.accessToken, commitBody)).json()).revision, 1);
    const snapshot = await (await call("/v1/snapshot", desktop.accessToken)).json();
    assert.equal(snapshot.state.tasks[0].title, "From Mac");
    assert.equal(snapshot.state.settings.focusMinutes, 45);
    const stalePatch = { opId: "stale-import-edit", deviceId: phone.deviceId, baseRevision: 0,
      kind: "task.patch", entityId: "task-local", payload: { fields: { title: "Older title" } } };
    const patchReply = await (await call("/v1/operations", phone.accessToken, { operations: [stalePatch] })).json();
    assert.equal(patchReply.results[0].status, "conflict");
    const staleSettings = { opId: "stale-import-settings", deviceId: phone.deviceId, baseRevision: 0,
      kind: "settings.patch", entityId: "account", payload: { fields: { focusMinutes: 25 } } };
    const settingsReply = await (await call("/v1/operations", phone.accessToken, { operations: [staleSettings] })).json();
    assert.equal(settingsReply.results[0].status, "conflict");

    const another = emptyState();
    createTask({ id: "task-other", title: "Another" }, { state: another, now });
    const secondPreview = await (await call("/v1/import/preview", desktop.accessToken, { state: another })).json();
    const operation = { opId: "after-preview", deviceId: phone.deviceId, baseRevision: 1, kind: "task.create", entityId: "task-phone", payload: { title: "Phone" } };
    assert.equal((await call("/v1/operations", phone.accessToken, { operations: [operation] })).status, 200);
    const stale = await call("/v1/import/commit", desktop.accessToken, { state: another, previewToken: secondPreview.previewToken, mode: "merge" });
    assert.equal(stale.status, 409);
    assert.equal((await stale.json()).error, "preview-stale");

    const conflicting = structuredClone(local);
    conflicting.tasks[0].title = "Edited on Mac";
    const conflictPreview = await (await call("/v1/import/preview", desktop.accessToken, { state: conflicting })).json();
    assert.equal(conflictPreview.conflicts[0].fields[0].field, "title");
    const conflictBody = { state: conflicting, previewToken: conflictPreview.previewToken, mode: "merge" };
    const conflictCommit = await call("/v1/import/commit", desktop.accessToken, conflictBody);
    assert.equal(conflictCommit.status, 409);
    assert.equal((await conflictCommit.json()).error, "import-conflicts");
    const adoptBody = { ...conflictBody, mode: "adopt-cloud" };
    assert.equal((await (await call("/v1/import/commit", desktop.accessToken, adoptBody)).json()).status, "applied");
    assert.equal((await (await call("/v1/import/commit", desktop.accessToken, adoptBody)).json()).status, "duplicate");
    assert.equal((await (await call("/v1/snapshot", desktop.accessToken)).json()).state.tasks[0].title, "From Mac");

    const raceA = emptyState();
    const raceB = emptyState();
    raceA.settings.focusMinutes = 45;
    raceB.settings.focusMinutes = 45;
    createTask({ id: "race-alpha", title: "Alpha" }, { state: raceA, now });
    createTask({ id: "race-bravo", title: "Bravo" }, { state: raceB, now });
    const [previewA, previewB] = await Promise.all([
      call("/v1/import/preview", desktop.accessToken, { state: raceA }).then((response) => response.json()),
      call("/v1/import/preview", desktop.accessToken, { state: raceB }).then((response) => response.json()),
    ]);
    const raceResults = await Promise.all([
      call("/v1/import/commit", desktop.accessToken, { state: raceA, previewToken: previewA.previewToken, mode: "merge" }),
      call("/v1/import/commit", desktop.accessToken, { state: raceB, previewToken: previewB.previewToken, mode: "merge" }),
    ]);
    assert.deepEqual(raceResults.map((response) => response.status).sort(), [200, 409]);
    const titles = (await (await call("/v1/snapshot", desktop.accessToken)).json()).state.tasks.map((item) => item.title);
    assert.equal(titles.includes("Alpha") !== titles.includes("Bravo"), true);
  } finally {
    await platform.dispose();
  }
});

test("import commits the full supported task and session counts atomically", async () => {
  const platform = await getPlatformProxy({ configPath: "./wrangler.jsonc", persist: false, remoteBindings: false });
  try {
    const db = platform.env.DB;
    for (const name of ["0001_initial.sql", "0005_import_previews.sql"]) {
      const sql = await readFile(new URL(`../migrations/${name}`, import.meta.url), "utf8");
      for (const statement of sql.split(";").map((part) => part.trim()).filter(Boolean)) await db.prepare(statement).run();
    }
    const now = Date.UTC(2026, 11, 4);
    await createAccount(db, { id: "large-account", appleSubject: "large-subject", now });
    const local = emptyState();
    const template = createTask({ id: "task-template", title: "Task" }, { state: local, now });
    local.tasks = Array.from({ length: 5_000 }, (_, index) => ({ ...template, id: `task-${index}` }));
    local.sessions = Array.from({ length: 10_000 }, (_, index) => ({
      id: `session-${index}`, taskId: null, kind: "focus", startedAt: now + index * 60_000,
      endedAt: now + index * 60_000 + 1_500_000, minutes: 25, completed: true,
    }));
    const preview = await previewStateImport(db, "large-account", "desktop-large", local, now);
    assert.equal(preview.merged.tasks, 5_000);
    assert.equal(preview.merged.sessions, 10_000);
    const result = await commitStateImport(db, "large-account", "desktop-large", {
      state: local, previewToken: preview.previewToken, mode: "merge",
    }, now);
    assert.equal(result.revision, 1);
    const loaded = await loadAccount(db, "large-account");
    assert.equal(loaded.state.tasks.length, 5_000);
    assert.equal(loaded.state.sessions.length, 10_000);
  } finally {
    await platform.dispose();
  }
});
