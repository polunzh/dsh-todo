import test from "node:test";
import assert from "node:assert/strict";
import { CloudSyncClient } from "../lib/sync/cloud-client.js";
import { MacKeychainCredentialStore } from "../lib/sync/keychain.js";
import { ensureStateBackup } from "../lib/sync/backup.js";
import { mkdtempSync, readFileSync, writeFileSync, readdirSync, statSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

test("desktop pairing waits for phone approval and stores credentials", async () => {
  let saved = null;
  let polls = 0;
  const calls = [];
  const client = new CloudSyncClient({
    baseUrl: "https://example.test",
    ensureBackup: () => null,
    credentialStore: { get: () => saved, set: (value) => { saved = value; }, clear: () => { saved = null; } },
    fetchImpl: async (url, options) => {
      calls.push([url, options]);
      if (url.endsWith("/v1/auth/device")) return Response.json({ deviceCode: "secret-code", userCode: "482913", expiresIn: 600, interval: 5 });
      if (url.endsWith("/v1/auth/token")) {
        polls += 1;
        if (polls === 1) return Response.json({ error: "pairing-pending" }, { status: 428 });
        return Response.json({ accountId: "account-1", deviceId: "device-1", accessToken: "access", refreshToken: "refresh" });
      }
      return Response.json({ revision: 1, state: { tasks: [] } });
    },
  });
  assert.equal((await client.startPairing("MacBook")).userCode, "482913");
  assert.deepEqual(await client.pollPairing(), { status: "pending" });
  assert.equal((await client.pollPairing()).status, "paired");
  assert.equal(client.status.paired, true);
  assert.equal((await client.snapshot()).revision, 1);
  assert.equal(calls.at(-1)[1].headers.authorization, "Bearer access");
  await client.unpair();
  assert.equal(client.status.paired, false);
  assert.equal(calls.at(-1)[0], "https://example.test/v1/devices/device-1");
});

test("Keychain adapter passes credentials through stdin instead of command arguments", () => {
  const calls = [];
  const store = new MacKeychainCredentialStore({ execute: (binary, args, options) => {
    calls.push({ binary, args, options });
    return args[0] === "find-generic-password" ? '{"accessToken":"secret"}\n' : "";
  } });
  store.set({ accessToken: "secret" });
  assert.equal(calls[0].binary, "/usr/bin/security");
  assert.equal(calls[0].args.includes("secret"), false);
  assert.equal(calls[0].options.input.includes("secret"), true);
  assert.equal(store.get().accessToken, "secret");
});

test("pairing preserves an exact private copy of the existing state before requesting a code", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "todo-backup-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const source = '{"version":2,"tasks":[{"title":"原始任务"}]}\n';
  writeFileSync(join(dir, "state.json"), source);
  const backup = ensureStateBackup({ dataDir: dir });
  assert.equal(readFileSync(backup.path, "utf8"), source);
  assert.equal(statSync(backup.path).mode & 0o777, 0o600);
  assert.equal(ensureStateBackup({ dataDir: dir }).path, backup.path);
  assert.equal(readdirSync(join(dir, "backups")).length, 1);

  let requested = false;
  const client = new CloudSyncClient({
    ensureBackup: () => { assert.equal(readFileSync(backup.path, "utf8"), source); },
    fetchImpl: async () => { requested = true; return Response.json({ deviceCode: "secret", userCode: "482913", expiresIn: 600 }); },
  });
  await client.startPairing("MacBook");
  assert.equal(requested, true);
});

test("pairing stops when the local backup fails", async () => {
  let requested = false;
  const client = new CloudSyncClient({
    ensureBackup: () => { throw new Error("backup failed"); },
    fetchImpl: async () => { requested = true; return Response.json({}); },
  });
  await assert.rejects(client.startPairing("MacBook"), /backup failed/);
  assert.equal(requested, false);
});

test("desktop import previews and commits the backed-up local state", async () => {
  const state = { version: 2, tasks: [], projects: [], sessions: [], settings: {} };
  const order = [];
  const client = new CloudSyncClient({
    credentialStore: { get: () => ({ accountId: "account", deviceId: "desktop", accessToken: "access" }) },
    ensureBackup: () => { order.push("backup"); },
    readLocalState: () => state,
    fetchImpl: async (url, options) => {
      order.push(url.endsWith("/preview") ? "preview" : "commit");
      assert.deepEqual(JSON.parse(options.body).state, state);
      if (url.endsWith("/preview")) return Response.json({ previewToken: "preview-1", local: { tasks: 0 } });
      assert.equal(JSON.parse(options.body).previewToken, "preview-1");
      assert.equal(JSON.parse(options.body).mode, "merge");
      return Response.json({ revision: 1, status: "applied" });
    },
  });
  assert.equal((await client.previewLocalImport()).previewToken, "preview-1");
  assert.equal((await client.commitLocalImport("preview-1", "merge")).revision, 1);
  assert.deepEqual(order, ["backup", "preview", "backup", "commit"]);
});
