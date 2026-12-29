-- Phase 5: MCP Admin Console (API keys & tool call logs)
CREATE TABLE IF NOT EXISTS mcp_keys (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  prefix TEXT NOT NULL,
  key_hash TEXT NOT NULL UNIQUE,
  scope TEXT NOT NULL DEFAULT 'write',
  created_by TEXT,
  created_at INTEGER NOT NULL,
  last_used_at INTEGER,
  use_count INTEGER NOT NULL DEFAULT 0,
  revoked_at INTEGER
);

CREATE TABLE IF NOT EXISTS mcp_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  key_id TEXT,
  actor TEXT,
  tool TEXT,
  dry_run INTEGER NOT NULL DEFAULT 0,
  ok INTEGER NOT NULL DEFAULT 1,
  status INTEGER,
  duration_ms INTEGER,
  summary TEXT,
  error TEXT,
  at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS mcp_logs_at ON mcp_logs(at DESC);
