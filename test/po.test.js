// Purchase Order flow + Admin Orders Export + Stock CSV Template/Import/Export tests.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { makeDB, makeCtx } from './d1.js';
import worker from '../apps/sektor/src/host/abbayouth/src/index.js';
import { bust } from '../apps/sektor/src/host/abbayouth/src/lib/store.js';
import { parseCsv } from '../apps/sektor/src/host/public/js/shared/csv.js';

const SECRET = 'test-pass-secret-must-be-at-least-32-bytes-long';

class MockHTMLRewriter {
  constructor() {
    this.handlers = [];
  }
  on(selector, handler) {
    this.handlers.push({ selector, handler });
    return this;
  }
  transform(response) {
    const handlers = this.handlers;
    const bodyPromise = response.text().then((html) => {
      let out = html;
      for (const { selector, handler } of handlers) {
        if (!handler.element) continue;
        if (selector === 'script#page-data') {
          let inner = null;
          handler.element({ setInnerContent(c) { inner = c; } });
          if (inner !== null) {
            out = out.replace(/(<script\b[^>]*id=["']page-data["'][^>]*>)[\s\S]*?(<\/script>)/i, `$1${inner}$2`);
          }
        }
      }
      return out;
    });
    return new Response(
      new ReadableStream({
        async start(ctrl) {
          ctrl.enqueue(new TextEncoder().encode(await bodyPromise));
          ctrl.close();
        },
      }),
      { status: response.status, headers: response.headers },
    );
  }
}

function makeEnv(db) {
  return {
    DB: db,
    PASS_SECRET: SECRET,
    DEV_MODE: '1',
    DEV_AUTH_EMAIL: 'admin@abbayouthpluit.com',
    SITE_URL: 'https://abbayouthpluit.com',
    ASSETS: {
      async fetch(req) {
        const u = new URL(req.url);
        const rel = u.pathname.replace(/^\/+/, '');
        const text = readFileSync(join('apps/sektor/src/host/public', rel), 'utf8');
        return new Response(text, { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8' } });
      },
    },
  };
}

async function setupEnv() {
  globalThis.HTMLRewriter = MockHTMLRewriter;
  bust();
  const db = makeDB();
  await db.prepare("INSERT OR REPLACE INTO roles (email, role, added_by, added_at) VALUES (?, ?, 'seed', ?)").bind('admin@abbayouthpluit.com', 'creator', Date.now()).run();
  return { db, env: makeEnv(db) };
}

async function call(env, path, { method = 'GET', jsonBody = null, origin = 'http://127.0.0.1:8787' } = {}) {
  const headers = new Headers();
  if (method !== 'GET' && method !== 'HEAD') headers.set('Origin', origin);
  let body = null;
  if (jsonBody !== null) {
    headers.set('Content-Type', 'application/json');
    body = JSON.stringify(jsonBody);
  }
  const req = new Request(`http://127.0.0.1:8787${path}`, { method, headers, body });
  const ctx = makeCtx();
  const res = await worker.fetch(req, env, ctx);
  await ctx.done();
  return res;
}

test('GET /po redirects 301 to /aboveall/po preserving query string and /aboveall/po renders', async () => {
  const { env } = await setupEnv();

  const redir = await call(env, '/po?src=qr');
  assert.equal(redir.status, 301);
  assert.equal(redir.headers.get('location'), 'http://127.0.0.1:8787/aboveall/po?src=qr');

  const pg = await call(env, '/aboveall/po?src=qr');
  assert.equal(pg.status, 200);
  const html = await pg.text();
  assert.match(html, /po-progress-fill/);
  assert.match(html, /\/js\/po\.js/);
  assert.doesNotMatch(html, /gsap|lenis/i);
});

test('GET /api/po/catalog returns active published TGBTG products and pickup details', async () => {
  const { env } = await setupEnv();
  const res = await call(env, '/api/po/catalog');
  assert.equal(res.status, 200);
  const data = await res.json();

  assert.equal(data.pickup_address, 'House of Miracles (HOM), 3rd Floor, Jl. Pluit Raya No. 40–43, North Jakarta');
  assert.match(data.pickup_maps_url, /google\.com\/maps/);
  assert.equal(typeof data.track_stock_counts, 'boolean');
  assert.ok(Array.isArray(data.products) && data.products.length >= 1, 'should return seeded TGBTG products');
  assert.ok(data.products.every((p) => Array.isArray(p.variants) && p.variants.length > 0));
});

test('POST /api/po/submit handles pickup, delivery, validation, and out-of-stock rejection', async () => {
  const { db, env } = await setupEnv();
  const cat = await (await call(env, '/api/po/catalog')).json();
  const firstProduct = cat.products[0];
  const firstVariant = firstProduct.variants[0];
  const secondVariant = firstProduct.variants[1] || cat.products[1].variants[0];

  // 1. Self Pick-up from QR source
  const pickupRes = await call(env, '/api/po/submit', {
    method: 'POST',
    jsonBody: {
      name: 'Budi Santoso',
      whatsapp: '081234567890',
      items: [{ variant_id: firstVariant.id, qty: 2 }],
      fulfillment_method: 'pickup',
      source: 'qr',
    },
  });
  assert.equal(pickupRes.status, 201);
  const pickupOrder = await pickupRes.json();
  assert.equal(pickupOrder.ok, true);
  assert.match(pickupOrder.order_id, /^XYZ-[A-Z0-9]{5}$/);
  assert.equal(pickupOrder.whatsapp, '+6281234567890');
  assert.equal(pickupOrder.fulfillment_method, 'pickup');
  assert.equal(pickupOrder.pickup_location, cat.pickup_address);
  assert.equal(pickupOrder.delivery_address, null);
  assert.equal(pickupOrder.delivery_fee_status, 'none');
  assert.equal(pickupOrder.order_source, 'qr');
  assert.equal(pickupOrder.subtotal, firstProduct.price * 2);

  // Verify DB row
  const row = await db.prepare('SELECT * FROM orders WHERE id = ?').bind(pickupOrder.order_id).first();
  assert.equal(row.email, '');
  assert.equal(row.status, 'pending');
  assert.equal(row.order_source, 'qr');

  // 2. Delivery missing address -> 400
  const missingAddr = await call(env, '/api/po/submit', {
    method: 'POST',
    jsonBody: {
      name: 'Siti Rahma',
      whatsapp: '081299998888',
      items: [{ variant_id: firstVariant.id, qty: 1 }],
      fulfillment_method: 'delivery',
      delivery_address: '',
    },
  });
  assert.equal(missingAddr.status, 400);

  // 3. Valid Delivery order
  const deliveryRes = await call(env, '/api/po/submit', {
    method: 'POST',
    jsonBody: {
      name: 'Siti Rahma',
      whatsapp: '0812-9999-8888',
      items: [{ variant_id: secondVariant.id, qty: 1 }],
      fulfillment_method: 'delivery',
      delivery_address: 'Jl. Pluit Karang Barat No. 12, Jakarta Utara 14450',
      delivery_notes: 'Titip satpam',
      source: 'web',
    },
  });
  assert.equal(deliveryRes.status, 201);
  const deliveryOrder = await deliveryRes.json();
  assert.equal(deliveryOrder.fulfillment_method, 'delivery');
  assert.equal(deliveryOrder.pickup_location, null);
  assert.equal(deliveryOrder.delivery_address, 'Jl. Pluit Karang Barat No. 12, Jakarta Utara 14450');
  assert.equal(deliveryOrder.delivery_notes, 'Titip satpam');
  assert.equal(deliveryOrder.delivery_fee_status, 'tbd_whatsapp');

  // 4. Out-of-stock rejection (in_stock = 0)
  await db.prepare('UPDATE variants SET in_stock = 0 WHERE id = ?').bind(firstVariant.id).run();
  const oosRes = await call(env, '/api/po/submit', {
    method: 'POST',
    jsonBody: {
      name: 'Andi',
      whatsapp: '081311112222',
      items: [{ variant_id: firstVariant.id, qty: 1 }],
      fulfillment_method: 'pickup',
    },
  });
  assert.equal(oosRes.status, 409);

  // 5. Counted stock enforcement + admin approval on empty-email PO
  await db.prepare('UPDATE variants SET in_stock = 1, total = 3, sold_paid = 0, held = 0, sold_onsite = 0 WHERE id = ?').bind(firstVariant.id).run();
  await db.prepare("INSERT OR REPLACE INTO kv (key, value, updated_by, updated_at) VALUES ('set:count_stock', 'true', 'test', ?)").bind(Date.now()).run();

  const overRes = await call(env, '/api/po/submit', {
    method: 'POST',
    jsonBody: {
      name: 'Over Buyer',
      whatsapp: '081355556666',
      items: [{ variant_id: firstVariant.id, qty: 4 }],
      fulfillment_method: 'pickup',
    },
  });
  assert.equal(overRes.status, 409);

  const countedOk = await call(env, '/api/po/submit', {
    method: 'POST',
    jsonBody: {
      name: 'Counted Buyer',
      whatsapp: '081355556666',
      items: [{ variant_id: firstVariant.id, qty: 2 }],
      fulfillment_method: 'pickup',
    },
  });
  assert.equal(countedOk.status, 201);
  const countedData = await countedOk.json();
  const vAfterHold = await db.prepare('SELECT held, sold_paid FROM variants WHERE id = ?').bind(firstVariant.id).first();
  assert.equal(vAfterHold.held, 2);

  // Admin approves the PO (empty email must not error)
  const approveRes = await call(env, `/api/admin/orders/${countedData.order_id}/approve`, { method: 'POST', jsonBody: {} });
  assert.equal(approveRes.status, 200);
  const vAfterApprove = await db.prepare('SELECT held, sold_paid FROM variants WHERE id = ?').bind(firstVariant.id).first();
  assert.equal(vAfterApprove.held, 0);
  assert.equal(vAfterApprove.sold_paid, 2);
});

test('Admin orders.csv & orders.json exports include PO fulfillment and source columns', async () => {
  const { env } = await setupEnv();
  const cat = await (await call(env, '/api/po/catalog')).json();
  const vid = cat.products[0].variants[0].id;

  const sub = await call(env, '/api/po/submit', {
    method: 'POST',
    jsonBody: {
      name: 'Export Tester',
      whatsapp: '081200001111',
      items: [{ variant_id: vid, qty: 1 }],
      fulfillment_method: 'delivery',
      delivery_address: 'Jl. Muara Karang Blok Z 14450',
      delivery_notes: 'Pagar hitam',
      source: 'qr',
    },
  });
  const created = await sub.json();

  const csvRes = await call(env, '/api/admin/export/orders.csv');
  assert.equal(csvRes.status, 200);
  const csvBytes = new Uint8Array(await csvRes.arrayBuffer());
  assert.deepEqual([...csvBytes.slice(0, 3)], [0xef, 0xbb, 0xbf], 'orders.csv must include UTF-8 BOM bytes');
  const csvText = new TextDecoder('utf-8', { ignoreBOM: true }).decode(csvBytes);
  const parsed = parseCsv(csvText);
  assert.deepEqual(parsed[0], [
    'order_id', 'status', 'order_source', 'name', 'whatsapp', 'email', 'items', 'subtotal_idr',
    'fulfillment_method', 'pickup_location', 'delivery_address', 'delivery_notes', 'delivery_fee_status',
    'created_at', 'decided_at', 'decided_by', 'collected_at',
  ]);
  const orderRow = parsed.find((r) => r[0] === created.order_id);
  assert.ok(orderRow, 'created PO should appear in orders.csv');
  assert.equal(orderRow[2], 'qr');
  assert.equal(orderRow[8], 'delivery');
  assert.equal(orderRow[10], 'Jl. Muara Karang Blok Z 14450');
  assert.equal(orderRow[11], 'Pagar hitam');
  assert.equal(orderRow[12], 'tbd_whatsapp');

  const jsonRes = await call(env, '/api/admin/export/orders.json');
  assert.equal(jsonRes.status, 200);
  const jsonData = await jsonRes.json();
  const jOrder = jsonData.orders.find((o) => o.order_id === created.order_id);
  assert.ok(jOrder);
  assert.equal(jOrder.fulfillment_method, 'delivery');
  assert.equal(jOrder.delivery_address, 'Jl. Muara Karang Blok Z 14450');
  assert.equal(jOrder.delivery_fee_status, 'tbd_whatsapp');
  assert.equal(jOrder.items.length, 1);
});

test('Stock CSV template -> import preview/commit -> stock.csv round-trip + legacy 6-col compat', async () => {
  const { db, env } = await setupEnv();

  // 1. Download template CSV
  const tplRes = await call(env, '/api/admin/export/stock-template.csv');
  assert.equal(tplRes.status, 200);
  const tplBytes = new Uint8Array(await tplRes.arrayBuffer());
  assert.deepEqual([...tplBytes.slice(0, 3)], [0xef, 0xbb, 0xbf], 'stock-template.csv must include UTF-8 BOM bytes');
  const tplText = new TextDecoder('utf-8', { ignoreBOM: true }).decode(tplBytes);
  const rows = parseCsv(tplText);
  assert.deepEqual(rows[0], ['drop_slug', 'product', 'price_idr', 'max_per_order', 'size', 'total_stock', 'in_stock']);
  assert.ok(rows.length > 1, 'template should prefill active variants');

  // 2. Edit first two rows: set total_stock=25, in_stock=false on row 1; total_stock=40, in_stock=yes on row 2
  const r1 = rows[1].slice();
  const r2 = rows[2].slice();
  r1[5] = '25';
  r1[6] = 'false';
  r2[5] = '40';
  r2[6] = 'yes';
  const editedCsv = [rows[0], r1, r2].map((r) => r.join(',')).join('\r\n');

  const prevRes = await call(env, '/api/admin/import/preview', { method: 'POST', jsonBody: { csv: editedCsv } });
  assert.equal(prevRes.status, 200);
  const prev = await prevRes.json();
  assert.equal(prev.problems.length, 0);
  assert.equal(prev.plan.length, 2);
  assert.equal(prev.plan[0].total, 25);
  assert.equal(prev.plan[0].in_stock, 0);
  assert.equal(prev.plan[1].total, 40);
  assert.equal(prev.plan[1].in_stock, 1);

  const commitRes = await call(env, '/api/admin/import/commit', { method: 'POST', jsonBody: { csv: editedCsv } });
  assert.equal(commitRes.status, 200);
  assert.equal((await commitRes.json()).rows, 2);

  // 3. Export live stock.csv and verify updates persisted
  const stockRes = await call(env, '/api/admin/export/stock.csv');
  assert.equal(stockRes.status, 200);
  const stockRows = parseCsv(await stockRes.text());
  const match1 = stockRows.find((r) => r[0] === r1[0] && r[1] === r1[1] && r[4] === r1[4]);
  const match2 = stockRows.find((r) => r[0] === r2[0] && r[1] === r2[1] && r[4] === r2[4]);
  assert.equal(match1[5], '25');
  assert.equal(match1[6], '0');
  assert.equal(match2[5], '40');
  assert.equal(match2[6], '1');

  // 4. Legacy 6-column CSV without in_stock column still imports cleanly and preserves in_stock
  const legacyCsv = [
    'drop_slug,product,price_idr,max_per_order,size,total_stock',
    `${r1[0]},${r1[1]},${r1[2]},,${r1[4]},30`,
  ].join('\r\n');
  const legCommit = await call(env, '/api/admin/import/commit', { method: 'POST', jsonBody: { csv: legacyCsv } });
  assert.equal(legCommit.status, 200);
  const afterLeg = parseCsv(await (await call(env, '/api/admin/export/stock.csv')).text());
  const matchLeg = afterLeg.find((r) => r[0] === r1[0] && r[1] === r1[1] && r[4] === r1[4]);
  assert.equal(matchLeg[5], '30');
  assert.equal(matchLeg[6], '0', 'omitting in_stock should preserve existing flag');

  // 5. Reject total_stock below sold+held+onsite
  const targetVar = await db
    .prepare('SELECT v.id FROM variants v JOIN products p ON p.id = v.product_id WHERE p.name = ? AND v.label = ?')
    .bind(r2[1], r2[4])
    .first();
  await db.prepare('UPDATE variants SET sold_paid = 5 WHERE id = ?').bind(targetVar.id).run();
  const badStockCsv = [rows[0].join(','), `${r2[0]},${r2[1]},${r2[2]},,${r2[4]},3,1`].join('\r\n');
  const badPrev = await (await call(env, '/api/admin/import/preview', { method: 'POST', jsonBody: { csv: badStockCsv } })).json();
  assert.ok(badPrev.problems.length > 0, 'should flag total below already sold/held');
});
