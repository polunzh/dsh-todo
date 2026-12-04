import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { getPlatformProxy } from "wrangler";
import { createAccount, loadAccount, commitOperation, listChanges } from "../src/db.js";

test("D1 keeps account data separate and records an operation atomically", async () => {
  const platform = await getPlatformProxy({ configPath: "./wrangler.jsonc", persist: false, remoteBindings: false });
  try {
    const db = platform.env.DB;
    const migration = await readFile(new URL("../migrations/0001_initial.sql", import.meta.url), "utf8");
    for (const sql of migration.split(";").map((part) => part.trim()).filter(Boolean)) {
      await db.prepare(sql).run();
    }
    const now = Date.UTC(2026, 11, 4, 9);
    await createAccount(db, { id: "account-alpha", appleSubject: "apple-alpha", now });
    await createAccount(db, { id: "account-bravo", appleSubject: "apple-bravo", now });
    const response = await commitOperation(db, "account-alpha", {
      opId: "operation-alpha", deviceId: "device-alpha", baseRevision: 0,
      kind: "task.create", entityId: "task-alpha", payload: { title: "Private task" },
    }, { now, today: "2026-12-04" });
    assert.equal(response.status, "applied");
    assert.equal((await loadAccount(db, "account-alpha")).state.tasks.length, 1);
    assert.equal((await loadAccount(db, "account-bravo")).state.tasks.length, 0);
    const changes = await listChanges(db, "account-alpha", 0, 20);
    assert.equal(changes.length, 1);
    assert.equal(changes[0].revision, 1);

    const concurrent = await Promise.all([
      commitOperation(db, "account-alpha", {
        opId: "operation-bravo", deviceId: "device-alpha", baseRevision: 1,
        kind: "task.create", entityId: "task-bravo", payload: { title: "From phone" },
      }, { now, today: "2026-12-04" }),
      commitOperation(db, "account-alpha", {
        opId: "operation-charlie", deviceId: "device-bravo", baseRevision: 1,
        kind: "task.create", entityId: "task-charlie", payload: { title: "From desktop" },
      }, { now, today: "2026-12-04" }),
    ]);
    assert.deepEqual(concurrent.map((result) => result.status), ["applied", "applied"]);
    assert.equal((await loadAccount(db, "account-alpha")).state.tasks.length, 3);
    assert.equal((await loadAccount(db, "account-alpha")).revision, 3);
  } finally {
    await platform.dispose();
  }
});
