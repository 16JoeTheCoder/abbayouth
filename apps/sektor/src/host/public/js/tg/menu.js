// The home menu on shop pages: chapter marker from main [data-chap] sections, progress bar, mini countdown to
// Dwell in the Light (shown after the first section), and the bag badge (only while online orders are on and
// the bag has something in it).
import { bag, updateCount } from '../shop-common.js';

const pad = (n) => String(n).padStart(2, '0');
const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const RM = matchMedia('(prefers-reduced-motion: reduce)').matches;

export function menu({ gsap, ST, online = false, eventAt = 0 }) {
  const secs = $$('main [data-chap]');
  const chap = $('#chap');
  const set = (i) => { if (chap && secs[i]) chap.innerHTML = `<b>${pad(i + 1)}</b> / ${pad(secs.length)} · ${secs[i].dataset.chap}`; };
  set(0);
  let tops = [], now = 0;
  const measure = () => { tops = secs.map((s) => { const el = s.parentElement.classList.contains('pin-spacer') ? s.parentElement : s; return el.getBoundingClientRect().top + scrollY; }); };
  const upd = (y) => { const m = y + innerHeight * 0.45; let i = 0; while (i < tops.length - 1 && tops[i + 1] <= m) i++; if (i !== now) { now = i; set(i); } };
  if (secs.length) {
    ST.addEventListener('refresh', () => { measure(); upd(scrollY); });
    ST.create({ start: 0, end: 'max', onUpdate: (s) => upd(s.scroll()) });
  }
  if (!RM) gsap.to('.bar', { scaleX: 1, ease: 'none', scrollTrigger: { start: 0, end: 'max', scrub: 0.3 } });
  const EVENT = Number(eventAt) || Date.UTC(2026, 11, 19, 9, 0, 0);
  const mcd = $('#mcd'), b = $('[data-mcd]');
  if (mcd && b && secs[0]) {
    const tick = () => { const ms = EVENT - Date.now(); if (ms <= 0) return (mcd.hidden = true); const s = Math.floor(ms / 1e3); b.textContent = `${Math.floor(s / 86400)}d ${pad(Math.floor(s / 3600) % 24)}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}`; };
    tick(); setInterval(tick, 1000);
    ST.create({ trigger: secs[0], start: 'bottom top+=64', end: 'max', onToggle: (s) => { mcd.classList.toggle('on', s.isActive); chap?.classList.toggle('off', s.isActive); } });
  }
  const cart = () => {
    const n = online ? bag.count() : 0;
    for (const c of $$('.cart')) { c.hidden = !n; const k = c.querySelector('.cartN'); if (k) k.textContent = n; c.setAttribute('aria-label', `bag, ${n} items`); }
    updateCount();
  };
  cart();
  addEventListener('ay-cart', cart);
  addEventListener('storage', (e) => e.key === 'ditl.bag' && cart());
  return cart;
}
