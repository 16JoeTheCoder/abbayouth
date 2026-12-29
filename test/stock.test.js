import { test } from 'node:test';
import assert from 'node:assert/strict';
import { available, checkCart, dropStatus, blockedUntil, DAY, subtotal } from '../apps/sektor/src/host/public/js/shared/stock.js';

test('shown stock = total - (paid + holds + on-site)', () => {
  assert.equal(available({ total: 25, sold_paid: 10, held: 3, sold_onsite: 2 }), 10);
  assert.equal(available({ total: 5, sold_paid: 5, held: 1, sold_onsite: 0 }), 0, 'never negative');
});

const products = new Map([[1, { id: 1, name: 'hoodie', price: 350000, max_per_order: 2, active: 1 }], [2, { id: 2, name: 'tee', price: 180000, max_per_order: null, active: 1 }]]);
const variants = new Map([
  [10, { id: 10, product_id: 1, label: 'm', total: 5, sold_paid: 0, held: 4, sold_onsite: 0 }],
  [11, { id: 11, product_id: 1, label: 'l', total: 5, sold_paid: 0, held: 0, sold_onsite: 0 }],
  [20, { id: 20, product_id: 2, label: 's', total: 3, sold_paid: 3, held: 0, sold_onsite: 0 }],
  [21, { id: 21, product_id: 2, label: 'm', total: 9, sold_paid: 0, held: 0, sold_onsite: 0 }],
]);

test('cart: merges lines, enforces max per order across sizes and availability', () => {
  let r = checkCart([{ variant_id: 11, qty: 1 }, { variant_id: 11, qty: 1 }], variants, products);
  assert.deepEqual(r.errors, []);
  assert.equal(r.lines[0].qty, 2);
  r = checkCart([{ variant_id: 10, qty: 1 }, { variant_id: 11, qty: 2 }], variants, products);
  assert.ok(r.errors.some((e) => e.includes('max 2')));
  r = checkCart([{ variant_id: 10, qty: 2 }], variants, products);
  assert.ok(r.errors.some((e) => e.includes('only 1 left')));
  r = checkCart([{ variant_id: 20, qty: 1 }], variants, products);
  assert.ok(r.errors.some((e) => e.includes('sold out')));
  r = checkCart([{ variant_id: 21, qty: 9 }, { variant_id: 11, qty: 1 }], variants, products);
  assert.deepEqual(r.errors, []);
  assert.equal(subtotal(r.lines), 9 * 180000 + 350000);
});

test('cart: rejects junk', () => {
  assert.ok(checkCart([], variants, products).errors.length);
  assert.ok(checkCart([{ variant_id: 'x', qty: 1 }], variants, products).errors.length);
  assert.ok(checkCart([{ variant_id: 21, qty: 0 }], variants, products).errors.length);
  assert.ok(checkCart([{ variant_id: 21, qty: 1.5 }], variants, products).errors.length);
  assert.ok(checkCart([{ variant_id: 99, qty: 1 }], variants, products).errors.length);
});

test('drop lifecycle', () => {
  const now = 1_800_000_000_000;
  const d = { status: 'published', archive_after_days: 7 };
  assert.equal(dropStatus({ ...d, status: 'draft' }, now, 5), 'draft');
  assert.equal(dropStatus({ ...d, opens_at: now + 1 }, now, 5), 'upcoming');
  assert.equal(dropStatus(d, now, 5), 'live');
  assert.equal(dropStatus(d, now, 0), 'soldout');
  assert.equal(dropStatus({ ...d, sold_out_at: now - 6 * DAY }, now, 0), 'soldout');
  assert.equal(dropStatus({ ...d, sold_out_at: now - 7 * DAY }, now, 0), 'archived');
  assert.equal(dropStatus({ ...d, archive_after_days: 2, sold_out_at: now - 3 * DAY }, now, 0), 'archived');
  assert.equal(dropStatus({ ...d, archived_at: now - 1 }, now, 5), 'archived');
});

test('abuse limit: 3 expired orders in 24h blocks for 24h after the third-latest', () => {
  const now = 1_800_000_000_000;
  assert.equal(blockedUntil([now - 1000, now - 2000], now), 0);
  const t = [now - 1000, now - 2000, now - 3000];
  assert.equal(blockedUntil(t, now), now - 3000 + DAY);
  assert.equal(blockedUntil([now - 1000, now - 2000, now - DAY - 1], now), 0, 'old expiries age out');
  assert.equal(blockedUntil([now - 10, now - 20, now - 30, now - 40], now), now - 30 + DAY);
});
