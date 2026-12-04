PRAGMA foreign_keys = ON;

CREATE TABLE accounts (
  id TEXT PRIMARY KEY,
  apple_subject TEXT NOT NULL UNIQUE,
  revision INTEGER NOT NULL DEFAULT 0 CHECK (revision >= 0),
  time_zone TEXT NOT NULL DEFAULT 'UTC',
  settings_json TEXT NOT NULL DEFAULT '{}',
  timer_json TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE devices (
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  name TEXT NOT NULL,
  refresh_hash TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  revoked_at INTEGER,
  PRIMARY KEY (account_id, id)
);
CREATE UNIQUE INDEX devices_refresh_hash ON devices(refresh_hash);

CREATE TABLE tasks (
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  data_json TEXT NOT NULL,
  PRIMARY KEY (account_id, id)
);
CREATE TABLE projects (
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  data_json TEXT NOT NULL,
  PRIMARY KEY (account_id, id)
);
CREATE TABLE sessions (
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  started_at INTEGER NOT NULL,
  data_json TEXT NOT NULL,
  PRIMARY KEY (account_id, id)
);
CREATE INDEX sessions_recent ON sessions(account_id, started_at DESC);

CREATE TABLE field_revisions (
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  entity_kind TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  field TEXT NOT NULL,
  revision INTEGER NOT NULL,
  PRIMARY KEY (account_id, entity_kind, entity_id, field)
);
CREATE TABLE operation_results (
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  op_id TEXT NOT NULL,
  fingerprint TEXT NOT NULL,
  response_json TEXT NOT NULL,
  PRIMARY KEY (account_id, op_id)
);
CREATE TABLE tombstones (
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  entity_id TEXT NOT NULL,
  revision INTEGER NOT NULL,
  PRIMARY KEY (account_id, entity_id)
);
CREATE TABLE completions (
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  task_id TEXT NOT NULL,
  revision INTEGER NOT NULL,
  result_json TEXT NOT NULL,
  PRIMARY KEY (account_id, task_id)
);
CREATE TABLE changes (
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  revision INTEGER NOT NULL,
  entity_kind TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  data_json TEXT NOT NULL,
  PRIMARY KEY (account_id, revision)
);

CREATE TABLE login_nonces (
  nonce_hash TEXT PRIMARY KEY,
  expires_at INTEGER NOT NULL,
  used_at INTEGER
);
