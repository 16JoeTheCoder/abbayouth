// Merch group: Merch (drop cards → piece cards → piece editor), Orders (Shopify-style list + detail panel),
// Sales (online + on-site together). The drop editor, merch table and CSV import stay in shop.js.
import { S, h, api, act, toast, confirmDlg, idr, fmtTime, img } from './ui.js';
import { svg, ICON, reroute, legacy } from './app.js';
import { formatPhone, waLink } from '../shared/phone.js';
import { available, salesSummary } from '../shared/stock.js';

const PAY = {
  pending: ['Awaiting payment', 'neu'],
  proof: ['Proof to check', 'warn'],
  paid: ['Paid', 'okc'],
  collected: ['Paid', 'okc'],
  rejected: ['Rejected, stock freed', 'bad'],
  expired: ['Expired, stock freed', 'neu'],
};
const FUL = { paid: ['Ready for pickup', 'okc'], collected: ['Collected', 'neu'], rejected: ['Cancelled', 'neu'], expired: ['Cancelled', 'neu'] };
const ful = (s) => FUL[s] || ['Unfulfilled', 'neu'];

function picWaHref(o) {
  const digits = String(o.whatsapp || '').replace(/\D/g, '');
  const itemsText = (o.items || []).map((i) => `- ${i.product_name} (${i.variant_label}) x${i.qty}`).join('\n');
  const isDelivery = o.fulfillment_method === 'delivery';
  const lines = [
    `Hi ${o.name}! Thank you for your aboveALL Purchase Order (${o.id}).`,
    '',
    'Order summary:',
    itemsText,
    `Subtotal: ${idr(o.subtotal)}`,
    '',
    isDelivery
      ? `Delivery address: ${o.delivery_address || '-'}${o.delivery_notes ? `\nNotes: ${o.delivery_notes}` : ''}\nWe will share your delivery fee and payment details shortly before confirming your order.`
      : `Pick-up location: ${o.pickup_location || 'House of Miracles (HOM), 3rd Floor, Jl. Pluit Raya No. 40–43, North Jakarta'}\nWe will share payment details to confirm your order.`,
  ];
  return `https://wa.me/${digits}?text=${encodeURIComponent(lines.join('\n'))}`;
}
const ago = (ms) => {
  const m = Math.round((Date.now() - ms) / 60000);
  if (m < 1) return 'Just now';
  if (m < 60) return `${m} min ago`;
  const hr = Math.round(m / 60);
  if (hr < 24) return `${hr} h ago`;
  const d = Math.round(hr / 24);
  return d === 1 ? 'Yesterday' : `${d} days ago`;
};
const TABS = [
  ['all', 'All', () => true],
  ['proof', 'Proof to check', (o) => o.status === 'proof'],
  ['pending', 'Awaiting payment', (o) => o.status === 'pending'],
  ['ready', 'Ready for pickup', (o) => o.status === 'paid'],
  ['collected', 'Collected', (o) => o.status === 'collected'],
  ['cancelled', 'Cancelled', (o) => o.status === 'rejected' || o.status === 'expired'],
];

// variant id → drop, for the drop filter and item thumbnails
async function shopIndex() {
  const r = await api('/api/studio/shop');
  const byVariant = new Map();
  for (const d of r.drops) for (const p of d.products) for (const vr of p.variants) byVariant.set(vr.id, { d, p });
  return { drops: r.drops, byVariant };
}
const cardImg = (d) => {
  const s = S.boot?.config?.slots || {};
  const k = Object.keys(s).find((x) => x.startsWith(`drop:${d.slug}:`));
  return k ? img(s[k].media, 480) : '';
};

// ================================================================ orders
export async function ordersView(v, [openId], params, alive) {
  const [r, idx] = await Promise.all([api('/api/studio/orders'), shopIndex()]);
  if (!alive()) return;
  const orders = r.orders;
  let tab = params.get('tab') || 'all';
  let q = '';
  let dropF = '';
  let sort = 'new';
  let page = 0;
  const PER = 25;
  let sel = openId || null;
  const dropOf = (o) => idx.byVariant.get(o.items[0]?.variant_id)?.d;
  const kpi = () => {
    const live = orders.filter((o) => !['rejected', 'expired'].includes(o.status));
    const sales = orders.filter((o) => o.status === 'paid' || o.status === 'collected').reduce((s, o) => s + o.subtotal, 0);
    return h('div.panel.kpi', h('div', h('span.k', 'Orders'), h('span.v', String(live.length))), h('div', h('span.k', 'Paid sales'), h('span.v', idr(sales))), h('div', h('span.k', 'Proofs to check'), h('span.v', String(orders.filter((o) => o.status === 'proof').length))), h('div', h('span.k', 'Ready for pickup'), h('span.v', String(orders.filter((o) => o.status === 'paid').length))));
  };
  const COLS = 'minmax(84px,.75fr) minmax(110px,1.3fr) minmax(70px,.7fr) minmax(0,1.1fr) minmax(88px,.9fr) 44px minmax(96px,.9fr)';
  const tabsEl = h('div.tabs-u', { role: 'tablist', 'aria-label': 'Order status', style: { padding: '8px 10px 0' } });
  const listEl = h('div');
  const pager = h('div.pager');
  const kpiBox = h('div');
  const side = h('div');
  const rows = () => {
    const f = TABS.find((t) => t[0] === tab)[2];
    const out = orders.filter((o) => f(o) && (!dropF || String(dropOf(o)?.id) === dropF) && (!q || [o.id, o.name, o.email, o.whatsapp, o.delivery_address, o.order_source, o.fulfillment_method].join(' ').toLowerCase().includes(q)));
    return sort === 'new' ? out : out.slice().reverse();
  };
  const draw = () => {
    kpiBox.replaceChildren(kpi());
    tabsEl.replaceChildren(...TABS.map(([k, l, f]) => h('button.tabb', { type: 'button', role: 'tab', 'aria-selected': String(tab === k), onclick: () => { tab = k; page = 0; draw(); } }, l, h('span.n.num', String(orders.filter(f).length)))));
    const all = rows();
    const slice = all.slice(page * PER, page * PER + PER);
    listEl.replaceChildren(...slice.map((o) => {
      const [p, pc] = PAY[o.status];
      const isDelivery = o.fulfillment_method === 'delivery';
      const srcTag = o.order_source && o.order_source !== 'web' ? ` · ${o.order_source.toUpperCase()}` : '';
      return h('button.trow', { type: 'button', 'aria-current': String(sel === o.id), onclick: () => open(o.id) }, h('div.tbl', { style: { gridTemplateColumns: COLS } },
        h('span.num.bold', o.id), h('span.ell', o.name, srcTag ? h('span.mute.xs', srcTag) : null), h('span.mute', ago(o.created_at)), h('span', h('span.chip.' + pc, p)), h('span', h('span.chip.' + (isDelivery ? 'warn' : 'okc'), isDelivery ? 'Delivery' : 'Pick-up')), h('span.num.mute', String(o.items.reduce((s, i) => s + i.qty, 0))), h('span.num.bold.r', idr(o.subtotal))));
    }));
    if (!all.length) listEl.append(h('div.empty', orders.length ? 'No orders match that.' : 'No orders yet. They show up here the moment someone checks out.'));
    const pages = Math.max(1, Math.ceil(all.length / PER));
    pager.replaceChildren(h('span', `Showing ${slice.length} of ${all.length}`), h('div.row', h('button.btn', { type: 'button', disabled: page === 0, onclick: () => { page--; draw(); } }, 'Previous'), h('button.btn', { type: 'button', disabled: page >= pages - 1, onclick: () => { page++; draw(); } }, 'Next')));
    drawSide();
  };
  const open = (id) => {
    sel = id;
    history.replaceState(null, '', '#/orders/' + id);
    draw();
    side.querySelector('h2')?.focus();
  };
  const close = () => {
    sel = null;
    history.replaceState(null, '', '#/orders');
    draw();
  };
  function drawSide() {
    const o = orders.find((x) => x.id === sel);
    if (!o) return side.replaceChildren();
    const [p, pc] = PAY[o.status];
    const decide = async (ok, btn) => {
      let reason = '';
      if (!ok) {
        const inp = h('input', { type: 'text', maxlength: 200, placeholder: 'e.g. the amount on the receipt is different' });
        const yes = await new Promise((res) => {
          const go = h('button.btn.danger', { type: 'button', onclick: () => { d.returnValue = 'ok'; d.close(); } }, 'Reject and free the stock');
          const d = h('dialog', h('h2', `Reject order ${o.id}?`), h('p.mute', 'The buyer gets an email with your reason and the manager’s WhatsApp. The items go back on sale.'), h('label.f', h('span', 'Reason (the buyer sees this)'), inp), h('div.row', go, h('button.btn', { type: 'button', onclick: () => d.close() }, 'Cancel')));
          d.addEventListener('close', () => { res(d.returnValue === 'ok'); d.remove(); });
          document.body.append(d);
          d.showModal();
          inp.focus();
        });
        if (!yes) return;
        reason = inp.value;
      }
      await act(btn, () => api(`/api/studio/orders/${o.id}/${ok ? 'approve' : 'reject'}`, { method: 'POST', body: { reason } }), ok ? 'Approved. The pickup ticket is on its way' : 'Rejected. The stock is free again');
      reroute();
    };
    const items = o.items.map((i) => {
      const x = idx.byVariant.get(i.variant_id);
      const src = x ? cardImg(x.d) : '';
      return h('div.row', { style: { gap: '12px', padding: '8px 0', borderTop: '1px solid var(--line)', flexWrap: 'nowrap' } }, src ? h('img.thumb', { src, alt: '' }) : h('span.thumb'), h('div', { style: { flex: 1, minWidth: 0 } }, h('div.bold', i.product_name), h('div.mute.small', `Size ${i.variant_label.toUpperCase()} · × ${i.qty}`)), h('span.num', idr(i.price * i.qty)));
    });
    const tl = [[o.created_at, 'Order placed, stock held'], [o.proof_at, 'Payment proof uploaded'], [o.decided_at, o.status === 'rejected' ? `Rejected by ${o.decided_by}${o.reject_reason ? ': ' + o.reject_reason : ''}` : `Approved by ${o.decided_by}`], [o.expired_at, 'Hold expired, stock freed'], [o.collected_at, `Collected · ${o.collected_by || ''}`]].filter(([t]) => t).sort((a, b) => b[0] - a[0]);
    const extra = [];
    if (o.status === 'paid') extra.push(h('button.btn.pri', { type: 'button', onclick: (e) => act(e.currentTarget, async () => { await api(`/api/studio/orders/${o.id}/collect`, { method: 'POST', body: {} }); reroute(); }, 'Marked as collected') }, 'Mark collected'));
    if (o.status === 'collected') extra.push(h('button.btn', { type: 'button', onclick: (e) => act(e.currentTarget, async () => { await api(`/api/studio/orders/${o.id}/collect`, { method: 'POST', body: { undo: true } }); reroute(); }, 'Collection undone') }, 'Undo collected'));
    if (o.status === 'paid' || o.status === 'collected') {
      if (o.email) extra.push(h('button.btn', { type: 'button', onclick: (e) => act(e.currentTarget, () => api(`/api/studio/orders/${o.id}/resend`, { method: 'POST', body: {} }), 'Ticket sent again') }, 'Resend ticket'));
    }
    const isDelivery = o.fulfillment_method === 'delivery';
    const waCustomerHref = picWaHref(o);
    side.replaceChildren(h('aside.od.scroll', { 'aria-label': `Order ${o.id}` },
      h('div.row', { style: { flexWrap: 'nowrap', gap: '8px' } }, h('h2.num', { tabindex: -1, style: { fontSize: '20px' } }, `Order ${o.id}`), h('span.chip.' + pc, p), h('span.chip.' + (isDelivery ? 'warn' : 'okc'), isDelivery ? 'Delivery' : 'Pick-up'), h('button.ico', { type: 'button', onclick: close, 'aria-label': 'Close order', style: { marginLeft: 'auto' } }, svg(ICON.x, 18))),
      o.status === 'proof' || o.status === 'pending' ? h('section.proof',
        h('div.proof-hd', h('span', o.status === 'proof' ? 'Payment proof to check' : 'No proof yet'), h('span.num.small', o.status === 'proof' ? 'Stock held, timer paused' : `Hold ends ${fmtTime(o.hold_until).slice(11)}`)),
        o.proof_url ? (o.proof_type === 'application/pdf' ? h('div.proof-img', h('a.btn', { href: o.proof_url, target: '_blank', rel: 'noopener' }, 'Open the PDF receipt')) : h('a.proof-img', { href: o.proof_url, target: '_blank', rel: 'noopener', 'aria-label': 'Open the payment proof full size' }, h('img', { src: o.proof_url, alt: `Payment proof for order ${o.id}` }))) : h('div.proof-img', 'The buyer hasn’t uploaded a receipt'),
        h('div.row', { style: { padding: '12px', flexWrap: 'nowrap' } }, h('button.btn.pri', { type: 'button', style: { flex: 1 }, onclick: (e) => decide(true, e.currentTarget) }, 'Approve payment'), h('button.btn.danger', { type: 'button', style: { flex: 1 }, onclick: (e) => decide(false, e.currentTarget) }, 'Reject')),
        h('p.mute.small', { style: { margin: 0, padding: '0 14px 12px' } }, o.email ? 'Approving emails the buyer a pickup ticket with a QR. Rejecting frees the stock and tells them why.' : 'Purchase order (WhatsApp confirmation). Approve once payment is confirmed via WhatsApp.')) : null,
      extra.length ? h('div.row', extra) : null,
      h('section', h('h3', { style: { marginBottom: '8px' } }, 'Items'), items, h('div.row.num.bold', { style: { justifyContent: 'space-between', paddingTop: '10px', borderTop: '1px solid var(--line)' } }, h('span', 'Total'), h('span', idr(o.subtotal)))),
      h('section.panel', { style: { padding: '14px', display: 'flex', flexDirection: 'column', gap: '6px' } },
        h('div.row', { style: { justifyContent: 'space-between', alignItems: 'center' } }, h('h3', 'Fulfillment'), h('span.chip.neu', `Source: ${(o.order_source || 'web').toUpperCase()}`)),
        isDelivery
          ? h('div', { style: { display: 'flex', flexDirection: 'column', gap: '4px' } },
              h('div.bold', 'Delivery Service'),
              h('div', o.delivery_address || '—'),
              o.delivery_notes ? h('div.mute.small', `Notes: ${o.delivery_notes}`) : null,
              h('div.mute.xs', `Delivery fee status: ${o.delivery_fee_status || 'tbd_whatsapp'}`))
          : h('div', { style: { display: 'flex', flexDirection: 'column', gap: '4px' } },
              h('div.bold', 'Self Pick-up'),
              h('div.mute.small', o.pickup_location || 'House of Miracles (HOM), 3rd Floor, Jl. Pluit Raya No. 40–43, North Jakarta'))),
      h('section.panel', { style: { padding: '14px', display: 'flex', flexDirection: 'column', gap: '6px' } }, h('h3', 'Customer'), h('span.bold', o.name), h('a.num', { href: waCustomerHref, target: '_blank', rel: 'noopener', style: { textDecoration: 'underline', textUnderlineOffset: '3px' } }, formatPhone(o.whatsapp)), o.email ? h('a.mute', { href: 'mailto:' + o.email }, o.email) : h('span.mute.small', 'No email (WhatsApp PO)'), h('a.btn.pri', { href: waCustomerHref, target: '_blank', rel: 'noopener', style: { marginTop: '6px' } }, svg(ICON.wa, 16), 'WhatsApp Customer')),
      h('section', h('h3', { style: { marginBottom: '8px' } }, 'Timeline'), h('ol.tl', tl.map(([t, l], i) => h('li', h('i', { style: { background: i === 0 ? 'var(--ink)' : 'var(--mute)' } }), h('div', h('div', l), h('div.mute.num.xs', fmtTime(t)))))))));
  }
  const search = h('input', { type: 'search', placeholder: 'Order number, name, WhatsApp or address', 'aria-label': 'Search orders' });
  search.oninput = () => { q = search.value.trim().toLowerCase(); page = 0; draw(); };
  const dropSel = h('select', { 'aria-label': 'Drop', style: { width: 'auto' } }, h('option', { value: '' }, 'All drops'), idx.drops.map((d) => h('option', { value: String(d.id) }, d.name)));
  dropSel.onchange = () => { dropF = dropSel.value; page = 0; draw(); };
  const sortSel = h('select', { 'aria-label': 'Sort', style: { width: 'auto' } }, h('option', { value: 'new' }, 'Newest first'), h('option', { value: 'old' }, 'Oldest first'));
  sortSel.onchange = () => { sort = sortSel.value; draw(); };
  v.replaceChildren(h('div.orders',
    h('div.orders-main', h('div.page-hd', h('h1', 'Orders'), h('div.acts', h('a.btn', { href: '/api/admin/export/orders.csv' }, 'Export CSV'), h('a.btn', { href: '/api/admin/export/orders.json' }, 'Export JSON'), h('a.btn.pri', { href: '#/merch' }, 'Sell at the merch table'))),
      kpiBox,
      h('div.panel.cards', { style: { overflow: 'hidden' } }, tabsEl, h('div.row', { style: { padding: '10px 12px', flexWrap: 'wrap' } }, h('div', { style: { flex: '1 1 240px' } }, search), dropSel, sortSel),
        h('div.tbl.th', { style: { gridTemplateColumns: COLS } }, h('span', 'Order'), h('span', 'Customer'), h('span', 'Placed'), h('span', 'Payment'), h('span', 'Fulfillment'), h('span', 'Items'), h('span.r', 'Total')), listEl, pager)),
    side));
  draw();
}

// ================================================================ merch: the drops as cards
// Merch opens here: one card per drop (photo, state, pieces, how much is in stock). A card opens its pieces (v-shopedit.js).
export async function dropsList(v, [id, sub]) {
  if (id && id !== 'new' && sub !== 'advanced') return (await import('./v-shopedit.js')).shopEditor(v, [id, sub]);
  if (id) return legacy((await import('./shop.js')).dropsView)(v, [id]);
  const [r, preBoot] = await Promise.all([
    api('/api/studio/shop'),
    api('/api/admin/preorder/boot').catch(() => ({ fulfillment: { default: 'preorder', products: {} } })),
  ]);
  const fState = {
    default: preBoot?.fulfillment?.default || 'preorder',
    products: { ...(preBoot?.fulfillment?.products || {}) },
  };
  const STATE = { live: ['Live', 'okc'], upcoming: ['Scheduled', 'warn'], soldout: ['Sold out', 'bad'], draft: ['Draft', 'neu'], archived: ['Archived', 'neu'] };
  const { leadPhoto, src: tgSrc } = await import('../tg/looks.js');
  const cover = (d) => {
    for (const p of d.products.filter((x) => x.active)) {
      const ph = leadPhoto({ ...p, slug: p.slug || '' });
      if (ph) return tgSrc(ph, 1200);
    }
    return cardImg(d);
  };
  const counting = !!S.boot?.config?.settings?.count_stock;
  const boothBox = h('div.panel', { style: { padding: '14px 16px', marginBottom: '16px', display: 'flex', flexDirection: 'column', gap: '10px' } });
  const drawBooth = () => {
    const allProds = r.drops.flatMap((d) => d.products.filter((p) => p.active).map((p) => ({ d, p })));
    const modeOf = (pid) => fState.products[String(pid)] || fState.default || 'preorder';
    const setAll = async (mode, btn) => {
      await act(
        btn,
        async () => {
          const res = await api('/api/admin/preorder/fulfillment', { method: 'POST', body: { default: mode, products: {} } });
          fState.default = res.fulfillment.default;
          fState.products = { ...(res.fulfillment.products || {}) };
          drawBooth();
        },
        mode === 'in_stock' ? 'All products set to In Stock · POS' : 'All products set to Preorder',
      );
    };
    const pills = allProds.map(({ p }) => {
      const isIn = modeOf(p.id) === 'in_stock';
      return h(
        'button.btn.sm',
        {
          type: 'button',
          'aria-pressed': String(isIn),
          style: {
            background: isIn ? 'rgba(25,224,200,.16)' : 'rgba(255,77,0,.14)',
            borderColor: isIn ? '#19E0C8' : '#FF4D00',
            color: isIn ? '#19E0C8' : '#FF8547',
          },
          onclick: async (e) => {
            const next = modeOf(p.id) === 'in_stock' ? 'preorder' : 'in_stock';
            await act(
              e.currentTarget,
              async () => {
                const res = await api('/api/admin/preorder/fulfillment', { method: 'POST', body: { product_id: p.id, mode: next } });
                fState.default = res.fulfillment.default;
                fState.products = { ...(res.fulfillment.products || {}) };
                drawBooth();
              },
              `${p.name}: ${next === 'in_stock' ? 'In Stock · POS' : 'Preorder'}`,
            );
          },
        },
        `${p.name} · ${isIn ? 'In Stock · POS' : 'Preorder'}`,
      );
    });
    boothBox.replaceChildren(
      h(
        'div.row',
        { style: { justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' } },
        h('div', h('b', 'Booth Fulfillment Status'), h('span.mute.small', { style: { marginLeft: '8px' } }, 'Switch /desk between instant On-Site POS and Preorder')),
        h(
          'div.row',
          { style: { gap: '8px' } },
          h('button.btn.sm', { type: 'button', onclick: (e) => setAll('in_stock', e.currentTarget) }, 'Set All: In Stock'),
          h('button.btn.sm', { type: 'button', onclick: (e) => setAll('preorder', e.currentTarget) }, 'Set All: Preorder'),
          h('a.btn.pri.sm', { href: location.pathname.startsWith('/_ops/') ? '/_ops/desk#merch' : '/desk#merch' }, 'Open /desk →'),
        ),
      ),
      pills.length ? h('div.row', { style: { flexWrap: 'wrap', gap: '8px' } }, ...pills) : null,
    );
  };
  drawBooth();
  const card = (d) => {
    const [st, sc] = STATE[d.state] || [d.state, 'neu'];
    const act_ = d.products.filter((p) => p.active);
    const vs = act_.flatMap((p) => p.variants);
    const inS = vs.filter((x) => x.in_stock !== 0 && x.in_stock !== false);
    const line = counting ? `${inS.reduce((s, x) => s + available(x), 0)} left to sell` : `${inS.length} of ${vs.length} colours and sizes in stock`;
    const src = cover(d);
    const delBtn = h(
      'button.btn.danger.sm',
      {
        type: 'button',
        'aria-label': `Delete drop ${d.name}`,
        onclick: async () => {
          if (!(await confirmDlg(`Delete drop “${d.name}”?`, 'This permanently removes the drop, its pieces, and its sizes. Drops with orders cannot be deleted — archive them instead.', { danger: true, ok: 'Delete drop' }))) return;
          try {
            await act(delBtn, () => api(`/api/studio/drops/${d.id}`, { method: 'DELETE' }), 'Drop deleted');
            await dropsList(v, []);
          } catch (err) {
            toast(err.message || 'Could not delete drop', { err: true, ms: 6000 });
          }
        },
      },
      svg(ICON.trash, 14),
      'Delete',
    );
    return h(
      'div',
      { style: { display: 'flex', flexDirection: 'column', gap: '6px' } },
      h(
        'a.dc',
        { href: '#/drops/' + d.id },
        h('span.dc-ph', src ? h('img', { src, alt: '', loading: 'lazy', decoding: 'async' }) : null, h('span.chip.' + sc, st)),
        h('span.dc-t', h('span.mute.small', 'aboveall · ' + (d.number || 'drop')), h('b', d.name), h('span.small', `${act_.length} piece${act_.length === 1 ? '' : 's'} visible · ${line}`)),
      ),
      h('div.row', { style: { justifyContent: 'space-between', alignItems: 'center', padding: '0 2px' } }, h('a.mute.xs', { href: `#/drops/${d.id}/advanced` }, 'Drop details'), delBtn),
    );
  };
  // New drop: the legacy editor's create form, in a dialog.
  const create = h('a.btn.pri', { href: '#/drops/new' }, svg(ICON.plus, 14, 2.4), 'New drop');
  create.onclick = (e) => {
    e.preventDefault();
    const name = h('input', { type: 'text', maxlength: 60, placeholder: 'e.g. light tee' });
    const slug = h('input', { type: 'text', maxlength: 40, placeholder: 'light-tee' });
    name.oninput = () => (slug.value = name.value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40));
    const tpl = h('select', Object.entries(r.templates).map(([k, t]) => h('option', { value: k }, t.label)));
    const go = h('button.btn.pri', { type: 'button' }, 'Create as draft');
    const d = h('dialog', h('h2', 'New drop'), h('div.col', h('label.f', h('span', 'Name'), name), h('label.f', h('span', 'Link: abbayouthpluit.com/aboveall/…'), slug), h('label.f', h('span', 'Template'), tpl)), h('div.row', go, h('button.btn', { type: 'button', onclick: () => d.close() }, 'Cancel')));
    go.onclick = () => act(go, async () => { const x = await api('/api/studio/drops', { method: 'POST', body: { name: name.value, slug: slug.value, template: tpl.value } }); d.close(); location.hash = '#/drops/' + x.id; }, 'Drop created as a draft');
    d.addEventListener('close', () => d.remove());
    document.body.append(d);
    d.showModal();
    name.focus();
  };
  const order = { live: 0, upcoming: 1, soldout: 2, draft: 3, archived: 4 };
  const s = S.boot?.config?.settings || {};

  // Stock CSV Template / Export / Import directly inside Merch view
  const csvFile = h('input', { type: 'file', accept: '.csv,text/csv', 'aria-label': 'Stock CSV file' });
  const csvOut = h('div');
  let pendingCsv = '';
  const previewBtn = h('button.btn.sm', { type: 'button' }, 'Preview Stock CSV');
  previewBtn.onclick = () => act(previewBtn, async () => {
    if (!csvFile.files[0]) throw new Error('Choose a CSV file first');
    pendingCsv = await csvFile.files[0].text();
    const res = await api('/api/admin/import/preview', { method: 'POST', body: { csv: pendingCsv } });
    const commitBtn = h('button.btn.pri.sm', { type: 'button', disabled: !!res.problems.length || !res.plan.length }, `Import ${res.plan.length} rows`);
    commitBtn.onclick = async () => {
      if (!(await confirmDlg('Import stock CSV?', 'Prices, total_stock, and in_stock flags will update as shown in the preview.'))) return;
      await act(commitBtn, () => api('/api/admin/import/commit', { method: 'POST', body: { csv: pendingCsv } }), 'Stock imported');
      await dropsList(v, []);
    };
    const previewCols = '56px minmax(90px,.8fr) minmax(120px,1.2fr) minmax(100px,1fr) 90px 80px 80px minmax(100px,.9fr)';
    csvOut.replaceChildren(
      res.problems.length
        ? h('div', { style: { marginTop: '10px' } }, h('b', { style: { color: '#FE4358' } }, 'Fix these rows first:'), h('ul', { style: { margin: '6px 0 0 18px' } }, res.problems.map((p) => h('li.small', p))))
        : h('p.small', { style: { margin: '10px 0 6px', color: '#19E0C8', fontWeight: 700 } }, `Ready to import ${res.plan.length} row(s) — no problems found.`),
      res.plan.length
        ? h('div.panel', { style: { overflowX: 'auto', marginTop: '8px' } },
            h('div.tbl.th', { style: { gridTemplateColumns: previewCols } }, h('span', 'Row'), h('span', 'Drop'), h('span', 'Product'), h('span', 'Size'), h('span', 'Price'), h('span', 'Stock'), h('span', 'In Stock'), h('span', 'Action')),
            ...res.plan.map((x) => h('div.tbl', { style: { gridTemplateColumns: previewCols } },
              h('span.num', String(x.line)), h('span.ell', x.drop), h('span.ell', x.product), h('span.ell', x.size),
              h('span.num', x.price == null ? '—' : idr(x.price)), h('span.num', x.total == null ? '—' : String(x.total)),
              h('span', x.in_stock == null ? '—' : x.in_stock ? 'Yes (1)' : 'No (0)'), h('span.mute.small', x.action))))
        : null,
      h('div.row', { style: { marginTop: '10px' } }, commitBtn),
    );
  });
  const stockCsvBox = h('section.panel', { style: { padding: '14px 16px', marginBottom: '16px', display: 'flex', flexDirection: 'column', gap: '10px' } },
    h('div.row', { style: { justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' } },
      h('div', h('b', 'Stock Levels CSV'), h('span.mute.small', { style: { marginLeft: '8px' } }, 'Download template, edit total_stock / in_stock, then preview & import')),
      h('div.row', { style: { gap: '8px', flexWrap: 'wrap' } },
        h('a.btn.sm', { href: '/api/admin/export/stock-template.csv' }, 'Download Stock Template CSV'),
        h('a.btn.sm', { href: '/api/admin/export/stock.csv' }, 'Export Current Stock CSV'),
      )),
    h('div.row', { style: { flexWrap: 'wrap', gap: '8px', alignItems: 'center' } }, csvFile, previewBtn),
    csvOut,
  );

  v.replaceChildren(h('div.page',
    h('div.page-hd', h('div', h('p.se-kick', 'aboveall'), h('h1', 'Merch')), h('div.acts', h('a.btn', { href: '#/import' }, 'Import / Export CSV'), create)),
    boothBox,
    stockCsvBox,
    r.drops.length ? h('div.dc-grid', r.drops.slice().sort((a, b) => order[a.state] - order[b.state]).map(card)) : h('div.panel.empty', 'No drops yet.'),
    h('p.mute.small', s.online_orders ? 'Online orders are on. ' : 'People order in person or at the booth. ', counting ? 'Stock is counted. ' : 'Each colour and size is in stock or out of stock. ', h('a', { href: '#/settings' }, 'Change in Settings'), '.')));
}

// ================================================================ sales (online + on-site)
export async function salesView(v, _a, params) {
  const r = await api('/api/studio/sales-all');
  let ch = params.get('channel') || 'all';
  const body = h('div.col', { style: { gap: '16px' } });
  const segs = h('div.segs', { role: 'group', 'aria-label': 'Channel' });
  const draw = () => {
    segs.replaceChildren(...[['all', 'All'], ['online', 'Online'], ['onsite', 'On-site']].map(([k, l]) => h('button.seg', { type: 'button', 'aria-pressed': String(ch === k), onclick: () => { ch = k; draw(); } }, l)));
    const sales = r.sales.filter((x) => ch === 'all' || x.channel === ch);
    // Recompute for the chosen channel (same maths the server used).
    const sum = salesSummary(sales.filter((x) => x.channel === 'online').map((x) => ({ id: x.ref, name: x.name, items: x.items, subtotal: x.total, created_at: x.at })), sales.filter((x) => x.channel === 'onsite').map((x) => ({ id: x.ref.replace('Sale ', ''), at: x.at, items: x.items, total: x.total, method: x.method === 'Cash' ? 'cash' : 'qris', buyer_name: x.name })));
    const COLS = '110px 90px minmax(0,1fr) 120px 120px';
    body.replaceChildren(
      h('div.panel.kpi', h('div', h('span.k', 'Total'), h('span.v', idr(sum.total))), h('div', h('span.k', 'Online'), h('span.v', idr(sum.online))), h('div', h('span.k', 'On-site'), h('span.v', idr(sum.onsite))), h('div', h('span.k', 'Items sold'), h('span.v', String(sum.items)))),
      h('div.grid2', { style: { display: 'grid', gridTemplateColumns: 'minmax(0,1fr) minmax(0,1.5fr)', gap: '16px', alignItems: 'start' } },
        h('section.panel.cards', { style: { overflow: 'hidden' } }, h('div', { style: { padding: '14px 16px' } }, h('h2', 'By product')),
          h('div.tbl.th', { style: { gridTemplateColumns: 'minmax(0,1fr) 64px 70px 120px' } }, h('span', 'Product'), h('span', 'Online'), h('span', 'On-site'), h('span.r', 'Revenue')),
          sum.byProduct.length ? sum.byProduct.map((p) => h('div.tbl', { style: { gridTemplateColumns: 'minmax(0,1fr) 64px 70px 120px' } }, h('span.ell', p.name), h('span.num', String(p.online)), h('span.num', String(p.onsite)), h('span.num.bold.r', idr(p.revenue)))) : h('div.empty', 'No sales yet.'),
          h('div', { style: { padding: '12px 16px', borderTop: '1px solid var(--line)' } }, h('span.mute.small', `On-site split: cash ${idr(sum.split.cash)} · QRIS ${idr(sum.split.qris)}`))),
        h('section.panel.cards', { style: { overflow: 'hidden' } }, h('div', { style: { padding: '14px 16px' } }, h('h2', 'Every sale')),
          h('div.tbl.th', { style: { gridTemplateColumns: COLS } }, h('span', 'When'), h('span', 'Channel'), h('span', 'Items'), h('span', 'Paid by'), h('span.r', 'Amount')),
          sales.length ? sales.slice(0, 300).map((x) => h('div.tbl', { style: { gridTemplateColumns: COLS } }, h('span.mute.num', fmtTime(x.at).slice(5)), h('span', h('span.chip.' + (x.channel === 'online' ? 'okc' : 'neu'), x.channel === 'online' ? 'Online' : 'On-site')), h('span.ell', (x.channel === 'online' ? x.ref + ' · ' : '') + x.items.map((i) => `${i.product_name} ${i.variant_label.toUpperCase()}${i.qty > 1 ? ' ×' + i.qty : ''}`).join(', ')), h('span.mute', x.method), h('span.num.bold.r', idr(x.total)))) : h('div.empty', 'No sales in this channel yet.'))));
    exp.href = '/api/studio/sales-all/export.csv?channel=' + ch;
  };
  const exp = h('a.btn', { href: '/api/studio/sales-all/export.csv' }, 'Export CSV');
  v.replaceChildren(h('div.page',
    h('div.page-hd', h('h1', 'Sales'), h('div.acts', exp, h('a.btn.pri', { href: '#/merch' }, 'Open merch table'))),
    h('p.lead', 'Online orders count once they’re paid. On-site sales come from the merch table; voided sales are left out.'),
    segs, body));
  draw();
}
