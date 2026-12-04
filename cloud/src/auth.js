import { createRemoteJWKSet, jwtVerify } from "jose";
import { createAccount } from "./db.js";

const APPLE_KEYS = createRemoteJWKSet(new URL("https://appleid.apple.com/auth/keys"));
const ACCESS_LIFETIME = 30 * 60 * 1000;
const REFRESH_LIFETIME = 90 * 24 * 60 * 60 * 1000;
const NONCE_LIFETIME = 10 * 60 * 1000;

function randomToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return Array.from(bytes, (value) => value.toString(16).padStart(2, "0")).join("");
}

async function hash(value) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(bytes), (part) => part.toString(16).padStart(2, "0")).join("");
}

export async function verifyAppleIdentityToken(identityToken, audience) {
  if (!audience || typeof identityToken !== "string") throw new Error("invalid-apple-token");
  const { payload } = await jwtVerify(identityToken, APPLE_KEYS, {
    issuer: "https://appleid.apple.com",
    audience,
    algorithms: ["RS256"],
    requiredClaims: ["sub", "nonce", "iat", "exp"],
  });
  if (typeof payload.sub !== "string" || !payload.sub || typeof payload.nonce !== "string") {
    throw new Error("invalid-apple-token");
  }
  return payload;
}

export async function createNonce(db, now = Date.now()) {
  const nonce = randomToken();
  await db.prepare("INSERT INTO login_nonces (nonce_hash, expires_at) VALUES (?, ?)")
    .bind(await hash(nonce), now + NONCE_LIFETIME).run();
  return nonce;
}

async function consumeNonce(db, nonce, now) {
  if (typeof nonce !== "string" || nonce.length !== 64) throw new Error("invalid-nonce");
  const result = await db.prepare("UPDATE login_nonces SET used_at = ? WHERE nonce_hash = ? AND used_at IS NULL AND expires_at > ?")
    .bind(now, await hash(nonce), now).run();
  if (result.meta.changes !== 1) throw new Error("invalid-nonce");
}

async function issueTokens(db, accountId, deviceId, deviceName, now) {
  const accessToken = randomToken();
  const refreshToken = randomToken();
  await db.prepare("INSERT INTO devices (account_id, id, name, refresh_hash, expires_at, access_hash, access_expires_at, created_at, last_seen_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)")
    .bind(accountId, deviceId, deviceName, await hash(refreshToken), now + REFRESH_LIFETIME,
      await hash(accessToken), now + ACCESS_LIFETIME, now, now).run();
  return { accountId, deviceId, accessToken, refreshToken, expiresIn: ACCESS_LIFETIME / 1000 };
}

export async function loginWithApple(db, { identityToken, nonce, deviceName, audience, now = Date.now(), verify = (token) => verifyAppleIdentityToken(token, audience) }) {
  if (typeof deviceName !== "string" || !deviceName.trim() || deviceName.length > 80) throw new Error("invalid-device-name");
  const claims = await verify(identityToken);
  if (claims?.nonce !== nonce || typeof claims?.sub !== "string" || !claims.sub) throw new Error("invalid-nonce");
  await consumeNonce(db, nonce, now);
  let account = await db.prepare("SELECT id FROM accounts WHERE apple_subject = ?").bind(claims.sub).first();
  if (!account) {
    const id = crypto.randomUUID();
    try {
      await createAccount(db, { id, appleSubject: claims.sub, now });
      account = { id };
    } catch (error) {
      account = await db.prepare("SELECT id FROM accounts WHERE apple_subject = ?").bind(claims.sub).first();
      if (!account) throw error;
    }
  }
  return issueTokens(db, account.id, crypto.randomUUID(), deviceName.trim(), now);
}

export async function authenticate(db, accessToken, now = Date.now()) {
  if (typeof accessToken !== "string" || !/^[a-f0-9]{64}$/.test(accessToken)) return null;
  const row = await db.prepare("SELECT account_id, id FROM devices WHERE access_hash = ? AND access_expires_at > ? AND revoked_at IS NULL")
    .bind(await hash(accessToken), now).first();
  return row ? { accountId: row.account_id, deviceId: row.id } : null;
}

export async function rotateRefresh(db, refreshToken, now = Date.now()) {
  if (typeof refreshToken !== "string" || !/^[a-f0-9]{64}$/.test(refreshToken)) throw new Error("invalid-refresh-token");
  const priorHash = await hash(refreshToken);
  const row = await db.prepare("SELECT account_id, id, expires_at FROM devices WHERE refresh_hash = ? AND revoked_at IS NULL")
    .bind(priorHash).first();
  if (!row) {
    const reused = await db.prepare("SELECT account_id, device_id FROM used_refresh_tokens WHERE token_hash = ? AND expires_at > ?")
      .bind(priorHash, now).first();
    if (reused) {
      await revokeDevice(db, reused.account_id, reused.device_id, now);
      throw new Error("refresh-token-reused");
    }
    throw new Error("invalid-refresh-token");
  }
  if (row.expires_at <= now) throw new Error("expired-refresh-token");
  const accessToken = randomToken();
  const nextRefresh = randomToken();
  const results = await db.batch([
    db.prepare("UPDATE devices SET refresh_hash = ?, expires_at = ?, access_hash = ?, access_expires_at = ?, last_seen_at = ? WHERE account_id = ? AND id = ? AND refresh_hash = ? AND revoked_at IS NULL")
      .bind(await hash(nextRefresh), now + REFRESH_LIFETIME, await hash(accessToken), now + ACCESS_LIFETIME, now, row.account_id, row.id, priorHash),
    db.prepare("INSERT INTO used_refresh_tokens (token_hash, account_id, device_id, expires_at) VALUES (?, ?, ?, ?)")
      .bind(priorHash, row.account_id, row.id, row.expires_at),
  ]);
  if (results[0].meta.changes !== 1) throw new Error("refresh-token-reused");
  return { accountId: row.account_id, deviceId: row.id, accessToken, refreshToken: nextRefresh, expiresIn: ACCESS_LIFETIME / 1000 };
}

export async function revokeDevice(db, accountId, deviceId, now = Date.now()) {
  return db.prepare("UPDATE devices SET revoked_at = ?, access_hash = NULL WHERE account_id = ? AND id = ? AND revoked_at IS NULL")
    .bind(now, accountId, deviceId).run();
}
