-- Bulk QR batch portals (/b/<token>): one shareable phone-first portal link per admin bulk add.
CREATE TABLE bulk_batches (
  id TEXT PRIMARY KEY,
  label TEXT,
  shared_email TEXT,
  created_by TEXT,
  created_at INTEGER NOT NULL,
  revoked_at INTEGER
);

ALTER TABLE registrations ADD COLUMN batch_id TEXT;
CREATE INDEX reg_batch ON registrations(batch_id);
