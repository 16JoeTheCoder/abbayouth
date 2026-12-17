// Bag + checkout. The server re-prices everything and creates the 60-minute hold.
import { D, h, bag, idr, ARROW, copy } from './shop-common.js';
import { api, turnstile, store, toast as toastMsg } from './lib.js';

const linesEl = document.getElementById('lines');
const co = document.getElementById('checkout');
let ts = null;

function renderLines() {
  const lines = bag.get();
  linesEl.replaceChildren();
  co.hidden = !lines.length;
  if (!lines.length) {
    linesEl.append(h('p.empty', 'Your bag is empty.'), h('a.buy', { href: '/aboveall' }, h('span', 'back to aboveall'), ARROW()));
    return;
  }
  for (const l of lines) {
    const set = (q) => {
      const all = bag.get();
      if (q > l.qty) {
        const forProduct = all.filter((y) => y.product_id === l.product_id).reduce((s, y) => s + y.qty, 0);
        if (l.max && forProduct >= l.max) return toastMsg(`max ${l.max} of ${l.name} per order`);
        if (l.avail != null && q > l.avail) return toastMsg(`only ${l.avail} left in ${l.label}`);
      }
      const x = all.find((y) => y.variant_id === l.variant_id);
      x.qty = q;
      bag.set(all.filter((y) => y.qty > 0));
      renderLines();
    };
    const lab = /·|size/.test(l.label) ? l.label : `size ${l.label}`;
    linesEl.append(h('div.line' + (l.img ? '.has-img' : ''),
      l.img ? h('a.thumb', { href: l.item ? `/aboveall/${l.slug}/${l.item}` : '/aboveall', 'aria-hidden': 'true', tabindex: '-1' }, h('img', { src: l.img, alt: '', width: 72, height: 90, loading: 'lazy' })) : null,
      h('div', h('div.t', { 'data-ac': '' }, l.name), h('div.dim', { style: { fontSize: '14px', marginTop: '4px' } }, `${lab} · ${idr(l.price)}`),
        h('div.qtyc', h('button.icon', { type: 'button', 'aria-label': `one less ${l.name} ${l.label}`, onclick: () => set(l.qty - 1) }, '−'), h('output', { 'aria-live': 'polite' }, String(l.qty)), h('button.icon', { type: 'button', 'aria-label': `one more ${l.name} ${l.label}`, onclick: () => set(l.qty + 1) }, '+'))),
      h('div.num', { style: { textAlign: 'right' } }, idr(l.price * l.qty), h('div', h('button', { type: 'button', class: 'dim', style: { background: 'none', border: 0, textDecoration: 'underline', cursor: 'pointer', minHeight: '44px', fontSize: '14px' }, onclick: () => set(0) }, 'remove')))));
  }
  linesEl.append(h('div.total', { style: { marginTop: '16px' } }, h('span', 'total'), h('b.num', idr(lines.reduce((s, l) => s + l.price * l.qty, 0)))));
}

function renderCheckout() {
  const fld = (id, label, attrs) => h('div.fld', h('label', { for: id }, label), h('input', { id, ...attrs }), h('span.err', { id: id + '-e', role: 'alert' }));
  const msg = h('p.msg', { role: 'status' });
  const tsEl = h('div.ts');
  const btn = h('button.buy', { type: 'submit' }, h('span', 'place order · hold for 60 min'), ARROW());
  const saved = store.get('ditl.buyer', {});
  const form = h('form', { novalidate: true, style: { display: 'flex', flexDirection: 'column', gap: '16px', marginTop: '28px' } },
    h('h2.h', { style: { fontSize: '28px' } }, 'checkout'),
    h('p.body', copy('checkoutNote', 'We hold your items for 60 minutes while you pay.')),
    fld('name', 'name', { autocomplete: 'name', maxlength: 80, value: saved.name || '' }),
    fld('whatsapp', 'whatsapp', { type: 'tel', inputmode: 'tel', autocomplete: 'tel', placeholder: '+62 812…', maxlength: 24, value: saved.whatsapp || '' }),
    fld('email', 'email (your ticket goes here)', { type: 'email', inputmode: 'email', autocomplete: 'email', autocapitalize: 'off', maxlength: 120, value: saved.email || '' }),
    tsEl, msg, btn,
    D.manager ? h('a.dim', { href: `https://wa.me/${D.manager}`, target: '_blank', rel: 'noopener', style: { fontSize: '14px' } }, 'problem with checkout?') : null);
  co.replaceChildren(form);
  ts = turnstile(tsEl, D.sitekey);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const v = { name: form.name.value.trim(), whatsapp: form.whatsapp.value.trim(), email: form.email.value.trim() };
    for (const k of ['name', 'whatsapp', 'email']) document.getElementById(k + '-e').textContent = '';
    if (!ts.token()) return (msg.textContent = 'one moment, the check is still loading');
    btn.disabled = true;
    msg.textContent = '';
    try {
      const r = await api('/api/shop/checkout', { method: 'POST', body: { ...v, lines: bag.get().map((l) => ({ variant_id: l.variant_id, qty: l.qty })), turnstile: ts.token() } });
      store.set('ditl.buyer', v);
      store.set('ditl.order', { id: r.id, token: r.token, url: r.order, hold_until: r.hold_until });
      bag.set([]);
      location.href = r.order;
    } catch (err) {
      ts.reset();
      btn.disabled = false;
      if (err.errors && !Array.isArray(err.errors)) for (const [k, m] of Object.entries(err.errors)) { const el = document.getElementById(k + '-e'); if (el) el.textContent = m; }
      msg.textContent = err.message;
      if (err.blocked && D.manager) msg.append(' ', h('a', { href: `https://wa.me/${D.manager}`, target: '_blank', rel: 'noopener' }, 'message the shop manager'));
    }
  });
}

renderLines();
renderCheckout();
