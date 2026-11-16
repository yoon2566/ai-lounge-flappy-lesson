CREATE TABLE IF NOT EXISTS error_reports (
  id TEXT PRIMARY KEY,
  game TEXT NOT NULL,
  code TEXT NOT NULL,
  stage TEXT NOT NULL,
  page INTEGER NOT NULL,
  browser TEXT NOT NULL,
  viewport TEXT NOT NULL,
  touch INTEGER NOT NULL,
  created_at INTEGER NOT NULL
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS error_reports_created_at ON error_reports(created_at);
