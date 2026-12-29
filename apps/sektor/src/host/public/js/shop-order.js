// Order page: hold timer (server time), how to pay, proof upload (freezes the hold), status.
import { D, h, idr, copy } from './shop-common.js';
import { api, clock, store } from './lib.js';

const main = document.getElementById('main');
let o = D.order;
let skew = o.now - Date.now();
const wa = (o2) => {
  if (!o2.pay.manager) return null;
  const items = o2.items.map((i) => `${i.product_name} ${i.variant_label} x${i.qty}`).join(', ');
  return `https://wa.me/${o2.pay.manager}?text=${encodeURIComponent(`hi! order ${o2.id} · ${o2.name} · ${items} · ${idr(o2.subtotal)}`)}`;
};
const STATUS = {
  pending: ['waiting for payment', '#FFFC00'],
  proof: ['proof received · we’re checking it', '#DFF459'],
  paid: ['paid · ticket sent to your email', '#DFF459'],
  collected: ['collected · thank you!', '#DFF459'],
  rejected: ['payment not approved', '#FF8A4D'],
  expired: ['time ran out · items went back on sale', '#8C8C8C'],
};

function render() {
  const [label, col] = STATUS[o.status];
  const items = h('div', o.items.map((i) => h('div.line', h('div', h('div.t', i.product_name), h('div.dim', { style: { fontSize: '14px' } }, `${/·|size/.test(i.variant_label) ? i.variant_label : `size ${i.variant_label}`} × ${i.qty}`)), h('div.num', idr(i.price * i.qty)))), h('div.total', { style: { marginTop: '16px' } }, h('span', 'total'), h('b.num', idr(o.subtotal))));
  const nodes = [h('h1.h', `order ${o.id}`), h('span.status', h('span.pip', { style: { background: col } }), label)];
  if (o.status === 'pending') {
    const t = h('div.timer.num', { 'aria-live': 'off' });
    const tick = () => {
      const left = o.hold_until - (Date.now() + skew);
      if (left <= 0) {
        refresh();
        return;
      }
      t.textContent = clock(left);
      setTimeout(tick, 1000);
    };
    nodes.push(h('div', h('div.dim', { style: { fontSize: '14px', marginBottom: '6px' } }, 'time left to pay'), t));
    tick();
    nodes.push(payBox(), uploadBox());
  } else if (o.status === 'proof') {
    nodes.push(h('p.body', 'Your items are held while the shop manager checks your payment. You’ll get an email with your ticket. Uploaded the wrong file? Upload again below.'), uploadBox());
  } else if (o.status === 'paid' || o.status === 'collected') {
    store.del('ditl.order');
    nodes.push(h('p.body', 'Your ticket QR is in your email. Show it at the merch table at church.'), h('a.ghostb', { href: '/aboveall/find' }, h('span', 'lost the email? find my order')));
  } else if (o.status === 'rejected') {
    store.del('ditl.order');
    nodes.push(h('p.body', o.reject_reason ? `Reason: ${o.reject_reason}` : 'Please message the shop manager if you think this is a mistake.'));
  } else {
    store.del('ditl.order');
    nodes.push(h('a.buy', { href: '/aboveall' }, h('span', 'back to aboveall')));
  }
  nodes.push(items);
  const w = wa(o);
  if (w) nodes.push(h('div', { style: { display: 'flex', gap: '16px', flexWrap: 'wrap', fontSize: '14px' } }, h('a', { href: w, target: '_blank', rel: 'noopener' }, 'message manager'), h('a.dim', { href: w, target: '_blank', rel: 'noopener' }, 'problem with checkout?')));
  nodes.push(h('p.dim', { style: { fontSize: '14px' } }, 'Pickup at church only. Bookmark this page: it always shows your order.'));
  main.replaceChildren(...nodes);
}

function payBox() {
  const box = h('div.pay', h('h2.h', { style: { fontSize: '24px' } }, 'how to pay'), h('p.body', copy('howto', 'Pay the exact total with QRIS or bank transfer, then upload the receipt.')));
  if (o.pay.qris) box.append(h('img', { src: `/img/${o.pay.qris}/960.webp`, alt: 'QRIS code to pay', loading: 'lazy' }));
  if (o.pay.bank) box.append(h('pre', o.pay.bank));
  box.append(h('div.total', h('span', 'pay exactly'), h('b.num', idr(o.subtotal))));
  return box;
}

function uploadBox() {
  const input = h('input', { type: 'file', accept: 'image/*,application/pdf', id: 'proof', style: { fontSize: '15px' } });
  const msg = h('p.msg', { role: 'status' });
  const btn = h('button.buy', { type: 'button' }, h('span', 'upload proof'));
  btn.onclick = async () => {
    const f = input.files[0];
    if (!f) return (msg.textContent = 'choose the screenshot or pdf first');
    if (f.size > 8 * 1024 * 1024) return (msg.textContent = 'that file is over 8 MB, try a screenshot');
    const fd = new FormData();
    fd.append('file', f);
    btn.disabled = true;
    btn.firstChild.textContent = 'uploading…';
    try {
      await api(`/api/shop/order/${D.token}/proof`, { method: 'POST', form: fd });
      store.del('ditl.order');
      await refresh();
    } catch (e) {
      msg.textContent = e.message;
      btn.disabled = false;
      btn.firstChild.textContent = 'upload proof';
    }
  };
  return h('div.drop-zone', h('label', { for: 'proof', style: { fontSize: '15px' } }, 'payment proof (photo or pdf, max 8 MB)'), input, btn, msg);
}

async function refresh() {
  try {
    o = await api(`/api/shop/order/${D.token}`);
    skew = o.now - Date.now();
  } catch {}
  render();
}

if (o.status === 'pending') store.set('ditl.order', { id: o.id, token: D.token, url: location.pathname, hold_until: o.hold_until });
render();
setInterval(() => !document.hidden && ['pending', 'proof'].includes(o.status) && refresh(), 30000);
