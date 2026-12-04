CREATE TABLE import_previews (
  token TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  device_id TEXT NOT NULL,
  base_revision INTEGER NOT NULL,
  source_hash TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  consumed_at INTEGER,
  committed_revision INTEGER,
  mode TEXT
);
CREATE INDEX import_previews_expiry ON import_previews(expires_at);
