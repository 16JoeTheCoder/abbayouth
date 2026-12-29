import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeDB, makeCtx } from './d1.js';
import { handleMcp } from '../apps/sektor/src/host/abbayouth/src/routes/mcp.js';
import * as studio from '../apps/sektor/src/host/abbayouth/src/routes/studio.js';
import { config } from '../apps/sektor/src/host/abbayouth/src/lib/store.js';
import { indexHtml } from '../apps/sektor/src/host/abbayouth/src/lib/text.js';

const KEY = 'super-secret-mcp-key-32-chars-minimum-1234';

function makeEnv() {
  return {
    DB: makeDB(),
    MCP_API_KEY: KEY,
    PASS_SECRET: 'test-pass-secret-must-be-at-least-32-bytes-long',
    SITE_URL: 'https://abbayouthpluit.com',
  };
}

async function rpc(env, body, { auth = `Bearer ${KEY}`, method = 'POST', actor = 'haiku-test' } = {}) {
  const headers = { 'Content-Type': 'application/json', 'X-MCP-Actor': actor };
  if (auth) headers.Authorization = auth;
  const req = new Request('https://abbayouthpluit.com/api/mcp', {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const ctx = makeCtx();
  const res = await handleMcp(req, env, ctx);
  await ctx.done();
  return res;
}

async function callTool(env, name, args = {}) {
  const res = await rpc(env, { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } });
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.jsonrpc, '2.0');
  const text = body.result.content[0].text;
  return { isError: body.result.isError, data: JSON.parse(text) };
}

test('mcp: rejects missing/bad Bearer token with 401 and allows OPTIONS CORS preflight', async () => {
  const env = makeEnv();
  const opt = await rpc(env, undefined, { auth: null, method: 'OPTIONS' });
  assert.equal(opt.status, 204);
  assert.equal(opt.headers.get('Access-Control-Allow-Origin'), '*');

  const noAuth = await rpc(env, { jsonrpc: '2.0', id: 1, method: 'ping' }, { auth: null });
  assert.equal(noAuth.status, 401);

  const badAuth = await rpc(env, { jsonrpc: '2.0', id: 1, method: 'ping' }, { auth: 'Bearer wrong-key' });
  assert.equal(badAuth.status, 401);
});

test('mcp: initialize, tools/list, site_overview, stock dry_run+write, content_update+versions, sections_update, page_text_update, studio_call+purge block', async () => {
  const env = makeEnv();

  // 1. initialize (2025-03-26)
  const initRes = await rpc(env, { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'test', version: '1' } } });
  assert.equal(initRes.status, 200);
  assert.ok(initRes.headers.get('Mcp-Session-Id'));
  const init = await initRes.json();
  assert.equal(init.result.protocolVersion, '2025-03-26');
  assert.equal(init.result.serverInfo.name, 'abbayouth-admin');

  // 2. tools/list -> all 16 tools present
  const listRes = await rpc(env, { jsonrpc: '2.0', id: 2, method: 'tools/list' });
  const list = await listRes.json();
  assert.equal(list.result.tools.length, 16);
  const names = new Set(list.result.tools.map((t) => t.name));
  for (const n of ['site_overview', 'site_search', 'shop_catalog', 'shop_update_stock', 'shop_update_product', 'shop_delete_product', 'shop_rename_variant', 'shop_update_drop', 'content_update', 'sections_update', 'page_text_update', 'orders_manage', 'registrations_manage', 'soft_run_manage', 'studio_endpoints', 'studio_call']) {
    assert.ok(names.has(n), `missing tool ${n}`);
  }

  // 3. site_overview
  const ov = await callTool(env, 'site_overview');
  assert.equal(ov.isError, false);
  assert.equal(ov.data.routes.aboveall, '/aboveall');
  assert.ok(ov.data.sections.shop.ids.includes('v-salt'));

  // 4. shop_update_stock: dry_run -> real write -> negative rejection -> fuzzy hint
  const cat = await callTool(env, 'shop_catalog', { drop_slug: 'tgbtg' });
  assert.equal(cat.isError, false);
  const tee = cat.data.drops[0].products.find((p) => p.slug === 'tee');
  assert.ok(tee && tee.variants.length > 0);
  const v0 = tee.variants[0];

  const dryStock = await callTool(env, 'shop_update_stock', { variant_id: v0.id, op: 'set', value: 25, dry_run: true });
  assert.equal(dryStock.isError, false);
  assert.equal(dryStock.data.dry_run, true);
  assert.equal(dryStock.data.after.available, 25);
  const stillZero = await env.DB.prepare('SELECT total FROM variants WHERE id = ?').bind(v0.id).first();
  assert.equal(stillZero.total, v0.total, 'dry_run must not mutate D1');

  const realStock = await callTool(env, 'shop_update_stock', { variant_id: v0.id, op: 'set', value: 25 });
  assert.equal(realStock.isError, false);
  assert.equal(realStock.data.ok, true);
  assert.equal(realStock.data.after.available, 25);
  const afterRow = await env.DB.prepare('SELECT total FROM variants WHERE id = ?').bind(v0.id).first();
  assert.equal(afterRow.total, 25);

  const negStock = await callTool(env, 'shop_update_stock', { variant_id: v0.id, op: 'delta', value: -99 });
  assert.equal(negStock.isError, true);

  const badSlug = await callTool(env, 'shop_update_stock', { product_slug: 'teee', size: 'M', op: 'set', value: 5 });
  assert.equal(badSlug.isError, true);
  assert.ok(Array.isArray(badSlug.data.suggestions));

  // 5. content_update: swap a Bible verse -> writes live kv + versions row + audit row
  const newVerse = 'Therefore God has highly exalted him and bestowed on him the name that is above every name! (ESV)';
  const cUpd = await callTool(env, 'content_update', {
    action: 'update',
    updates: [{ key: 'aboveall.v-exalted.text', value: newVerse }],
  });
  assert.equal(cUpd.isError, false);
  assert.equal(cUpd.data.ok, true);
  const cfgAfter = await config(env, true);
  assert.equal(cfgAfter.content['aboveall.v-exalted.text'], newVerse);
  const verRow = await env.DB.prepare("SELECT * FROM versions WHERE entity = 'content' AND key = 'aboveall.v-exalted.text'").first();
  assert.ok(verRow, 'content_update must create a versions row for /admin 1-click Undo/Restore');
  assert.equal(verRow.author, 'mcp:haiku-test');

  // 6. sections_update: hide v-salt using partial input (Haiku-proof!)
  const sUpd = await callTool(env, 'sections_update', { page: 'aboveall', hide: ['v-salt'] });
  assert.equal(sUpd.isError, false);
  assert.ok(sUpd.data.hidden.includes('v-salt'));
  assert.equal(sUpd.data.order.length, 12);
  const cfgSec = await config(env, true);
  assert.ok(cfgSec.sections.shop.hidden.includes('v-salt'));

  // 7. page_text_update: update an exact text node from shop.html
  const shopHtml = readFileSync('apps/sektor/src/host/public/_pages/shop.html', 'utf8');
  const idx = indexHtml(shopHtml);
  const hit = idx.find((x) => x.text.toLowerCase().includes('how to get it'));
  assert.ok(hit, 'expected "how to get it" in shop.html text index');
  const tKey = `shop#${hit.id}`;
  const tUpd = await callTool(env, 'page_text_update', {
    action: 'update',
    updates: [{ key: tKey, value: 'how to cop it' }],
  });
  assert.equal(tUpd.isError, false);
  assert.equal((await config(env, true)).text.shop[hit.id], 'how to cop it');

  // 8. studio_endpoints & studio_call escape hatch (including purge denial)
  const ep = await callTool(env, 'studio_endpoints');
  assert.equal(ep.isError, false);
  assert.ok(ep.data.endpoints.length >= 25);

  const settingsCall = await callTool(env, 'studio_call', { method: 'GET', path: 'settings' });
  assert.equal(settingsCall.isError, false);
  assert.equal(settingsCall.data.status, 200);
  assert.ok('online_orders' in settingsCall.data.data.settings);

  const purgeCall = await callTool(env, 'studio_call', { method: 'POST', path: 'purge', body: { confirm: 'DELETE' } });
  assert.equal(purgeCall.isError, true);
  assert.equal(purgeCall.data.blocked, true);
  assert.equal(purgeCall.data.status, 403);

  // Verify audit trail recorded mcp:haiku-test
  const aud = await env.DB.prepare("SELECT COUNT(*) AS n FROM audit WHERE actor = 'mcp:haiku-test'").first();
  assert.ok(aud.n >= 3);
});

const ADMIN_USER = { email: 'admin@abbayouth.com', roles: ['admin'], has: (...w) => w.includes('admin') };
const SHOP_USER = { email: 'shop@abbayouth.com', roles: ['shop_manager'], has: (...w) => w.includes('shop_manager') };

async function studioReq(env, method, path, bodyObj, user = ADMIN_USER) {
  const req = new Request(`https://abbayouthpluit.com/api/studio/${path}`, {
    method,
    headers: bodyObj !== undefined ? { 'Content-Type': 'application/json' } : {},
    body: bodyObj !== undefined ? JSON.stringify(bodyObj) : undefined,
  });
  const ctx = makeCtx();
  let res;
  try {
    res = await studio.handle(req, env, ctx, user, path.split('?')[0]);
  } catch (err) {
    if (err && typeof err.status === 'number') {
      res = new Response(JSON.stringify({ error: err.message, ...(err.extra || {}) }), {
        status: err.status,
        headers: { 'Content-Type': 'application/json' },
      });
    } else {
      throw err;
    }
  }
  await ctx.done();
  const data = await res.json();
  return { status: res.status, data };
}

test('mcp admin: D1 key mint/auth/usage, mcp_logs, read scope, read_only, allow_studio_call, revoke 401, disabled 503', async () => {
  const env = makeEnv();

  // Shop manager without settings cap gets 403 on /mcp/overview
  const denyShop = await studioReq(env, 'GET', 'mcp/overview', undefined, SHOP_USER);
  assert.equal(denyShop.status, 403);

  // 1. Mint a write key & a read key
  const mintW = await studioReq(env, 'POST', 'mcp/keys', { name: 'Write Bot', scope: 'write' });
  assert.equal(mintW.status, 200);
  assert.match(mintW.data.token, /^ay_mcp_[A-Za-z0-9]{32}$/);
  assert.ok(mintW.data.config.mcpServers.abbayouth.headers.Authorization === `Bearer ${mintW.data.token}`);
  assert.equal(mintW.data.key.scope, 'write');

  const mintR = await studioReq(env, 'POST', 'mcp/keys', { name: 'Read Bot', scope: 'read' });
  assert.equal(mintR.status, 200);
  assert.equal(mintR.data.key.scope, 'read');

  // Overview omits key_hash
  const ov0 = await studioReq(env, 'GET', 'mcp/overview');
  assert.equal(ov0.status, 200);
  assert.equal(ov0.data.keys.length, 2);
  for (const k of ov0.data.keys) assert.equal('key_hash' in k, false, 'key_hash must never be returned');

  // 2. Authenticate with D1 write key -> bumps last_used_at & use_count + logs to mcp_logs
  const resW = await rpc(env, { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'site_overview', arguments: {} } }, { auth: `Bearer ${mintW.data.token}`, actor: '' });
  assert.equal(resW.status, 200);
  const wBody = await resW.json();
  assert.equal(wBody.result.isError, false);

  const keyRowW = await env.DB.prepare('SELECT use_count, last_used_at FROM mcp_keys WHERE id = ?').bind(mintW.data.key.id).first();
  assert.equal(keyRowW.use_count, 1);
  assert.ok(keyRowW.last_used_at > 0);

  const logs1 = await env.DB.prepare('SELECT * FROM mcp_logs WHERE key_id = ?').bind(mintW.data.key.id).all();
  assert.equal(logs1.results.length, 1);
  assert.equal(logs1.results[0].tool, 'site_overview');
  assert.equal(logs1.results[0].ok, 1);

  // 3. Read scope: read allowed, write blocked (403), dry_run allowed
  const cat = await callTool(env, 'shop_catalog', { drop_slug: 'tgbtg' });
  const v0 = cat.data.drops[0].products[0].variants[0];

  const rRead = await rpc(env, { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'shop_catalog', arguments: { drop_slug: 'tgbtg' } } }, { auth: `Bearer ${mintR.data.token}` });
  assert.equal((await rRead.json()).result.isError, false);

  const rWriteBlocked = await rpc(
    env,
    { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'shop_update_stock', arguments: { variant_id: v0.id, op: 'set', value: 12 } } },
    { auth: `Bearer ${mintR.data.token}` },
  );
  const rwbJson = await rWriteBlocked.json();
  assert.equal(rwbJson.result.isError, true);
  assert.equal(JSON.parse(rwbJson.result.content[0].text).status, 403);

  const rDryOk = await rpc(
    env,
    { jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'shop_update_stock', arguments: { variant_id: v0.id, op: 'set', value: 12, dry_run: true } } },
    { auth: `Bearer ${mintR.data.token}` },
  );
  const rDryJson = await rDryOk.json();
  assert.equal(rDryJson.result.isError, false);
  assert.equal(JSON.parse(rDryJson.result.content[0].text).dry_run, true);

  // 4. Global mcp_read_only blocks even write keys, allows dry_run
  const setRo = await studioReq(env, 'PUT', 'mcp/settings', { read_only: true });
  assert.equal(setRo.status, 200);
  assert.equal(setRo.data.settings.read_only, true);

  const wRoBlocked = await rpc(
    env,
    { jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'shop_update_stock', arguments: { variant_id: v0.id, op: 'set', value: 15 } } },
    { auth: `Bearer ${mintW.data.token}` },
  );
  const wRoJson = await wRoBlocked.json();
  assert.equal(wRoJson.result.isError, true);
  assert.equal(JSON.parse(wRoJson.result.content[0].text).status, 403);

  const wRoDry = await rpc(
    env,
    { jsonrpc: '2.0', id: 6, method: 'tools/call', params: { name: 'shop_update_stock', arguments: { variant_id: v0.id, op: 'set', value: 15, dry_run: true } } },
    { auth: `Bearer ${mintW.data.token}` },
  );
  assert.equal((await wRoDry.json()).result.isError, false);

  // Turn read_only off & disable allow_studio_call
  await studioReq(env, 'PUT', 'mcp/settings', { read_only: false, allow_studio_call: false });
  const scBlocked = await rpc(
    env,
    { jsonrpc: '2.0', id: 7, method: 'tools/call', params: { name: 'studio_call', arguments: { method: 'GET', path: 'settings' } } },
    { auth: `Bearer ${mintW.data.token}` },
  );
  const scJson = await scBlocked.json();
  assert.equal(scJson.result.isError, true);
  assert.equal(JSON.parse(scJson.result.content[0].text).status, 403);

  // 5. Revoke key -> 401 immediately
  const rev = await studioReq(env, 'POST', `mcp/keys/${mintW.data.key.id}/revoke`);
  assert.equal(rev.status, 200);
  const afterRev = await rpc(env, { jsonrpc: '2.0', id: 8, method: 'ping' }, { auth: `Bearer ${mintW.data.token}` });
  assert.equal(afterRev.status, 401);

  // 6. Disable MCP -> 503 immediately
  const dis = await studioReq(env, 'PUT', 'mcp/settings', { enabled: false });
  assert.equal(dis.status, 200);
  const afterDis = await rpc(env, { jsonrpc: '2.0', id: 9, method: 'ping' }, { auth: `Bearer ${KEY}` });
  assert.equal(afterDis.status, 503);

  // Re-enable -> 200 again, overview reflects KPIs & logs
  await studioReq(env, 'PUT', 'mcp/settings', { enabled: true });
  const backOn = await rpc(env, { jsonrpc: '2.0', id: 10, method: 'ping' }, { auth: `Bearer ${KEY}` });
  assert.equal(backOn.status, 200);

  const ovFinal = await studioReq(env, 'GET', 'mcp/overview');
  assert.equal(ovFinal.status, 200);
  assert.ok(ovFinal.data.kpis.h24.calls >= 6);
  assert.ok(ovFinal.data.kpis.h24.errors >= 3);
  assert.ok(ovFinal.data.kpis.h24.dry_runs >= 2);
  assert.ok(ovFinal.data.logs.length >= 6);
});

test('shop admin: delete variants and drops (clean delete + 409 when orders or onsite sales exist)', async () => {
  const env = makeEnv();
  const shopInfo = await studioReq(env, 'GET', 'shop', undefined, SHOP_USER);
  assert.equal(shopInfo.status, 200);
  const tplKey = Object.keys(shopInfo.data.templates)[0];

  // Create a clean drop -> product -> 2 variants
  const d1 = await studioReq(env, 'POST', 'drops', { name: 'Temp Drop', slug: 'temp-drop', template: tplKey }, SHOP_USER);
  assert.equal(d1.status, 200);
  const p1 = await studioReq(env, 'POST', 'products', { drop_id: d1.data.id, name: 'Temp Tee', price: 150000 }, SHOP_USER);
  assert.equal(p1.status, 200);
  const vClean = await studioReq(env, 'POST', 'variants', { product_id: p1.data.id, label: 'S', total: 10 }, SHOP_USER);
  const vKeep = await studioReq(env, 'POST', 'variants', { product_id: p1.data.id, label: 'M', total: 10 }, SHOP_USER);
  assert.equal(vClean.status, 200);
  assert.equal(vKeep.status, 200);

  // 1. Clean variant delete succeeds
  const delV1 = await studioReq(env, 'DELETE', `variants/${vClean.data.id}`, undefined, SHOP_USER);
  assert.equal(delV1.status, 200);
  const goneV = await env.DB.prepare('SELECT id FROM variants WHERE id = ?').bind(vClean.data.id).first();
  assert.equal(goneV, null);

  // 2. Clean drop delete atomically removes remaining variant, product, and drop
  const delD1 = await studioReq(env, 'DELETE', `drops/${d1.data.id}`, undefined, SHOP_USER);
  assert.equal(delD1.status, 200);
  assert.equal(await env.DB.prepare('SELECT id FROM drops WHERE id = ?').bind(d1.data.id).first(), null);
  assert.equal(await env.DB.prepare('SELECT id FROM products WHERE id = ?').bind(p1.data.id).first(), null);
  assert.equal(await env.DB.prepare('SELECT id FROM variants WHERE id = ?').bind(vKeep.data.id).first(), null);

  // 3. Create drop with an order -> both variant delete and drop delete return 409
  const d2 = await studioReq(env, 'POST', 'drops', { name: 'Ordered Drop', slug: 'ordered-drop', template: tplKey }, SHOP_USER);
  const p2 = await studioReq(env, 'POST', 'products', { drop_id: d2.data.id, name: 'Ordered Tee', price: 200000 }, SHOP_USER);
  const vOrd = await studioReq(env, 'POST', 'variants', { product_id: p2.data.id, label: 'L', total: 5 }, SHOP_USER);

  const now = Date.now();
  await env.DB.prepare(
    "INSERT INTO orders (id, name, whatsapp, email, subtotal, status, hold_until, created_at) VALUES ('ORD-TEST1', 'Buyer', '+628111111111', 'b@test.com', 200000, 'paid', ?, ?)",
  ).bind(now + 3600000, now).run();
  await env.DB.prepare(
    "INSERT INTO order_items (order_id, variant_id, product_name, variant_label, price, qty) VALUES ('ORD-TEST1', ?, 'Ordered Tee', 'L', 200000, 1)",
  ).bind(vOrd.data.id).run();

  const blockVOrd = await studioReq(env, 'DELETE', `variants/${vOrd.data.id}`, undefined, SHOP_USER);
  assert.equal(blockVOrd.status, 409);
  assert.match(blockVOrd.data.error, /has existing sales/i);

  const blockDOrd = await studioReq(env, 'DELETE', `drops/${d2.data.id}`, undefined, SHOP_USER);
  assert.equal(blockDOrd.status, 409);
  assert.match(blockDOrd.data.error, /drop has orders/i);
  assert.ok(await env.DB.prepare('SELECT id FROM drops WHERE id = ?').bind(d2.data.id).first(), 'blocked drop must remain');

  // 4. Create drop with an onsite sale -> variant delete & drop delete return 409 even if voided
  const d3 = await studioReq(env, 'POST', 'drops', { name: 'Booth Drop', slug: 'booth-drop', template: tplKey }, SHOP_USER);
  const p3 = await studioReq(env, 'POST', 'products', { drop_id: d3.data.id, name: 'Booth Cap', price: 100000 }, SHOP_USER);
  const vSale = await studioReq(env, 'POST', 'variants', { product_id: p3.data.id, label: 'OS', total: 5 }, SHOP_USER);

  const saleRes = await studioReq(env, 'POST', 'sales', { method: 'cash', buyer_name: 'Walk-in', lines: [{ variant_id: vSale.data.id, qty: 1 }] }, SHOP_USER);
  assert.equal(saleRes.status, 200);
  // Void the sale so sold_onsite returns to 0; onsite_sales row still references the variant
  await studioReq(env, 'POST', `sales/${saleRes.data.id}/void`, {}, SHOP_USER);

  const blockVSale = await studioReq(env, 'DELETE', `variants/${vSale.data.id}`, undefined, SHOP_USER);
  assert.equal(blockVSale.status, 409);
  assert.match(blockVSale.data.error, /has existing sales/i);

  const blockDSale = await studioReq(env, 'DELETE', `drops/${d3.data.id}`, undefined, SHOP_USER);
  assert.equal(blockDSale.status, 409);
  assert.match(blockDSale.data.error, /drop has orders/i);
});

test('mcp + studio: delete pieces and rename variants with 60-char labels', async () => {
  const env = makeEnv();
  const shopInfo = await studioReq(env, 'GET', 'shop', undefined, SHOP_USER);
  const tplKey = Object.keys(shopInfo.data.templates)[0];

  // Clean drop + piece with 2 variants
  const d1 = await studioReq(env, 'POST', 'drops', { name: 'Clean Drop', slug: 'clean-drop', template: tplKey }, SHOP_USER);
  assert.equal(d1.status, 200);
  const p1 = await studioReq(env, 'POST', 'products', { drop_id: d1.data.id, name: 'Clean Tee', price: 120000 }, SHOP_USER);
  assert.equal(p1.status, 200);
  const v1 = await studioReq(env, 'POST', 'variants', { product_id: p1.data.id, label: 'S', total: 5 }, SHOP_USER);
  const v2 = await studioReq(env, 'POST', 'variants', { product_id: p1.data.id, label: 'M', total: 5 }, SHOP_USER);
  assert.equal(v1.status, 200);
  assert.equal(v2.status, 200);

  // Studio rename accepts up to 60 chars (was 20)
  const longLabel = 'Colour '.padEnd(60, 'x');
  const ren = await studioReq(env, 'PUT', `variants/${v1.data.id}`, { label: longLabel }, SHOP_USER);
  assert.equal(ren.status, 200);
  assert.equal(ren.data.variant.label.length, 60);
  assert.equal(ren.data.variant.label, longLabel.slice(0, 60));

  // MCP rename: dry_run preview leaves the row untouched, then real rename by variant_id / by product_slug+size
  const dryRen = await callTool(env, 'shop_rename_variant', { variant_id: v1.data.id, label: 'Mint · L', dry_run: true });
  assert.equal(dryRen.isError, false);
  assert.equal(dryRen.data.dry_run, true);
  assert.equal(dryRen.data.before.label, longLabel.slice(0, 60));
  assert.equal(dryRen.data.after.label, 'Mint · L');
  assert.equal((await env.DB.prepare('SELECT label FROM variants WHERE id = ?').bind(v1.data.id).first()).label, longLabel.slice(0, 60));

  const realRen1 = await callTool(env, 'shop_rename_variant', { variant_id: v1.data.id, label: 'Mint · L' });
  assert.equal(realRen1.isError, false);
  assert.equal((await env.DB.prepare('SELECT label FROM variants WHERE id = ?').bind(v1.data.id).first()).label, 'Mint · L');

  const realRen2 = await callTool(env, 'shop_rename_variant', { product_slug: 'clean-tee', size: 'm', label: 'Mint · M' });
  assert.equal(realRen2.isError, false);
  assert.equal((await env.DB.prepare('SELECT label FROM variants WHERE id = ?').bind(v2.data.id).first()).label, 'Mint · M');

  // MCP delete piece: dry_run preview, then real delete removes variants + product
  const dryDel = await callTool(env, 'shop_delete_product', { product_id: p1.data.id, dry_run: true });
  assert.equal(dryDel.isError, false);
  assert.equal(dryDel.data.variants, 2);
  assert.ok(await env.DB.prepare('SELECT id FROM products WHERE id = ?').bind(p1.data.id).first());

  const realDel = await callTool(env, 'shop_delete_product', { product_slug: 'clean-tee' });
  assert.equal(realDel.isError, false);
  assert.equal(await env.DB.prepare('SELECT id FROM products WHERE id = ?').bind(p1.data.id).first(), null);
  assert.equal(await env.DB.prepare('SELECT COUNT(*) AS n FROM variants WHERE product_id = ?').bind(p1.data.id).first('n'), 0);

  // Studio delete piece: clean delete works
  const pStudio = await studioReq(env, 'POST', 'products', { drop_id: d1.data.id, name: 'Studio Tee', price: 90000 }, SHOP_USER);
  const vStudio = await studioReq(env, 'POST', 'variants', { product_id: pStudio.data.id, label: 'XL', total: 2 }, SHOP_USER);
  const studioDel = await studioReq(env, 'DELETE', `products/${pStudio.data.id}`, undefined, SHOP_USER);
  assert.equal(studioDel.status, 200);
  assert.equal(await env.DB.prepare('SELECT id FROM products WHERE id = ?').bind(pStudio.data.id).first(), null);
  assert.equal(await env.DB.prepare('SELECT id FROM variants WHERE id = ?').bind(vStudio.data.id).first(), null);

  // Piece with order history: both MCP and studio refuse with 409
  const pOrd = await studioReq(env, 'POST', 'products', { drop_id: d1.data.id, name: 'Sold Tee', price: 120000 }, SHOP_USER);
  const vOrd = await studioReq(env, 'POST', 'variants', { product_id: pOrd.data.id, label: 'L', total: 5 }, SHOP_USER);
  const now = Date.now();
  await env.DB.prepare(
    "INSERT INTO orders (id, name, whatsapp, email, subtotal, status, hold_until, created_at) VALUES ('ORD-DEL1', 'Buyer', '+628111111111', 'b@test.com', 120000, 'paid', ?, ?)",
  ).bind(now + 3600000, now).run();
  await env.DB.prepare(
    "INSERT INTO order_items (order_id, variant_id, product_name, variant_label, price, qty) VALUES ('ORD-DEL1', ?, 'Sold Tee', 'L', 120000, 1)",
  ).bind(vOrd.data.id).run();

  const mcpBlocked = await callTool(env, 'shop_delete_product', { product_id: pOrd.data.id });
  assert.equal(mcpBlocked.isError, true);
  assert.equal(mcpBlocked.data.status, 409);
  assert.match(mcpBlocked.data.error, /existing sales|orders/i);
  const studioBlocked = await studioReq(env, 'DELETE', `products/${pOrd.data.id}`, undefined, SHOP_USER);
  assert.equal(studioBlocked.status, 409);
  assert.ok(await env.DB.prepare('SELECT id FROM products WHERE id = ?').bind(pOrd.data.id).first(), 'blocked piece must remain');

  // Piece with on-site sale: refused too
  const pSale = await studioReq(env, 'POST', 'products', { drop_id: d1.data.id, name: 'Booth Tee', price: 100000 }, SHOP_USER);
  const vSale = await studioReq(env, 'POST', 'variants', { product_id: pSale.data.id, label: 'OS', total: 5 }, SHOP_USER);
  const saleRes = await studioReq(env, 'POST', 'sales', { method: 'cash', buyer_name: 'Walk-in', lines: [{ variant_id: vSale.data.id, qty: 1 }] }, SHOP_USER);
  assert.equal(saleRes.status, 200);
  await studioReq(env, 'POST', `sales/${saleRes.data.id}/void`, {}, SHOP_USER);
  const saleBlocked = await studioReq(env, 'DELETE', `products/${pSale.data.id}`, undefined, SHOP_USER);
  assert.equal(saleBlocked.status, 409);
});
