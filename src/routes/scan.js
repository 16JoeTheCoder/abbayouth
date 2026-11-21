// XYZ Scanner App API. Door mode answers carry no personal data: valid/not valid + tallies.
import { json, body, fail, str, rateLimit } from '../lib/http.js';
import { can } from '../lib/auth.js';
import { audit } from '../lib/store.js';
import { verifyToken, tokenFrom } from '../lib/sign.js';
import { orderItems } from '../lib/shop.js';

async function tally(env) {
  const r = await env.DB.prepare('SELECT COUNT(*) AS total, COUNT(checked_in_at) AS inside FROM registrations').first();
  return { in: r.inside, total: r.total };
}

export async function me(req, env, user) {
  const modes = [];
  if (can(user, 'door')) modes.push('door');
  if (can(user, 'collect')) modes.push('collect');
  await env.DB.prepare('INSERT INTO staff_seen (email, at) VALUES (?, ?) ON CONFLICT(email) DO UPDATE SET at = excluded.at').bind(user.email, Date.now()).run().catch(() => {});
  return json({ email: user.email, modes, tally: can(user, 'door') ? await tally(env) : null });
}

const hhmm = (ms) => {
  const d = new Date(ms + 7 * 3600e3);
  return String(d.getUTCHours()).padStart(2, '0') + ':' + String(d.getUTCMinutes()).padStart(2, '0');
};

// {text} = what the camera read; {code} = 5 digits typed by hand. {at} = scan time for offline-queued scans.
export async function door(req, env, user) {
  if (!can(user, 'door')) fail(403, 'door mode is not on your account');
  const b = await body(req);
  let reg = null;
  if (b.code != null) {
    await rateLimit(env.RL_SCAN, 'code:' + user.email);
    const code = str(b.code, 8);
    if (/^\d{5}$/.test(code)) reg = await env.DB.prepare('SELECT id, checked_in_at FROM registrations WHERE code = ?').bind(code).first();
  } else {
    const token = tokenFrom(b.text, 'p');
    const id = token && (await verifyToken(env.PASS_SECRET, 'p', token));
    if (id) reg = await env.DB.prepare('SELECT id, checked_in_at FROM registrations WHERE id = ?').bind(id).first();
  }
  if (!reg) return json({ valid: false, tally: await tally(env) });
  const at = Number.isInteger(b.at) && b.at < Date.now() && b.at > Date.now() - 3 * 86400e3 ? b.at : Date.now();
  let first = reg.checked_in_at;
  if (!first) {
    // Idempotent: only the first scan sets the time.
    await env.DB.prepare('UPDATE registrations SET checked_in_at = ?, checked_in_by = ? WHERE id = ? AND checked_in_at IS NULL').bind(at, user.email, reg.id).run();
    await audit(env, user.email, 'checkin.scan', reg.id, b.code != null ? { manual: true } : null);
    return json({ valid: true, tally: await tally(env) });
  }
  return json({ valid: true, first_scanned: hhmm(first), tally: await tally(env) });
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
