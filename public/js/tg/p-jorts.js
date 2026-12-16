// tgbtg jorts: the letters drop onto a full-length shot; a viewfinder that zooms from the whole outfit down to the
// jorts with a live zoom readout; cream and charcoal halves sliding in from opposite ends. Scrubbed, so it reverses.
import { boot, $, $$, frame, find, chars, pinned, rise, RM, PHONE, idr, p, LOOK, photoName } from './kit.js';

for (const el of $$('[data-p]')) el.textContent = el.dataset.p === 'price' ? idr(p.price) : p[el.dataset.p] || '';
const CR = LOOK.colours.cream.photos, CH = LOOK.colours.charcoal.photos;
const full = (x) => photoName(x); // the uncropped full-body shot of a crop entry
$('#hero .shot').append(frame(full(CR[0]), '', { eager: true, sizes: '(max-width:760px) 92vw, 50svh' }).firstChild);
$('#zoom .vf .ph').append(frame(full(CR[0]), '', { sizes: '(max-width:760px) 100vw, 60svh' }).firstChild);
$('#two .a .ph').append(frame(CR[1], '', { sizes: '(max-width:760px) 100vw, 50vw' }).firstChild);
$('#two .b .ph').append(frame(CH[0], '', { sizes: '(max-width:760px) 100vw, 50vw' }).firstChild);

const g = await boot();
const { gsap } = g;
const big = chars($('#hero .ttl .big'));
const zx = $('#zoom .zx');
if (!RM) {
  // intro: letters drop from above and land with a bounce, one after another
  gsap.timeline()
    .fromTo('#hero .shot', { clipPath: 'inset(50% 0 50% 0)' }, { clipPath: 'inset(0% 0 0% 0)', duration: 1.1, ease: 'expo.inOut' })
    .fromTo(big, { yPercent: -260, rotation: (i) => (i % 2 ? 14 : -14) }, { yPercent: 0, rotation: 0, duration: 1, ease: 'bounce.out', stagger: 0.09 }, 0.5)
    .fromTo('#hero .ttl .sm, #hero .meta', { autoAlpha: 0, y: 20 }, { autoAlpha: 1, y: 0, duration: 0.7, ease: 'expo.out' }, 1.1);
  pinned(g, '#hero', (tl) => {
    tl.to(big, { x: (i) => (i - (big.length - 1) / 2) * (PHONE() ? 10 : 34), rotation: (i) => (i - 2) * 4, duration: 1 }, 0)
      .fromTo('#hero .shot img', { scale: 1 }, { scale: 1.15, duration: 1 }, 0);
  }, { len: 0.9, plen: 0.7 });

  // viewfinder: zoom from the whole look to the jorts; the readout counts it
  const o = { z: 1 };
  pinned(g, '#zoom', (tl) => {
    tl.fromTo('#zoom .vf img', { scale: 1 }, { scale: 2.6, duration: 1 }, 0)
      .fromTo(o, { z: 1 }, { z: 2.6, duration: 1, onUpdate: () => (zx.textContent = o.z.toFixed(1) + '×') }, 0)
      .fromTo('#zoom .focus', { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.15 }, 0.8)
      .fromTo('#zoom h2', { autoAlpha: 0, y: 30 }, { autoAlpha: 1, y: 0, duration: 0.25 }, 0.7)
      .fromTo('#zoom .c', { scale: 1.4 }, { scale: 1, duration: 1 }, 0);
  }, { len: 1.5, plen: 1.2 });

  // two colours: halves arrive from opposite ends
  pinned(g, '#two', (tl) => {
    tl.fromTo('#two .a', { clipPath: 'inset(0% 0% 55% 0%)' }, { clipPath: 'inset(0% 0% 0% 0%)', duration: 1 }, 0)
      .fromTo('#two .b', { clipPath: 'inset(55% 0% 0% 0%)' }, { clipPath: 'inset(0% 0% 0% 0%)', duration: 1 }, 0)
      .fromTo('#two .ph img', { scale: 1.2 }, { scale: 1, duration: 1 }, 0)
      .fromTo('#two .mid', { scale: 0.6, autoAlpha: 0 }, { scale: 1, autoAlpha: 1, duration: 0.5 }, 0.5);
  }, { len: 1.1, plen: 0.9 });
  rise(g, '#buy .info');
} else zx.textContent = '2.6×';
