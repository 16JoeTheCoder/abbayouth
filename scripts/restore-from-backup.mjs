// Turns an R2 backup folder (backups/<date>/<table>.json) into SQL that refills an EMPTY database.
// 1. Download the folder:  npx wrangler r2 object get ditl-media/backups/2026-12-20/registrations.json --remote --file backup/registrations.json   (repeat per table, or use the dashboard)
// 2. node scripts/restore-from-backup.mjs backup > restore.sql
// 3. Apply migrations to a fresh database, then: npx wrangler d1 execute ditl --remote --file restore.sql
import { readFileSync, existsSync } from 'node:fs';
const dir = process.argv[2];
if (!dir) {
  console.error('usage: node scripts/restore-from-backup.mjs <folder with table .json files>');
  process.exit(1);
}
const ORDER = ['kv', 'media', 'roles', 'audit', 'form_versions', 'registrations', 'drops', 'products', 'variants', 'orders', 'order_items', 'onsite_sales'];
const q = (v) => (v == null ? 'NULL' : typeof v === 'number' ? String(v) : `'${String(v).replace(/'/g, "''")}'`);
const out = ['PRAGMA defer_foreign_keys = true;'];
for (const t of ORDER) {
  const f = `${dir}/${t}.json`;
  if (!existsSync(f)) {
    console.error(`skipping ${t} (no ${f})`);
    continue;
  }
  for (const row of JSON.parse(readFileSync(f, 'utf8'))) {
    const cols = Object.keys(row);
    out.push(`INSERT OR IGNORE INTO ${t} (${cols.join(', ')}) VALUES (${cols.map((c) => q(row[c])).join(', ')});`);
  }
}
console.log(out.join('\n'));
