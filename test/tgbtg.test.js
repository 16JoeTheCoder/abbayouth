// TGBTG drop 01: the seed migration, product slugs and the colour · size label convention.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeDB } from './d1.js';
import { slugify, loadDrops, publicDrop } from '../src/lib/shop.js';
import { colourOf, sizeOf, LOOKS } from '../public/js/tg/looks.js';

test('tgbtg: seeded as a draft with 0 stock and the agreed IDR prices', async () => {
  const DB = makeDB();
  const d = await DB.prepare("SELECT * FROM drops WHERE slug = 'tgbtg'").first();
  assert.equal(d.status, 'draft');
  const ps = (await DB.prepare('SELECT slug, price FROM products WHERE drop_id = ? ORDER BY sort').bind(d.id).all()).results;
  assert.deepEqual(Object.fromEntries(ps.map((p) => [p.slug, p.price])), {
    'raglan-tee': 224000, 'button-up': 229000, longsleeve: 249000, 'black-tee': 150000, 'white-tee': 150000, jorts: 229000, cap: 99000,
  });
  const stock = await DB.prepare('SELECT SUM(total) n FROM variants v JOIN products p ON p.id = v.product_id WHERE p.drop_id = ?').bind(d.id).first('n');
  assert.equal(stock, 0, 'nothing sellable until real counts are set');
  for (const p of ps) assert.ok(LOOKS[p.slug], `photos mapped for ${p.slug}`);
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
