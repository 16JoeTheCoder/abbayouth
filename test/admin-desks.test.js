// Admin Desks & Soft-Run UI verification tests:
// 1. Soft-run 2-hour max TTL (120 min clamp across REST API & MCP soft_run_manage).
// 2. Door-role routing: GET /admin -> 302 /scan, GET /admin/walkin -> 200 initialRoute:"walkin",
//    and GET /api/studio/bootstrap minimal door-only payload.
// 3. Walk-in Desk API: /boot, /config (skip_ids ignoring core fields), /register (skipped fields,
//    check_in_now, duplicate email handling), plus public /quick-register skip_ids sync.
// 4. Preorder Desk API: /boot (drops + stock + attendees omitting @test.invalid + recent),
//    /create (paid + hold atomic D1 batch, 409 oversell rollback, update_reg, create_reg).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { makeDB, makeCtx } from './d1.js';
import worker from '../apps/sektor/src/host/abbayouth/src/index.js';
import { DEFAULT_FORM } from '../apps/sektor/src/host/public/js/shared/form.js';
import { bust } from '../apps/sektor/src/host/abbayouth/src/lib/store.js';

const SECRET = 'test-pass-secret-must-be-at-least-32-bytes-long';
const MCP_TOKEN = 'test-mcp-bearer-token-32-bytes-minimum';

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
      let headAppended = '';
      let headBeforeEnd = '';
      for (const { selector, handler } of handlers) {
        if (!handler.element) continue;
        if (selector === 'head') {
          handler.element({
            append(chunk) {
              headAppended += chunk;
            },
            onEndTag(cb) {
              cb({
                before(chunk) {
                  headBeforeEnd += chunk;
                },
              });
            },
          });
        }
        if (selector === 'script#page-data') {
          let inner = null;
          handler.element({
            setInnerContent(content) {
              inner = content;
            },
          });
          if (inner !== null) {
            out = out.replace(/(<script\b[^>]*id=["']page-data["'][^>]*>)[\s\S]*?(<\/script>)/i, `$1${inner}$2`);
          }
        }
      }
      if (headAppended || headBeforeEnd) {
        out = out.replace(/<\/head>/i, `${headAppended}${headBeforeEnd}</head>`);
      }
      return out;
    });
    return {
      get body() {
        return new ReadableStream({
          async start(controller) {
            const text = await bodyPromise;
            controller.enqueue(new TextEncoder().encode(text));
            controller.close();
          },
        });
      },
    };
  }
}

function makeLimiter(limit = 60) {
  const counts = new Map();
  return {
    async limit({ key }) {
      const n = (counts.get(key) || 0) + 1;
      counts.set(key, n);
      return { success: n <= limit };
    },
  };
}

function makeAssets() {
  return {
    async fetch(req) {
      const url = new URL(typeof req === 'string' ? req : req.url);
      const rel = url.pathname.replace(/^\/+/, '');
      try {
        const data = readFileSync(join(process.cwd(), 'apps/sektor/src/host/public', rel), 'utf8');
        const ct = rel.endsWith('.html') ? 'text/html; charset=utf-8' : 'application/octet-stream';
        return new Response(data, { status: 200, headers: { 'Content-Type': ct } });
      } catch {
        return new Response('not found', { status: 404 });
      }
    },
  };
}

async function makeEnv({ regClose = Date.now() - 3600e3 } = {}) {
  bust();
  const db = makeDB();
  await db.prepare("INSERT OR REPLACE INTO kv (key, value, updated_at) VALUES ('set:reg_close', ?, 1)").bind(JSON.stringify(regClose)).run();
  await db.prepare("INSERT INTO roles (email, role, added_at, added_by) VALUES ('admin@church.id', 'admin', 1, 'seed')").run();
  await db.prepare("INSERT INTO roles (email, role, added_at, added_by) VALUES ('usher@church.id', 'registration', 1, 'seed')").run();
  await db.prepare("INSERT INTO roles (email, role, added_at, added_by) VALUES ('shop@church.id', 'shop_manager', 1, 'seed')").run();
  await db
    .prepare("INSERT INTO form_versions (form, status, definition, created_at, published_at) VALUES ('register', 'published', ?, 1, 1)")
    .bind(JSON.stringify(DEFAULT_FORM))
    .run();

  return {
    DB: db,
    ASSETS: makeAssets(),
    PASS_SECRET: SECRET,
    MCP_API_KEY: MCP_TOKEN,
    DEV_MODE: '1',
    DEV_AUTH_EMAIL: 'admin@church.id',
    TURNSTILE_SECRET: 'dev-skip',
    TURNSTILE_SITEKEY: 'test-sitekey',
    SITE_URL: 'https://abbayouthpluit.com',
    RL_PUBLIC: makeLimiter(100),
    RL_STRICT: makeLimiter(100),
    RL_SCAN: makeLimiter(100),
  };
}

async function hit(env, path, { method = 'GET', body, email, headers = {} } = {}) {
  const ctx = makeCtx();
  const h = new Headers({
    Origin: 'https://abbayouthpluit.com',
    ...headers,
  });
  if (email) h.set('X-Dev-Email', email);
  let payload;
  if (body !== undefined) {
    h.set('Content-Type', 'application/json');
    payload = JSON.stringify(body);
  }
  const req = new Request('https://abbayouthpluit.com' + path, { method, headers: h, body: payload });
  const prevRewriter = globalThis.HTMLRewriter;
  globalThis.HTMLRewriter = MockHTMLRewriter;
  try {
    const res = await worker.fetch(req, env, ctx);
    await ctx.done();
    return res;
  } finally {
    globalThis.HTMLRewriter = prevRewriter;
  }
}

function extractPageData(html) {
  const m = /<script\b[^>]*id=["']page-data["'][^>]*>([\s\S]*?)<\/script>/i.exec(html);
  return m ? JSON.parse(m[1] || '{}') : null;
}

test('Soft-run TTL clamps to 120 minutes max across REST API and MCP soft_run_manage', async () => {
  const env = await makeEnv();

  // 1. REST POST /api/admin/soft-run with ttl_minutes: 300 -> clamped to 120
  const r1 = await hit(env, '/api/admin/soft-run', {
    method: 'POST',
    email: 'admin@church.id',
    body: { count: 3, label: 'REST Cap Test', ttl_minutes: 300 },
  });
  assert.equal(r1.status, 200);
  const j1 = await r1.json();
  assert.equal(j1.ok, true);
  assert.equal(j1.expires_in_minutes, 120);
  assert.equal(j1.count, 3);
  assert.match(j1.folder_url, /\/b\/[A-Za-z0-9-]+\.[A-Za-z0-9_-]{22}$/);

  // 2. MCP soft_run_manage with ttl_minutes: 300 -> clamped to 120
  const mcpRes = await hit(env, '/api/mcp', {
    method: 'POST',
    headers: { Authorization: `Bearer ${MCP_TOKEN}` },
    body: {
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/call',
      params: {
        name: 'soft_run_manage',
        arguments: { action: 'create', count: 2, label: 'MCP Cap Test', ttl_minutes: 300 },
      },
    },
  });
  assert.equal(mcpRes.status, 200);
  const mcpJson = await mcpRes.json();
  const payload = JSON.parse(mcpJson.result.content[0].text);
  assert.equal(payload.ok, true);
  assert.equal(payload.expires_in_minutes, 120);

  // 3. List returns both runs with remaining_minutes <= 120
  const listRes = await hit(env, '/api/admin/soft-run', { email: 'admin@church.id' });
  const listJson = await listRes.json();
  assert.equal(listJson.ok, true);
  assert.equal(listJson.runs.length, 2);
  for (const run of listJson.runs) {
    assert.ok(run.remaining_minutes <= 120 && run.remaining_minutes >= 119);
  }
});

test('Door-role routing: GET /admin redirects 302 /scan while GET /admin/walkin serves studio with initialRoute walkin', async () => {
  const env = await makeEnv();

  // Exact GET /admin as registration-only -> 302 /scan
  const adminRes = await hit(env, '/admin', { email: 'usher@church.id' });
  assert.equal(adminRes.status, 302);
  assert.ok(adminRes.headers.get('Location').endsWith('/scan'));
  assert.equal(adminRes.headers.get('Cache-Control'), 'no-store');

  // GET /admin/walkin as registration-only -> 200 with initialRoute: "walkin"
  const walkinRes = await hit(env, '/admin/walkin', { email: 'usher@church.id' });
  assert.equal(walkinRes.status, 200);
  const html = await walkinRes.text();
  const data = extractPageData(html);
  assert.equal(data.email, 'usher@church.id');
  assert.deepEqual(data.roles, ['registration']);
  assert.equal(data.initialRoute, 'walkin');

  // GET /api/studio/bootstrap as registration-only -> minimal non-leaking payload
  const bootRes = await hit(env, '/api/studio/bootstrap', { email: 'usher@church.id' });
  assert.equal(bootRes.status, 200);
  const boot = await bootRes.json();
  assert.equal(boot.email, 'usher@church.id');
  assert.equal(boot.caps.door, true);
  assert.equal(boot.caps.studio, false);
  assert.equal(boot.caps.shop, false);
  assert.equal(boot.caps.settings, false);
  assert.equal(boot.registry, undefined);

  // Shop manager without door role cannot access /admin/walkin API
  const shopWalkinApi = await hit(env, '/api/admin/walkin/boot', { email: 'shop@church.id' });
  assert.equal(shopWalkinApi.status, 403);
});

test('Walk-In Desk config skips non-core fields (protects core), registers + auto-checks in, handles duplicates, and syncs /quick-register', async () => {
  const env = await makeEnv({ regClose: Date.now() - 3600e3 }); // past reg_close

  // Non-form role cannot change walk-in config
  const forbidCfg = await hit(env, '/api/admin/walkin/config', {
    method: 'POST',
    email: 'usher@church.id',
    body: { skip_ids: ['age'] },
  });
  assert.equal(forbidCfg.status, 403);

  // Admin skips all non-core questions AND attempts to skip core fields (name, email, whatsapp)
  const nonCoreIds = DEFAULT_FORM.questions.filter((q) => !q.core && !q.retired).map((q) => q.id);
  assert.ok(nonCoreIds.length > 0);
  const cfgRes = await hit(env, '/api/admin/walkin/config', {
    method: 'POST',
    email: 'admin@church.id',
    body: { skip_ids: ['name', 'email', 'whatsapp', ...nonCoreIds] },
  });
  assert.equal(cfgRes.status, 200);
  const cfgJson = await cfgRes.json();
  assert.equal(cfgJson.ok, true);
  assert.ok(!cfgJson.skip_ids.includes('name'));
  assert.ok(!cfgJson.skip_ids.includes('email'));
  assert.ok(!cfgJson.skip_ids.includes('whatsapp'));
  assert.deepEqual(cfgJson.skip_ids.sort(), [...nonCoreIds].sort());

  // Door role boots walk-in desk and sees skip_ids + can_config: false
  const bootRes = await hit(env, '/api/admin/walkin/boot', { email: 'usher@church.id' });
  assert.equal(bootRes.status, 200);
  const bootJson = await bootRes.json();
  assert.equal(bootJson.can_config, false);
  assert.equal(bootJson.today_walkins, 0);
  assert.deepEqual(bootJson.skip_ids.sort(), [...nonCoreIds].sort());

  // Door role registers a walk-in with ONLY core fields (all non-core skipped), check_in_now: true
  const regRes = await hit(env, '/api/admin/walkin/register', {
    method: 'POST',
    email: 'usher@church.id',
    body: {
      answers: {
        name: 'Daniel Tan',
        whatsapp: '0812 3456 7890',
        email: 'Daniel.Tan@Example.com',
      },
      check_in_now: true,
    },
  });
  assert.equal(regRes.status, 200);
  const regJson = await regRes.json();
  assert.equal(regJson.ok, true);
  assert.equal(regJson.name, 'Daniel Tan');
  assert.equal(regJson.email, 'daniel.tan@example.com');
  assert.match(regJson.code, /^\d{5}$/);
  assert.ok(regJson.checked_in_at > 0);
  assert.match(regJson.pass_url, /^\/p\//);
  assert.match(regJson.qr_png_url, /^\/qr\/p\/.+\.png$/);

  // Today walk-ins count incremented
  const boot2 = await (await hit(env, '/api/admin/walkin/boot', { email: 'usher@church.id' })).json();
  assert.equal(boot2.today_walkins, 1);

  // Duplicate email returns HTTP 200 { already: true, existing }
  const dupRes = await hit(env, '/api/admin/walkin/register', {
    method: 'POST',
    email: 'usher@church.id',
    body: {
      answers: {
        name: 'Daniel Tan Again',
        whatsapp: '081234567890',
        email: 'daniel.tan@example.com',
      },
      check_in_now: true,
    },
  });
  assert.equal(dupRes.status, 200);
  const dupJson = await dupRes.json();
  assert.equal(dupJson.already, true);
  assert.equal(dupJson.existing.id, regJson.id);
  assert.equal(dupJson.existing.code, regJson.code);
  assert.ok(dupJson.existing.checked_in_at > 0);

  // Public /quick-register reflects skip_ids and allows quick: true registration without skipped fields
  const qrPage = await hit(env, '/quick-register');
  assert.equal(qrPage.status, 200);
  const qrData = extractPageData(await qrPage.text());
  assert.deepEqual(qrData.skip_ids.sort(), [...nonCoreIds].sort());

  const pubQuickRes = await hit(env, '/api/register', {
    method: 'POST',
    body: {
      quick: true,
      consent: true,
      turnstile: 'ok',
      answers: {
        name: 'Sarah Lim',
        whatsapp: '081399988877',
        email: 'sarah.lim@example.com',
      },
    },
  });
  assert.equal(pubQuickRes.status, 200);
  const pubQuickJson = await pubQuickRes.json();
  assert.equal(pubQuickJson.ok, true);
});

test('Preorder Desk API: boot hides soft-run guests, paid/hold atomic batch, 409 oversell rollback, update_reg & create_reg', async () => {
  const env = await makeEnv();

  // Seed a real drop, product, and two variants with tight stock
  const now = Date.now();
  const dropRes = await env.DB.prepare(
    "INSERT INTO drops (slug, number, name, template, status, opens_at, created_at) VALUES ('test-drop', 'drop 99', 'test drop', 'lineup', 'published', ?, ?)",
  )
    .bind(now - 1000, now)
    .run();
  const dropId = dropRes.meta.last_row_id;

  const prodRes = await env.DB.prepare(
    "INSERT INTO products (drop_id, slug, name, subtitle, price, active, sort) VALUES (?, 'hero-tee', 'hero tee', 'heavyweight', 150000, 1, 1)",
  )
    .bind(dropId)
    .run();
  const prodId = prodRes.meta.last_row_id;

  const varMRes = await env.DB.prepare(
    "INSERT INTO variants (product_id, label, total, sold_paid, held, sold_onsite, in_stock, sort) VALUES (?, 'Black · M', 3, 0, 0, 0, 1, 1)",
  )
    .bind(prodId)
    .run();
  const varM = varMRes.meta.last_row_id;

  const varLRes = await env.DB.prepare(
    "INSERT INTO variants (product_id, label, total, sold_paid, held, sold_onsite, in_stock, sort) VALUES (?, 'Black · L', 1, 0, 0, 0, 1, 2)",
  )
    .bind(prodId)
    .run();
  const varL = varLRes.meta.last_row_id;

  // Seed one real attendee and one soft-run (@test.invalid) attendee
  await env.DB.prepare(
    "INSERT INTO registrations (id, code, name, email, whatsapp, answers, form_version, registered_at) VALUES ('reg-real-1', '12345', 'Jane Doe', 'jane@example.com', '+628111111111', '{}', 1, ?)",
  )
    .bind(now)
    .run();
  await env.DB.prepare(
    "INSERT INTO registrations (id, code, name, email, whatsapp, answers, form_version, registered_at) VALUES ('reg-soft-1', '99999', 'Test Guest 01', 'soft-run+sr1+01@test.invalid', '+620000000000', '{}', 1, ?)",
  )
    .bind(now)
    .run();

  // Registration-only user cannot access preorder API
  const forbidPre = await hit(env, '/api/admin/preorder/boot', { email: 'usher@church.id' });
  assert.equal(forbidPre.status, 403);

  // Shop manager boots preorder desk: sees live stock and omits @test.invalid attendees
  const bootRes = await hit(env, '/api/admin/preorder/boot', { email: 'shop@church.id' });
  assert.equal(bootRes.status, 200);
  const boot = await bootRes.json();
  assert.equal(boot.attendees.length, 1);
  assert.equal(boot.attendees[0].email, 'jane@example.com');
  const testDrop = boot.drops.find((d) => d.slug === 'test-drop');
  assert.ok(testDrop);
  assert.equal(testDrop.products[0].variants.find((v) => v.id === varM).available, 3);

  // 1. Create PAID preorder for existing attendee with update_reg: true
  const paidRes = await hit(env, '/api/admin/preorder/create', {
    method: 'POST',
    email: 'shop@church.id',
    body: {
      buyer: {
        reg_id: 'reg-real-1',
        name: 'Jane Doe',
        email: 'jane@example.com',
        whatsapp: '08122223333',
        update_reg: true,
        create_reg: false,
      },
      items: [{ variant_id: varM, qty: 2 }],
      mode: 'paid',
      method: 'qris',
    },
  });
  assert.equal(paidRes.status, 200);
  const paid = await paidRes.json();
  assert.equal(paid.ok, true);
  assert.match(paid.id, /^XYZ-[A-Z0-9]{5}$/);
  assert.equal(paid.status, 'paid');
  assert.equal(paid.subtotal, 300000);
  assert.match(paid.ticket_url, /^\/o\//);
  assert.match(paid.order_url, /^\/aboveall\/order\//);

  // Verify variant sold_paid incremented, order & items saved, and attendee WhatsApp updated
  const vMAfterPaid = await env.DB.prepare('SELECT sold_paid, held FROM variants WHERE id = ?').bind(varM).first();
  assert.equal(vMAfterPaid.sold_paid, 2);
  assert.equal(vMAfterPaid.held, 0);
  const regUpdated = await env.DB.prepare("SELECT whatsapp FROM registrations WHERE id = 'reg-real-1'").first();
  assert.equal(regUpdated.whatsapp, '+628122223333');

  // Verify generated order_url actually resolves 200 on the public order page
  const orderPageRes = await hit(env, paid.order_url);
  assert.equal(orderPageRes.status, 200);

  // 2. Create HOLD preorder for brand-new buyer with create_reg: true
  const holdRes = await hit(env, '/api/admin/preorder/create', {
    method: 'POST',
    email: 'shop@church.id',
    body: {
      buyer: {
        name: 'Kevin Wijaya',
        email: 'kevin.wijaya@example.com',
        whatsapp: '081988877766',
        update_reg: false,
        create_reg: true,
      },
      items: [{ variant_id: varM, qty: 1 }],
      mode: 'hold',
      method: null,
    },
  });
  assert.equal(holdRes.status, 200);
  const hold = await holdRes.json();
  assert.equal(hold.ok, true);
  assert.equal(hold.status, 'pending');
  assert.equal(hold.subtotal, 150000);
  assert.match(hold.reg_pass_url, /^\/p\//);

  // Verify held incremented and Kevin was added to registrations
  const vMAfterHold = await env.DB.prepare('SELECT sold_paid, held FROM variants WHERE id = ?').bind(varM).first();
  assert.equal(vMAfterHold.sold_paid, 2);
  assert.equal(vMAfterHold.held, 1);
  const newReg = await env.DB.prepare("SELECT name, code FROM registrations WHERE email = 'kevin.wijaya@example.com'").first();
  assert.equal(newReg.name, 'Kevin Wijaya');
  assert.match(newReg.code, /^\d{5}$/);

  // 3. Oversell attempt (varM has 0 left, varL has 1 left -> ordering both should 409 and NOT touch varL!)
  const overRes = await hit(env, '/api/admin/preorder/create', {
    method: 'POST',
    email: 'shop@church.id',
    body: {
      buyer: {
        name: 'Oversell Buyer',
        email: 'oversell@example.com',
        whatsapp: '08177776666',
      },
      items: [
        { variant_id: varL, qty: 1 },
        { variant_id: varM, qty: 1 },
      ],
      mode: 'paid',
      method: 'cash',
    },
  });
  assert.equal(overRes.status, 409);
  const overJson = await overRes.json();
  assert.match(overJson.error, /hero tee/i);

  // Verify varL was NOT modified by the failed order
  const vLAfterOver = await env.DB.prepare('SELECT sold_paid, held FROM variants WHERE id = ?').bind(varL).first();
  assert.equal(vLAfterOver.sold_paid, 0);
  assert.equal(vLAfterOver.held, 0);

  // Boot recent orders lists both committed orders with items_summary
  const boot2 = await (await hit(env, '/api/admin/preorder/boot', { email: 'shop@church.id' })).json();
  assert.equal(boot2.recent.length, 2);
  assert.match(boot2.recent[0].items_summary, /hero tee \(Black · M\) x1/);
});

test('Fulfillment mode toggle (in_stock vs preorder) & On-Site POS checkout (mode: onsite, quick_pos, 409 atomic rollback)', async () => {
  const env = await makeEnv();
  const now = Date.now();

  const dropRes = await env.DB.prepare(
    "INSERT INTO drops (slug, number, name, template, status, opens_at, created_at) VALUES ('pos-drop', 'drop 02', 'pos drop', 'lineup', 'published', ?, ?)",
  )
    .bind(now - 1000, now)
    .run();
  const dropId = dropRes.meta.last_row_id;

  const prod1 = (
    await env.DB.prepare(
      "INSERT INTO products (drop_id, slug, name, subtitle, price, active, sort) VALUES (?, 'tee-a', 'tee a', 'cotton', 150000, 1, 1)",
    )
      .bind(dropId)
      .run()
  ).meta.last_row_id;

  const prod2 = (
    await env.DB.prepare(
      "INSERT INTO products (drop_id, slug, name, subtitle, price, active, sort) VALUES (?, 'cap-b', 'cap b', 'twill', 99000, 1, 2)",
    )
      .bind(dropId)
      .run()
  ).meta.last_row_id;

  const var1 = (
    await env.DB.prepare(
      "INSERT INTO variants (product_id, label, total, sold_paid, held, sold_onsite, in_stock, sort) VALUES (?, 'M', 2, 0, 0, 0, 1, 1)",
    )
      .bind(prod1)
      .run()
  ).meta.last_row_id;

  const var2 = (
    await env.DB.prepare(
      "INSERT INTO variants (product_id, label, total, sold_paid, held, sold_onsite, in_stock, sort) VALUES (?, 'OS', 1, 0, 0, 0, 1, 1)",
    )
      .bind(prod2)
      .run()
  ).meta.last_row_id;

  // Registration-only staff cannot toggle fulfillment
  const forbidFul = await hit(env, '/api/admin/preorder/fulfillment', {
    method: 'POST',
    email: 'usher@church.id',
    body: { default: 'in_stock' },
  });
  assert.equal(forbidFul.status, 403);

  // Per-product toggle: prod1 -> in_stock, default stays preorder
  const perProd = await hit(env, '/api/admin/preorder/fulfillment', {
    method: 'POST',
    email: 'shop@church.id',
    body: { product_id: prod1, mode: 'in_stock' },
  });
  assert.equal(perProd.status, 200);
  const perJson = await perProd.json();
  assert.equal(perJson.ok, true);
  assert.equal(perJson.fulfillment.default, 'preorder');
  assert.equal(perJson.fulfillment.products[String(prod1)], 'in_stock');

  // Verify kv['set:merch_fulfillment'] persisted and /boot reflects fulfillment_mode per product
  const kvRow = await env.DB.prepare("SELECT value FROM kv WHERE key = 'set:merch_fulfillment'").first();
  assert.ok(kvRow);
  const boot1 = await (await hit(env, '/api/admin/preorder/boot', { email: 'shop@church.id' })).json();
  const d1 = boot1.drops.find((d) => d.slug === 'pos-drop');
  assert.equal(d1.products.find((p) => p.id === prod1).fulfillment_mode, 'in_stock');
  assert.equal(d1.products.find((p) => p.id === prod2).fulfillment_mode, 'preorder');

  // Booth-wide toggle: Set all to in_stock
  const bulkRes = await hit(env, '/api/admin/preorder/fulfillment', {
    method: 'POST',
    email: 'shop@church.id',
    body: { default: 'in_stock', products: {} },
  });
  assert.equal(bulkRes.status, 200);
  const boot2 = await (await hit(env, '/api/admin/preorder/boot', { email: 'shop@church.id' })).json();
  const d2 = boot2.drops.find((d) => d.slug === 'pos-drop');
  assert.equal(d2.products.find((p) => p.id === prod1).fulfillment_mode, 'in_stock');
  assert.equal(d2.products.find((p) => p.id === prod2).fulfillment_mode, 'in_stock');

  // On-Site POS checkout with quick_pos: true (no email / whatsapp required!)
  const posRes = await hit(env, '/api/admin/preorder/create', {
    method: 'POST',
    email: 'shop@church.id',
    body: {
      buyer: { name: '', email: '', whatsapp: '', quick_pos: true },
      items: [{ variant_id: var1, qty: 2 }],
      mode: 'onsite',
      method: 'qris',
    },
  });
  assert.equal(posRes.status, 200);
  const posJson = await posRes.json();
  assert.equal(posJson.ok, true);
  assert.equal(posJson.status, 'collected');
  assert.equal(posJson.mode, 'onsite');
  assert.equal(posJson.subtotal, 300000);

  // Verify variants.sold_onsite incremented & order row marked collected/paid with Walk-in Guest name
  const v1Row = await env.DB.prepare('SELECT sold_onsite, sold_paid, held FROM variants WHERE id = ?').bind(var1).first();
  assert.equal(v1Row.sold_onsite, 2);
  assert.equal(v1Row.sold_paid, 0);
  assert.equal(v1Row.held, 0);
  const ordRow = await env.DB.prepare('SELECT name, status, stock_state, collected_by FROM orders WHERE id = ?').bind(posJson.id).first();
  assert.equal(ordRow.name, 'Walk-in Guest');
  assert.equal(ordRow.status, 'collected');
  assert.equal(ordRow.stock_state, 'paid');
  assert.equal(ordRow.collected_by, 'shop@church.id');

  // Verify today_booth reflects the onsite sale
  const boot3 = await (await hit(env, '/api/admin/preorder/boot', { email: 'shop@church.id' })).json();
  assert.equal(boot3.today_booth.count, 1);
  assert.equal(boot3.today_booth.revenue, 300000);
  assert.equal(boot3.today_booth.onsite_count, 1);

  // Oversell in onsite mode (var2 has 1 left, var1 has 0 left) -> 409 and var2 NOT modified!
  const overPos = await hit(env, '/api/admin/preorder/create', {
    method: 'POST',
    email: 'shop@church.id',
    body: {
      buyer: { quick_pos: true },
      items: [
        { variant_id: var2, qty: 1 },
        { variant_id: var1, qty: 1 },
      ],
      mode: 'onsite',
      method: 'cash',
    },
  });
  assert.equal(overPos.status, 409);
  const v2After = await env.DB.prepare('SELECT sold_onsite FROM variants WHERE id = ?').bind(var2).first();
  assert.equal(v2After.sold_onsite, 0, 'failed onsite batch must not partially decrement var2');

  // Uncounted variant (total: 0, in_stock: 1, count_stock off — like live TGBTG drop) is sellable and emails receipt
  const varUnl = (
    await env.DB.prepare(
      "INSERT INTO variants (product_id, label, total, sold_paid, held, sold_onsite, in_stock, sort) VALUES (?, 'Black · XL', 0, 0, 0, 0, 1, 3)",
    )
      .bind(prod1)
      .run()
  ).meta.last_row_id;

  const bootUnl = await (await hit(env, '/api/admin/preorder/boot', { email: 'shop@church.id' })).json();
  const unlVar = bootUnl.drops.find((d) => d.slug === 'pos-drop').products.find((p) => p.id === prod1).variants.find((v) => v.id === varUnl);
  assert.equal(unlVar.unlimited, true);
  assert.ok(unlVar.available > 0);

  const unlOrder = await hit(env, '/api/admin/preorder/create', {
    method: 'POST',
    email: 'shop@church.id',
    body: {
      buyer: { name: 'Josef Yang', email: 'josef@example.com', whatsapp: '081234567890' },
      items: [{ variant_id: varUnl, qty: 1 }],
      mode: 'onsite',
      method: 'qris',
    },
  });
  assert.equal(unlOrder.status, 200);
  const unlJson = await unlOrder.json();
  assert.equal(unlJson.ok, true);
  assert.equal(unlJson.email_sent, true);
});
