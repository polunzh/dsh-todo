import test from "node:test";
import assert from "node:assert/strict";
import { CloudSyncClient } from "../lib/sync/cloud-client.js";
import { MacKeychainCredentialStore } from "../lib/sync/keychain.js";

test("desktop pairing waits for phone approval and stores credentials", async () => {
  let saved = null;
  let polls = 0;
  const calls = [];
  const client = new CloudSyncClient({
    baseUrl: "https://example.test",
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
