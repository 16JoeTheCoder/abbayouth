// Cron: every 5 min release expired holds (+ abuse alerts, sold-out/archive refresh, final backup);
// nightly 02:00 WIB back up every D1 table to R2 as JSON + CSV, kept forever.
import { expireHolds, refreshSoldOut } from './lib/shop.js';
import { purgeExpiredSoftRuns } from './lib/soft-run.js';
import { alertEmail } from './lib/email.js';
import { config, audit } from './lib/store.js';
import { toCsv, localDate } from '../../public/js/shared/csv.js';
import { blockedUntil, DAY } from '../../public/js/shared/stock.js';

const TABLES = ['kv', 'media', 'roles', 'audit', 'form_versions', 'registrations', 'drops', 'products', 'variants', 'orders', 'order_items', 'onsite_sales', 'faqs', 'music_tracks', 'page_music', 'qr_codes', 'qr_scans', 'drafts', 'versions', 'serve_signups', 'staff_seen'];

export async function backup(env, prefix) {
  const out = [];
  for (const t of TABLES) {
    const rows = [];
    let offset = 0;
    for (;;) {
      const { results } = await env.DB.prepare(`SELECT * FROM ${t} LIMIT 1000 OFFSET ?`).bind(offset).all();
      rows.push(...results);
      if (results.length < 1000) break;
      offset += 1000;
    }
    const cols = rows.length ? Object.keys(rows[0]) : [];
    await env.MEDIA.put(`${prefix}/${t}.json`, JSON.stringify(rows), { httpMetadata: { contentType: 'application/json' } });
    await env.MEDIA.put(`${prefix}/${t}.csv`, toCsv(cols, rows.map((r) => cols.map((c) => r[c]))), { httpMetadata: { contentType: 'text/csv; charset=utf-8' } });
    out.push([t, rows.length]);
  }
  await env.MEDIA.put(`${prefix}/manifest.json`, JSON.stringify({ at: new Date().toISOString(), tables: Object.fromEntries(out) }), { httpMetadata: { contentType: 'application/json' } });
  return out;
}

async function abuseAlerts(env, expired, now) {
  if (!expired.length) return;
  const { results: admins } = await env.DB.prepare("SELECT DISTINCT email FROM roles WHERE role IN ('creator','admin')").all();
  const to = admins.map((a) => a.email);
  const seen = new Set();
  for (const o of expired) {
    for (const [kind, val] of [['email', o.email], ['whatsapp', o.whatsapp]]) {
      const key = kind + ':' + val;
      if (seen.has(key)) continue;
      seen.add(key);
      const { results } = await env.DB.prepare(`SELECT expired_at FROM orders WHERE status = 'expired' AND ${kind} = ? AND expired_at > ?`).bind(val, now - DAY).all();
      const times = results.map((r) => r.expired_at);
      // Alert exactly when the third expiry lands.
      if (blockedUntil(times, now) && times.length === 3) {
        await audit(env, 'system', 'abuse.block', key, { until: blockedUntil(times, now) });
        if (to.length) await alertEmail(env, to, `orders paused for ${kind}`, [`3 unpaid orders in 24h for ${kind} ${val}. New orders from it are paused for 24h.`, `latest order: ${o.id}`]);
      }
    }
    // IP: alert only, never block (shared church Wi-Fi).
    if (o.ip && !seen.has('ip:' + o.ip)) {
      seen.add('ip:' + o.ip);
      const r = await env.DB.prepare("SELECT COUNT(*) AS n FROM orders WHERE status = 'expired' AND ip = ? AND expired_at > ?").bind(o.ip, now - DAY).first();
      if (r.n === 3 && to.length) await alertEmail(env, to, 'many unpaid orders from one network', [`3 unpaid orders in 24h came from one IP address (${o.ip}). Not blocked, because it may be shared Wi-Fi.`]);
    }
  }
}

export async function scheduled(event, env) {
  const now = Date.now();
  if (event.cron === '0 19 * * *') {
    await backup(env, `backups/${localDate(now)}`);
    return;
  }
  const expired = await expireHolds(env, now);
  await purgeExpiredSoftRuns(env, now);
  await abuseAlerts(env, expired, now);
  await refreshSoldOut(env, now);
  // Final event backup once registration has closed.
  const cfg = await config(env, true);
  if (now > Number(cfg.settings.reg_close)) {
    const done = await env.DB.prepare("SELECT 1 FROM audit WHERE action = 'backup.final' LIMIT 1").first();
    if (!done) {
      await backup(env, 'backups/final-event');
      await audit(env, 'system', 'backup.final');
    }
  }
}
