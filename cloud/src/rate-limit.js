async function digest(value) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(bytes), (part) => part.toString(16).padStart(2, "0")).join("");
}

export async function allowRequest(db, scope, ip, now, maximum, windowMs = 60_000) {
  const key = await digest(`${scope}:${ip}`);
  await db.prepare("DELETE FROM rate_limits WHERE window_started < ?").bind(now - 86_400_000).run();
  await db.prepare("INSERT INTO rate_limits (key_hash, window_started, hits) VALUES (?, ?, 1) ON CONFLICT(key_hash) DO UPDATE SET window_started = CASE WHEN window_started + ? <= ? THEN ? ELSE window_started END, hits = CASE WHEN window_started + ? <= ? THEN 1 ELSE hits + 1 END")
    .bind(key, now, windowMs, now, now, windowMs, now).run();
  const row = await db.prepare("SELECT hits FROM rate_limits WHERE key_hash = ?").bind(key).first();
  return row.hits <= maximum;
}
