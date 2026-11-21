import { D, h, picture, tint, stamp } from './shop-common.js';
const el = document.getElementById('arch');
const list = D.archived || [];
if (!list.length) el.append(h('p.empty', 'No past drops yet.'));
list.forEach((d, k) => {
  const img = d.images.card || d.images.product || d.images.hero || d.images.poster || d.images['model-4'];
  el.append(h('a.card', { href: `/shop/${d.slug}` },
    h('div.box.studio', h('div.tint', { 'aria-hidden': 'true', style: { background: tint(k) } }), h('div.pic', picture(img, { sizes: '25vw', max: 960 })), stamp()),
    h('div.meta', h('span', { 'data-ac': '', style: { fontSize: '16px' } }, d.name), h('span.dim', { style: { fontSize: '14px' } }, `${d.number || ''} · sold out`))));
});
