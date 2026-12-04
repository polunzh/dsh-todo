ALTER TABLE devices ADD COLUMN access_hash TEXT;
ALTER TABLE devices ADD COLUMN access_expires_at INTEGER;
ALTER TABLE devices ADD COLUMN created_at INTEGER;
ALTER TABLE devices ADD COLUMN last_seen_at INTEGER;
CREATE UNIQUE INDEX devices_access_hash ON devices(access_hash);

CREATE TABLE used_refresh_tokens (
  token_hash TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  device_id TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX used_refresh_expiry ON used_refresh_tokens(expires_at);
