// Template: lineup. Seven models stand in a line, the crowd blurs away, one steps forward.
import { D, h, picture, productPanel, trySceneThen, stamp, fallbackArt } from './shop-common.js';

const drop = D.drop;
document.title = `${drop.name} · AbbaYouth XYZ shop`;
const view = document.getElementById('view');
productPanel(drop, document.getElementById('panel'));
if (drop.state === 'soldout' || drop.state === 'archived') view.append(stamp());

trySceneThen(drop, view, () => {
  const line = document.getElementById('lineup');
  const F = [[6, 84], [15, 94], [24, 88], [36, 100], [48, 91], [58, 97], [68, 82]]; // left %, height %
  const C = 3;
  const figs = F.map(([x, hgt], k) => {
    const img = drop.images[`model-${k + 1}`];
    const el = h('div.fig', { style: { left: x + '%', height: hgt + '%', width: `calc(${hgt}% * 0.33 * var(--ar, 1))`, zIndex: k === C ? 3 : 1 } }, img ? picture(img, { sizes: '15vw', max: 960 }) : fallbackArt());
    el.style.aspectRatio = '1 / 3';
    el.style.width = 'auto';
    return el;
  });
  line.append(...figs);
  const caps = drop.copy.captions?.length ? drop.copy.captions.map((c) => [c.title, c.body]) : [['many faces', 'Different people, one shirt.'], ['find one', 'The crowd falls away.'], [drop.name, drop.copy.body || '']];
  const rail = document.getElementById('rail');
  rail.style.gridTemplateColumns = `repeat(${caps.length}, minmax(0, 1fr))`;
  const bars = caps.map(() => h('div', h('div')));
  rail.append(...bars);
  const cap = document.getElementById('cap');
  const burst = document.getElementById('burst');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let i = -1;
  let lock = 0;
  const state = (n) =>
    figs.map((f, k) => {
      if (k === C) return n === 2 ? { scale: 1.4, x: 0, filter: 'blur(0px) grayscale(0)', opacity: 1 } : { scale: 1, filter: n ? 'blur(0px) grayscale(0)' : 'blur(0px) grayscale(1)', opacity: 1 };
      if (n === 0) return { scale: 1, filter: 'blur(0px) grayscale(1)', opacity: 1 };
      return { scale: 1, filter: n === 1 ? 'blur(6px) grayscale(1)' : 'blur(16px) grayscale(1)', opacity: n === 1 ? 0.4 : 0 };
    });
  const go = (n) => {
    n = ((n % caps.length) + caps.length) % caps.length;
    if (n === i) return;
    i = n;
    const g = window.gsap;
    const node = h('div', h('div.h', caps[i][0]), caps[i][1] ? h('p.body', caps[i][1]) : null);
    const old = cap.firstElementChild;
    cap.append(node);
    const st = state(i);
    if (!g || reduce) {
      old?.remove();
      figs.forEach((f, k) => Object.assign(f.style, { transform: `scale(${st[k].scale})`, filter: st[k].filter, opacity: st[k].opacity }));
      bars.forEach((b, k) => (b.firstChild.style.transform = `scaleX(${k <= i ? 1 : 0})`));
      return;
    }
    figs.forEach((f, k) => g.to(f, { ...st[k], duration: 1.2, ease: 'expo.out' }));
    g.to(burst, { opacity: [0.25, 0.55, 0.9][Math.min(i, 2)], scale: [0.7, 0.9, 1.25][Math.min(i, 2)], duration: 1.2, ease: 'expo.out' });
    bars.forEach((b, k) => g.to(b.firstChild, { scaleX: k <= i ? 1 : 0, duration: 0.8, ease: 'expo.out' }));
    if (old) g.to(old, { opacity: 0, y: -16, duration: 0.5, ease: 'expo.out', onComplete: () => old.remove() });
    g.fromTo(node, { opacity: 0, y: 16 }, { opacity: 1, y: 0, duration: 0.9, ease: 'expo.out' });
  };
  const step = (d) => {
    if (Date.now() - lock < 1000) return;
    lock = Date.now();
    go(i + d);
  };
  view.addEventListener('wheel', (e) => {
    if (Math.abs(e.deltaY) < 25) return;
    const d = e.deltaY > 0 ? 1 : -1;
    if ((d > 0 && i === caps.length - 1) || (d < 0 && i === 0)) return;
    e.preventDefault();
    step(d);
  }, { passive: false });
  let sx = null;
  view.addEventListener('touchstart', (e) => (sx = e.touches[0].clientX), { passive: true });
  view.addEventListener('touchend', (e) => {
    if (sx == null) return;
    const dx = sx - e.changedTouches[0].clientX;
    if (Math.abs(dx) > 40) step(dx > 0 ? 1 : -1);
    sx = null;
  });
  view.tabIndex = 0;
  view.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowRight') { e.preventDefault(); step(1); }
    if (e.key === 'ArrowLeft') { e.preventDefault(); step(-1); }
  });
  document.getElementById('next').onclick = () => go(i + 1);
  document.getElementById('prev').onclick = () => go(i - 1);
  const start = () => go(0);
  if (document.readyState === 'complete') start();
  else addEventListener('load', start);
});
