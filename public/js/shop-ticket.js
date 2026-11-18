// Order ticket: signed QR + buyer name, no typed code.
import { D, h, copy } from './shop-common.js';
import { svg } from './qr.js';
const main = document.getElementById('main');
const ok = D.status === 'paid' || D.status === 'collected';
main.append(h('h1.h', ok ? 'your ticket' : 'not ready yet'), h('div.h', { style: { fontSize: '28px', textTransform: 'none' } }, D.name));
if (ok) {
  const q = h('div.tqr', { role: 'img', 'aria-label': 'order QR code' });
  q.append(svg(D.url));
  main.append(q, h('span.status', h('span.pip'), D.status === 'collected' ? 'collected · thank you!' : 'paid · ready to collect'));
} else main.append(h('p.body', D.status === 'proof' || D.status === 'pending' ? 'This order isn’t approved yet. The ticket appears here once payment is approved.' : `This order is ${D.status}.`));
main.append(h('div', D.items.map((i) => h('div.line', h('div.t', `${i.product_name} · ${i.variant_label}`), h('div.num', `× ${i.qty}`)))), h('p.body', copy('ticketNote', 'Show this QR at the merch table at church.')), h('p.dim', { style: { fontSize: '14px' } }, `order ${D.id}`));
