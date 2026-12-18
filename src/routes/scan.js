// XYZ Scanner App API: door check-in, guest list, and merch collection.
import { json, body, fail, str, rateLimit } from '../lib/http.js';
import { can } from '../lib/auth.js';
import { audit } from '../lib/store.js';
import { verifyToken, tokenFrom } from '../lib/sign.js';
import { orderItems } from '../lib/shop.js';

export function wibDayStartMs(now = Date.now()) {
  const offset = 7 * 3600e3;
  return Math.floor((now + offset) / 86400e3) * 86400e3 - offset;
}

async function tally(env) {
  const r = await env.DB.prepare('SELECT COUNT(*) AS total, COUNT(checked_in_at) AS inside FROM registrations').first();
  return { in: r.inside, total: r.total };
}

async function myToday(env, email) {
  const r = await env.DB.prepare('SELECT COUNT(*) AS n FROM registrations WHERE checked_in_by = ? AND checked_in_at >= ?')
    .bind(email, wibDayStartMs())
    .first();
  return Number(r?.n || 0);
}

export async function me(req, env, user) {
  const modes = [];
  if (can(user, 'door')) modes.push('door');
  if (can(user, 'collect')) modes.push('collect');
  await env.DB.prepare('INSERT INTO staff_seen (email, at) VALUES (?, ?) ON CONFLICT(email) DO UPDATE SET at = excluded.at').bind(user.email, Date.now()).run().catch(() => {});
  const isDoor = can(user, 'door');
  const out = { email: user.email, modes, tally: isDoor ? await tally(env) : null };
  if (isDoor) out.my_today = await myToday(env, user.email);
  return json(out);
}

export async function guests(req, env, user) {
  if (!can(user, 'door')) fail(403, 'door mode is not on your account');
  const rows = await env.DB.prepare('SELECT id, name, code, checked_in_at, checked_in_by FROM registrations ORDER BY name COLLATE NOCASE ASC').all();
  return json({
    guests: rows.results || [],
    tally: await tally(env),
    my_today: await myToday(env, user.email),
    server_time: Date.now(),
  });
}

const hhmm = (ms) => {
  const d = new Date(ms + 7 * 3600e3);
  return String(d.getUTCHours()).padStart(2, '0') + ':' + String(d.getUTCMinutes()).padStart(2, '0');
};

// {text} = what the camera read; {code} = 5 digits typed by hand; {id, method: 'card'} = guest card tap; {id, undo: true} = undo check-in.
// {at} = scan time for offline-queued scans.
export async function door(req, env, user) {
  if (!can(user, 'door')) fail(403, 'door mode is not on your account');
  const b = await body(req);
  let reg = null;
  let method = 'qr';
  if (b.code != null) {
    await rateLimit(env.RL_SCAN, 'code:' + user.email);
    const code = str(b.code, 8);
    if (/^\d{5}$/.test(code)) reg = await env.DB.prepare('SELECT id, name, code, checked_in_at, checked_in_by FROM registrations WHERE code = ?').bind(code).first();
    method = 'code';
  } else if (b.id != null && typeof b.id === 'string') {
    const id = str(b.id, 40);
    if (id) reg = await env.DB.prepare('SELECT id, name, code, checked_in_at, checked_in_by FROM registrations WHERE id = ?').bind(id).first();
    method = 'card';
  } else {
    const token = tokenFrom(b.text, 'p');
    const id = token && (await verifyToken(env.PASS_SECRET, 'p', token));
    if (id) reg = await env.DB.prepare('SELECT id, name, code, checked_in_at, checked_in_by FROM registrations WHERE id = ?').bind(id).first();
    method = 'qr';
  }

  if (b.undo === true && method === 'card') {
    if (!reg) return json({ valid: false, tally: await tally(env), my_today: await myToday(env, user.email) });
    const u = await env.DB.prepare('UPDATE registrations SET checked_in_at = NULL, checked_in_by = NULL WHERE id = ? AND checked_in_at IS NOT NULL').bind(reg.id).run();
    const undone = u.meta.changes > 0;
    if (undone) await audit(env, user.email, 'checkin.undo', reg.id, { method: 'card' });
    return json({ ok: true, valid: true, undone, id: reg.id, name: reg.name, code: reg.code, tally: await tally(env), my_today: await myToday(env, user.email) });
  }

  if (!reg) return json({ valid: false, tally: await tally(env), my_today: await myToday(env, user.email) });

  const at = Number.isInteger(b.at) && b.at < Date.now() && b.at > Date.now() - 3 * 86400e3 ? b.at : Date.now();
  // Idempotent and race-safe: only the first scan sets the time.
  const u = await env.DB.prepare('UPDATE registrations SET checked_in_at = ?, checked_in_by = ? WHERE id = ? AND checked_in_at IS NULL').bind(at, user.email, reg.id).run();
  if (u.meta.changes > 0) {
    await audit(env, user.email, 'checkin.scan', reg.id, { method });
    return json({ valid: true, id: reg.id, name: reg.name, code: reg.code, checked_in_at: at, checked_in_by: user.email, tally: await tally(env), my_today: await myToday(env, user.email) });
  }

  const cur = await env.DB.prepare('SELECT checked_in_at, checked_in_by FROM registrations WHERE id = ?').bind(reg.id).first();
  const checkedAt = cur?.checked_in_at ?? reg.checked_in_at;
  const checkedBy = cur?.checked_in_by ?? reg.checked_in_by;
  return json({
    valid: true,
    id: reg.id,
    name: reg.name,
    code: reg.code,
    checked_in_at: checkedAt,
    checked_in_by: checkedBy,
    first_scanned: checkedAt != null ? hhmm(checkedAt) : undefined,
    tally: await tally(env),
    my_today: await myToday(env, user.email),
  });
}

async function findOrder(env, b) {
  if (b.text) {
    const token = tokenFrom(b.text, 'o');
    const id = token && (await verifyToken(env.PASS_SECRET, 'o', token));
    return id ? env.DB.prepare('SELECT * FROM orders WHERE id = ?').bind(id).first() : null;
  }
  const id = str(b.order_id, 20).toUpperCase().replace(/^(XYZ)?-?/, 'XYZ-');
  return /^XYZ-[A-Z0-9]{5}$/.test(id) ? env.DB.prepare('SELECT * FROM orders WHERE id = ?').bind(id).first() : null;
}

export async function collectLookup(req, env, user) {
  if (!can(user, 'collect')) fail(403, 'collect mode is not on your account');
  const b = await body(req);
  if (b.order_id) await rateLimit(env.RL_SCAN, 'order:' + user.email);
  const o = await findOrder(env, b);
  if (!o) return json({ found: false });
  return json({ found: true, id: o.id, name: o.name, status: o.status, collected_at: o.collected_at, items: await orderItems(env, o.id) });
}

export async function collectMark(req, env, user) {
  if (!can(user, 'collect')) fail(403, 'collect mode is not on your account');
  const b = await body(req);
  const id = str(b.order_id, 20);
  const now = Date.now();
  const r = b.undo
    ? await env.DB.prepare("UPDATE orders SET status = 'paid', collected_at = NULL, collected_by = NULL WHERE id = ? AND status = 'collected'").bind(id).run()
    : await env.DB.prepare("UPDATE orders SET status = 'collected', collected_at = ?, collected_by = ? WHERE id = ? AND status = 'paid'").bind(now, user.email, id).run();
  if (!r.meta.changes) fail(409, b.undo ? 'nothing to undo' : 'this order isn’t paid, or it was already collected');
  await audit(env, user.email, b.undo ? 'order.collect_undo' : 'order.collect', id);
  return json({ ok: true, status: b.undo ? 'paid' : 'collected' });
}
