-- Links expire logically at expires_at; the hourly cleanup deletes them after a grace period.
CREATE TABLE links (
  code        TEXT PRIMARY KEY,
  destination TEXT    NOT NULL,
  host        TEXT    NOT NULL,
  created_at  INTEGER NOT NULL,
  expires_at  INTEGER NOT NULL,
  status      TEXT    NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'disabled')),
  review      INTEGER NOT NULL DEFAULT 0 CHECK (review IN (0, 1))
);
CREATE INDEX links_expires_at ON links (expires_at);

-- Fixed one-hour windows per hashed client key; the raw address is never stored.
CREATE TABLE quota (
  client_key   TEXT    NOT NULL,
  window_start INTEGER NOT NULL,
  count        INTEGER NOT NULL,
  PRIMARY KEY (client_key, window_start)
);
