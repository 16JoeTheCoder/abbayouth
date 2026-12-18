// Admin Merch Pre-Order Desk API (/api/admin/preorder/*).
import { json, body, fail, str } from '../lib/http.js';
import { can } from '../lib/auth.js';
import { config, publishedForm, audit } from '../lib/store.js';
import { loadDrops, refreshSoldOut, isConstraint, slugify } from '../lib/shop.js';
import { available } from '../../public/js/shared/stock.js';
import { normalizeEmail, normalizePhone } from '../../public/js/shared/form.js';
import { signToken, randomId, randomCode } from '../lib/sign.js';
import { passEmail } from '../lib/email.js';

const EMAIL_RE = /^[^\s@<>"',;]+@[^\s@<>"',;]+\.[^\s@<>"',;]{2,}$/;
const HOLD_24H_MS = 24 * 3600e3;

function makeOrderId() {
  return 'XYZ-' + randomId(5, 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789');
}

export async function boot(req, env, user) {
  if (!can(user, 'shop')) fail(403, 'no access');
  const [rawDrops, regRes, ordRes] = await Promise.all([
    loadDrops(env),
    env.DB.prepare(
      "SELECT id, name, email, whatsapp, code FROM registrations WHERE email NOT LIKE '%@test.invalid' ORDER BY name COLLATE NOCASE ASC",
    ).all(),
    env.DB.prepare('SELECT id, name, status, subtotal, created_at FROM orders ORDER BY created_at DESC LIMIT 20').all(),
  ]);

  const drops = rawDrops.map((d) => ({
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
        const variants = p.variants.map((v) => ({
          id: v.id,
          label: v.label,
          in_stock: v.in_stock !== 0,
          total: v.total,
          sold_paid: v.sold_paid,
          held: v.held,
          sold_onsite: v.sold_onsite,
          available: v.in_stock !== 0 ? available(v) : 0,
        }));
        return {
          id: p.id,
          slug: p.slug || slugify(p.name),
          name: p.name,
          subtitle: p.subtitle,
          price: p.price,
          max_per_order: p.max_per_order,
          active: !!p.active,
          available: variants.reduce((s, v) => s + v.available, 0),
          variants,
        };
      }),
  }));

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
    items_summary: (itemsByOrder.get(o.id) || []).join(', '),
  }));

  const attendees = (regRes.results || []).map((r) => ({
    id: r.id,
    name: r.name,
    email: r.email,
    whatsapp: r.whatsapp,
    code: r.code,
  }));

  return json({ drops, attendees, recent });
}

export async function create(req, env, ctx, user) {
  if (!can(user, 'shop')) fail(403, 'no access');
  const b = await body(req);

  const buyer = b.buyer && typeof b.buyer === 'object' ? b.buyer : {};
  const name = str(buyer.name, 120);
  const email = normalizeEmail(buyer.email);
  const whatsapp = normalizePhone(buyer.whatsapp);
  const mode = b.mode === 'paid' || b.mode === 'hold' ? b.mode : '';

  if (name.length < 2) fail(400, 'buyer name must be at least 2 characters');
  if (!EMAIL_RE.test(email)) fail(400, 'valid buyer email is required');
  if (whatsapp.replace(/\D/g, '').length < 8) fail(400, 'valid buyer whatsapp number is required');
  if (!mode) fail(400, 'mode must be "paid" or "hold"');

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
  const { results: rows } = await env.DB.prepare(
    `SELECT v.id, v.product_id, v.label, v.total, v.sold_paid, v.held, v.sold_onsite, v.in_stock,
            p.name AS product_name, p.price, p.active
     FROM variants v
     JOIN products p ON p.id = v.product_id
     WHERE v.id IN (${placeholders})`,
  )
    .bind(...vids)
    .all();

  const byId = new Map((rows || []).map((r) => [r.id, r]));
  const lines = [];
  for (const [vid, qty] of merged) {
    const row = byId.get(vid);
    if (!row || !row.active) fail(400, `variant #${vid} is not active or does not exist`);
    const avail = row.in_stock === 0 ? 0 : available(row);
    if (avail < qty) {
      const label = `${row.product_name} (${row.label})`;
      return json({ error: avail ? `only ${avail} left of ${label}` : `${label} is sold out` }, 409);
    }
    lines.push({
      variant_id: vid,
      qty,
      price: Number(row.price) | 0,
      product_name: row.product_name,
      variant_label: row.label,
    });
  }

  const orderSubtotal = lines.reduce((s, l) => s + l.price * l.qty, 0);
  const now = Date.now();
  const status = mode === 'paid' ? 'paid' : 'pending';
  const stockState = mode === 'paid' ? 'paid' : 'held';
  const holdUntil = mode === 'paid' ? now : now + HOLD_24H_MS;
  const decidedAt = mode === 'paid' ? now : null;
  const decidedBy = mode === 'paid' ? user.email : null;
  const updateSql =
    mode === 'paid'
      ? 'UPDATE variants SET sold_paid = sold_paid + ? WHERE id = ?'
      : 'UPDATE variants SET held = held + ? WHERE id = ?';

  let orderId = makeOrderId();
  let committed = false;
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      await env.DB.batch([
        ...lines.map((l) => env.DB.prepare(updateSql).bind(l.qty, l.variant_id)),
        env.DB.prepare(
          'INSERT INTO orders (id, name, whatsapp, email, status, stock_state, subtotal, created_at, hold_until, decided_at, decided_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        ).bind(orderId, name, whatsapp, email, status, stockState, orderSubtotal, now, holdUntil, decidedAt, decidedBy),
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

  // Optional buyer sync with registrations
  let reg_pass_url = null;
  const regId = str(buyer.reg_id, 40);
  if (buyer.update_reg && regId) {
    try {
      await env.DB.prepare('UPDATE registrations SET name = ?, whatsapp = ?, email = ? WHERE id = ?')
        .bind(name, whatsapp, email, regId)
        .run();
    } catch {
      // Ignore email UNIQUE conflicts or missing row without failing the order
    }
  } else if (buyer.create_reg && !regId) {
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
  await audit(env, user.email, 'preorder.create', orderId, {
    mode,
    method: str(b.method, 40) || null,
    subtotal: orderSubtotal,
    count: lines.length,
  });

  const [ticketToken, orderToken] = await Promise.all([
    signToken(env.PASS_SECRET, 'o', orderId),
    signToken(env.PASS_SECRET, 'order', orderId),
  ]);

  return json({
    ok: true,
    id: orderId,
    status,
    subtotal: orderSubtotal,
    ticket_url: `/o/${ticketToken}`,
    order_url: `/aboveall/order/${orderToken}`,
    reg_pass_url,
  });
}
