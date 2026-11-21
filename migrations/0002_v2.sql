-- v2: community home, studio rework. Additive only: no existing table loses a column or a row.

-- FAQ as rows (replaces the fixed c:home.faq1..4 content keys). page = 'ditl' for the event page.
CREATE TABLE faqs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  page TEXT NOT NULL,
  position INTEGER NOT NULL DEFAULT 0,
  question TEXT NOT NULL,
  answer TEXT NOT NULL DEFAULT '',
  visible INTEGER NOT NULL DEFAULT 1,
  updated_at INTEGER NOT NULL
);
CREATE INDEX faqs_page ON faqs(page, position);

-- Move the old faq1..4 keys into rows: the studio override if one was saved, else the v1 default.
-- An empty question (faq4's default) is skipped, exactly as v1 hid it.
INSERT INTO faqs (page, position, question, answer, visible, updated_at)
SELECT 'ditl', n, q, a, 1, CAST(strftime('%s','now') AS INTEGER) * 1000 FROM (
  SELECT 1 AS n,
    COALESCE((SELECT json_extract(value, '$') FROM kv WHERE key = 'c:home.faq1.q'), 'lost my qr?') AS q,
    COALESCE((SELECT json_extract(value, '$') FROM kv WHERE key = 'c:home.faq1.a'), 'Open your email, or use “lost my qr?” and we’ll send it again.') AS a
  UNION ALL SELECT 2,
    COALESCE((SELECT json_extract(value, '$') FROM kv WHERE key = 'c:home.faq2.q'), 'not from our church?'),
    COALESCE((SELECT json_extract(value, '$') FROM kv WHERE key = 'c:home.faq2.a'), 'Everyone’s welcome. Bring a friend too.')
  UNION ALL SELECT 3,
    COALESCE((SELECT json_extract(value, '$') FROM kv WHERE key = 'c:home.faq3.q'), 'what do i bring?'),
    COALESCE((SELECT json_extract(value, '$') FROM kv WHERE key = 'c:home.faq3.a'), 'Just your QR pass on your phone.')
  UNION ALL SELECT 4,
    COALESCE((SELECT json_extract(value, '$') FROM kv WHERE key = 'c:home.faq4.q'), ''),
    COALESCE((SELECT json_extract(value, '$') FROM kv WHERE key = 'c:home.faq4.a'), '')
) WHERE trim(q) != '';

-- Music: a track library in R2 (music/<id>) and one track per page.
CREATE TABLE music_tracks (
  id TEXT PRIMARY KEY,
  r2_key TEXT NOT NULL,
  name TEXT NOT NULL,
  type TEXT NOT NULL,
  bytes INTEGER NOT NULL,
  duration_s INTEGER,
  created_by TEXT,
  created_at INTEGER NOT NULL
);
CREATE TABLE page_music (
  page TEXT PRIMARY KEY,            -- home | ditl | register | pass | shop
  track_id TEXT REFERENCES music_tracks(id),
  volume INTEGER NOT NULL DEFAULT 60 CHECK (volume BETWEEN 0 AND 100),
  loop INTEGER NOT NULL DEFAULT 1
);
-- music_on lives in kv as set:music_on (default off).

-- QR short links. Scans store no IP and no personal data: only time, device class and country.
CREATE TABLE qr_codes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT NOT NULL UNIQUE,
  label TEXT NOT NULL,
  target TEXT NOT NULL,
  created_by TEXT,
  created_at INTEGER NOT NULL,
  archived_at INTEGER
);
CREATE TABLE qr_scans (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  qr_id INTEGER NOT NULL REFERENCES qr_codes(id),
  at INTEGER NOT NULL,
  device_class TEXT,                -- phone | tablet | desktop | other
  country TEXT                      -- 2-letter, from Cloudflare
);
CREATE INDEX qr_scans_qr ON qr_scans(qr_id, at);

-- Sample code from the design board: /q/p01 opens the event page.
INSERT INTO qr_codes (slug, label, target, created_by, created_at)
VALUES ('p01', 'Poster 01 · church lobby', '/ditl', 'seed', CAST(strftime('%s','now') AS INTEGER) * 1000);

-- Publish model. A draft row = an unpublished edit; publishing copies it live and writes a version.
-- entity: content (key = content key) | faq (key = page) | list (key = list name)
CREATE TABLE drafts (
  entity TEXT NOT NULL,
  key TEXT NOT NULL,
  value_json TEXT NOT NULL,
  author TEXT,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (entity, key)
);
CREATE TABLE versions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  batch INTEGER NOT NULL,           -- one publish = one batch (its published_at)
  page TEXT NOT NULL,               -- which editor page the change belongs to
  entity TEXT NOT NULL,
  key TEXT NOT NULL,
  value_json TEXT,                  -- the value that went live (NULL = back to the default)
  prev_json TEXT,                   -- the value it replaced (NULL = was the default), for Undo
  author TEXT,
  published_at INTEGER NOT NULL
);
CREATE INDEX versions_page ON versions(page, batch);

-- Forms: the form engine now serves more than one form (registration + serve sign-up).
ALTER TABLE form_versions ADD COLUMN form TEXT NOT NULL DEFAULT 'register';

CREATE TABLE serve_signups (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  whatsapp TEXT NOT NULL,
  answers TEXT NOT NULL DEFAULT '{}',
  form_version INTEGER,
  created_at INTEGER NOT NULL,
  contacted_at INTEGER
);

-- People & roles: when each team member last opened the studio or scanner.
CREATE TABLE staff_seen (
  email TEXT PRIMARY KEY,
  at INTEGER NOT NULL
);
