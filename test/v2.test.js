// v2 risky logic: QR redirects + counting, role-filtered search, phone parsing + autolink,
// draft → publish → undo / restore, FAQ migration, and sales/stock maths.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeDB, userWith, makeCtx } from './d1.js';
import { qrRedirect, deviceClass, featuredMode, nextSunday, lookbookFrames } from '../apps/sektor/src/host/abbayouth/src/routes/site.js';
import { search, publishChanges, cleanValue, handleV2, pageOf } from '../apps/sektor/src/host/abbayouth/src/routes/studio-v2.js';
import { qrSvg } from '../apps/sektor/src/host/abbayouth/src/lib/qrsvg.js';
import { config, bust } from '../apps/sektor/src/host/abbayouth/src/lib/store.js';
import { checkPhone, normalizePhone, formatPhone } from '../apps/sektor/src/host/public/js/shared/phone.js';
import { segments, linkHtml, hasPhone } from '../apps/sektor/src/host/public/js/shared/autolink.js';
import { check } from '../apps/sektor/src/host/public/js/shared/form.js';
import { salesSummary, available } from '../apps/sektor/src/host/public/js/shared/stock.js';
import { CONTENT } from '../apps/sektor/src/host/abbayouth/src/defaults.js';

const env = () => ({ DB: makeDB(), SITE_URL: 'https://abbayouthpluit.com' });
const req = (path, init) => new Request('https://abbayouthpluit.com' + path, init);

// ------------------------------------------------------------------ QR
test('QR: /q/<slug> answers 302 (never 301) to its target and counts the scan without blocking', async () => {
  const e = env();
  const ctx = makeCtx();
  const r = await qrRedirect(req('/q/p01', { headers: { 'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Mobile' } }), e, ctx, 'p01');
  assert.equal(r.status, 302);
  assert.equal(r.headers.get('Location'), 'https://abbayouthpluit.com/ditl');
  await ctx.done();
  const s = await e.DB.prepare('SELECT * FROM qr_scans').all();
  assert.equal(s.results.length, 1);
  assert.equal(s.results[0].device_class, 'phone');
  assert.equal(Object.keys(s.results[0]).some((k) => /ip|agent|email/i.test(k)), false, 'no personal columns');
});

test('QR: changing the target changes the redirect with no reprint; unknown or archived goes home', async () => {
  const e = env();
  await e.DB.prepare("UPDATE qr_codes SET target = '/aboveall' WHERE slug = 'p01'").run();
  assert.equal((await qrRedirect(req('/q/p01'), e, makeCtx(), 'p01')).headers.get('Location'), 'https://abbayouthpluit.com/aboveall');
  assert.equal((await qrRedirect(req('/q/nope'), e, makeCtx(), 'nope')).headers.get('Location'), 'https://abbayouthpluit.com/');
  assert.equal((await qrRedirect(req('/q/x'), e, makeCtx(), '../etc')).headers.get('Location'), 'https://abbayouthpluit.com/');
  await e.DB.prepare("UPDATE qr_codes SET archived_at = 1 WHERE slug = 'p01'").run();
  const n0 = (await e.DB.prepare('SELECT COUNT(*) AS n FROM qr_scans').first()).n;
  const ctx = makeCtx();
  assert.equal((await qrRedirect(req('/q/p01'), e, ctx, 'p01')).headers.get('Location'), 'https://abbayouthpluit.com/');
  await ctx.done();
  assert.equal((await e.DB.prepare('SELECT COUNT(*) AS n FROM qr_scans').first()).n, n0, 'archived scans are not counted');
});

test('QR: a stored target that is not a safe link falls back to home', async () => {
  const e = env();
  await e.DB.prepare("UPDATE qr_codes SET target = 'javascript:alert(1)' WHERE slug = 'p01'").run();
  assert.equal((await qrRedirect(req('/q/p01'), e, makeCtx(), 'p01')).headers.get('Location'), 'https://abbayouthpluit.com/');
});

test('QR: studio API creates codes, rejects bad targets and duplicate short links', async () => {
  const e = env();
  const u = userWith('admin@x.com', 'admin');
  const post = (b) => handleV2(req('/api/studio/qr', { method: 'POST', body: JSON.stringify(b), headers: { 'Content-Type': 'application/json' } }), e, makeCtx(), u, 'qr', []);
  const ok = await (await post({ label: 'Poster 02', slug: 'p02', target: '/register' })).json();
  assert.equal(ok.slug, 'p02');
  await assert.rejects(post({ label: 'dup', slug: 'p02', target: '/' }), /already used/);
  await assert.rejects(post({ label: 'bad', target: 'http://evil.example' }), /must start with/);
  await assert.rejects(post({ label: 'loop', target: '/q/p01' }), /another QR/);
  const shop = userWith('shop@x.com', 'shop_manager');
  await assert.rejects(handleV2(req('/api/studio/qr'), e, makeCtx(), shop, 'qr', []), /can’t do that/);
});

test('QR: printable SVG is level-H with the mark under 20% of the code and the short link printed', () => {
  const { svg, markShare, modules } = qrSvg('https://abbayouthpluit.com/q/p01', 'abbayouthpluit.com/q/p01');
  assert.ok(markShare <= 0.2, `mark covers ${markShare}`);
  assert.ok(modules >= 25);
  assert.match(svg, /abbayouthpluit\.com\/q\/p01<\/text>/);
  assert.match(svg, /M 77 278 L 193 278/, 'official heartbeat path');
});

test('device class from user agent', () => {
  assert.equal(deviceClass('Mozilla/5.0 (Linux; Android 14; Pixel 8) Mobile Safari'), 'phone');
  assert.equal(deviceClass('Mozilla/5.0 (iPad; CPU OS 17_0)'), 'tablet');
  assert.equal(deviceClass('Mozilla/5.0 (Windows NT 10.0; Win64; x64)'), 'desktop');
  assert.equal(deviceClass(''), 'other');
});

// ------------------------------------------------------------------ search
async function seedSearch(e) {
  await e.DB.prepare("INSERT INTO registrations (id, code, name, email, whatsapp, registered_at) VALUES ('r1', '12345', 'Grace Tan', 'grace@x.com', '+6281234567890', 1)").run();
  await e.DB.prepare("INSERT INTO orders (id, name, whatsapp, email, status, subtotal, created_at, hold_until) VALUES ('XYZ-GRACE', 'Grace Tan', '+6281234567890', 'grace@x.com', 'proof', 350000, 1, 2)").run();
}
const groupsOf = (gs) => Object.fromEntries(gs.map((g) => [g.t, g.items]));

test('search: an order number finds that order and links to it', async () => {
  const e = env();
  await seedSearch(e);
  const g = groupsOf(await search(e, userWith('a@x.com', 'admin'), 'XYZ-GRACE'));
  assert.equal(g.Orders[0].href, '#/orders/XYZ-GRACE');
});

test('search: filtered server-side by role', async () => {
  const e = env();
  await seedSearch(e);
  const admin = groupsOf(await search(e, userWith('a@x.com', 'admin'), 'grace'));
  assert.ok(admin.People && admin.Orders, 'admin sees people and orders');
  const shop = groupsOf(await search(e, userWith('s@x.com', 'shop_manager'), 'grace'));
  assert.ok(shop.Orders, 'shop manager sees orders');
  assert.equal(shop.People, undefined, 'shop manager sees no registrations');
  const door = groupsOf(await search(e, userWith('d@x.com', 'registration'), 'grace'));
  assert.equal(door.People, undefined, 'door scanner sees no people');
  assert.equal(door.Orders, undefined, 'door scanner sees no orders');
  const doorTabs = groupsOf(await search(e, userWith('d@x.com', 'registration'), 'o'))['Go to'] || [];
  assert.ok(doorTabs.every((t) => !/Orders|Registrations|People/.test(t.l)), 'tabs too');
  const shopTabs = groupsOf(await search(e, userWith('s@x.com', 'shop_manager'), 'registr'))['Go to'] || [];
  assert.equal(shopTabs.length, 0);
});

test('search: LIKE wildcards in the query are literal', async () => {
  const e = env();
  await seedSearch(e);
  const g = groupsOf(await search(e, userWith('a@x.com', 'admin'), '%%'));
  assert.equal(g.People, undefined);
});

// ------------------------------------------------------------------ phone + autolink
test('phone: 0… reads as the default country, +code switches, short numbers get a specific error', () => {
  assert.deepEqual([checkPhone('0812-3456-7890').e164, checkPhone('0812-3456-7890').error], ['+6281234567890', '']);
  const sg = checkPhone('+65 9123 4567');
  assert.equal(sg.e164, '+6591234567');
  assert.equal(sg.country, 'SG');
  assert.match(checkPhone('0812345').error, /too short/);
  assert.match(checkPhone('').error, /add your number/);
  assert.match(checkPhone('+65 9123 4567', { allowed: ['ID'] }).error, /only Indonesia/);
  assert.equal(checkPhone('9123 4567', { country: 'SG' }).e164, '+6591234567');
  assert.equal(checkPhone('0062 812 3456 7890').e164, '+6281234567890', '00 international prefix');
});

test('phone: the form engine stores E.164 and the server rejects bad numbers', () => {
  const q = { id: 'whatsapp', type: 'phone', required: true, default_country: 'ID', allowed_countries: 'any' };
  assert.deepEqual(check(q, '0812 3456 7890'), { value: '+6281234567890', error: '' });
  assert.ok(check(q, '12345').error);
  const old = { id: 'whatsapp', type: 'phone', required: true, minDigits: 8 }; // v1 definition still works
  assert.equal(check(old, '+62 812 3456 7890').value, '+6281234567890');
});

test('phone: lookups keep matching numbers stored by v1', () => {
  assert.equal(normalizePhone('0812 3456 7890'), '+6281234567890');
  assert.equal(normalizePhone('+6281234567890'), '+6281234567890');
  assert.equal(normalizePhone('08123'), '+628123', 'invalid numbers keep the v1 rule');
  assert.equal(formatPhone('+6281234567890'), '+62 812 3456 7890');
});

test('autolink: phone → wa.me, email, URL; capitals kept; HTML escaped', () => {
  const t = 'We got you covered! Contact WhatsApp +62 811-1388-770 or 0812-3456-7890, mail Hi@AbbaYouth.com, see https://abbayouthpluit.com/ditl. <b>x</b>';
  const html = linkHtml(t);
  assert.match(html, /<a href="https:\/\/wa\.me\/628111388770"[^>]*>\+62 811-1388-770<\/a>/);
  assert.match(html, /<a href="https:\/\/wa\.me\/6281234567890"/);
  assert.match(html, /<a href="mailto:Hi@AbbaYouth\.com">Hi@AbbaYouth\.com<\/a>/);
  assert.match(html, /<a href="https:\/\/abbayouthpluit\.com\/ditl"/);
  assert.match(html, /We got you covered!/);
  assert.match(html, /&lt;b&gt;x&lt;\/b&gt;/);
  assert.equal(hasPhone('no numbers here, just 19.12.26 at 4pm'), false);
  assert.equal(segments('plain').length, 1);
});

// ------------------------------------------------------------------ drafts / publish / undo
const put = (e, u, b) => handleV2(req('/api/studio/draft', { method: 'PUT', body: JSON.stringify(b), headers: { 'Content-Type': 'application/json' } }), e, makeCtx(), u, 'draft', []).then((r) => r.json());
const postJ = (e, u, a, seg, b = {}) => handleV2(req('/api/studio/' + a, { method: 'POST', body: JSON.stringify(b), headers: { 'Content-Type': 'application/json' } }), e, makeCtx(), u, a, seg).then((r) => r.json());

test('drafts: edits stay invisible until publish; publish makes them live; undo restores', async () => {
  const e = env();
  const u = userWith('a@x.com', 'admin');
  bust();
  const before = (await config(e, true)).content['ay.who.title'];
  const r = await put(e, u, { entity: 'content', key: 'ay.who.title', value: 'A Crowd, Not An Audience.' });
  assert.equal(r.dirty, 1);
  assert.equal((await config(e, true)).content['ay.who.title'], before, 'draft is not live');
  const pub = await postJ(e, u, 'publish', [], { page: 'home' });
  assert.equal(pub.n, 1);
  assert.equal((await config(e, true)).content['ay.who.title'], 'A Crowd, Not An Audience.', 'live, capitals kept');
  assert.equal((await e.DB.prepare('SELECT COUNT(*) AS n FROM drafts').first()).n, 0);
  await postJ(e, u, 'versions', [String(pub.batch), 'undo']);
  assert.equal((await config(e, true)).content['ay.who.title'], before, 'undo puts the old text back');
  const vs = (await e.DB.prepare('SELECT COUNT(DISTINCT batch) AS n FROM versions').first()).n;
  assert.ok(vs >= 1, 'undo is itself a version');
  await postJ(e, u, 'versions', [String(pub.batch), 'restore']);
  assert.equal((await config(e, true)).content['ay.who.title'], 'A Crowd, Not An Audience.', 'restore brings the version back');
});

test('drafts: an edit that matches what is live is not a change; discard clears drafts', async () => {
  const e = env();
  const u = userWith('a@x.com', 'admin');
  bust();
  const live = (await config(e, true)).content['ay.sun.time'];
  assert.equal((await put(e, u, { entity: 'content', key: 'ay.sun.time', value: '10.00' })).dirty, 1);
  assert.equal((await put(e, u, { entity: 'content', key: 'ay.sun.time', value: live })).dirty, 0);
  await put(e, u, { entity: 'content', key: 'ay.sun.time', value: '10.00' });
  await handleV2(req('/api/studio/draft?page=home', { method: 'DELETE' }), e, makeCtx(), u, 'draft', []);
  assert.equal((await e.DB.prepare('SELECT COUNT(*) AS n FROM drafts').first()).n, 0);
});

test('drafts: FAQ list publishes as rows in order, hidden ones kept but hidden', async () => {
  const e = env();
  const u = userWith('a@x.com', 'admin');
  const list = [{ question: 'How Do I Get There?', answer: 'WhatsApp +62 811-1388-770', visible: true }, { question: 'Hidden one', answer: '', visible: false }];
  await put(e, u, { entity: 'faq', key: 'ditl', value: list });
  await postJ(e, u, 'publish', [], { page: 'ditl' });
  const rows = (await e.DB.prepare("SELECT question, visible, position FROM faqs WHERE page = 'ditl' ORDER BY position").all()).results;
  assert.deepEqual(rows.map((x) => [x.question, x.visible, x.position]), [['How Do I Get There?', 1, 1], ['Hidden one', 0, 2]]);
});

test('drafts: validation stops bad values; shop managers cannot edit site pages', async () => {
  const e = env();
  await assert.rejects(cleanValue(e, 'content', 'ay.featured.href', 'javascript:alert(1)'), /must start with/);
  await assert.rejects(cleanValue(e, 'content', 'ay.featured.mode', 'party'), /pick one/);
  await assert.rejects(cleanValue(e, 'content', 'ay.sun.time', 'x'.repeat(CONTENT['ay.sun.time'].max + 1)), /under/);
  await assert.rejects(cleanValue(e, 'list', 'teams', [{ t: 'a', media: 'missing-photo' }]), /missing from the library/);
  assert.equal(pageOf('content', 'ay.who.title'), 'home');
  await assert.rejects(put(e, userWith('s@x.com', 'shop_manager'), { entity: 'content', key: 'ay.who.title', value: 'x' }), /can’t do that/);
});

test('publish is all-or-nothing', async () => {
  const e = env();
  const u = userWith('a@x.com', 'admin');
  await assert.rejects(publishChanges(e, 'home', [{ entity: 'content', key: 'ay.who.title', value: 'ok' }, { entity: 'faq', key: 'ditl', value: [{ question: null, answer: null, visible: true }] }], u.email));
  bust();
  assert.notEqual((await config(e, true)).content['ay.who.title'], 'ok', 'nothing went live');
});

// ------------------------------------------------------------------ migration
test('migration: faq1–4 content keys become rows, keeping studio edits and skipping empty ones', async () => {
  const { DatabaseSync } = await import('node:sqlite');
  const { readFileSync } = await import('node:fs');
  const db = new DatabaseSync(':memory:');
  db.exec(readFileSync('apps/sektor/src/host/abbayouth/migrations/0001_init.sql', 'utf8'));
  db.prepare("INSERT INTO kv (key, value, updated_at) VALUES ('c:home.faq2.q', ?, 1)").run(JSON.stringify('Not From Abbalove?'));
  db.prepare("INSERT INTO kv (key, value, updated_at) VALUES ('c:home.faq4.q', ?, 1), ('c:home.faq4.a', ?, 1)").run(JSON.stringify('Parking?'), JSON.stringify('Basement B1.'));
  db.exec(readFileSync('apps/sektor/src/host/abbayouth/migrations/0002_v2.sql', 'utf8'));
  const rows = db.prepare('SELECT position, question, answer FROM faqs ORDER BY position').all();
  assert.deepEqual(rows.map((r) => r.question), ['lost my qr?', 'Not From Abbalove?', 'what do i bring?', 'Parking?']);
  assert.equal(rows[3].answer, 'Basement B1.');
  assert.equal(db.prepare("SELECT target FROM qr_codes WHERE slug = 'p01'").get().target, '/ditl');
  assert.equal(db.prepare("SELECT form FROM form_versions LIMIT 1").get(), undefined, 'column added; no rows touched');
});

// ------------------------------------------------------------------ home helpers + sales maths
test('home: featured shows the event until the evening is over, then the message', () => {
  const at = Date.UTC(2026, 11, 19, 9);
  assert.equal(featuredMode('auto', at, at - 1), 'event');
  assert.equal(featuredMode('auto', at, at + 9 * 3600e3), 'message');
  assert.equal(featuredMode('event', at, at + 99e9), 'event');
});

test('home: next Sunday is computed in WIB', () => {
  assert.equal(nextSunday(Date.UTC(2026, 10, 21, 18)).d, 'sun 22.11', 'Sat 21 Nov 18:00 UTC = Sun 01:00 WIB → today');
  assert.equal(nextSunday(Date.UTC(2026, 10, 21, 10)).d, 'sun 22.11');
  assert.equal(nextSunday(Date.UTC(2026, 10, 22, 17)).d, 'sun 29.11', 'Mon 00:00 WIB → next week');
});

test('lookbook: live price and N left only for products in a live drop', () => {
  const drops = [{ slug: 'd1', state: 'live', products: [{ id: 7, name: 'Light Hoodie', price: 350000, active: 1, available: 4 }] }, { slug: 'd2', state: 'draft', products: [{ id: 8, name: 'secret', price: 1, active: 1, available: 9 }] }];
  const f = lookbookFrames([{ media: 'm1', product: '7', label: 'x' }, { media: 'm2', product: '8', label: 'teaser' }, { media: '', product: '7' }], drops);
  assert.equal(f.length, 2, 'frames without a photo are skipped');
  assert.deepEqual([f[0].name, f[0].left, f[0].href], ['Light Hoodie', 4, '/aboveall/d1']);
  assert.deepEqual([f[1].name, f[1].left, f[1].price], ['teaser', null, ''], 'draft drop leaks nothing');
});

test('sales: online + on-site totals, by product, cash/QRIS split', () => {
  const orders = [{ id: 'XYZ-1', subtotal: 475000, created_at: 2, items: [{ product_name: 'hoodie', qty: 1, price: 350000 }, { product_name: 'tee', qty: 1, price: 125000 }] }];
  const onsite = [{ id: 1, at: 3, total: 250000, method: 'cash', items: [{ product_name: 'tee', qty: 2, price: 125000 }] }, { id: 2, at: 1, total: 350000, method: 'qris', items: [{ product_name: 'hoodie', qty: 1, price: 350000 }] }];
  const s = salesSummary(orders, onsite);
  assert.deepEqual([s.total, s.online, s.onsite, s.items], [1075000, 475000, 600000, 5]);
  assert.deepEqual(s.split, { cash: 250000, qris: 350000 });
  assert.deepEqual(s.byProduct.map((p) => [p.name, p.online, p.onsite, p.revenue]), [['hoodie', 1, 1, 700000], ['tee', 1, 2, 375000]]);
  assert.deepEqual(s.sales.map((x) => x.ref), ['Sale 1', 'XYZ-1', 'Sale 2'], 'newest first');
});

test('stock: inline "left to sell" never touches sold or held items', () => {
  const v = { total: 10, sold_paid: 3, held: 2, sold_onsite: 1 };
  const setLeft = (x, n) => ({ ...x, total: x.sold_paid + x.held + x.sold_onsite + n });
  assert.equal(available(setLeft(v, 0)), 0);
  assert.equal(available(setLeft(v, 7)), 7);
  assert.equal(setLeft(v, 0).total, 6);
});
