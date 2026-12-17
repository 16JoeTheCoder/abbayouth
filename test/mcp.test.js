import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeDB, makeCtx } from './d1.js';
import { handleMcp } from '../src/routes/mcp.js';
import { config } from '../src/lib/store.js';
import { indexHtml } from '../src/lib/text.js';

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

  // 2. tools/list -> all 13 tools present
  const listRes = await rpc(env, { jsonrpc: '2.0', id: 2, method: 'tools/list' });
  const list = await listRes.json();
  assert.equal(list.result.tools.length, 13);
  const names = new Set(list.result.tools.map((t) => t.name));
  for (const n of ['site_overview', 'site_search', 'shop_catalog', 'shop_update_stock', 'shop_update_product', 'shop_update_drop', 'content_update', 'sections_update', 'page_text_update', 'orders_manage', 'registrations_manage', 'studio_endpoints', 'studio_call']) {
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
  const shopHtml = readFileSync('public/_pages/shop.html', 'utf8');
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
