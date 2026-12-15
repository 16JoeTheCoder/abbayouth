-- Admin bulk registrations: allow one shared email across several rows, allow blank WhatsApp,
-- and tag records with their source / creator. SQLite needs a table rebuild to drop UNIQUE(email).

CREATE TABLE registrations_new (
  id TEXT PRIMARY KEY,              -- random, in the pass URL
  code TEXT NOT NULL UNIQUE,        -- 5 digits, manual entry only
  name TEXT NOT NULL,
  email TEXT NOT NULL,              -- lowercased; shared allowed for admin_bulk rows
  whatsapp TEXT,                    -- normalised +digits; NULL for admin bulk rows
  answers TEXT NOT NULL DEFAULT '{}',
  form_version INTEGER,
  registered_at INTEGER NOT NULL,
  checked_in_at INTEGER,
  checked_in_by TEXT,
  updated_at INTEGER,
  source TEXT NOT NULL DEFAULT 'public',
  created_by TEXT
);

INSERT INTO registrations_new (id, code, name, email, whatsapp, answers, form_version, registered_at, checked_in_at, checked_in_by, updated_at)
SELECT id, code, name, email, whatsapp, answers, form_version, registered_at, checked_in_at, checked_in_by, updated_at
FROM registrations;

DROP TABLE registrations;
ALTER TABLE registrations_new RENAME TO registrations;

CREATE INDEX reg_whatsapp ON registrations(whatsapp);
CREATE INDEX reg_email ON registrations(email);
CREATE INDEX reg_source ON registrations(source);
