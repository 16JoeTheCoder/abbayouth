// Backs up AbbaYouth's own tables from the live database to a folder outside the repo (it holds contact details).
// `wrangler d1 export` of the whole database fails since Sektor added full-text search tables, so tables are named.
//   cf-church; node scripts/backup-db.mjs
import { execSync } from "node:child_process";
import { mkdirSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const TABLES = ["kv", "media", "roles", "audit", "form_versions", "registrations", "drops", "products", "variants", "orders", "order_items", "onsite_sales", "faqs", "music_tracks", "page_music", "qr_codes", "qr_scans", "drafts", "versions", "serve_signups", "staff_seen", "bulk_batches", "mcp_keys", "mcp_logs"];
const dir = join(homedir(), "Documents", "ditl-backups");
mkdirSync(dir, { recursive: true });
const out = join(dir, `ditl-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-")}.sql`);
const app = fileURLToPath(new URL("../apps/sektor", import.meta.url));
execSync(`npx wrangler d1 export ditl --remote ${TABLES.map((t) => `--table ${t}`).join(" ")} --output "${out}"`, { cwd: app, stdio: "pipe" });
console.log(`${out} (${statSync(out).size} bytes)`);
