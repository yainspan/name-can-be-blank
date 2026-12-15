-- Submissions: one row per uploaded statement, plus its processing state.
-- The file itself lives in R2 under `uploads/<file_hash>`.
CREATE TABLE submissions (
  id              TEXT PRIMARY KEY,
  file_hash       TEXT NOT NULL,
  status          TEXT NOT NULL,              -- values enforced in code
  error_message   TEXT,
  created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  processed_at    TEXT
);

CREATE INDEX idx_submissions_file_hash ON submissions (file_hash);
CREATE INDEX idx_submissions_status ON submissions (status);

-- Extracted data: one row per data point per submission.
-- `key` values and the shape of each JSON `value` are enforced in code (src/lib/data-points.ts).
CREATE TABLE data_points (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  submission_id   TEXT NOT NULL REFERENCES submissions (id) ON DELETE CASCADE,
  key             TEXT NOT NULL,
  value           TEXT NOT NULL,              -- JSON
  UNIQUE (submission_id, key)
);

-- Global settings (key/value, values are JSON).
CREATE TABLE settings (
  key         TEXT PRIMARY KEY,
  value       TEXT NOT NULL,
  updated_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
