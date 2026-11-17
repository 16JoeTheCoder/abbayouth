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
