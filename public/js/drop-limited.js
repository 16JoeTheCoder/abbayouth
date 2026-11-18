// Template: limited. Blurred hero + countdown; at open the image sharpens and the count turns into "N left".
import { D, h, picture, productPanel, trySceneThen, stamp, countdown, pad, now } from './shop-common.js';

const drop = D.drop;
document.title = `${drop.name} · AbbaYouth XYZ shop`;
const view = document.getElementById('view');
const panelEl = document.getElementById('panel');
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
if (drop.state === 'soldout' || drop.state === 'archived') view.append(stamp());

trySceneThen(drop, view, () => {
  document.getElementById('zoom').append(picture(drop.images.hero, { sizes: '(min-width:760px) 60vw, 100vw', max: 2400, eager: true }));
});

const img = document.getElementById('limg');
const burst = document.getElementById('burst');
const setLive = (live, animate) => {
  const to = live ? { filter: 'blur(0px) brightness(1)', scale: 1 } : { filter: 'blur(16px) brightness(.55)', scale: 1.06 };
  const g = window.gsap;
  if (g && animate && !reduce) {
    g.to(img, { ...to, duration: 1.4, ease: 'expo.out' });
    g.to(burst, { opacity: live ? 0.85 : 0.3, duration: 1.4, ease: 'expo.out' });
  } else {
    img.style.filter = to.filter;
    img.style.transform = `scale(${to.scale})`;
    burst.style.opacity = live ? 0.85 : 0.3;
  }
};

let panel;
if (drop.state === 'upcoming') {
  setLive(false);
  const cd = h('div.cd', { 'aria-live': 'off' });
  const box = h('div', h('div', { style: { fontSize: '15px', marginBottom: '12px' } }, 'opens in'), cd);
  panelEl.prepend(box);
  const holder = h('div', { style: { display: 'flex', flexDirection: 'column', gap: '22px' } });
  panelEl.append(holder);
  panel = productPanel(drop, holder);
  const tick = () => {
    const left = drop.opens_at - now();
    if (left <= 0) {
      // Open: sharpen the image and flip to stock. Reload for fresh stock from the server.
      setLive(true, true);
      const g = window.gsap;
      if (g && !reduce) g.to(box, { opacity: 0, y: -16, duration: 0.6, ease: 'expo.out', onComplete: () => location.reload() });
      else location.reload();
      return;
    }
    cd.replaceChildren(...countdown(left).map(([v, l]) => h('div', h('div.v.num', pad(v)), h('div.dim', { style: { marginTop: '6px', fontSize: '14px' } }, l))));
    setTimeout(tick, 1000);
  };
  tick();
} else {
  setLive(false);
  panel = productPanel(drop, panelEl);
  addEventListener('load', () => setLive(true, true));
  if (document.readyState === 'complete') setLive(true, true);
}
