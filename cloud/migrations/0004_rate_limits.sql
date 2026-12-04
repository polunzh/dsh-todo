CREATE TABLE rate_limits (
  key_hash TEXT PRIMARY KEY,
  window_started INTEGER NOT NULL,
  hits INTEGER NOT NULL
);
CREATE INDEX rate_limit_expiry ON rate_limits(window_started);
