// Shared runtime for the six TGBTG piece pages: GSAP + plugins, Lenis on mouse/trackpad, the home menu (chapter marker,
// progress bar, mini countdown, cart), the buy block (order in person by default, bag when online orders are on),
// the rest of the drop, and the studio live preview. Each page module calls boot() and builds its own scenes.
import { D, bag } from '../shop-common.js';
import { menu } from './menu.js';
import { h } from '../lib.js';
import { img, src, coloursOf, colourOf, sizeOf, leadPhoto, LOOKS } from './looks.js';

export { h, img, src };
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
export const FINE = matchMedia('(pointer: fine)').matches;
export const PHONE = () => innerWidth <= 760;
export const idr = (n) => 'idr ' + Number(n || 0).toLocaleString('id-ID');
const pad = (n) => String(n).padStart(2, '0');

export const drop = D.drop;
export const P = drop.products;
export const p = P.find((x) => x.slug === D.slug) || P[0];
export const ONLINE = drop.online !== false;
export const COLS = coloursOf(p);
export const LOOK = LOOKS[p.slug] || { colours: {} };
export const EVENT = Number(D.eventAt) || Date.UTC(2026, 11, 19, 9, 0, 0);
document.title = `${p.name} · aboveall ${drop.number || 'drop 01'} · AbbaYouth XYZ`;

// <div class="ph"> with a shoot photo inside.
export const frame = (photo, cls = '', o = {}) => h(`div.ph${cls ? '.' + cls : ''}`, photo ? img(photo, { sizes: o.sizes || '(max-width:760px) 100vw, 50vw', eager: !!o.eager, alt: o.alt || '' }) : h('div.noph', p.name));
export const photoName = (x) => (typeof x === 'string' ? x : x.n);
export const find = (re) => { for (const c of Object.values(LOOK.colours)) for (const x of c.photos) if (re.test(photoName(x))) return x; return null; };

// Split a heading into words > chars, keeping the real text for screen readers.
export function chars(el) {
  const text = el.textContent;
  el.setAttribute('aria-label', text);
  el.textContent = '';
  const out = [];
  text.split(/(\s+)/).forEach((w) => {
    if (!w) return;
    if (/^\s+$/.test(w)) return el.append(' ');
    const wd = h('span.wd', { 'aria-hidden': 'true' });
    for (const c of w) { const s = h('span.ch', c); wd.append(s); out.push(s); }
    el.append(wd);
  });
  return out;
}

// Random letters settling into the real text (no plugin needed). Returns a tween-able object.
export function scramble(el, to, { pool = '0123456789' } = {}) {
  const o = { t: 0 };
  const run = () => {
    const n = Math.floor(o.t * to.length);
    el.textContent = to.slice(0, n) + [...to.slice(n)].map((c) => (c === ' ' ? ' ' : pool[(Math.random() * pool.length) | 0])).join('');
  };
  return { o, run };
}

let G = null;
export async function boot() {
  if (G) return G;
  await new Promise((ok) => (document.readyState === 'loading' ? addEventListener('DOMContentLoaded', ok, { once: true }) : ok()));
  const { gsap, ScrollTrigger: ST } = window;
  const plug = ['ScrollTrigger', 'Flip', 'Draggable', 'MotionPathPlugin', 'CustomEase', 'SplitText'].map((n) => window[n]).filter(Boolean);
  gsap.registerPlugin(...plug);
  ST.config({ ignoreMobileResize: true });
  if (window.CustomEase) { CustomEase.create('ay', '0.16,1,0.3,1'); CustomEase.create('slam', 'M0,0 C0.2,0 0.3,1.14 0.5,1.06 0.62,1 0.7,0.98 1,1'); }
  const isTouch = matchMedia('(pointer: coarse)').matches || innerWidth <= 760;
  const lenis = !isTouch && window.Lenis && !RM ? new Lenis({ lerp: 0.1, smoothWheel: true, syncTouch: false, autoRaf: false }) : null;
  if (lenis) { window.__ayLenis = lenis; lenis.on('scroll', ST.update); gsap.ticker.add((t) => lenis.raf(t * 1000)); gsap.ticker.lagSmoothing(0); }
  G = { gsap, ST, lenis, mm: gsap.matchMedia() };
  nav(G);
  buy(G);
  rest();
  preview();
  for (const a of $$('a[href^="#"]')) a.addEventListener('click', (e) => { const t = $(a.getAttribute('href')); if (!t) return; e.preventDefault(); lenis ? lenis.scrollTo(t, { duration: 1.2 }) : t.scrollIntoView({ behavior: RM ? 'auto' : 'smooth' }); });
  let t;
  for (const im of $$('img')) if (!im.complete) im.addEventListener('load', () => { clearTimeout(t); t = setTimeout(() => ST.refresh(), 200); }, { once: true });
  addEventListener('load', () => ST.refresh());
  return G;
}

// ------------------------------------------------------------------ menu (shared with /aboveall)
let cartFn = () => {};
function nav({ gsap, ST }) { cartFn = menu({ gsap, ST, online: ONLINE, eventAt: D.eventAt }); }
export const cart = () => cartFn();

// ------------------------------------------------------------------ buy block
let col = COLS[0], vid = null, onCol = [];
export const colour = () => col;
export const onColour = (fn) => onCol.push(fn);
export function setColour(key) {
  const c = COLS.find((x) => x.key === key);
  if (!c || c === col) return;
  col = c; vid = null;
  drawBuy();
  onCol.forEach((fn) => fn(c));
}
const wa = (txt) => (D.manager ? `https://wa.me/${D.manager}?text=${encodeURIComponent(txt)}` : null);
let GS = null;
function buy(g) { GS = g; drawBuy(true); }
function drawBuy(first) {
  const box = $('#buy');
  if (!box) return;
  const vs = p.variants.filter((v) => colourOf(v.label) === col.key);
  const ph = col.photos[0] || leadPhoto(p);
  let pic = $('.bph', box);
  if (!pic) { pic = h('div.ph.bph'); box.prepend(pic); }
  const im = ph ? img(ph, { sizes: '(max-width:760px) 100vw, 40vw', alt: `${p.name}, ${col.name}` }) : h('div.noph', p.name);
  const old = pic.firstElementChild;
  pic.append(im);
  if (old) {
    if (RM || first) old.remove();
    else GS.gsap.fromTo(im, { clipPath: 'inset(100% 0 0 0)', scale: 1.15 }, { clipPath: 'inset(0% 0 0 0)', scale: 1, duration: 0.8, ease: 'expo.out', onComplete: () => old.remove() });
  }
  const multi = COLS.length > 1 || !!COLS[0].key;
  const v = vs.find((x) => x.id === vid);
  const info = h('div.info',
    h('p.lbl.acc', `aboveall · ${drop.number || 'drop 01'}`),
    h('h2.d', { style: `--n:${Math.max(5, ...p.name.split(/\s+/).map((w) => w.length))}` }, p.name),
    p.subtitle ? h('p.sub', p.subtitle) : null,
    h('p.pr', idr(p.price)),
    p.description ? h('p.ds', p.description) : null,
    multi ? h('div.opt', h('p.lbl', 'colour · ', h('b', col.name)), h('div.sw', { role: 'group', 'aria-label': 'colour' }, COLS.map((c) => h('button', { type: 'button', 'aria-pressed': String(c === col), style: { '--c': c.hex }, onclick: () => setColour(c.key) }, h('i'), c.name)))) : null,
    vs.length ? h('div.opt', h('p.lbl', ONLINE ? 'size' : 'sizes'), h('div.sz', ONLINE
      ? vs.map((x) => h('button', { type: 'button', 'aria-pressed': String(x.id === vid), disabled: x.available <= 0, onclick: () => { vid = x.id; drawBuy(); } }, sizeOf(x.label)))
      : vs.map((x) => h('span' + (x.in_stock === false ? '.out' : ''), { title: x.in_stock === false ? 'out of stock' : null }, sizeOf(x.label))))) : null,
    ONLINE ? online(v) : inPerson(),
  );
  $('.info', box)?.remove();
  box.append(info);
}
function inPerson() {
  const link = wa(`hi! i'd like to order the ${p.name}${col.key ? ` (${col.name})` : ''} from aboveall (to god be the glory).`);
  return h('div.how',
    h('p.lbl', 'how to get it'),
    h('div.row',
      link ? h('a.btn', { href: link, target: '_blank', rel: 'noopener' }, 'order in person') : null,
      h('a.btn' + (link ? '.ghost' : ''), { href: '/ditl' }, 'come to the booth')),
    h('p', h('b', 'order in person'), ' with the merch team, or ', h('b', 'visit our booth at dwell in the light'), ' · sat 19.12 · 4pm. pay and take it home the same day.'));
}
function online(v) {
  const msg = h('p', { role: 'status' });
  const add = h('button.btn', { type: 'button' }, v ? 'add to bag' : 'pick a size');
  add.onclick = () => {
    if (!v) { msg.textContent = 'pick a size first'; return; }
    const same = bag.get().find((l) => l.variant_id === v.id)?.qty || 0;
    if (drop.counting && same >= v.available) { msg.textContent = `only ${v.available} left in ${sizeOf(v.label)}`; return; }
    bag.add({ variant_id: v.id, qty: 1, product_id: p.id, name: p.name, label: v.label, price: p.price, slug: drop.slug, item: p.slug, img: col.photos[0] ? src(col.photos[0], 640) : null, max: p.max_per_order || null, avail: drop.counting ? v.available : 99 });
    cart();
    msg.replaceChildren('added. ', h('a', { href: '/aboveall/bag' }, 'view bag'));
  };
  return h('div.how', h('div.row', add), msg);
}

// ------------------------------------------------------------------ rest of the drop + next piece
function rest() {
  const row = $('#rest .row');
  const others = P.filter((x) => x !== p);
  if (row) row.replaceChildren(...others.map((x) => { const ph = leadPhoto(x); return h('a', { href: `/aboveall/${drop.slug}/${x.slug}` }, h('div.ph', ph ? img(ph, { sizes: '(max-width:760px) 62vw, 22vw' }) : h('div.noph', x.name)), h('b', x.name), h('span', idr(x.price))); }));
  const nx = $('#next');
  if (nx && P.length > 1) { const n = P[(P.indexOf(p) + 1) % P.length]; nx.href = `/aboveall/${drop.slug}/${n.slug}`; nx.replaceChildren(h('p.lbl', 'next piece'), h('p.d', n.name)); }
}

// ------------------------------------------------------------------ studio live preview (same origin only)
function preview() {
  if (!D.preview) return;
  addEventListener('message', (e) => {
    if (e.origin !== location.origin || e.data?.type !== 'tg-preview') return;
    const x = e.data.product || {};
    for (const k of ['name', 'subtitle', 'description']) if (typeof x[k] === 'string') p[k] = x[k];
    if (Number.isFinite(+x.price)) p.price = +x.price;
    if (Array.isArray(x.variants)) p.variants = x.variants;
    for (const el of $$('[data-p]')) { const k = el.dataset.p; el.textContent = k === 'price' ? idr(p.price) : p[k] || ''; }
    drawBuy();
  });
  parent !== window && parent.postMessage({ type: 'tg-preview-ready' }, location.origin);
}

// Pin a section and scrub a timeline across it. Reverses on scroll up. Phones get a shorter run.
export function pinned(g, el, build, { len = 1.6, plen = 1.2, scrub = 0.6 } = {}) {
  const tl = g.gsap.timeline({ defaults: { ease: 'none' }, scrollTrigger: { trigger: el, start: 'top top', end: () => '+=' + innerHeight * (PHONE() ? plen : len), pin: true, scrub, invalidateOnRefresh: true, anticipatePin: 1 } });
  build(tl);
  return tl;
}
// Fade-rise elements as they enter, reversed on the way back.
export function rise(g, els, { y = 40, start = 'top 88%' } = {}) {
  if (RM) return;
  for (const el of g.gsap.utils.toArray(els)) g.gsap.fromTo(el, { y, autoAlpha: 0 }, { y: 0, autoAlpha: 1, duration: 0.9, ease: 'expo.out', scrollTrigger: { trigger: el, start, toggleActions: 'play none none reverse' } });
}
