// PR 7: in-stock switches, the shop settings switches, the edge cache keys and the search data.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeDB, userWith, makeCtx } from './d1.js';
import { handle } from '../apps/sektor/src/host/abbayouth/src/routes/studio.js';
import { loadDrops, publicDrop, shopSwitches } from '../apps/sektor/src/host/abbayouth/src/lib/shop.js';
import { edgeKey } from '../apps/sektor/src/host/abbayouth/src/lib/edge.js';
import { churchLd, eventLd, productLd, seoHead } from '../apps/sektor/src/host/abbayouth/src/seo.js';
import { CONTENT, SETTINGS } from '../apps/sektor/src/host/abbayouth/src/defaults.js';

const user = userWith('m@x.test', 'creator');
const call = async (env, method, path, b) => {
  const req = new Request('https://x.test/api/studio/' + path, { method, headers: { 'content-type': 'application/json' }, body: b ? JSON.stringify(b) : undefined });
  try {
    const r = await handle(req, env, makeCtx(), user, path);
    return { status: r.status, body: await r.json() };
  } catch (err) {
    if (err.status) return { status: err.status, body: { error: err.message } };
    throw err;
  }
};
const tee = async (env) => (await loadDrops(env)).find((x) => x.slug === 'tgbtg').products.find((p) => p.slug === 'tee');

test('shop switches: all three start off and read only real booleans', () => {
  assert.equal(SETTINGS.count_stock, false);
  assert.equal(SETTINGS.online_orders, false);
  assert.equal(SETTINGS.show_orders_menu, false);
  assert.deepEqual(shopSwitches([]), { online: false, count: false });
  assert.deepEqual(shopSwitches([{ key: 'set:online_orders', value: 'true' }, { key: 'set:count_stock', value: '"yes"' }]), { online: true, count: false });
});

test('settings: the switches take on/off only', async () => {
  const env = { DB: makeDB() };
  assert.equal((await call(env, 'PUT', 'settings', { count_stock: 'yes' })).status, 400);
  assert.equal((await call(env, 'PUT', 'settings', { online_orders: true })).status, 200);
  const d = (await loadDrops(env)).find((x) => x.slug === 'tgbtg');
  assert.equal(d.online, true, 'online orders is one site-wide switch');
  assert.equal(publicDrop(d).online, true);
});

test('in stock: with counting off, a size is sellable until it is switched out of stock', async () => {
  const env = { DB: makeDB() };
  let p = await tee(env);
  assert.ok(p.variants.every((v) => v.available === 1), '0 counted stock still shows as in stock');
  const v = p.variants[0];
  const r = await call(env, 'PUT', 'variants/' + v.id, { in_stock: false });
  assert.equal(r.status, 200);
  p = await tee(env);
  const off = p.variants.find((x) => x.id === v.id);
  assert.equal(off.available, 0);
  const pub = publicDrop((await loadDrops(env)).find((x) => x.slug === 'tgbtg'));
  const pv = pub.products.find((x) => x.slug === 'tee').variants.find((x) => x.id === v.id);
  assert.equal(pv.in_stock, false);
  assert.equal(pv.total, null, 'counts stay private while counting is off');
});

test('variants: an unused size can be removed, a sold one cannot', async () => {
  const env = { DB: makeDB() };
  const [a, b] = (await tee(env)).variants;
  assert.equal((await call(env, 'DELETE', 'variants/' + a.id)).status, 200);
  await env.DB.prepare('UPDATE variants SET total = 3, sold_onsite = 1 WHERE id = ?').bind(b.id).run();
  assert.equal((await call(env, 'DELETE', 'variants/' + b.id)).status, 409);
});

test('edge cache: public pages only, never the bag, orders or tracked-off query strings', () => {
  const env = { CF_VERSION_METADATA: { id: 'abcdef1234' } };
  const k = (u, m = 'GET') => edgeKey(new Request('https://x.test' + u, { method: m }), env);
  assert.equal(k('/'), 'https://x.test/?__v=abcdef12');
  assert.equal(k('/aboveall/tgbtg/tee?utm_source=ig'), 'https://x.test/aboveall/tgbtg/tee?__v=abcdef12');
  assert.equal(k('/aboveall/'), 'https://x.test/aboveall?__v=abcdef12');
  for (const u of ['/aboveall/bag', '/aboveall/find', '/admin', '/studio', '/api/shop', '/p/x', '/aboveall?preview=1']) assert.equal(k(u), null, u);
  assert.equal(k('/', 'POST'), null);
});

test('search data: church facts fall back past [placeholders], the event drops off after it ends', () => {
  const cfg = { content: { ...Object.fromEntries(Object.entries(CONTENT).map(([key, c]) => [key, c.def ?? c.value ?? ''])) }, settings: { event_at: Date.UTC(2026, 11, 19, 9) } };
  const c = churchLd(cfg);
  assert.equal(c['@type'], 'Church');
  assert.ok(c.alternateName.includes('Gereja XYZ Pluit'));
  assert.ok(!/\[(venue|street|time)/.test(JSON.stringify(c)), 'no placeholder text');
  assert.ok(c.sameAs.some((u) => u.includes('youtube.com')));
  const e = eventLd(cfg, undefined, Date.UTC(2026, 11, 16));
  assert.equal(e.startDate, '2026-12-19T16:00:00+07:00');
  assert.equal(eventLd(cfg, undefined, Date.UTC(2026, 11, 20)), null);
});

test('search data: a piece is an aboveall product in IDR, and JSON cannot close its script tag', () => {
  const d = { slug: 'tgbtg', name: 'to god be the glory', number: 'drop 01' };
  const p = { slug: 'tee', name: 'tee </script>', price: 150000, variants: [{ in_stock: false, available: 0 }] };
  const ld = productLd(d, p, { image: '/assets/x.webp' });
  assert.equal(ld.brand.name, 'aboveall');
  assert.equal(ld.offers.priceCurrency, 'IDR');
  assert.equal(ld.offers.availability, 'https://schema.org/OutOfStock');
  const tags = seoHead({ ld: [ld, null] }).tags;
  assert.ok(!tags.includes('</script><'.replace('<', '</script>')) && tags.includes('\\u003c/script>'));
});

test('the words index finds page text and skips wired, script and head text', async () => {
  const { indexHtml, fileOf, textId } = await import('../apps/sektor/src/host/abbayouth/src/lib/text.js');
  const html = '<!doctype html><html><head><title>t</title></head><body><section id="drop"><p>Order in person.</p><p data-c="x">wired</p><script>var a="no"</script></section></body></html>';
  const ix = indexHtml(html);
  assert.deepEqual(ix.map((x) => x.text), ['Order in person.']);
  assert.equal(ix[0].id, textId('Order in person.'));
  assert.equal(ix[0].near, 'drop');
  assert.equal(fileOf('/_pages/ay.html'), 'ay');
  assert.equal(fileOf('/_pages/tg/cap.html'), 'tg/cap');
});
