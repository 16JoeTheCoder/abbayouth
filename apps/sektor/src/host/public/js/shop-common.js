// Shared shop UI: bag (localStorage), header count, images, product panel, live stock, scenes.
import { $, h, pageData, store, api, idr, toast } from './lib.js';
import { bootMotion } from './motion-boot.js';

export const D = pageData();
// Universal GSAP + Lenis smooth scroll for bag, find, order, ticket, and drop subpages
// (tgbtg-hub & tg/kit boot their own coordinated Lenis+ScrollTrigger instances).
if (!document.body.classList.contains('tg') && !document.body.classList.contains('tgp')) {
  bootMotion().then(({ gsap, rm }) => {
    if (!gsap || rm) return;
    const els = document.querySelectorAll('main > *, .card, .row');
    if (els.length) gsap.fromTo(els, { y: 16, opacity: 0 }, { y: 0, opacity: 1, duration: 0.55, ease: 'expo.out', stagger: 0.04, clearProps: 'transform' });
  });
}
const COPY = {};
for (const el of document.getElementById('copy')?.content.querySelectorAll('[data-k]') || []) COPY[el.dataset.k] = el.textContent;
export const copy = (k, d = '') => COPY[k] || d;
const BAG = 'ditl.bag';
export const bag = {
  get: () => (store.get(BAG, []) || []).filter((l) => l && Number.isInteger(l.variant_id) && l.qty > 0),
  set(lines) {
    store.set(BAG, lines);
    updateCount();
    dispatchEvent(new Event('ay-cart'));
  },
  add(line) {
    const lines = bag.get();
    const cur = lines.find((l) => l.variant_id === line.variant_id);
    if (cur) cur.qty += line.qty;
    else lines.push(line);
    bag.set(lines);
  },
  count: () => bag.get().reduce((s, l) => s + l.qty, 0),
};

export function updateCount() {
  const n = bag.count();
  for (const el of document.querySelectorAll('[data-bag-count]')) el.textContent = n;
  const a = document.querySelector('.sh .bag');
  if (a) {
    a.setAttribute('aria-label', `bag, ${n} item${n === 1 ? '' : 's'}`);
    a.hidden = !n; // the bag only shows once something is in it
  }
}
updateCount();
addEventListener('storage', updateCount);
for (const a of document.querySelectorAll('.sh nav a')) if (location.pathname === a.getAttribute('href') || (a.getAttribute('href') === '/aboveall' && location.pathname.startsWith('/aboveall/') && !location.pathname.startsWith('/aboveall/bag'))) a.setAttribute('aria-current', 'page');

const WIDTHS = [480, 960, 1600, 2400];
export function picture(image, { sizes = '50vw', max = 2400, cls = '', eager = false } = {}) {
  if (!image) return fallbackArt();
  const ws = WIDTHS.filter((w) => w <= max);
  return h('img', {
    class: cls,
    src: `/img/${image.id}/${ws[Math.min(1, ws.length - 1)]}.webp`,
    srcset: ws.map((w) => `/img/${image.id}/${w}.webp ${w}w`).join(', '),
    sizes,
    alt: image.alt || '',
    loading: eager ? 'eager' : 'lazy',
    decoding: 'async',
  });
}

// Placeholder garment until the team uploads a photo (same drawing as the design boards).
export function fallbackArt() {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 300 380');
  s.setAttribute('class', 'fallback');
  s.setAttribute('aria-hidden', 'true');
  s.innerHTML = '<defs><linearGradient id="hf" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#3A3A3A"/><stop offset=".55" stop-color="#1C1C1C"/><stop offset="1" stop-color="#0E0E0E"/></linearGradient></defs><ellipse cx="150" cy="352" rx="110" ry="12" fill="#000" opacity=".8"/><path d="M98 52 Q150 22 202 52 L262 96 Q272 104 268 116 L252 176 L226 168 L226 336 Q150 346 74 336 L74 168 L48 176 L32 116 Q28 104 38 96 Z" fill="url(#hf)"/><path d="M112 52 Q150 86 188 52" fill="none" stroke="#4A4A4A" stroke-width="1.5"/><circle cx="150" cy="214" r="22" fill="none" stroke="#FF6300" stroke-width="2"/><circle cx="150" cy="214" r="3" fill="#FF6300"/><rect x="100" y="318" width="100" height="9" fill="#DFF459"/>';
  return s;
}

const TINTS = ['#FF6300', '#D400FF', '#7B00FF', '#FE011F'];
export const tint = (k) => `radial-gradient(closest-side, ${TINTS[k % TINTS.length]}, transparent)`;
export const ARROW = () => {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  for (const [k, v] of Object.entries({ width: 20, height: 20, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.8', 'aria-hidden': 'true' })) s.setAttribute(k, v);
  s.innerHTML = '<path d="M5 12h14M13 6l6 6-6 6"/>';
  return s;
};
export const stamp = (txt = 'sold out') => h('span.stamp', { 'aria-hidden': 'true' }, txt);

export function pad(n) {
  return String(n).padStart(2, '0');
}
export function countdown(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  return [[Math.floor(s / 86400), 'days'], [Math.floor((s % 86400) / 3600), 'hours'], [Math.floor((s % 3600) / 60), 'min'], [s % 60, 'sec']];
}

// Server clock offset so countdowns don't trust the phone's clock.
export const skew = (D.now || Date.now()) - Date.now();
export const now = () => Date.now() + skew;

function ics(drop) {
  const t = new Date(drop.opens_at).toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  const body = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//abbayouthpluit//drops//EN', 'BEGIN:VEVENT', `UID:${drop.slug}@abbayouthpluit.com`, `DTSTAMP:${t}`, `DTSTART:${t}`, `SUMMARY:${drop.name} drop opens`, `URL:${location.origin}/aboveall/${drop.slug}`, 'BEGIN:VALARM', 'TRIGGER:-PT10M', 'ACTION:DISPLAY', 'DESCRIPTION:drop opens soon', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
  const a = h('a', { href: URL.createObjectURL(new Blob([body], { type: 'text/calendar' })), download: `${drop.slug}.ics` });
  document.body.append(a);
  a.click();
  a.remove();
}

// The right-hand product panel used by every template.
export function productPanel(drop, root, { onProduct } = {}) {
  let pi = 0;
  let vi = null;
  const products = drop.products;
  const render = () => {
    const p = products[pi];
    const upcoming = drop.state === 'upcoming';
    const soldOut = drop.state === 'soldout' || (p && p.available <= 0);
    root.classList.toggle('sold', !!soldOut);
    root.replaceChildren();
    if (drop.is_sample) root.append(h('span.sample', 'sample drop, not for sale'));
    if (!p) {
      root.append(h('h1.h.h1', { 'data-ac': '' }, drop.name), h('p.body', 'Products are coming soon.'));
      return;
    }
    if (products.length > 1)
      root.append(h('div.tabs', { role: 'group', 'aria-label': 'products' }, products.map((x, k) => h('button.sz', { type: 'button', 'aria-pressed': String(k === pi), onclick: () => { pi = k; vi = null; render(); onProduct?.(k); } }, x.name))));
    root.append(
      h('div', h('h1.h.h1', { 'data-ac': '' }, p.name), h('div.dim', { style: { marginTop: '14px', fontSize: '15px' } }, [drop.number, p.subtitle].filter(Boolean).join(' · '))),
      h('div.num', { style: { fontSize: '20px' } }, idr(p.price)),
    );
    if (!upcoming) {
      const v = vi != null ? p.variants.find((x) => x.id === vi) : null;
      const left = v ? v.available : p.available;
      const of = v ? v.total : p.total;
      root.append(
        h('div.stock', h('div.h.num.n' + (left <= 0 ? '.zero' : ''), String(left)), h('div', { style: { paddingBottom: '8px' } }, h('div', { style: { fontSize: '16px' } }, left <= 0 ? 'sold out' : 'left'), h('div.dim', { style: { marginTop: '4px', fontSize: '14px' } }, `of ${of}${v ? ' in ' + v.label : ''}`))),
        h('div.sbar', { 'aria-hidden': 'true' }, h('div', { style: { width: `${of ? Math.round((left / of) * 100) : 0}%` } })),
      );
    }
    const sizes = h('div.sizes', { role: 'group', 'aria-label': 'size' },
      p.variants.map((v) => h('button.sz', { type: 'button', 'aria-pressed': String(v.id === vi), disabled: v.available <= 0 || upcoming, 'aria-label': `${v.label}${v.available <= 0 ? ', sold out' : `, ${v.available} left`}`, onclick: () => { vi = v.id; render(); } }, v.label)));
    if (p.size_guide) sizes.append(h('details', { style: { marginLeft: 'auto', fontSize: '14px', color: 'var(--dim)' } }, h('summary', { style: { cursor: 'pointer', minHeight: '44px', display: 'flex', alignItems: 'center' } }, 'size guide'), h('p.body', p.size_guide)));
    root.append(sizes);
    const msg = h('p.msg', { role: 'status' });
    if (upcoming) {
      root.append(h('button.ghostb', { type: 'button', onclick: () => ics(drop) }, h('span', 'notify me'), h('span.dim', 'add to calendar')));
    } else {
      const add = h('button.buy', { type: 'button', disabled: soldOut }, h('span', soldOut ? 'sold out' : vi ? 'add to bag' : 'pick a size'), ARROW());
      add.addEventListener('click', () => {
        if (!vi) {
          msg.textContent = 'pick a size first';
          sizes.querySelector('button:not([disabled])')?.focus();
          return;
        }
        const v = p.variants.find((x) => x.id === vi);
        const inBag = bag.get().filter((l) => l.product_id === p.id).reduce((s, l) => s + l.qty, 0);
        if (p.max_per_order && inBag >= p.max_per_order) return (msg.textContent = `max ${p.max_per_order} per order`);
        const sameV = bag.get().find((l) => l.variant_id === vi)?.qty || 0;
        if (sameV >= v.available) return (msg.textContent = `only ${v.available} left in ${v.label}`);
        bag.add({ variant_id: vi, qty: 1, product_id: p.id, name: p.name, label: v.label, price: p.price, slug: drop.slug, max: p.max_per_order || null, avail: v.available });
        msg.className = 'msg ok';
        msg.replaceChildren('added. ', h('a', { href: '/aboveall/bag' }, 'view bag'));
      });
      root.append(add);
    }
    root.append(msg);
    if (p.description) root.append(h('p.body', { 'data-ac': '', style: { margin: 0, maxWidth: '46ch' } }, p.description));
    const facts = [['pickup', copy('pickup', 'at church, after payment is approved')], ['payment', copy('payment', 'qris or bank transfer')], ...(drop.copy.facts || []).map((f) => [f.k, f.v])];
    root.append(h('dl.facts', facts.map(([k, v]) => h('div', h('dt', k), h('dd', v)))));
    if (D.manager) root.append(h('a.dim', { href: `https://wa.me/${D.manager}?text=${encodeURIComponent(`hi! a question about ${drop.name} (${p.name})`)}`, rel: 'noopener', target: '_blank', style: { fontSize: '14px' } }, 'questions? message the shop manager'));
  };
  render();
  // Live stock: refresh every 20s while visible.
  const poll = async () => {
    if (document.hidden) return;
    try {
      const { variants } = await api('/api/shop/stock');
      let changed = false;
      for (const p of products) {
        for (const v of p.variants) if (variants[v.id] != null && variants[v.id] !== v.available) { v.available = variants[v.id]; changed = true; }
        p.available = p.variants.reduce((s, v) => s + v.available, 0);
      }
      if (changed && !root.contains(document.activeElement)) render();
    } catch {}
  };
  setInterval(poll, 20000);
  return { render, product: () => pi };
}

// Optional custom scene: scenes/<slug>/index.js exporting mount(el, drop) / destroy().
// Anything that throws falls back to the plain template.
export async function trySceneThen(drop, el, fallback) {
  if (!drop.scene) return fallback();
  try {
    const mod = await import(`/scenes/${drop.scene}/index.js`);
    if (typeof mod.mount !== 'function') throw new Error('scene has no mount()');
    await mod.mount(el, drop);
    addEventListener('pagehide', () => { try { mod.destroy?.(); } catch {} });
  } catch (err) {
    console.warn('scene failed, using template', err);
    el.replaceChildren();
    fallback();
  }
}

export { $, h, idr, toast };
