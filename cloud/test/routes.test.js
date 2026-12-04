import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { getPlatformProxy } from "wrangler";
import { createHandler } from "../src/index.js";
import { createNonce, loginWithApple } from "../src/auth.js";

test("sync routes require a device token and bind operations to that device", async () => {
  const platform = await getPlatformProxy({ configPath: "./wrangler.jsonc", persist: false, remoteBindings: false });
  try {
    const db = platform.env.DB;
    for (const name of ["0001_initial.sql", "0002_auth.sql", "0003_pairing.sql", "0004_rate_limits.sql"]) {
      const sql = await readFile(new URL(`../migrations/${name}`, import.meta.url), "utf8");
      for (const statement of sql.split(";").map((part) => part.trim()).filter(Boolean)) await db.prepare(statement).run();
    }
    const now = Date.UTC(2026, 11, 4);
    const nonce = await createNonce(db, now);
    const session = await loginWithApple(db, { identityToken: "signed", nonce, deviceName: "iPhone", now, verify: async () => ({ sub: "owner", nonce }) });
    const handler = createHandler({ now: () => now });
    const call = (path, init = {}) => handler(new Request(`https://example.test${path}`, init), { DB: db });
    assert.equal((await call("/v1/snapshot")).status, 401);
    const headers = { Authorization: `Bearer ${session.accessToken}` };
    const snapshot = await (await call("/v1/snapshot", { headers })).json();
    assert.equal(snapshot.revision, 0);
    assert.equal(Object.hasOwn(snapshot.state.settings, "theme"), false);
    const badOperation = { opId: "op-1", deviceId: "another-device", baseRevision: 0, kind: "task.create", entityId: "task-1", payload: { title: "Test" } };
    assert.equal((await call("/v1/operations", { method: "POST", headers: { ...headers, "Content-Type": "application/json" }, body: JSON.stringify({ operations: [badOperation] }) })).status, 403);
    const operation = { ...badOperation, deviceId: session.deviceId };
    const response = await call("/v1/operations", { method: "POST", headers: { ...headers, "Content-Type": "application/json" }, body: JSON.stringify({ operations: [operation] }) });
    assert.equal(response.status, 200);
    assert.equal((await response.json()).results[0].status, "applied");
    assert.equal((await (await call("/v1/snapshot", { headers })).json()).state.tasks.length, 1);
    const desktopRequest = await call("/v1/auth/device", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ deviceName: "MacBook" }) });
    assert.equal(desktopRequest.status, 200);
    const pairing = await desktopRequest.json();
    assert.equal((await call("/v1/auth/token", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ deviceCode: pairing.deviceCode }) })).status, 428);
    const lookup = await call("/v1/auth/device/lookup", { method: "POST", headers: { ...headers, "Content-Type": "application/json" }, body: JSON.stringify({ userCode: pairing.userCode }) });
    assert.equal((await lookup.json()).deviceName, "MacBook");
    assert.equal((await call("/v1/auth/device/approve", { method: "POST", headers: { ...headers, "Content-Type": "application/json" }, body: JSON.stringify({ userCode: pairing.userCode }) })).status, 200);
    const paired = await (await call("/v1/auth/token", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ deviceCode: pairing.deviceCode }) })).json();
    assert.equal(typeof paired.accessToken, "string");
    const second = await call("/v1/auth/device/approve", { method: "POST", headers: { Authorization: `Bearer ${paired.accessToken}`, "Content-Type": "application/json" }, body: JSON.stringify({ userCode: pairing.userCode }) });
    assert.equal(second.status, 403);
    for (let index = 0; index < 3; index += 1) {
      assert.equal((await call("/v1/auth/device", { method: "POST", headers: { "Content-Type": "application/json", "CF-Connecting-IP": "203.0.113.1" }, body: JSON.stringify({ deviceName: "MacBook" }) })).status, 200);
    }
    assert.equal((await call("/v1/auth/device", { method: "POST", headers: { "Content-Type": "application/json", "CF-Connecting-IP": "203.0.113.1" }, body: JSON.stringify({ deviceName: "MacBook" }) })).status, 429);
    const deleteResponse = await call("/v1/account", { method: "DELETE", headers: { ...headers, "Content-Type": "application/json" }, body: JSON.stringify({ confirm: "DELETE" }) });
    assert.equal(deleteResponse.status, 200);
    assert.equal((await call("/v1/snapshot", { headers })).status, 401);
  } finally {
    await platform.dispose();
  }
});
