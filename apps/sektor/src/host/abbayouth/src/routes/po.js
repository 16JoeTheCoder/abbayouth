// Public Purchase Order flow (/aboveall/po, /api/po/catalog, /api/po/submit).
// Fast, login-free, email-optional PO experience with PIC-initiated WhatsApp follow-up.
import { json, body, fail, str, ip } from '../lib/http.js';
import { config } from '../lib/store.js';
import { page } from '../render.js';
import { loadDrops, refreshSoldOut, isConstraint, slugify } from '../lib/shop.js';
import { available } from '../../../public/js/shared/stock.js';
import { normalizePhone } from '../../../public/js/shared/form.js';
import { randomId } from '../lib/sign.js';
import { SITE, seoHead, crumbsLd } from '../seo.js';

export const PICKUP_ADDRESS = 'House of Miracles (HOM), 3rd Floor, Jl. Pluit Raya No. 40–43, North Jakarta';
export const PICKUP_MAPS_URL = 'https://www.google.com/maps/search/?api=1&query=House+of+Miracles+Jl.+Pluit+Raya+40-43+Jakarta';

const PO_HOLD_MS = 7 * 24 * 3600 * 1000; // 7-day hold while PIC confirms via WhatsApp
const VALID_METHODS = new Set(['pickup', 'delivery']);
const VALID_SOURCES = new Set(['web', 'qr', 'admin']);

function makeOrderId() {
  return 'XYZ-' + randomId(5, 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789');
}

export async function poPage(req, env) {
  const cfg = await config(env);
  const base = env.SITE_URL || SITE;
  const seo = seoHead({
    title: 'purchase order · aboveall · AbbaYouth XYZ',
    desc: 'Place your aboveall merch purchase order in seconds. Pick up at House of Miracles, Pluit or request delivery.',
    canonical: `${base}/aboveall/po`,
    ld: [crumbsLd([['AbbaYouth XYZ', '/'], ['aboveall', '/aboveall'], ['purchase order', '/aboveall/po']], base)],
  });
  return page(env, req, '/_pages/po.html', {
    cfg,
    brand: 'aboveall',
    seo,
    data: {
      pickup_address: PICKUP_ADDRESS,
      pickup_maps_url: PICKUP_MAPS_URL,
    },
  });
}

export async function catalog(req, env) {
  const drops = await loadDrops(env);
  const activeDrops = drops.filter((d) => !d.archived_at && d.state !== 'archived');
  const nonSample = activeDrops.filter((d) => !d.is_sample);
  const pool = nonSample.length ? nonSample : activeDrops;

  // Prefer the canonical TGBTG drop first, then any other active published drops.
  pool.sort((a, b) => {
    if (a.slug === 'tgbtg' && b.slug !== 'tgbtg') return -1;
    if (b.slug === 'tgbtg' && a.slug !== 'tgbtg') return 1;
    return (a.sort - b.sort) || (a.id - b.id);
  });

  const trackStockCounts = Boolean(pool[0]?.counting ?? drops[0]?.counting ?? false);
  const products = [];
  for (const d of pool) {
    for (const p of d.products) {
      if (!p.active) continue;
      products.push({
        id: p.id,
        drop_slug: d.slug,
        slug: p.slug || slugify(p.name),
        name: p.name,
        subtitle: p.subtitle || '',
        price: Number(p.price) || 0,
        max_per_order: p.max_per_order ?? null,
        variants: p.variants.map((v) => {
          const inStock = v.in_stock ? 1 : 0;
          const avail = !inStock ? 0 : trackStockCounts ? available(v) : 99;
          return {
            id: v.id,
            label: v.label,
            in_stock: inStock,
            available: avail,
          };
        }),
      });
    }
  }

  return json(
    {
      pickup_address: PICKUP_ADDRESS,
      pickup_maps_url: PICKUP_MAPS_URL,
      track_stock_counts: trackStockCounts,
      products,
    },
    200,
    { 'Cache-Control': 'no-store' },
  );
}

export async function submit(req, env) {
  const b = await body(req, 64 * 1024);

  const name = str(b.name, 120);
  if (name.length < 2) fail(400, 'please enter your full name (at least 2 characters)');

  const whatsapp = normalizePhone(b.whatsapp);
  const waDigits = whatsapp.replace(/\D/g, '');
  if (!whatsapp || waDigits.length < 8 || waDigits.length > 17) {
    fail(400, 'please enter a valid WhatsApp number');
  }

  const rawMethod = String(b.fulfillment_method ?? 'pickup').trim().toLowerCase();
  if (!VALID_METHODS.has(rawMethod)) {
    fail(400, 'fulfillment method must be "pickup" or "delivery"');
  }

  const deliveryAddress = rawMethod === 'delivery' ? str(b.delivery_address, 500) : null;
  const deliveryNotes = rawMethod === 'delivery' ? (str(b.delivery_notes, 300) || null) : null;
  if (rawMethod === 'delivery' && (!deliveryAddress || deliveryAddress.length < 6)) {
    fail(400, 'please enter your complete delivery address (including postal code)');
  }

  const pickupLocation = rawMethod === 'pickup' ? PICKUP_ADDRESS : null;
  const deliveryFeeStatus = rawMethod === 'delivery' ? 'tbd_whatsapp' : 'none';
  const rawSource = String(b.source ?? 'web').trim().toLowerCase();
  const orderSource = VALID_SOURCES.has(rawSource) ? rawSource : 'web';

  if (!Array.isArray(b.items) || !b.items.length) fail(400, 'please pick at least one merch item');
  if (b.items.length > 50) fail(400, 'too many items in one order');

  const merged = new Map();
  for (const item of b.items) {
    const vid = Number(item?.variant_id);
    const qty = Number(item?.qty);
    if (!Number.isInteger(vid) || vid < 1 || !Number.isInteger(qty) || qty < 1 || qty > 99) {
      fail(400, 'each item needs a valid variant and quantity (1–99)');
    }
    merged.set(vid, (merged.get(vid) || 0) + qty);
  }

  const vids = [...merged.keys()];
  const placeholders = vids.map(() => '?').join(',');
  const [varRes, countRow] = await env.DB.batch([
    env.DB.prepare(
      `SELECT v.id, v.product_id, v.label, v.total, v.sold_paid, v.held, v.sold_onsite, v.in_stock,
              p.name AS product_name, p.price, p.max_per_order, p.active,
              d.status AS drop_status, d.archived_at
       FROM variants v
       JOIN products p ON p.id = v.product_id
       JOIN drops d ON d.id = p.drop_id
       WHERE v.id IN (${placeholders})`,
    ).bind(...vids),
    env.DB.prepare("SELECT value FROM kv WHERE key = 'set:count_stock'"),
  ]);

  let trackStockCounts = false;
  try {
    const rawVal = countRow.results?.[0]?.value;
    trackStockCounts = rawVal ? JSON.parse(rawVal) === true : false;
  } catch {
    trackStockCounts = false;
  }

  const byId = new Map((varRes.results || []).map((r) => [r.id, r]));
  const lines = [];
  const qtyByProduct = new Map();

  for (const [vid, qty] of merged) {
    const row = byId.get(vid);
    if (!row || !row.active || row.drop_status !== 'published' || row.archived_at) {
      fail(400, 'one of the selected items is no longer available');
    }
    if (row.in_stock === 0) {
      return json({ error: `${row.product_name} (${row.label}) is sold out` }, 409);
    }
    const nextProdQty = (qtyByProduct.get(row.product_id) || 0) + qty;
    if (row.max_per_order && nextProdQty > row.max_per_order) {
      fail(400, `limit ${row.max_per_order} per order for ${row.product_name}`);
    }
    qtyByProduct.set(row.product_id, nextProdQty);

    if (trackStockCounts) {
      const avail = available(row);
      if (avail < qty) {
        const label = `${row.product_name} (${row.label})`;
        return json({ error: avail > 0 ? `only ${avail} left of ${label}` : `${label} is sold out` }, 409);
      }
    }

    lines.push({
      variant_id: vid,
      product_name: row.product_name,
      variant_label: row.label,
      qty,
      price: Number(row.price) | 0,
    });
  }

  const subtotal = lines.reduce((s, l) => s + l.price * l.qty, 0);
  const now = Date.now();
  const holdUntil = now + PO_HOLD_MS;
  const stockState = trackStockCounts ? 'held' : 'released';
  const clientIp = ip(req);

  let orderId = makeOrderId();
  let committed = false;
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      const stmts = [];
      if (trackStockCounts) {
        for (const l of lines) {
          stmts.push(env.DB.prepare('UPDATE variants SET held = held + ? WHERE id = ?').bind(l.qty, l.variant_id));
        }
      }
      stmts.push(
        env.DB.prepare(
          `INSERT INTO orders (
            id, name, whatsapp, email, status, stock_state, subtotal, created_at, hold_until, ip,
            fulfillment_method, pickup_location, delivery_address, delivery_notes, delivery_fee_status, order_source
          ) VALUES (?, ?, ?, '', 'pending', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        ).bind(
          orderId,
          name,
          whatsapp,
          stockState,
          subtotal,
          now,
          holdUntil,
          clientIp,
          rawMethod,
          pickupLocation,
          deliveryAddress,
          deliveryNotes,
          deliveryFeeStatus,
          orderSource,
        ),
      );
      for (const l of lines) {
        stmts.push(
          env.DB.prepare(
            'INSERT INTO order_items (order_id, variant_id, qty, price, product_name, variant_label) VALUES (?, ?, ?, ?, ?, ?)',
          ).bind(orderId, l.variant_id, l.qty, l.price, l.product_name, l.variant_label),
        );
      }
      await env.DB.batch(stmts);
      committed = true;
      break;
    } catch (err) {
      if (String(err?.message || err).includes('orders.id')) {
        orderId = makeOrderId();
        continue;
      }
      if (isConstraint(err)) {
        return json({ error: 'one of your selected items just sold out. please refresh and try again' }, 409);
      }
      throw err;
    }
  }
  if (!committed) fail(503, 'could not create order id, please try again');

  if (trackStockCounts) {
    await refreshSoldOut(env, now);
  }

  return json(
    {
      ok: true,
      order_id: orderId,
      name,
      whatsapp,
      fulfillment_method: rawMethod,
      pickup_location: pickupLocation,
      delivery_address: deliveryAddress,
      delivery_notes: deliveryNotes,
      delivery_fee_status: deliveryFeeStatus,
      order_source: orderSource,
      items: lines,
      subtotal,
    },
    201,
  );
}
