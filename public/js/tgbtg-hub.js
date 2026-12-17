// TGBTG shop home: pinned hero, image-led product tiles, velocity marquee, pinned lookbook, how-it-works.
// Products, prices and stock come from D1 (page data); photos from js/tg/looks.js.
import { D, h, idr } from './shop-common.js';
import { menu } from './tg/menu.js';
import { LOOKS, GROUP, img, coloursOf, leadPhoto } from './tg/looks.js';
import { ready, chars, blast, rise, frames, refreshOnLoad, RM, PHONE, HOVER } from './tg/core.js';

const all = [...(D.live || []), ...(D.upcoming || [])];
const hub = all.filter((d) => d.copy?.hub);
const others = all.filter((d) => !d.copy?.hub);
const items = hub.flatMap((d) => d.products.map((p) => ({ p, d })));
const ONLINE = hub.some((d) => d.online !== false && d.state === 'live');
const date = (t) => new Date(t).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).toLowerCase();

// ---------------- hero
const hf = document.getElementById('hhf');
hf.append(img(GROUP, { eager: true, sizes: '(max-width:760px) 100vw, 67svh', alt: 'Four models wearing aboveall drop 01, to god be the glory' }));
const flyPhotos = ['white-and-blue-horse-raglan-tee-female-front-closeup-flash', 'blue-pinstripe-button-up-shirt-season-the-world-back-male-closeup', 'navy-2808-layered-longsleeve-tee-sleeve-text-detail-flash', 'navy-tgbtg-cap-male-front-closeup-flash'];
const fly = document.getElementById('fly');
for (const n of flyPhotos) fly.append(h('div.fp', img(n, { sizes: '20vw', eager: true })));
const d0 = hub[0];
document.getElementById('hh-n').textContent = items.length || 7;
document.getElementById('hh-state').textContent = !d0 ? 'coming soon' : d0.state === 'upcoming' ? `${d0.number || 'drop 01'} · opens ${date(d0.opens_at)}` : d0.state === 'soldout' ? `${d0.number || 'drop 01'} · sold out` : d0.online === false ? `${d0.number || 'drop 01'} · out now · order in person` : `${d0.number || 'drop 01'} · live now`;

// ---------------- tiles
const tiles = document.getElementById('tiles');
document.getElementById('drop-meta').textContent = items.length ? (ONLINE ? `${items.length} pieces · stock updates live` : `${items.length} pieces · order in person or at our booth`) : '';
if (!items.length) document.getElementById('empty').hidden = false;
items.forEach(({ p, d }, k) => {
  const cols = coloursOf(p);
  const photos = cols.flatMap((c) => c.photos);
  const lead = leadPhoto(p);
  const alt = photos[1] || null;
  const offline = d.online === false; // in-person drops never show stock
  const sold = !offline && (d.state === 'soldout' || p.available <= 0);
  const fig = h('figure.fr', lead ? img(lead, { sizes: '(max-width:760px) 100vw, 60vw', alt: p.name }) : h('div.noph', p.name));
  if (alt && HOVER) fig.append(img(alt, { sizes: '(max-width:760px) 100vw, 60vw', cls: 'alt' }));
  const state = d.state === 'upcoming' ? `opens ${date(d.opens_at)}` : offline ? '' : sold ? 'sold out' : p.available <= 5 ? `${p.available} left` : '';
  tiles.append(h(`a.tile.t${k % 7}`, { href: `/aboveall/${d.slug}/${p.slug}`, 'data-sold': String(sold) },
    fig,
    h('div.tmeta',
      h('span.tn.num', String(k + 1).padStart(2, '0')),
      h('span.tname.disp', p.name),
      h('span.tprice.num', idr(p.price)),
      h('span.tdots', cols.map((c) => h('i', { style: { background: c.hex }, title: c.name }))),
      state ? h('span.tstate', state) : null,
      p.subtitle ? h('span.tsub', p.subtitle) : null,
      p.description ? h('p.tdesc', p.description) : null)));
});

// ---------------- price list: every piece, its colours and price, one row each
const rows = document.getElementById('rows');
if (!items.length) document.getElementById('list').hidden = true;
items.forEach(({ p, d }, k) => {
  const cols = coloursOf(p);
  const lead = leadPhoto(p);
  const names = cols.map((c) => c.name).join(', ');
  rows.append(h('li', h('a', { href: `/aboveall/${d.slug}/${p.slug}` },
    h('span.rn.num', String(k + 1).padStart(2, '0')),
    h('span.rim', lead ? img(lead, { sizes: '72px', alt: '' }) : null),
    h('span.rname', p.name, h('small', names || p.subtitle || '')),
    h('p.rdesc', p.description || p.subtitle || ''),
    h('span.rp.num', idr(p.price), h('span.tdots', cols.map((c) => h('i', { style: { background: c.hex }, title: c.name })))),
    h('span.ra', { 'aria-hidden': 'true' }, '→'))));
});

// ---------------- how to get it: in person by default; the online steps only when online orders are on
if (ONLINE) {
  document.getElementById('steps').replaceChildren(
    h('li', h('b', '01'), h('span', 'pick your pieces'), h('small', 'add them to your bag, then check out with your name, whatsapp and email.')),
    h('li', h('b', '02'), h('span', 'pay within 60 min'), h('small', { 'data-c': 'shop.payment' }, 'qris or bank transfer')),
    h('li', h('b', '03'), h('span', 'pick up'), h('small', { 'data-c': 'shop.pickup' }, 'at church, after payment is approved')));
  document.getElementById('how-go').replaceChildren(h('a.how-find', { href: '/aboveall/find' }, 'find my order ', h('span', { 'aria-hidden': 'true' }, '→')));
} else if (D.manager) {
  document.getElementById('how-go').prepend(h('a.how-find', { href: `https://wa.me/${D.manager}?text=${encodeURIComponent('hi! i want to order tgbtg merch')}`, rel: 'noopener', target: '_blank' }, 'message the merch team ', h('span', { 'aria-hidden': 'true' }, '→')));
}

// Other live drops (made in the studio with the older templates) still get a card.
if (others.length) {
  document.getElementById('more').hidden = false;
  const row = document.getElementById('more-row');
  for (const d of others) row.append(h('a.mcard', { href: `/aboveall/${d.slug}` }, h('span.disp', d.name), h('span.mute', d.number || ''), h('span', '→')));
}

// ---------------- marquee + lookbook
const mq = document.getElementById('mq');
const words = (items.length ? items.map(({ p }) => `${p.name} ${idr(p.price)}`) : Object.values(LOOKS).map((l) => l.word));
const line = () => h('span.mq-line', words.flatMap((w) => [h('span', w), h('i', '✶')]));
mq.append(line(), line());
const track = document.getElementById('track');
const bySlug = Object.fromEntries(items.map(({ p, d }) => [p.slug, `/aboveall/${d.slug}/${p.slug}`]));
for (const [slug, L] of Object.entries(LOOKS)) {
  if (slug === 'black-tee' || slug === 'white-tee') continue; // merged into the one tee (its own entry)
  for (const c of Object.values(L.colours)) {
    const ph = c.photos.find((x) => typeof x === 'string');
    if (!ph) continue;
    const card = h(bySlug[slug] ? 'a.lk' : 'div.lk', bySlug[slug] ? { href: bySlug[slug] } : {}, h('div.lk-im', img(ph, { sizes: '(max-width:760px) 72vw, 30vw', alt: `${L.word}, ${c.name}` })), h('span.lk-c', h('b', L.word), ' ', c.name));
    track.append(card);
  }
}


// ---------------- motion
ready().then(({ gsap, ST }) => {
  if (!gsap || !ST) return;
  menu({ gsap, ST, online: ONLINE, eventAt: D.eventAt });
  refreshOnLoad(ST);
  const lines = [...document.querySelectorAll('.hh-type span')];
  const hc = chars(document.getElementById('hh-t'));
  if (!RM) {
    // intro (time-based) on the inner glyphs; scroll tweens only touch the outer spans
    gsap.from(hc.map((c) => c.firstChild), { yPercent: 110, duration: 1.1, ease: 'expo.out', stagger: 0.05, delay: 0.1 });
    gsap.from('.hh-frame', { autoAlpha: 0, duration: 1.2, ease: 'expo.out' });
    gsap.from('.fp img', { scale: 1.4, autoAlpha: 0, duration: 1.2, ease: 'expo.out', stagger: 0.08, delay: 0.15 });
  }

  const mm = gsap.matchMedia();
  mm.add({ phone: '(max-width: 760px)', desk: '(min-width: 761px)', rm: '(prefers-reduced-motion: reduce)' }, (c) => {
    const { phone, rm } = c.conditions;
    if (rm) return;
    const out = phone ? [[-60, -40], [-60, 40], [60, -40], [60, 40]] : [[-48, -38], [-46, 40], [48, -36], [46, 42]];
    const tl = gsap.timeline({ scrollTrigger: { trigger: '#hh', start: 'top top', end: phone ? '+=90%' : '+=120%', scrub: 0.6, pin: true, anticipatePin: 1 } });
    tl.fromTo('.hh-frame', { scale: phone ? 0.78 : 0.62 }, { scale: 1, ease: 'none' }, 0)
      .fromTo('.fp', { xPercent: 0, yPercent: 0 }, { xPercent: (i) => out[i][0] * 4, yPercent: (i) => out[i][1] * 4, rotation: (i) => (i % 2 ? 14 : -14), ease: 'none' }, 0)
      .fromTo(lines, { '--w': 100, yPercent: 0 }, { '--w': 125, yPercent: (i) => (i - 1) * 30, ease: 'none' }, 0)
      .fromTo('.hh-type', { autoAlpha: 1 }, { autoAlpha: 0.35, ease: 'none' }, 0.3)
      .fromTo('.hh-copy', { y: 0 }, { y: phone ? -10 : -24, ease: 'none' }, 0);

    // lookbook: pinned horizontal scroll
    const dist = () => Math.max(0, track.scrollWidth - innerWidth + (phone ? 32 : 96));
    gsap.fromTo(track, { x: 0 }, { x: () => -dist(), ease: 'none', scrollTrigger: { trigger: '#look', start: 'top top', end: () => '+=' + dist(), scrub: 0.6, pin: true, invalidateOnRefresh: true, anticipatePin: 1, onUpdate: (s) => gsap.set('#lbar', { scaleX: s.progress }) } });
    gsap.utils.toArray('.lk-im img').forEach((im) => gsap.fromTo(im, { xPercent: -8 }, { xPercent: 8, ease: 'none', scrollTrigger: { trigger: '#look', start: 'top top', end: () => '+=' + dist(), scrub: 0.6 } }));
  });

  // tiles: clip reveal + image settle (scrubbed both ways), meta rises
  frames(gsap, '.tile .fr');
  rise(gsap, '.tmeta', { y: 24 });
  for (const el of document.querySelectorAll('.blast')) blast(gsap, el);

  // marquee: drifts on its own, speeds up and flips with scroll velocity
  if (!RM) {
    let x = 0;
    let dir = -1;
    let boost = 0;
    const w = () => mq.firstChild.offsetWidth;
    ST.create({ trigger: '.mq', start: 'top bottom', end: 'bottom top', onUpdate: (s) => { const v = s.getVelocity(); dir = v < 0 ? 1 : -1; boost = Math.min(12, Math.abs(v) / 180); } });
    gsap.ticker.add(() => {
      x += dir * (1 + boost);
      boost *= 0.92;
      const W = w();
      if (x <= -W) x += W;
      if (x > 0) x -= W;
      mq.style.transform = `translate3d(${x}px,0,0)`;
    });
  }

  // how it works + footer word
  rise(gsap, '.steps li', { y: 60 });
  rise(gsap, '.rows li', { y: 28 });
  if (!RM) gsap.fromTo('.tf-word', { '--w': 62, scale: 0.86 }, { '--w': 125, scale: 1, ease: 'none', scrollTrigger: { trigger: '.tf', start: 'top bottom', end: 'bottom bottom', scrub: 0.6 } });
  ST.refresh();
});

if (PHONE()) document.documentElement.classList.add('phone');
