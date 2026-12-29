// Admin Merch Pre-Order & On-Site POS Desk API (/api/admin/preorder/*).
import { json, body, fail, str } from '../lib/http.js';
import { can } from '../lib/auth.js';
import { config, publishedForm, putKv, audit } from '../lib/store.js';
import { loadDrops, refreshSoldOut, isConstraint, slugify } from '../lib/shop.js';
import { available } from '../../../public/js/shared/stock.js';
import { normalizeEmail, normalizePhone } from '../../../public/js/shared/form.js';
import { signToken, randomId, randomCode } from '../lib/sign.js';
import { passEmail, ticketEmail, orderPlacedEmail, receiptEmail } from '../lib/email.js';
import { wibDayStartMs } from './scan.js';

const EMAIL_RE = /^[^\s@<>"',;]+@[^\s@<>"',;]+\.[^\s@<>"',;]{2,}$/;
const HOLD_24H_MS = 24 * 3600e3;
const FULFILLMENT_KV_KEY = 'set:merch_fulfillment';
const VALID_FULFILL = new Set(['in_stock', 'preorder']);

function makeOrderId() {
  return 'XYZ-' + randomId(5, 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789');
}

export async function loadFulfillment(env) {
  try {
    const row = await env.DB.prepare('SELECT value FROM kv WHERE key = ?').bind(FULFILLMENT_KV_KEY).first();
    if (!row || !row.value) return { default: 'preorder', products: {} };
    const parsed = JSON.parse(row.value);
    const def = VALID_FULFILL.has(parsed?.default) ? parsed.default : 'preorder';
    const products = {};
    if (parsed?.products && typeof parsed.products === 'object' && !Array.isArray(parsed.products)) {
      for (const [k, v] of Object.entries(parsed.products)) {
        if (/^\d+$/.test(String(k)) && VALID_FULFILL.has(v)) products[String(k)] = v;
      }
    }
    return { default: def, products };
  } catch {
    return { default: 'preorder', products: {} };
  }
}

function fulfillmentFor(fulfillment, productId) {
  return fulfillment?.products?.[String(productId)] || fulfillment?.default || 'preorder';
}

export async function setFulfillment(req, env, user) {
  if (!can(user, 'shop')) fail(403, 'no access');
  const b = await body(req);
  const cur = await loadFulfillment(env);
  const next = { default: cur.default, products: { ...cur.products } };
  let touched = false;

  if (b.default !== undefined) {
    if (!VALID_FULFILL.has(b.default)) fail(400, 'default must be "in_stock" or "preorder"');
    next.default = b.default;
    touched = true;
  }

  if (b.products !== undefined) {
    if (!b.products || typeof b.products !== 'object' || Array.isArray(b.products)) {
      fail(400, 'products must be an object map');
    }
    const keys = Object.keys(b.products);
    if (!keys.length) {
      next.products = {};
    } else {
      for (const [k, v] of Object.entries(b.products)) {
        if (!/^\d+$/.test(String(k))) fail(400, `invalid product id: ${k}`);
        if (v === null || v === '') {
          delete next.products[String(k)];
        } else if (VALID_FULFILL.has(v)) {
          next.products[String(k)] = v;
        } else {
          fail(400, `invalid fulfillment mode for product ${k}`);
        }
      }
    }
    touched = true;
  }

  if (b.product_id !== undefined) {
    const pid = Number(b.product_id);
    if (!Number.isInteger(pid) || pid < 1) fail(400, 'product_id must be a positive integer');
    if (b.mode === null || b.mode === '') {
      delete next.products[String(pid)];
    } else if (VALID_FULFILL.has(b.mode)) {
      next.products[String(pid)] = b.mode;
    } else {
      fail(400, 'mode must be "in_stock" or "preorder"');
    }
    touched = true;
  }

  if (!touched) fail(400, 'provide default, product_id/mode, or products');

  await putKv(env, FULFILLMENT_KV_KEY, next, user.email);
  await audit(env, user.email, 'merch.fulfillment', b.product_id != null ? String(b.product_id) : 'all', next);
  return json({ ok: true, fulfillment: next });
}

export async function boot(req, env, user) {
  if (!can(user, 'shop')) fail(403, 'no access');
  const dayStart = wibDayStartMs();
  const [rawDrops, regRes, ordRes, fulfillment, cfg, boothRow] = await Promise.all([
    loadDrops(env),
    env.DB.prepare(
      "SELECT id, name, email, whatsapp, code FROM registrations WHERE email NOT LIKE '%@test.invalid' ORDER BY name COLLATE NOCASE ASC",
    ).all(),
    env.DB.prepare('SELECT id, name, status, subtotal, created_at, collected_at FROM orders ORDER BY created_at DESC LIMIT 20').all(),
    loadFulfillment(env),
    config(env),
    env.DB.prepare(
      `SELECT COUNT(*) AS count,
              COALESCE(SUM(subtotal), 0) AS revenue,
              COALESCE(SUM(CASE WHEN status = 'collected' AND collected_at = created_at THEN 1 ELSE 0 END), 0) AS onsite_count,
              COALESCE(SUM(CASE WHEN NOT (status = 'collected' AND collected_at = created_at) THEN 1 ELSE 0 END), 0) AS preorder_count
       FROM orders
       WHERE created_at >= ? AND status IN ('paid', 'collected', 'pending')`,
    )
      .bind(dayStart)
      .first(),
  ]);

  const slots = cfg?.slots || {};
  const dropThumb = (slug) => {
    const k = Object.keys(slots).find((x) => x.startsWith(`drop:${slug}:`));
    return k && slots[k]?.media ? `/img/${slots[k].media}/480.webp` : null;
  };

  const drops = rawDrops.map((d) => {
    const dThumb = dropThumb(d.slug);
    return {
      id: d.id,
      slug: d.slug,
      name: d.name,
      number: d.number,
      state: d.state,
      online: d.online,
      counting: d.counting,
      products: d.products
        .filter((p) => p.active)
        .map((p) => {
          const slug = p.slug || slugify(p.name);
          const pSlotKey = `drop:${d.slug}:${slug}`;
          const pThumb = slots[pSlotKey]?.media ? `/img/${slots[pSlotKey].media}/480.webp` : dThumb;
          const variants = p.variants.map((v) => {
            const counted = Boolean(d.counting) || Number(v.total || 0) > 0;
            const avail = v.in_stock === 0 ? 0 : counted ? available(v) : 99;
            return {
              id: v.id,
              label: v.label,
              in_stock: v.in_stock !== 0,
              unlimited: !counted,
              total: v.total,
              sold_paid: v.sold_paid,
              held: v.held,
              sold_onsite: v.sold_onsite,
              available: avail,
            };
          });
          return {
            id: p.id,
            slug,
            name: p.name,
            subtitle: p.subtitle,
            price: p.price,
            max_per_order: p.max_per_order,
            active: !!p.active,
            fulfillment_mode: fulfillmentFor(fulfillment, p.id),
            thumb: pThumb,
            available: variants.reduce((s, v) => s + v.available, 0),
            variants,
          };
        }),
    };
  });

  const recentOrders = ordRes.results || [];
  const itemsByOrder = new Map();
  if (recentOrders.length) {
    const ids = recentOrders.map((o) => o.id);
    const placeholders = ids.map(() => '?').join(',');
    const { results: itemRows } = await env.DB.prepare(
      `SELECT order_id, product_name, variant_label, qty FROM order_items WHERE order_id IN (${placeholders})`,
    )
      .bind(...ids)
      .all();
    for (const r of itemRows || []) {
      const list = itemsByOrder.get(r.order_id) || [];
      list.push(`${r.product_name} (${r.variant_label}) x${r.qty}`);
      itemsByOrder.set(r.order_id, list);
    }
  }

  const recent = recentOrders.map((o) => ({
    id: o.id,
    name: o.name,
    status: o.status,
    subtotal: o.subtotal,
    created_at: o.created_at,
    onsite: o.status === 'collected' && o.collected_at === o.created_at,
    items_summary: (itemsByOrder.get(o.id) || []).join(', '),
  }));

  const attendees = (regRes.results || []).map((r) => ({
    id: r.id,
    name: r.name,
    email: r.email,
    whatsapp: r.whatsapp,
    code: r.code,
  }));

  const today_booth = {
    count: Number(boothRow?.count || 0),
    revenue: Number(boothRow?.revenue || 0),
    onsite_count: Number(boothRow?.onsite_count || 0),
    preorder_count: Number(boothRow?.preorder_count || 0),
  };

  return json({ drops, attendees, recent, fulfillment, today_booth });
}

export async function create(req, env, ctx, user) {
  if (!can(user, 'shop')) fail(403, 'no access');
  const b = await body(req);

  const buyer = b.buyer && typeof b.buyer === 'object' ? b.buyer : {};
  const mode = b.mode === 'paid' || b.mode === 'hold' || b.mode === 'onsite' ? b.mode : '';
  if (!mode) fail(400, 'mode must be "paid", "hold", or "onsite"');

  const isQuickPos = mode === 'onsite' && buyer.quick_pos === true;
  const rawName = str(buyer.name, 120);
  const name = isQuickPos ? (rawName.length >= 2 ? rawName : 'Walk-in Guest') : rawName;
  const email = buyer.email ? normalizeEmail(buyer.email) : '';
  const whatsapp = buyer.whatsapp ? normalizePhone(buyer.whatsapp) : '';

  if (!isQuickPos) {
    if (name.length < 2) fail(400, 'buyer name must be at least 2 characters');
    if (!EMAIL_RE.test(email)) fail(400, 'valid buyer email is required');
    if (whatsapp.replace(/\D/g, '').length < 8) fail(400, 'valid buyer whatsapp number is required');
  }

  if (!Array.isArray(b.items) || !b.items.length) fail(400, 'add at least one item');
  if (b.items.length > 50) fail(400, 'too many items in one order');

  const merged = new Map();
  for (const item of b.items) {
    const vid = Number(item?.variant_id);
    const qty = Number(item?.qty);
    if (!Number.isInteger(vid) || vid < 1 || !Number.isInteger(qty) || qty < 1 || qty > 99) {
      fail(400, 'each item needs a valid variant_id and positive integer qty');
    }
    merged.set(vid, (merged.get(vid) || 0) + qty);
  }

  const vids = [...merged.keys()];
  const placeholders = vids.map(() => '?').join(',');
  const [{ results: rows }, fulfillment, cfg] = await Promise.all([
    env.DB.prepare(
      `SELECT v.id, v.product_id, v.label, v.total, v.sold_paid, v.held, v.sold_onsite, v.in_stock,
              p.name AS product_name, p.price, p.active
       FROM variants v
       JOIN products p ON p.id = v.product_id
       WHERE v.id IN (${placeholders})`,
    )
      .bind(...vids)
      .all(),
    loadFulfillment(env),
    config(env),
  ]);

  const countStockSetting = Boolean(cfg?.settings?.count_stock);
  const byId = new Map((rows || []).map((r) => [r.id, r]));
  const lines = [];
  const fModes = new Set();
  for (const [vid, qty] of merged) {
    const row = byId.get(vid);
    if (!row || !row.active) fail(400, `variant #${vid} is not active or does not exist`);
    const isCounted = countStockSetting || Number(row.total || 0) > 0;
    if (row.in_stock === 0) {
      const label = `${row.product_name} (${row.label})`;
      return json({ error: `${label} is sold out` }, 409);
    }
    if (isCounted) {
      const avail = available(row);
      if (avail < qty) {
        const label = `${row.product_name} (${row.label})`;
        return json({ error: avail ? `only ${avail} left of ${label}` : `${label} is sold out` }, 409);
      }
    }
    fModes.add(fulfillmentFor(fulfillment, row.product_id));
    lines.push({
      variant_id: vid,
      qty,
      price: Number(row.price) | 0,
      product_name: row.product_name,
      variant_label: row.label,
      counted: isCounted,
    });
  }

  const orderFulfillment = fModes.size > 1 ? 'mixed' : fModes.has('in_stock') ? 'in_stock' : 'preorder';
  const orderSubtotal = lines.reduce((s, l) => s + l.price * l.qty, 0);
  const now = Date.now();
  const isOnsite = mode === 'onsite';
  const status = isOnsite ? 'collected' : mode === 'paid' ? 'paid' : 'pending';
  const anyCounted = lines.some((l) => l.counted);
  const stockState = !anyCounted ? 'released' : isOnsite || mode === 'paid' ? 'paid' : 'held';
  const holdUntil = isOnsite || mode === 'paid' ? now : now + HOLD_24H_MS;
  const decidedAt = isOnsite || mode === 'paid' ? now : null;
  const decidedBy = isOnsite || mode === 'paid' ? user.email : null;
  const collectedAt = isOnsite ? now : null;
  const collectedBy = isOnsite ? user.email : null;
  const updateSql = isOnsite
    ? 'UPDATE variants SET sold_onsite = sold_onsite + ? WHERE id = ?'
    : mode === 'paid'
      ? 'UPDATE variants SET sold_paid = sold_paid + ? WHERE id = ?'
      : 'UPDATE variants SET held = held + ? WHERE id = ?';

  let orderId = makeOrderId();
  let committed = false;
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      await env.DB.batch([
        ...lines.filter((l) => l.counted).map((l) => env.DB.prepare(updateSql).bind(l.qty, l.variant_id)),
        env.DB.prepare(
          'INSERT INTO orders (id, name, whatsapp, email, status, stock_state, subtotal, created_at, hold_until, decided_at, decided_by, collected_at, collected_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        ).bind(orderId, name, whatsapp, email, status, stockState, orderSubtotal, now, holdUntil, decidedAt, decidedBy, collectedAt, collectedBy),
        ...lines.map((l) =>
          env.DB.prepare(
            'INSERT INTO order_items (order_id, variant_id, qty, price, product_name, variant_label) VALUES (?, ?, ?, ?, ?, ?)',
          ).bind(orderId, l.variant_id, l.qty, l.price, l.product_name, l.variant_label),
        ),
      ]);
      committed = true;
      break;
    } catch (err) {
      if (String(err?.message || err).includes('orders.id')) {
        orderId = makeOrderId();
        continue;
      }
      if (isConstraint(err)) {
        const { results: fresh } = await env.DB.prepare(
          `SELECT v.id, v.label, v.total, v.sold_paid, v.held, v.sold_onsite, p.name AS product_name
           FROM variants v JOIN products p ON p.id = v.product_id
           WHERE v.id IN (${placeholders})`,
        )
          .bind(...vids)
          .all()
          .catch(() => ({ results: [] }));
        const freshMap = new Map((fresh || []).map((r) => [r.id, r]));
        const shortLine = lines.find((l) => {
          const r = freshMap.get(l.variant_id);
          return r && available(r) < l.qty;
        });
        if (shortLine) {
          const r = freshMap.get(shortLine.variant_id);
          const rem = available(r);
          const label = `${shortLine.product_name} (${shortLine.variant_label})`;
          return json({ error: rem ? `only ${rem} left of ${label}` : `${label} is sold out` }, 409);
        }
        const first = lines[0];
        return json({ error: `not enough stock for ${first.product_name} (${first.variant_label})` }, 409);
      }
      throw err;
    }
  }
  if (!committed) fail(503, 'could not allocate order id, please try again');

  // Optional buyer sync with registrations (only when email + whatsapp are present)
  let reg_pass_url = null;
  const regId = str(buyer.reg_id, 40);
  if (buyer.update_reg && regId && email && whatsapp) {
    try {
      await env.DB.prepare('UPDATE registrations SET name = ?, whatsapp = ?, email = ? WHERE id = ?')
        .bind(name, whatsapp, email, regId)
        .run();
    } catch {
      // Ignore email UNIQUE conflicts or missing row without failing the order
    }
  } else if (buyer.create_reg && !regId && email && whatsapp) {
    try {
      const existing = await env.DB.prepare('SELECT id FROM registrations WHERE email = ?').bind(email).first();
      if (!existing) {
        const [form, cfg] = await Promise.all([publishedForm(env), config(env)]);
        for (let attempt = 0; attempt < 8; attempt++) {
          const newRegId = randomId(10);
          const code = randomCode();
          try {
            await env.DB.prepare(
              'INSERT INTO registrations (id, code, name, email, whatsapp, answers, form_version, registered_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
            )
              .bind(newRegId, code, name, email, whatsapp, '{}', form?.id ?? null, now)
              .run();
            const regToken = await signToken(env.PASS_SECRET, 'p', newRegId);
            ctx.waitUntil(passEmail(env, cfg, { name, email, code }, regToken));
            reg_pass_url = `/p/${regToken}`;
            break;
          } catch (err) {
            const msg = String(err?.message || err);
            if (msg.includes('registrations.email')) break;
            if (msg.includes('UNIQUE')) continue;
            throw err;
          }
        }
      }
    } catch {
      // Never fail the committed order due to optional registration sync
    }
  }

  await refreshSoldOut(env, now);
  const methodNorm = b.method === 'qris' || b.method === 'cash' ? b.method : str(b.method, 40) || null;
  await audit(env, user.email, 'preorder.create', orderId, {
    mode,
    method: methodNorm,
    fulfillment: orderFulfillment,
    subtotal: orderSubtotal,
    count: lines.length,
  });

  const [ticketToken, orderToken] = await Promise.all([
    signToken(env.PASS_SECRET, 'o', orderId),
    signToken(env.PASS_SECRET, 'order', orderId),
  ]);

  // Send order receipt / pickup ticket email to buyer when email is present
  const site = env.SITE_URL || new URL(req.url).origin;
  const emailSent = Boolean(email && EMAIL_RE.test(email));
  if (emailSent) {
    const orderInfo = { id: orderId, name, email, subtotal: orderSubtotal };
    const fullOrderUrl = `${site}/aboveall/order/${orderToken}`;
    if (isOnsite) {
      ctx.waitUntil(receiptEmail(env, orderInfo, lines, fullOrderUrl, methodNorm));
    } else if (mode === 'paid') {
      ctx.waitUntil(ticketEmail(env, orderInfo, lines, ticketToken));
    } else {
      ctx.waitUntil(orderPlacedEmail(env, orderInfo, lines, fullOrderUrl));
    }
  }

  return json({
    ok: true,
    id: orderId,
    status,
    mode,
    method: methodNorm,
    fulfillment: orderFulfillment,
    subtotal: orderSubtotal,
    email_sent: emailSent,
    ticket_url: `/o/${ticketToken}`,
    order_url: `/aboveall/order/${orderToken}`,
    reg_pass_url,
  });
}
