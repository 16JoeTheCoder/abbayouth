// Template: scroll zoom. Wheel, swipe, arrows or buttons step through 4 detail stops;
// the product scales into each detail and captions crossfade. GSAP, expo-out.
import { D, h, picture, productPanel, trySceneThen, stamp } from './shop-common.js';

const drop = D.drop;
document.title = `${drop.name} · AbbaYouth XYZ shop`;
const view = document.getElementById('view');
productPanel(drop, document.getElementById('panel'));
if (drop.state === 'soldout' || drop.state === 'archived') view.append(stamp());

trySceneThen(drop, view, () => {
  const zoom = document.getElementById('zoom');
  zoom.append(picture(drop.images.product, { sizes: '(min-width:760px) 60vw, 100vw', max: 2400, eager: true }));
  const fallbackCaps = [[drop.name, drop.copy.body || ''], ['the details', ''], ['up close', ''], ['the finish', '']];
  const caps = (drop.copy.captions?.length ? drop.copy.captions.map((c) => [c.title, c.body]) : fallbackCaps).slice(0, 4);
  const Z = [{ scale: 1, yPercent: 0 }, { scale: 2.7, yPercent: 13 }, { scale: 3.3, yPercent: -7 }, { scale: 3, yPercent: -30 }];
  const B = [{ opacity: 0.55, scale: 1 }, { opacity: 0.75, scale: 1.15, yPercent: -10 }, { opacity: 0.95, scale: 1.35 }, { opacity: 0.6, scale: 1.1, yPercent: 20 }];
  const rail = document.getElementById('rail');
  rail.style.gridTemplateColumns = `repeat(${caps.length}, minmax(0, 1fr))`;
  const bars = caps.map(() => h('div', h('div')));
  rail.append(...bars);
  const cap = document.getElementById('cap');
  const burst = document.getElementById('burst');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let i = -1;
  let lock = 0;
  const go = (n) => {
    n = Math.max(0, Math.min(caps.length - 1, n));
    if (n === i) return;
    const dir = n > i ? 1 : -1;
    i = n;
    const g = window.gsap;
    const node = h('div', h('div.h', caps[i][0]), caps[i][1] ? h('p.body', caps[i][1]) : null);
    const old = cap.firstElementChild;
    cap.append(node);
    if (!g || reduce) {
      old?.remove();
      zoom.style.transform = `translateY(${Z[i].yPercent}%) scale(${Z[i].scale})`;
      bars.forEach((b, k) => (b.firstChild.style.transform = `scaleX(${k <= i ? 1 : 0})`));
      return;
    }
    g.to(zoom, { ...Z[i], duration: 1.2, ease: 'expo.out' });
    g.to(burst, { ...B[i], duration: 1.2, ease: 'expo.out' });
    bars.forEach((b, k) => g.to(b.firstChild, { scaleX: k <= i ? 1 : 0, duration: 0.8, ease: 'expo.out' }));
    if (old) g.to(old, { opacity: 0, y: -16 * dir, duration: 0.5, ease: 'expo.out', onComplete: () => old.remove() });
    g.fromTo(node, { opacity: 0, y: 16 * dir }, { opacity: 1, y: 0, duration: 0.9, ease: 'expo.out' });
  };
  const step = (d) => {
    if (Date.now() - lock < 900) return false;
    const before = i;
    go(i + d);
    if (i !== before) lock = Date.now();
    return i !== before;
  };
  view.addEventListener('wheel', (e) => {
    if (Math.abs(e.deltaY) < 20) return;
    const d = e.deltaY > 0 ? 1 : -1;
    // Let the page scroll once the first/last stop is reached.
    if ((d > 0 && i === caps.length - 1) || (d < 0 && i === 0)) return;
    e.preventDefault();
    step(d);
  }, { passive: false });
  let sy = null;
  view.addEventListener('touchstart', (e) => (sy = e.touches[0].clientX), { passive: true });
  view.addEventListener('touchend', (e) => {
    if (sy == null) return;
    const dx = sy - e.changedTouches[0].clientX;
    if (Math.abs(dx) > 40) step(dx > 0 ? 1 : -1);
    sy = null;
  });
  view.tabIndex = 0;
  view.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') { e.preventDefault(); step(1); }
    if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') { e.preventDefault(); step(-1); }
  });
  document.getElementById('next').onclick = () => go(i + 1);
  document.getElementById('prev').onclick = () => go(i - 1);
  addEventListener('load', () => go(0));
  if (document.readyState === 'complete') go(0);
});
