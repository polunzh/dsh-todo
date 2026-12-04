import { createNonce, loginWithApple, authenticate, rotateRefresh, revokeDevice, createPairing, lookupPairing, approvePairing, rejectPairing, redeemPairing } from "./auth.js";
import { loadAccount, commitOperation, listChanges } from "./db.js";
import { allowRequest } from "./rate-limit.js";
import { previewStateImport, commitStateImport } from "./import.js";

const json = (value, status = 200) => Response.json(value, { status, headers: { "Cache-Control": "no-store" } });
const sharedSettings = ["focusMinutes", "shortBreakMinutes", "longBreakMinutes", "longBreakEvery", "autoStartNext", "dailyGoal", "funWidget"];
function accountState(state) {
  return { ...state, settings: Object.fromEntries(sharedSettings.map((key) => [key, state.settings[key]])) };
}

async function bodyOf(request, maxLength = 256_000) {
  if (!request.headers.get("Content-Type")?.startsWith("application/json")) throw new Error("invalid-content-type");
  const text = await request.text();
  if (new TextEncoder().encode(text).length > maxLength) throw new Error("body-too-large");
  try { return JSON.parse(text); } catch { throw new Error("invalid-json"); }
}

function failure(error) {
  const code = error?.code ?? error?.message ?? "internal-error";
  if (["not-found", "account-not-found"].includes(code)) return json({ error: code }, 404);
  if (code === "pairing-pending") return json({ error: code }, 428);
  if (code === "pairing-locked") return json({ error: code }, 429);
  if (["deleted", "sync-write-contention", "refresh-token-reused", "preview-stale", "import-conflicts"].includes(code)) return json({ error: code }, 409);
  if (["invalid-body", "invalid-content-type", "body-too-large", "invalid-json", "invalid-device-name", "invalid-nonce", "invalid-apple-token", "invalid-refresh-token", "expired-refresh-token", "op-id-reused", "invalid-device-code", "invalid-user-code", "pairing-expired", "pairing-already-used", "invalid-import", "invalid-import-preview", "import-limit"].includes(code)) return json({ error: code }, 400);
  return json({ error: "internal-error" }, 500);
}

export function createHandler({ now = Date.now } = {}) {
  return async (request, env) => {
    const { pathname: path, searchParams } = new URL(request.url);
    const time = now();
    try {
      if (request.method === "GET" && path === "/health") return json({ ok: true, service: "dsh-todo-cloud" });
      if (!env?.DB) return json({ error: "service-unavailable" }, 503);
      const allowed = (scope, maximum) => allowRequest(env.DB, scope, request.headers.get("CF-Connecting-IP") ?? "local", time, maximum);
      if (request.method === "POST" && path === "/v1/auth/nonce") {
        if (!await allowed("nonce", 10)) return json({ error: "rate-limited" }, 429);
        return json({ nonce: await createNonce(env.DB, time), expiresIn: 600 });
      }
      if (request.method === "POST" && path === "/v1/auth/apple") {
        if (!await allowed("apple", 10)) return json({ error: "rate-limited" }, 429);
        if (!env.APPLE_APP_ID) return json({ error: "service-unavailable" }, 503);
        return json(await loginWithApple(env.DB, { ...await bodyOf(request), audience: env.APPLE_APP_ID, now: time }));
      }
      if (request.method === "POST" && path === "/v1/auth/refresh") {
        if (!await allowed("refresh", 20)) return json({ error: "rate-limited" }, 429);
        return json(await rotateRefresh(env.DB, (await bodyOf(request)).refreshToken, time));
      }
      if (request.method === "POST" && path === "/v1/auth/device") {
        if (!await allowed("device", 3)) return json({ error: "rate-limited" }, 429);
        return json(await createPairing(env.DB, (await bodyOf(request)).deviceName, time));
      }
      if (request.method === "POST" && path === "/v1/auth/token") {
        if (!await allowed("token", 30)) return json({ error: "rate-limited" }, 429);
        return json(await redeemPairing(env.DB, (await bodyOf(request)).deviceCode, time));
      }

      const token = /^Bearer ([a-f0-9]{64})$/.exec(request.headers.get("Authorization") ?? "")?.[1];
      const identity = token && await authenticate(env.DB, token, time);
      if (!identity) return json({ error: "unauthorized" }, 401);
      const { accountId, deviceId } = identity;
      if (request.method === "POST" && path === "/v1/auth/device/lookup") {
        if (identity.kind !== "phone") return json({ error: "phone-required" }, 403);
        return json(await lookupPairing(env.DB, accountId, (await bodyOf(request)).userCode, time));
      }
      if (request.method === "POST" && path === "/v1/auth/device/approve") {
        if (identity.kind !== "phone") return json({ error: "phone-required" }, 403);
        return json(await approvePairing(env.DB, accountId, (await bodyOf(request)).userCode, time));
      }
      if (request.method === "POST" && path === "/v1/auth/device/reject") {
        if (identity.kind !== "phone") return json({ error: "phone-required" }, 403);
        return json(await rejectPairing(env.DB, accountId, (await bodyOf(request)).userCode, time));
      }
      if (request.method === "GET" && path === "/v1/snapshot") {
        const account = await loadAccount(env.DB, accountId);
        return account ? json({ revision: account.revision, state: accountState(account.state), timer: account.timer, serverNow: time }) : json({ error: "account-not-found" }, 404);
      }
      if (request.method === "GET" && path === "/v1/changes") {
        const after = Number(searchParams.get("after"));
        const limit = Number(searchParams.get("limit") ?? 100);
        if (!Number.isSafeInteger(after) || after < 0 || !Number.isSafeInteger(limit) || limit < 1 || limit > 500) return json({ error: "invalid-query" }, 400);
        const changes = await listChanges(env.DB, accountId, after, limit);
        const account = await env.DB.prepare("SELECT revision FROM accounts WHERE id = ?").bind(accountId).first();
        const nextRevision = changes.at(-1)?.revision ?? after;
        return json({ changes, nextRevision, hasMore: nextRevision < account.revision, serverNow: time });
      }
      if (request.method === "POST" && path === "/v1/import/preview") {
        if (identity.kind !== "desktop") return json({ error: "desktop-required" }, 403);
        const body = await bodyOf(request, 12_000_000);
        return json(await previewStateImport(env.DB, accountId, deviceId, body?.state, time));
      }
      if (request.method === "POST" && path === "/v1/import/commit") {
        if (identity.kind !== "desktop") return json({ error: "desktop-required" }, 403);
        const body = await bodyOf(request, 12_000_000);
        return json(await commitStateImport(env.DB, accountId, deviceId, body, time));
      }
      if (request.method === "POST" && path === "/v1/operations") {
        const { operations } = await bodyOf(request);
        if (!Array.isArray(operations) || operations.length < 1 || operations.length > 50) return json({ error: "invalid-operations" }, 400);
        if (operations.some((operation) => operation?.deviceId !== deviceId)) return json({ error: "device-mismatch" }, 403);
        const results = [];
        for (const operation of operations) {
          results.push(await commitOperation(env.DB, accountId, operation, { now: time }));
          if (!["applied", "duplicate"].includes(results.at(-1).status)) break;
        }
        return json({ results, serverNow: time });
      }
      if (request.method === "GET" && path === "/v1/export") {
        const account = await loadAccount(env.DB, accountId);
        return account ? json({ ...accountState(account.state), version: 2 }) : json({ error: "account-not-found" }, 404);
      }
      if (request.method === "GET" && path === "/v1/devices") {
        const rows = await env.DB.prepare("SELECT id, name, kind, created_at, last_seen_at FROM devices WHERE account_id = ? AND revoked_at IS NULL ORDER BY created_at")
          .bind(accountId).all();
        return json({ devices: rows.results.map(({ id, name, kind, created_at, last_seen_at }) => ({ id, name, kind, createdAt: created_at, lastSeenAt: last_seen_at })) });
      }
      const devicePath = /^\/v1\/devices\/([a-f0-9-]{36})$/.exec(path);
      if (request.method === "DELETE" && devicePath) {
        const result = await revokeDevice(env.DB, accountId, devicePath[1], time);
        return result.meta.changes ? json({ revoked: true }) : json({ error: "not-found" }, 404);
      }
      if (request.method === "DELETE" && path === "/v1/account") {
        if ((await bodyOf(request)).confirm !== "DELETE") return json({ error: "confirmation-required" }, 400);
        await env.DB.prepare("DELETE FROM accounts WHERE id = ?").bind(accountId).run();
        return json({ deleted: true });
      }
      return json({ error: "not-found" }, 404);
    } catch (error) { return failure(error); }
  };
}

export default { fetch: createHandler() };
