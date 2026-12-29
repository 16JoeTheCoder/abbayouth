// Shop: pages, stock, checkout + hold, order status, proof upload, find my order, ticket.
import { json, body, fail, str, rateLimit, turnstile, ip } from '../lib/http.js';
import { config, audit } from '../lib/store.js';
import { page } from '../render.js';
import { loadDrops, publicDrop, orderItems, isConstraint, refreshSoldOut } from '../lib/shop.js';
import { checkCart, subtotal, blockedUntil, HOLD_MS, MAX_LIVE, DAY } from '../../../public/js/shared/stock.js';
import { normalizeEmail, normalizePhone } from '../../../public/js/shared/form.js';
import { signToken, verifyToken, randomId } from '../lib/sign.js';
import { orderPlacedEmail, alertEmail } from '../lib/email.js';
import { TEMPLATES } from '../defaults.js';
import { SITE, seoHead, productLd, crumbsLd } from '../seo.js';
import { leadPhoto, src as photoSrc } from '../../../public/js/tg/looks.js';

const VISIBLE = ['upcoming', 'live', 'soldout'];

// Attach media ids for each drop's image slots (cards and templates build srcsets from them).
function withImages(d, cfg) {
  const out = publicDrop(d);
  out.images = {};
  for (const name of out.slots) {
    const s = cfg.slots[`drop:${d.slug}:${name}`];
    if (s) out.images[name] = { id: s.media, alt: s.alt || '' };
  }
  return out;
}

async function shopData(env) {
  const drops = await loadDrops(env);
  const visible = drops.filter((d) => VISIBLE.includes(d.state));
  // Never more than 5 live at once: the earliest-opened win if data ever allows more.
  const live = visible.filter((d) => d.state !== 'upcoming').slice(0, MAX_LIVE);
  const upcoming = visible.filter((d) => d.state === 'upcoming').sort((a, b) => a.opens_at - b.opens_at);
  const archived = drops.filter((d) => d.state === 'archived');
  return { drops, live, upcoming, archived };
}

export async function hubPage(req, env, { cfg, preview = false } = {}) {
  const { live, upcoming } = await shopData(env);
  cfg = cfg || (await config(env));
  const f = (d) => withImages(d, cfg);
  // First merch run: no archive on the shop (Dec 2026). Archived drops stay in the studio.
  const s = cfg.settings;
  return page(env, req, '/_pages/shop.html', { cfg, brand: 'aboveall', music: 'shop', frame: preview, seo: seoHead({ canonical: (env.SITE_URL || SITE) + '/aboveall', ld: [crumbsLd([['AbbaYouth XYZ', '/'], ['aboveall', '/aboveall']], env.SITE_URL || SITE)] }), data: { live: live.map(f), upcoming: upcoming.map(f), now: Date.now(), manager: (s.manager_whatsapp || '').replace(/\D/g, ''), eventAt: Number(s.event_at) || 0, preview } });
}

// One product's own page: /aboveall/<drop>/<product>. TGBTG pieces each have their own page design
// (/_pages/tg/<slug>.html); any other product uses the plain item page.
export const OWN_PAGES = ['tee', 'raglan-tee', 'button-up', 'longsleeve', 'jorts', 'cap'];
const MOVED = { 'black-tee': 'tee', 'white-tee': 'tee' }; // merged into one tee (Dec 2026)

export async function itemPage(req, env, dropSlug, slug, { preview = false, cfg: cfgIn = null } = {}) {
  if (MOVED[slug]) return Response.redirect(new URL(`/aboveall/${dropSlug}/${MOVED[slug]}`, req.url).href, 301);
  const drops = await loadDrops(env, { drafts: preview });
  const d = drops.find((x) => x.slug === dropSlug && (preview || VISIBLE.includes(x.state)));
  const pub = d && publicDrop(d);
  const p = pub?.products.find((x) => x.slug === slug);
  if (!p) return page(env, req, '/_pages/404.html', { status: 404 });
  const cfg = cfgIn || (await config(env));
  const s = cfg.settings;
  const own = dropSlug === 'tgbtg' && OWN_PAGES.includes(slug);
  const base = env.SITE_URL || SITE;
  const lead = own ? leadPhoto(p) : null;
  const price = (Number(p.price) || 0).toLocaleString('id-ID');
  const seo = seoHead({
    title: `${p.name} · aboveall ${pub.number || 'drop 01'} · AbbaYouth XYZ`,
    desc: `${p.name}, Rp ${price}. ${p.subtitle ? p.subtitle + '. ' : ''}aboveall ${pub.number || 'drop 01'}, ${pub.name}. Order in person at AbbaYouth XYZ, Pluit.`.slice(0, 300),
    canonical: `${base}/aboveall/${dropSlug}/${slug}`,
    ld: [productLd(pub, p, { base, image: lead ? photoSrc(lead, 1200) : '' }), crumbsLd([['AbbaYouth XYZ', '/'], ['aboveall', '/aboveall'], [p.name, `/aboveall/${dropSlug}/${slug}`]], base)],
  });
  return page(env, req, own ? `/_pages/tg/${slug}.html` : '/_pages/item.html', {
    cfg, brand: 'aboveall', music: 'shop', frame: preview, seo,
    data: { drop: pub, slug, now: Date.now(), manager: (s.manager_whatsapp || '').replace(/\D/g, ''), eventAt: Number(s.event_at) || 0, preview },
  });
}

export async function dropPage(req, env, slug) {
  const drops = await loadDrops(env);
  const d = drops.find((x) => x.slug === slug);
  if (!d || d.state === 'draft') return page(env, req, '/_pages/404.html', { status: 404 });
  if (d.copy?.hub) return Response.redirect(new URL('/aboveall', req.url).href, 302);
  const cfg = await config(env);
  const s = cfg.settings;
  return page(env, req, `/_pages/drop-${d.template}.html`, { cfg, brand: 'aboveall', data: { drop: withImages(d, cfg), now: Date.now(), manager: (s.manager_whatsapp || '').replace(/\D/g, '') }, slotPrefix: `drop:${d.slug}:` });
}

export async function simplePage(req, env, name, data = {}) {
  const cfg = await config(env);
  return page(env, req, `/_pages/${name}.html`, { cfg, brand: 'aboveall', data: { sitekey: env.TURNSTILE_SITEKEY || '', manager: (cfg.settings.manager_whatsapp || '').replace(/\D/g, ''), ...data } });
}

export async function stock(req, env) {
  const drops = await loadDrops(env);
  const out = {};
  for (const d of drops) {
    if (!VISIBLE.includes(d.state)) continue;
    for (const p of d.products) for (const v of p.variants) out[v.id] = v.available;
  }
  return json({ variants: out, at: Date.now() });
}

function orderId() {
  return 'XYZ-' + randomId(5, 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789');
}

// Counted per identifier: 3 for the same email, or 3 for the same WhatsApp (never the union).
async function contactBlock(env, email, whatsapp, now) {
  const q = (col, v) => env.DB.prepare(`SELECT expired_at FROM orders WHERE status = 'expired' AND expired_at > ? AND ${col} = ?`).bind(now - DAY, v);
  const [a, b] = await env.DB.batch([q('email', email), q('whatsapp', whatsapp)]);
  return Math.max(blockedUntil(a.results.map((r) => r.expired_at), now), blockedUntil(b.results.map((r) => r.expired_at), now));
}

export async function checkout(req, env, ctx) {
  await rateLimit(env.RL_PUBLIC, 'checkout:' + ip(req));
  const b = await body(req);
  await turnstile(env, b.turnstile, req);
  const name = str(b.name, 80);
  const email = normalizeEmail(b.email);
  const whatsapp = normalizePhone(b.whatsapp);
  const errors = {};
  if (name.length < 2) errors.name = 'your name, 2+ characters';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) errors.email = 'that email doesn’t look right';
  if (whatsapp.replace(/\D/g, '').length < 8) errors.whatsapp = 'whatsapp with country code, 8+ digits';
  if (Object.keys(errors).length) fail(400, 'check your details', { errors });

  const now = Date.now();
  const until = await contactBlock(env, email, whatsapp, now);
  if (until) fail(429, 'This email or WhatsApp has 3 unpaid orders in the last 24 hours, so new orders are paused for now. Message the shop manager if this is a mistake.', { blocked: true, until });

  const drops = await loadDrops(env, { now });
  const variants = new Map();
  const products = new Map();
  for (const d of drops) {
    if (d.state !== 'live' || !d.online) continue; // in-person drops can't be bought online
    for (const p of d.products) {
      products.set(p.id, p);
      for (const v of p.variants) variants.set(v.id, v);
    }
  }
  // Counting off: an out-of-stock variant can't be bought, an in-stock one always can, and nothing is held.
  const counting = drops.some((d) => d.counting);
  for (const [id, x] of variants) if (!x.in_stock) variants.delete(id);
  const cart = checkCart(b.lines, variants, products, { ignoreStock: !counting });
  if (cart.errors.length) fail(409, cart.errors[0], { errors: cart.errors });

  const id = orderId();
  const total = subtotal(cart.lines);
  const holdUntil = now + HOLD_MS;
  try {
    await env.DB.batch([
      // stock_state 'released' when not counting: approving or expiring the order then never touches the counts
      env.DB.prepare("INSERT INTO orders (id, name, whatsapp, email, status, subtotal, created_at, hold_until, ip, stock_state) VALUES (?, ?, ?, ?, 'pending', ?, ?, ?, ?, ?)")
        .bind(id, name, whatsapp, email, total, now, holdUntil, ip(req), counting ? 'held' : 'released'),
      ...cart.lines.map((l) =>
        env.DB.prepare('INSERT INTO order_items (order_id, variant_id, qty, price, product_name, variant_label) VALUES (?, ?, ?, ?, ?, ?)').bind(id, l.variant_id, l.qty, l.price, l.product_name, l.variant_label),
      ),
      ...(counting ? cart.lines.map((l) => env.DB.prepare('UPDATE variants SET held = held + ? WHERE id = ?').bind(l.qty, l.variant_id)) : []),
    ]);
  } catch (err) {
    if (isConstraint(err)) fail(409, 'someone just took the last one. check your bag and try again', { refresh: true });
    throw err;
  }
  ctx.waitUntil(refreshSoldOut(env, now));
  const token = await signToken(env.PASS_SECRET, 'order', id);
  const site = env.SITE_URL || new URL(req.url).origin;
  ctx.waitUntil(orderPlacedEmail(env, { id, name, email, subtotal: total }, cart.lines, `${site}/aboveall/order/${token}`));
  return json({ ok: true, id, order: `/aboveall/order/${token}`, token, hold_until: holdUntil });
}

async function orderByToken(env, token) {
  const id = await verifyToken(env.PASS_SECRET, 'order', token);
  if (!id) return null;
  return env.DB.prepare('SELECT * FROM orders WHERE id = ?').bind(id).first();
}

function orderView(o, items, cfg) {
  return {
    id: o.id,
    name: o.name,
    status: o.status,
    subtotal: o.subtotal,
    hold_until: o.hold_until,
    created_at: o.created_at,
    proof_at: o.proof_at,
    reject_reason: o.status === 'rejected' ? o.reject_reason : null,
    items,
    now: Date.now(),
    pay: { bank: cfg.settings.bank_details || '', qris: cfg.settings.qris_media || '', manager: (cfg.settings.manager_whatsapp || '').replace(/\D/g, '') },
  };
}

export async function orderPage(req, env, token) {
  const o = await orderByToken(env, token);
  if (!o) return page(env, req, '/_pages/404.html', { status: 404 });
  const cfg = await config(env);
  const items = await orderItems(env, o.id);
  return page(env, req, '/_pages/order.html', { cfg, brand: 'aboveall', data: { token, order: orderView(o, items, cfg) } });
}

export async function orderStatus(req, env, token) {
  const o = await orderByToken(env, token);
  if (!o) fail(404, 'order not found');
  const cfg = await config(env);
  return json(orderView(o, await orderItems(env, o.id), cfg));
}

const PROOF_MAX = 8 * 1024 * 1024;
function sniff(bytes) {
  const b = bytes;
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return ['image/jpeg', 'jpg'];
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return ['image/png', 'png'];
  if (b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45) return ['image/webp', 'webp'];
  if (b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46) return ['application/pdf', 'pdf'];
  const ftyp = String.fromCharCode(...b.slice(4, 12));
  if (ftyp.startsWith('ftypheic') || ftyp.startsWith('ftypheix') || ftyp.startsWith('ftypmif1')) return ['image/heic', 'heic'];
  return null;
}

export async function uploadProof(req, env, ctx, token) {
  await rateLimit(env.RL_PUBLIC, 'proof:' + ip(req));
  const o = await orderByToken(env, token);
  if (!o) fail(404, 'order not found');
  if (!['pending', 'proof'].includes(o.status)) fail(409, `this order is ${o.status}`);
  const len = Number(req.headers.get('Content-Length') || 0);
  if (len > PROOF_MAX + 64 * 1024) fail(413, 'that file is over 8 MB, try a screenshot');
  const form = await req.formData().catch(() => fail(400, 'could not read the upload'));
  const file = form.get('file');
  if (!file || typeof file === 'string') fail(400, 'choose a file first');
  if (file.size > PROOF_MAX) fail(413, 'that file is over 8 MB, try a screenshot');
  const bytes = new Uint8Array(await file.arrayBuffer());
  const kind = sniff(bytes);
  if (!kind) fail(415, 'upload a photo (jpg, png, webp, heic) or a pdf');
  const now = Date.now();
  const key = `proofs/${o.id}/${now}.${kind[1]}`;
  await env.MEDIA.put(key, bytes, { httpMetadata: { contentType: kind[0] } });
  // Freeze the hold. Only if it hasn't expired in the meantime.
  const r = await env.DB.prepare("UPDATE orders SET status = 'proof', proof_key = ?, proof_type = ?, proof_at = ? WHERE id = ? AND (status = 'proof' OR (status = 'pending' AND hold_until >= ?))")
    .bind(key, kind[0], now, o.id, now)
    .run();
  if (!r.meta.changes) {
    ctx.waitUntil(env.MEDIA.delete(key));
    fail(409, 'the 60 minutes ran out before the upload finished, so the items went back on sale');
  }
  const cfg = await config(env);
  const items = await orderItems(env, o.id);
  ctx.waitUntil(
    alertEmail(env, cfg.settings.alert_email, `payment proof: ${o.id}`, [
      `${o.name} uploaded payment proof for order ${o.id}.`,
      items.map((i) => `${i.product_name} · ${i.variant_label} × ${i.qty}`).join(', '),
      `total idr ${o.subtotal.toLocaleString('id-ID')}`,
      `review it in admin: ${env.SITE_URL || ''}/admin/host/studio`,
    ]),
  );
  return json({ ok: true, status: 'proof' });
}

export async function find(req, env, ctx) {
  await rateLimit(env.RL_STRICT, 'find:' + ip(req));
  const b = await body(req);
  await turnstile(env, b.turnstile, req);
  const name = str(b.name, 80).toLowerCase();
  const wa = normalizePhone(b.whatsapp);
  if (name.length < 2 || wa.length < 9) fail(400, 'type your name and whatsapp');
  const { results } = await env.DB.prepare("SELECT * FROM orders WHERE whatsapp = ? AND lower(name) = ? AND status IN ('paid','collected','pending','proof') ORDER BY created_at DESC LIMIT 5").bind(wa, name).all();
  const { ticketEmail, sendMail } = await import('../lib/email.js');
  for (const o of results) {
    const items = await orderItems(env, o.id);
    if (o.status === 'paid' || o.status === 'collected') {
      ctx.waitUntil(ticketEmail(env, o, items, await signToken(env.PASS_SECRET, 'o', o.id)));
    } else {
      const t = await signToken(env.PASS_SECRET, 'order', o.id);
      ctx.waitUntil(sendMail(env, { to: o.email, subject: `your order ${o.id}`, text: `Your order ${o.id}: ${env.SITE_URL || ''}/aboveall/order/${t}`, html: `<p>Your order ${o.id}: <a href="${env.SITE_URL || ''}/aboveall/order/${t}">open it here</a></p>` }));
    }
  }
  ctx.waitUntil(audit(env, 'public', 'order.find', wa.slice(-4), { matched: results.length }));
  return json({ ok: true });
}

export async function ticketPage(req, env, token) {
  const id = await verifyToken(env.PASS_SECRET, 'o', token);
  const o = id && (await env.DB.prepare('SELECT * FROM orders WHERE id = ?').bind(id).first());
  if (!o) return page(env, req, '/_pages/404.html', { status: 404 });
  const items = await orderItems(env, o.id);
  return page(env, req, '/_pages/ticket.html', { brand: 'aboveall', data: { token, id: o.id, name: o.name, status: o.status, items, url: `${env.SITE_URL || new URL(req.url).origin}/o/${token}` } });
}

export { TEMPLATES };
