// Stock maths, cart rules, drop lifecycle and the abuse limit. Pure; shared by Worker and browser.

export const HOLD_MS = 60 * 60 * 1000;
export const DAY = 24 * 60 * 60 * 1000;
export const MAX_LIVE = 5;
export const ABUSE_LIMIT = 3;

export function available(v) {
  return Math.max(0, (v.total | 0) - (v.sold_paid | 0) - (v.held | 0) - (v.sold_onsite | 0));
}

// Lifecycle: draft → upcoming → live → sold out (stamp) → archived (N days after selling out, or manual).
export function dropStatus(d, now, availableTotal) {
  if (d.status !== 'published') return 'draft';
  if (d.archived_at && d.archived_at <= now) return 'archived';
  if (d.opens_at && d.opens_at > now) return 'upcoming';
  if (d.sold_out_at) {
    const days = d.archive_after_days ?? 7;
    if (d.sold_out_at + days * DAY <= now) return 'archived';
    return 'soldout';
  }
  if (availableTotal != null && availableTotal <= 0) return 'soldout';
  return 'live';
}

// Merges duplicate lines and checks quantities, per-product max and current availability.
// lines: [{variant_id, qty}], variants: Map id → {id, product_id, label, ...counts}, products: Map id → {max_per_order, name, active}
export function checkCart(lines, variants, products, { ignoreStock = false } = {}) {
  const errors = [];
  const merged = new Map();
  if (!Array.isArray(lines) || !lines.length) return { lines: [], errors: ['your bag is empty'] };
  if (lines.length > 30) return { lines: [], errors: ['too many lines in the bag'] };
  for (const l of lines) {
    const id = Number(l?.variant_id);
    const qty = Number(l?.qty);
    if (!Number.isInteger(id) || !Number.isInteger(qty) || qty < 1 || qty > 99) {
      errors.push('a line in your bag is not valid');
      continue;
    }
    merged.set(id, (merged.get(id) || 0) + qty);
  }
  const perProduct = new Map();
  const out = [];
  for (const [id, qty] of merged) {
    const v = variants.get(id);
    const p = v && products.get(v.product_id);
    if (!v || !p || !p.active) { errors.push('an item in your bag is no longer for sale'); continue; }
    perProduct.set(p.id, (perProduct.get(p.id) || 0) + qty);
    if (!ignoreStock && available(v) < qty) {
      const a = available(v);
      errors.push(a ? `only ${a} left of ${p.name} · ${v.label}` : `${p.name} · ${v.label} is sold out`);
    }
    out.push({ variant_id: id, qty, price: p.price, product_id: p.id, product_name: p.name, variant_label: v.label });
  }
  for (const [pid, n] of perProduct) {
    const p = products.get(pid);
    if (p.max_per_order && n > p.max_per_order) errors.push(`max ${p.max_per_order} of ${p.name} per order`);
  }
  return { lines: out, errors };
}

export const subtotal = (lines) => lines.reduce((s, l) => s + l.price * l.qty, 0);

// 3 expired (unpaid) orders in 24h for the same email or WhatsApp blocks new orders.
// expiredAts: expiry times (ms) of that contact's expired orders.
export function blockedUntil(expiredAts, now) {
  const recent = expiredAts.filter((t) => t && t > now - DAY).sort((a, b) => b - a);
  if (recent.length < ABUSE_LIMIT) return 0;
  return recent[ABUSE_LIMIT - 1] + DAY; // blocked until the oldest of the last three ages out
}

export const idr = (n) => 'idr ' + Number(n || 0).toLocaleString('id-ID');

// Sales across both channels. orders: paid/collected online orders with items; onsite: non-voided
// merch-table sales. Returns totals, a by-product table, the cash/QRIS split and every sale, newest first.
export function salesSummary(orders, onsite) {
  const sales = [];
  for (const o of orders || []) sales.push({ at: o.decided_at || o.created_at, channel: 'online', ref: o.id, name: o.name, items: o.items || [], method: 'QRIS / transfer', total: o.subtotal | 0 });
  for (const s of onsite || []) sales.push({ at: s.at, channel: 'onsite', ref: 'Sale ' + s.id, name: s.buyer_name || '', items: s.items || [], method: s.method === 'cash' ? 'Cash' : 'QRIS', total: s.total | 0 });
  sales.sort((a, b) => b.at - a.at);
  const by = new Map();
  let items = 0;
  const split = { cash: 0, qris: 0 };
  const sum = { all: 0, online: 0, onsite: 0 };
  for (const x of sales) {
    sum.all += x.total;
    sum[x.channel] += x.total;
    if (x.channel === 'onsite') split[x.method === 'Cash' ? 'cash' : 'qris'] += x.total;
    for (const i of x.items) {
      const q = i.qty | 0;
      items += q;
      const k = i.product_name;
      const row = by.get(k) || by.set(k, { name: k, online: 0, onsite: 0, revenue: 0 }).get(k);
      row[x.channel] += q;
      row.revenue += q * (i.price | 0);
    }
  }
  return { total: sum.all, online: sum.online, onsite: sum.onsite, items, split, byProduct: [...by.values()].sort((a, b) => b.revenue - a.revenue), sales };
}
