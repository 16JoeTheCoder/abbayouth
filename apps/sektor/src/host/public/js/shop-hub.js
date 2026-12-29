// Shop home: featured drop, next-drop countdown, live row (max 5), archive strip. All from D1.
import { D, h, picture, tint, stamp, ARROW, countdown, pad, now, copy } from './shop-common.js';

const main = document.getElementById('hub');
[...main.children].sort((a, b) => (+a.dataset.order || 0) - (+b.dataset.order || 0)).forEach((s) => main.appendChild(s));

const live = D.live || [];
const upcoming = D.upcoming || [];
const next = upcoming[0];
const featured = live.find((d) => d.state === 'live') || live[0] || next;
const mainImg = (d) => d.images.card || d.images.product || d.images.hero || d.images.poster || d.images['model-4'] || null;

export function card(d, k, { small = false } = {}) {
  const box = h('div.box.studio', h('div.tint', { 'aria-hidden': 'true', style: { background: tint(k) } }), h('div.pic', picture(mainImg(d), { sizes: small ? '25vw' : '33vw', max: 960 })));
  if (!small) {
    if (d.state === 'upcoming') box.append(h('div.qty', h('div.dim', { style: { fontSize: '14px' } }, 'opens soon')));
    else box.append(h('div.qty', h('div.h.num', String(d.available)), h('div.dim', { style: { fontSize: '14px', marginTop: '4px' } }, 'left')));
  }
  if (d.state === 'soldout' || small) box.append(stamp());
  const from = d.products.length ? Math.min(...d.products.map((p) => p.price)) : null;
  return h('a.card', { href: `/aboveall/${d.slug}` }, box,
    h('div.meta', h('span', { 'data-ac': '', style: { fontSize: '16px' } }, d.name), h('span.num.dim', { style: { fontSize: '15px' } }, small ? d.number || 'sold out' : from != null ? 'idr ' + from.toLocaleString('id-ID') : '')));
}

const feat = document.getElementById('featured');
if (feat) {
  if (!featured) {
    feat.append(h('div.copy', h('h1.h', 'the shop'), h('p.body', copy('empty', 'Nothing live right now.'))));
  } else {
    const clock = h('span.num.dim');
    const ctas = h('div.ctas', h('a.buy', { href: `/aboveall/${featured.slug}` }, h('span', featured.state === 'upcoming' ? 'see the drop' : 'shop the drop'), ARROW()));
    if (next && next !== featured) ctas.append(h('a.ghostb', { href: `/aboveall/${next.slug}` }, h('span', 'next drop'), clock));
    else if (next) ctas.append(h('span.ghostb', h('span', 'opens in'), clock));
    feat.append(
      h('div.burst', { 'aria-hidden': 'true', style: { left: '46%', top: '6%', width: '46%', height: '88%', opacity: '.9' } }),
      h('div.leak', { 'aria-hidden': 'true', style: { left: '-10%', bottom: '-30%', width: '50%', height: '80%', opacity: '.35' } }),
      h('div.art', picture(mainImg(featured), { sizes: '(min-width:760px) 36vw, 100vw', max: 1600, eager: true })),
      h('div.copy', featured.is_sample ? h('span.sample', 'sample') : null, h('h1.h', { 'data-ac': '' }, featured.name), h('p.body', { 'data-ac': '' }, featured.copy.tagline || featured.copy.body || ''), ctas),
    );
    if (next) {
      const tick = () => {
        const c = countdown(next.opens_at - now());
        clock.textContent = `${pad(c[0][0])}d ${pad(c[1][0])}h ${pad(c[2][0])}m`;
      };
      tick();
      setInterval(tick, 30000);
    }
  }
}

const liveEl = document.getElementById('live');
if (liveEl) {
  const list = live.concat(upcoming.filter((d) => d !== featured || !live.length)).slice(0, 5);
  if (!list.length) liveEl.append(h('p.empty', copy('empty', 'Nothing live right now.')));
  list.forEach((d, k) => liveEl.append(card(d, k)));
}
const archEl = document.getElementById('arch');
if (archEl) {
  if (!(D.archived || []).length) archEl.closest('section').hidden = true;
  (D.archived || []).forEach((d, k) => archEl.append(card(d, k, { small: true })));
}

// One authored moment: cards rise in once, expo-out.
addEventListener('load', () => {
  const g = window.gsap;
  if (!g || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  g.from('.hero .copy > *', { y: 24, opacity: 0, duration: 1.2, ease: 'expo.out', stagger: 0.08 });
  g.from('.hero .art', { scale: 0.94, opacity: 0, duration: 1.6, ease: 'expo.out' });
});
