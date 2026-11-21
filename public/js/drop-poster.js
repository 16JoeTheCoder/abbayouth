// Template: poster. One big image, the drop name set huge, a slow expo-out reveal.
import { D, h, picture, productPanel, trySceneThen, stamp } from './shop-common.js';

const drop = D.drop;
document.title = `${drop.name} · AbbaYouth XYZ shop`;
const view = document.getElementById('view');
productPanel(drop, document.getElementById('panel'));
if (drop.state === 'soldout' || drop.state === 'archived') view.append(stamp());

trySceneThen(drop, view, () => {
  document.getElementById('poster').append(picture(drop.images.poster, { sizes: '(min-width:760px) 60vw, 100vw', max: 2400, eager: true }));
  const ttl = document.getElementById('ttl');
  ttl.append(h('div.h', { 'data-ac': '' }, drop.copy.tagline ? drop.name : drop.name), drop.copy.tagline ? h('p.body', { 'data-ac': '', style: { marginTop: '12px', maxWidth: '40ch' } }, drop.copy.tagline) : null);
  if (drop.images.detail) view.append(h('div', { style: { position: 'absolute', right: '24px', top: '24px', width: '28%', aspectRatio: '3/4', zIndex: 4, overflow: 'hidden' } }, picture(drop.images.detail, { sizes: '20vw', max: 960 })));
  const run = () => {
    const g = window.gsap;
    if (!g || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    g.from('#poster img', { scale: 1.12, duration: 2.2, ease: 'expo.out' });
    g.from('#ttl > *', { yPercent: 40, opacity: 0, duration: 1.4, ease: 'expo.out', stagger: 0.1 });
  };
  if (document.readyState === 'complete') run();
  else addEventListener('load', run);
});
