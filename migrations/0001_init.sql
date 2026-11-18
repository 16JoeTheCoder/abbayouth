-- DITL / abbayouthpluit.com: initial schema. Times are unix ms (UTC).

-- Settings, content, theme, sections and media-slot assignments. key prefixes:
--   set:<name>  c:<content key>  theme  sections:<page>  slot:<slot name>
CREATE TABLE kv (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,              -- JSON
  updated_at INTEGER NOT NULL,
  updated_by TEXT
);

CREATE TABLE media (
  id TEXT PRIMARY KEY,              -- random id; also the R2 key suffix (orig/<id>)
  name TEXT NOT NULL,
  type TEXT NOT NULL,
  width INTEGER,
  height INTEGER,
  bytes INTEGER,
  source TEXT NOT NULL DEFAULT 'upload',   -- upload | library
  created_at INTEGER NOT NULL,
  created_by TEXT
);

CREATE TABLE roles (
  email TEXT NOT NULL,              -- lowercased
  role TEXT NOT NULL CHECK (role IN ('creator','admin','shop_manager','registration')),
  added_at INTEGER NOT NULL,
  added_by TEXT,
  PRIMARY KEY (email, role)
);

CREATE TABLE audit (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at INTEGER NOT NULL,
  actor TEXT NOT NULL,
  action TEXT NOT NULL,
  target TEXT,
  detail TEXT                       -- JSON
);
CREATE INDEX audit_at ON audit(at);
CREATE INDEX audit_action ON audit(action, actor, at);

-- Registration form versions. One row may be 'draft'; the newest 'published' row is live.
CREATE TABLE form_versions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  status TEXT NOT NULL CHECK (status IN ('draft','published','superseded')),
  definition TEXT NOT NULL,         -- JSON
  note TEXT,
  created_at INTEGER NOT NULL,
  created_by TEXT,
  published_at INTEGER
);

CREATE TABLE registrations (
  id TEXT PRIMARY KEY,              -- random, in the pass URL
  code TEXT NOT NULL UNIQUE,        -- 5 digits, manual entry only
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,       -- lowercased
  whatsapp TEXT NOT NULL,           -- normalised +digits
  answers TEXT NOT NULL DEFAULT '{}',  -- JSON keyed by stable question id
  form_version INTEGER,
  registered_at INTEGER NOT NULL,
  checked_in_at INTEGER,
  checked_in_by TEXT,
  updated_at INTEGER
);
CREATE INDEX reg_whatsapp ON registrations(whatsapp);

CREATE TABLE drops (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  number TEXT,                      -- "drop 01"
  template TEXT NOT NULL CHECK (template IN ('scroll-zoom','lineup','limited','poster')),
  scene TEXT,                       -- optional scenes/<slug> module
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published')),
  opens_at INTEGER,                 -- null = open now once published
  sold_out_at INTEGER,
  archive_after_days INTEGER NOT NULL DEFAULT 7,
  archived_at INTEGER,
  copy TEXT NOT NULL DEFAULT '{}',  -- JSON: tagline, body, captions, details
  sort INTEGER NOT NULL DEFAULT 0,
  is_sample INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);

CREATE TABLE products (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  drop_id INTEGER NOT NULL REFERENCES drops(id),
  name TEXT NOT NULL,
  subtitle TEXT,
  description TEXT,
  price INTEGER NOT NULL CHECK (price >= 0),    -- IDR
  max_per_order INTEGER CHECK (max_per_order IS NULL OR max_per_order > 0),
  size_guide TEXT,
  sort INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1
);
CREATE INDEX products_drop ON products(drop_id);

-- Stock shown = total - sold_paid - held - sold_onsite. The CHECK makes overselling impossible:
-- any UPDATE that would oversell fails, and inside a D1 batch the whole batch rolls back.
CREATE TABLE variants (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  product_id INTEGER NOT NULL REFERENCES products(id),
  label TEXT NOT NULL,
  total INTEGER NOT NULL DEFAULT 0 CHECK (total >= 0),
  sold_paid INTEGER NOT NULL DEFAULT 0 CHECK (sold_paid >= 0),
  held INTEGER NOT NULL DEFAULT 0 CHECK (held >= 0),
  sold_onsite INTEGER NOT NULL DEFAULT 0 CHECK (sold_onsite >= 0),
  sort INTEGER NOT NULL DEFAULT 0,
  CHECK (sold_paid + held + sold_onsite <= total)
);
CREATE INDEX variants_product ON variants(product_id);

CREATE TABLE orders (
  id TEXT PRIMARY KEY,              -- e.g. XYZ-7K3QF
  name TEXT NOT NULL,
  whatsapp TEXT NOT NULL,
  email TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('pending','proof','paid','collected','rejected','expired')),
  -- held → paid (approved) or held → released (expired/rejected). Guards every stock move so it runs once.
  stock_state TEXT NOT NULL DEFAULT 'held' CHECK (stock_state IN ('held','paid','released')),
  subtotal INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  hold_until INTEGER NOT NULL,
  proof_key TEXT,
  proof_type TEXT,
  proof_at INTEGER,
  decided_at INTEGER,
  decided_by TEXT,
  reject_reason TEXT,
  expired_at INTEGER,
  collected_at INTEGER,
  collected_by TEXT,
  ip TEXT
);
CREATE INDEX orders_status ON orders(status, hold_until);
CREATE INDEX orders_email ON orders(email, expired_at);
CREATE INDEX orders_whatsapp ON orders(whatsapp, expired_at);

CREATE TABLE order_items (
  order_id TEXT NOT NULL REFERENCES orders(id),
  variant_id INTEGER NOT NULL REFERENCES variants(id),
  qty INTEGER NOT NULL CHECK (qty > 0),
  price INTEGER NOT NULL,
  product_name TEXT NOT NULL,
  variant_label TEXT NOT NULL,
  PRIMARY KEY (order_id, variant_id)
);

CREATE TABLE onsite_sales (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at INTEGER NOT NULL,
  by TEXT NOT NULL,
  buyer_name TEXT,
  items TEXT NOT NULL,              -- JSON [{variant_id, qty, price, product_name, variant_label}]
  total INTEGER NOT NULL,
  method TEXT NOT NULL CHECK (method IN ('cash','qris')),
  voided_at INTEGER,
  voided_by TEXT
);
