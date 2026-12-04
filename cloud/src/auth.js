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
  await db.prepare("DELETE FROM login_nonces WHERE expires_at <= ?").bind(now).run();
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
  let claims;
  try {
    claims = await verify(identityToken);
  } catch {
    throw new Error("invalid-apple-token");
  }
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
  const row = await db.prepare("SELECT account_id, id, kind FROM devices WHERE access_hash = ? AND access_expires_at > ? AND revoked_at IS NULL")
    .bind(await hash(accessToken), now).first();
  return row ? { accountId: row.account_id, deviceId: row.id, kind: row.kind } : null;
}

export async function rotateRefresh(db, refreshToken, now = Date.now()) {
  if (typeof refreshToken !== "string" || !/^[a-f0-9]{64}$/.test(refreshToken)) throw new Error("invalid-refresh-token");
  const priorHash = await hash(refreshToken);
  await db.prepare("DELETE FROM used_refresh_tokens WHERE expires_at <= ?").bind(now).run();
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

export async function createPairing(db, deviceName, now = Date.now()) {
  if (typeof deviceName !== "string" || !deviceName.trim() || deviceName.length > 80) throw new Error("invalid-device-name");
  await db.prepare("DELETE FROM pairing_requests WHERE expires_at <= ?").bind(now).run();
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const deviceCode = randomToken();
    const random = crypto.getRandomValues(new Uint32Array(1))[0];
    const userCode = String(random % 1_000_000).padStart(6, "0");
    try {
      await db.prepare("INSERT INTO pairing_requests (device_hash, device_id, user_code, device_name, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?)")
        .bind(await hash(deviceCode), crypto.randomUUID(), userCode, deviceName.trim(), now, now + NONCE_LIFETIME).run();
      return { deviceCode, userCode, expiresIn: NONCE_LIFETIME / 1000, interval: 5 };
    } catch (error) {
      if (attempt === 7) throw error;
    }
  }
}

async function pendingPairing(db, accountId, userCode, now) {
  const rate = await db.prepare("SELECT window_started, attempts FROM pairing_attempts WHERE account_id = ?").bind(accountId).first();
  if (rate && rate.window_started + NONCE_LIFETIME > now && rate.attempts >= 5) throw new Error("pairing-locked");
  if (typeof userCode !== "string" || !/^\d{6}$/.test(userCode)) throw new Error("invalid-user-code");
  const pairing = await db.prepare("SELECT device_name, expires_at, approved_at, consumed_at FROM pairing_requests WHERE user_code = ?").bind(userCode).first();
  if (!pairing || pairing.expires_at <= now || pairing.approved_at !== null || pairing.consumed_at !== null) {
    await db.prepare("INSERT INTO pairing_attempts (account_id, window_started, attempts) VALUES (?, ?, 1) ON CONFLICT(account_id) DO UPDATE SET window_started = CASE WHEN window_started + ? <= ? THEN ? ELSE window_started END, attempts = CASE WHEN window_started + ? <= ? THEN 1 ELSE attempts + 1 END")
      .bind(accountId, now, NONCE_LIFETIME, now, now, NONCE_LIFETIME, now).run();
    throw new Error(pairing && pairing.expires_at <= now ? "pairing-expired" : "invalid-user-code");
  }
  return pairing;
}

export async function lookupPairing(db, accountId, userCode, now = Date.now()) {
  const pairing = await pendingPairing(db, accountId, userCode, now);
  return { deviceName: pairing.device_name, expiresIn: Math.ceil((pairing.expires_at - now) / 1000) };
}

export async function approvePairing(db, accountId, userCode, now = Date.now()) {
  await pendingPairing(db, accountId, userCode, now);
  const result = await db.prepare("UPDATE pairing_requests SET account_id = ?, approved_at = ? WHERE user_code = ? AND approved_at IS NULL AND expires_at > ?")
    .bind(accountId, now, userCode, now).run();
  if (result.meta.changes !== 1) throw new Error("invalid-user-code");
  return { approved: true };
}

export async function rejectPairing(db, accountId, userCode, now = Date.now()) {
  await pendingPairing(db, accountId, userCode, now);
  const result = await db.prepare("UPDATE pairing_requests SET consumed_at = ? WHERE user_code = ? AND approved_at IS NULL AND consumed_at IS NULL AND expires_at > ?")
    .bind(now, userCode, now).run();
  if (result.meta.changes !== 1) throw new Error("invalid-user-code");
  return { rejected: true };
}

export async function redeemPairing(db, deviceCode, now = Date.now()) {
  if (typeof deviceCode !== "string" || !/^[a-f0-9]{64}$/.test(deviceCode)) throw new Error("invalid-device-code");
  const deviceHash = await hash(deviceCode);
  const pairing = await db.prepare("SELECT account_id, device_id, device_name, expires_at, approved_at, consumed_at FROM pairing_requests WHERE device_hash = ?")
    .bind(deviceHash).first();
  if (!pairing || pairing.expires_at <= now) throw new Error("pairing-expired");
  if (pairing.consumed_at !== null) throw new Error("pairing-already-used");
  if (pairing.approved_at === null) throw new Error("pairing-pending");
  const accessToken = randomToken();
  const refreshToken = randomToken();
  const result = await db.batch([
    db.prepare("INSERT INTO devices (account_id, id, name, refresh_hash, expires_at, access_hash, access_expires_at, created_at, last_seen_at, kind) SELECT account_id, device_id, device_name, ?, ?, ?, ?, ?, ?, 'desktop' FROM pairing_requests WHERE device_hash = ? AND approved_at IS NOT NULL AND consumed_at IS NULL AND expires_at > ?")
      .bind(await hash(refreshToken), now + REFRESH_LIFETIME, await hash(accessToken), now + ACCESS_LIFETIME, now, now, deviceHash, now),
    db.prepare("UPDATE pairing_requests SET consumed_at = ? WHERE device_hash = ? AND consumed_at IS NULL")
      .bind(now, deviceHash),
  ]);
  if (result[0].meta.changes !== 1) throw new Error("pairing-already-used");
  return { accountId: pairing.account_id, deviceId: pairing.device_id, accessToken, refreshToken, expiresIn: ACCESS_LIFETIME / 1000 };
}
