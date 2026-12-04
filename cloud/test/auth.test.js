import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { getPlatformProxy } from "wrangler";
import { createNonce, loginWithApple, authenticate, rotateRefresh, revokeDevice, createPairing, lookupPairing, approvePairing, rejectPairing, redeemPairing } from "../src/auth.js";

async function database() {
  const platform = await getPlatformProxy({ configPath: "./wrangler.jsonc", persist: false, remoteBindings: false });
  for (const name of ["0001_initial.sql", "0002_auth.sql", "0003_pairing.sql"]) {
    const migration = await readFile(new URL(`../migrations/${name}`, import.meta.url), "utf8");
    for (const sql of migration.split(";").map((part) => part.trim()).filter(Boolean)) await platform.env.DB.prepare(sql).run();
  }
  return platform;
}

test("Apple login consumes nonce and issues revocable account-scoped tokens", async () => {
  const platform = await database();
  try {
    const db = platform.env.DB;
    const now = Date.UTC(2026, 11, 4);
    const nonce = await createNonce(db, now);
    await assert.rejects(loginWithApple(db, { identityToken: "invalid", nonce, deviceName: "iPhone", now, verify: async () => { throw new Error("bad signature"); } }), /invalid-apple-token/);
    const verify = async () => ({ sub: "apple-sub-1", nonce });
    const login = await loginWithApple(db, { identityToken: "signed", nonce, deviceName: "iPhone", now, verify });
    assert.equal(typeof login.accessToken, "string");
    assert.equal((await authenticate(db, login.accessToken, now)).accountId, login.accountId);
    await assert.rejects(loginWithApple(db, { identityToken: "signed", nonce, deviceName: "iPhone", now, verify }), /nonce/);
    const next = await rotateRefresh(db, login.refreshToken, now + 1000);
    assert.equal((await authenticate(db, login.accessToken, now + 1000)), null);
    assert.equal((await authenticate(db, next.accessToken, now + 1000)).accountId, login.accountId);
    await assert.rejects(rotateRefresh(db, login.refreshToken, now + 2000), /reused/);
    assert.equal(await authenticate(db, next.accessToken, now + 2000), null);
    const nonce2 = await createNonce(db, now + 3000);
    const login2 = await loginWithApple(db, { identityToken: "signed", nonce: nonce2, deviceName: "Second iPhone", now: now + 3000, verify: async () => ({ sub: "apple-sub-1", nonce: nonce2 }) });
    assert.equal(login2.accountId, login.accountId);
    await revokeDevice(db, login2.accountId, login2.deviceId, now + 4000);
    assert.equal(await authenticate(db, login2.accessToken, now + 4000), null);
  } finally {
    await platform.dispose();
  }
});

test("desktop pairing needs phone approval and can be redeemed once", async () => {
  const platform = await database();
  try {
    const db = platform.env.DB;
    const now = Date.UTC(2026, 11, 4);
    const nonce = await createNonce(db, now);
    const phone = await loginWithApple(db, { identityToken: "signed", nonce, deviceName: "iPhone", now, verify: async () => ({ sub: "owner", nonce }) });
    const pair = await createPairing(db, "MacBook", now);
    await assert.rejects(redeemPairing(db, pair.deviceCode, now), /pending/);
    assert.equal((await lookupPairing(db, phone.accountId, pair.userCode, now)).deviceName, "MacBook");
    await assert.rejects(approvePairing(db, phone.accountId, "000000", now), /invalid-user-code/);
    await approvePairing(db, phone.accountId, pair.userCode, now);
    const desktop = await redeemPairing(db, pair.deviceCode, now + 1000);
    assert.equal(desktop.accountId, phone.accountId);
    assert.equal((await authenticate(db, desktop.accessToken, now + 1000)).deviceId, desktop.deviceId);
    await assert.rejects(redeemPairing(db, pair.deviceCode, now + 2000), /already-used/);
    const expired = await createPairing(db, "Old Mac", now);
    await assert.rejects(approvePairing(db, phone.accountId, expired.userCode, now + 601_000), /expired/);
    const rejected = await createPairing(db, "Unknown Mac", now);
    await rejectPairing(db, phone.accountId, rejected.userCode, now);
    await assert.rejects(redeemPairing(db, rejected.deviceCode, now + 1000), /already-used/);
  } finally { await platform.dispose(); }
});
