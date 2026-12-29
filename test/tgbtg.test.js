// TGBTG drop 01: the seed migration, product slugs and the colour · size label convention.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeDB, userWith, makeCtx } from './d1.js';
import { itemPage, OWN_PAGES } from '../apps/sektor/src/host/abbayouth/src/routes/shop.js';
import { handle } from '../apps/sektor/src/host/abbayouth/src/routes/studio.js';
import { slugify, loadDrops, publicDrop } from '../apps/sektor/src/host/abbayouth/src/lib/shop.js';
import { colourOf, sizeOf, LOOKS } from '../apps/sektor/src/host/public/js/tg/looks.js';

test('tgbtg: open now, sold in person, six pieces at the agreed IDR prices', async () => {
  const DB = makeDB();
  const d = await DB.prepare("SELECT * FROM drops WHERE slug = 'tgbtg'").first();
  assert.equal(d.status, 'published');
  assert.equal(JSON.parse(d.copy).online, false, 'no online checkout');
  const ps = (await DB.prepare('SELECT slug, price, active, description FROM products WHERE drop_id = ? ORDER BY sort').bind(d.id).all()).results;
  const on = ps.filter((p) => p.active);
  assert.deepEqual(Object.fromEntries(on.map((p) => [p.slug, p.price])), {
    tee: 150000, 'raglan-tee': 224000, 'button-up': 229000, longsleeve: 249000, jorts: 229000, cap: 99000,
  });
  assert.deepEqual(ps.filter((p) => !p.active).map((p) => p.slug).sort(), ['black-tee', 'white-tee'], 'old tees kept but switched off');
  for (const p of on) {
    assert.ok(p.description && p.description.length > 20, `description for ${p.slug}`);
    assert.ok(LOOKS[p.slug], `photos mapped for ${p.slug}`);
    assert.ok(OWN_PAGES.includes(p.slug), `own page for ${p.slug}`);
  }
  const tee = (await DB.prepare("SELECT v.label FROM variants v JOIN products p ON p.id = v.product_id WHERE p.slug = 'tee' ORDER BY v.sort").all()).results.map((r) => colourOf(r.label));
  assert.deepEqual([...new Set(tee)], ['black jesus', 'black worship', 'white crossword']);
  const stock = await DB.prepare('SELECT SUM(total) n FROM variants v JOIN products p ON p.id = v.product_id WHERE p.drop_id = ?').bind(d.id).first('n');
  assert.equal(stock, 0, 'real counts are set in the studio');
});

test('tgbtg: an in-person drop stays live with 0 stock and tells the page it is offline', async () => {
  const env = { DB: makeDB() };
  const d = (await loadDrops(env)).find((x) => x.slug === 'tgbtg');
  assert.equal(d.state, 'live', '0 stock does not sell it out while online is off');
  assert.equal(d.online, false);
  const pub = publicDrop(d);
  assert.equal(pub.online, false);
  assert.equal(pub.products.length, 6);
  assert.ok(pub.products.every((p) => p.description));
});

test('tgbtg: the old black and white tee links move to the merged tee', async () => {
  const r = await itemPage(new Request('https://x.test/aboveall/tgbtg/black-tee'), { DB: makeDB() }, 'tgbtg', 'black-tee');
  assert.equal(r.status, 301);
  assert.equal(r.headers.get('location'), 'https://x.test/aboveall/tgbtg/tee');
});

test('tgbtg: studio switch turns online orders and publishing on and off, and drop edits keep the switch', async () => {
  const env = { DB: makeDB() };
  const user = userWith('m@x.test', 'creator');
  const id = await env.DB.prepare("SELECT id FROM drops WHERE slug = 'tgbtg'").first('id');
  const call = async (method, path, b) => {
    const req = new Request('https://x.test/api/studio/' + path, { method, headers: { 'content-type': 'application/json' }, body: b ? JSON.stringify(b) : undefined });
    return (await handle(req, env, makeCtx(), user, path)).json();
  };
  let r = await call('POST', `drops/${id}/switch`, { online: true });
  assert.deepEqual([r.status, r.online], ['published', true]);
  r = await call('POST', `drops/${id}/switch`, { online: false, published: false });
  assert.deepEqual([r.status, r.online], ['draft', false]);
  await call('PUT', `drops/${id}`, { name: 'to god be the glory', copy: {} });
  const copy = JSON.parse(await env.DB.prepare('SELECT copy FROM drops WHERE id = ?').bind(id).first('copy'));
  assert.equal(copy.online, false, 'a plain drop edit keeps online off');
  assert.equal(copy.hub, true);
});

test('tgbtg: product slugs fall back to the name for products made in Studio', async () => {
  assert.equal(slugify('TGBTG Tote Bag!'), 'tgbtg-tote-bag');
  const env = { DB: makeDB() };
  await env.DB.prepare("UPDATE drops SET status = 'published' WHERE slug = 'tgbtg'").run();
  const d = (await loadDrops(env)).find((x) => x.slug === 'tgbtg');
  const pub = publicDrop(d);
  assert.ok(pub.products.every((p) => /^[a-z0-9-]+$/.test(p.slug)));
});

test('tgbtg: variant labels split into colour and size', () => {
  assert.equal(colourOf('brown 9017 · m'), 'brown 9017');
  assert.equal(sizeOf('brown 9017 · m'), 'm');
  assert.equal(colourOf('xl'), '');
  assert.equal(sizeOf('one size'), 'one size');
});
