ALTER TABLE devices ADD COLUMN kind TEXT NOT NULL DEFAULT 'phone';

CREATE TABLE pairing_requests (
  device_hash TEXT PRIMARY KEY,
  device_id TEXT NOT NULL UNIQUE,
  user_code TEXT NOT NULL UNIQUE,
  device_name TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  account_id TEXT REFERENCES accounts(id) ON DELETE CASCADE,
  approved_at INTEGER,
  consumed_at INTEGER
);
CREATE INDEX pairing_expiry ON pairing_requests(expires_at);

CREATE TABLE pairing_attempts (
  account_id TEXT PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
  window_started INTEGER NOT NULL,
  attempts INTEGER NOT NULL
);
