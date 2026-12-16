// Shop data and every stock movement. All moves are single D1 batches (one transaction).
// The variants CHECK constraint makes an oversell abort the whole batch.
import { available, dropStatus, DAY } from '../../public/js/shared/stock.js';
import { TEMPLATES } from '../defaults.js';

const parse = (s, d = {}) => {
  try {
    return JSON.parse(s);
  } catch {
    return d;
  }
};

// All drops (optionally including drafts) with products, variants and derived status.
export async function loadDrops(env, { drafts = false, now = Date.now() } = {}) {
  const [d, p, v] = await env.DB.batch([
    env.DB.prepare(`SELECT * FROM drops ${drafts ? '' : "WHERE status = 'published'"} ORDER BY sort, id`),
    env.DB.prepare('SELECT * FROM products ORDER BY sort, id'),
    env.DB.prepare('SELECT * FROM variants ORDER BY sort, id'),
  ]);
  const byProduct = new Map();
  for (const x of v.results) {
    x.available = available(x);
    (byProduct.get(x.product_id) || byProduct.set(x.product_id, []).get(x.product_id)).push(x);
  }
  const byDrop = new Map();
  for (const x of p.results) {
    x.variants = byProduct.get(x.id) || [];
    x.available = x.variants.reduce((s, y) => s + y.available, 0);
    x.total = x.variants.reduce((s, y) => s + y.total, 0);
    (byDrop.get(x.drop_id) || byDrop.set(x.drop_id, []).get(x.drop_id)).push(x);
  }
  return d.results.map((x) => {
    x.copy = parse(x.copy);
    x.products = byDrop.get(x.id) || [];
    const act = x.products.filter((y) => y.active);
    x.available = act.reduce((s, y) => s + y.available, 0);
    x.total = act.reduce((s, y) => s + y.total, 0);
    // copy.online === false: sold in person only. Stock then neither hides the drop nor sells it out.
    x.online = x.copy?.online !== false;
    x.state = dropStatus(x, now, x.online && act.length ? x.available : null);
    return x;
  });
}

// URL-safe product key. Seeded products carry products.slug; studio-made ones use their name.
export const slugify = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'item';

// What the public sees of a drop. No cost or internal fields.
export function publicDrop(d) {
  return {
    slug: d.slug,
    name: d.name,
    number: d.number,
    template: d.template,
    scene: d.scene || null,
    state: d.state,
    opens_at: d.opens_at,
    copy: d.copy,
    available: d.available,
    total: d.total,
    is_sample: !!d.is_sample,
    online: d.online !== false,
    slots: Object.keys(TEMPLATES[d.template]?.slots || {}),
    products: d.products.filter((p) => p.active).map((p) => ({
      id: p.id,
      slug: p.slug || slugify(p.name),
      name: p.name,
      subtitle: p.subtitle,
      description: p.description,
      price: p.price,
      max_per_order: p.max_per_order,
      size_guide: p.size_guide,
      available: p.available,
      total: p.total,
      variants: p.variants.map((v) => ({ id: v.id, label: v.label, available: v.available, total: v.total })),
    })),
  };
}

export async function refreshSoldOut(env, now = Date.now()) {
  const avail = `SELECT 1 FROM products p JOIN variants v ON v.product_id = p.id WHERE p.drop_id = drops.id AND p.active = 1 AND v.total - v.sold_paid - v.held - v.sold_onsite > 0`;
  await env.DB.batch([
    env.DB.prepare(`UPDATE drops SET sold_out_at = ?1 WHERE status = 'published' AND sold_out_at IS NULL AND archived_at IS NULL
      AND COALESCE(json_extract(copy, '$.online'), 1) != 0
      AND (opens_at IS NULL OR opens_at <= ?1)
      AND EXISTS (SELECT 1 FROM products p WHERE p.drop_id = drops.id AND p.active = 1)
      AND NOT EXISTS (${avail})`).bind(now),
    // Stock came back (released hold, void, added inventory) before the drop was archived.
    env.DB.prepare(`UPDATE drops SET sold_out_at = NULL WHERE sold_out_at IS NOT NULL AND archived_at IS NULL
      AND sold_out_at + archive_after_days * ${DAY} > ?1 AND EXISTS (${avail})`).bind(now),
  ]);
}

export async function orderItems(env, id) {
  const { results } = await env.DB.prepare('SELECT variant_id, qty, price, product_name, variant_label FROM order_items WHERE order_id = ?').bind(id).all();
  return results;
}

// held → released, exactly once, for an order now expired or rejected.
export function releaseStatements(env, orderId, items) {
  const guard = `EXISTS (SELECT 1 FROM orders WHERE id = ? AND status IN ('expired','rejected') AND stock_state = 'held')`;
  return [
    ...items.map((i) => env.DB.prepare(`UPDATE variants SET held = held - ? WHERE id = ? AND ${guard}`).bind(i.qty, i.variant_id, orderId)),
    env.DB.prepare("UPDATE orders SET stock_state = 'released' WHERE id = ? AND status IN ('expired','rejected') AND stock_state = 'held'").bind(orderId),
  ];
}

// held → paid, exactly once, for an approved order.
export function settleStatements(env, orderId, items) {
  const guard = `EXISTS (SELECT 1 FROM orders WHERE id = ? AND status = 'paid' AND stock_state = 'held')`;
  return [
    ...items.map((i) => env.DB.prepare(`UPDATE variants SET held = held - ?, sold_paid = sold_paid + ? WHERE id = ? AND ${guard}`).bind(i.qty, i.qty, i.variant_id, orderId)),
    env.DB.prepare("UPDATE orders SET stock_state = 'paid' WHERE id = ? AND status = 'paid' AND stock_state = 'held'").bind(orderId),
  ];
}

export const isConstraint = (err) => /CHECK constraint|constraint failed/i.test(String(err?.message || err));

// Expires unpaid holds whose 60 minutes are up. Proof-uploaded orders are frozen, never expired.
export async function expireHolds(env, now = Date.now()) {
  const { results } = await env.DB.prepare("SELECT id, email, whatsapp, ip FROM orders WHERE status = 'pending' AND hold_until < ? LIMIT 200").bind(now).all();
  const expired = [];
  for (const o of results) {
    const items = await orderItems(env, o.id);
    const res = await env.DB.batch([
      env.DB.prepare("UPDATE orders SET status = 'expired', expired_at = ? WHERE id = ? AND status = 'pending' AND hold_until < ?").bind(now, o.id, now),
      ...releaseStatements(env, o.id, items),
    ]);
    if (res[0].meta.changes) expired.push(o);
  }
  if (expired.length) await refreshSoldOut(env, now);
  return expired;
}
