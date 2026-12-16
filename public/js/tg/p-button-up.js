// tgbtg button up: pinstripe blinds open onto the shirt; "season the world" runs along a wave while a fish swims it;
// two doors (blue and maroon) open onto the fish close-ups. All scroll tweens scrub, so they rewind on the way up.
import { boot, $, $$, h, frame, find, chars, pinned, rise, RM, PHONE, idr, p, LOOK } from './kit.js';

for (const el of $$('[data-p]')) el.textContent = el.dataset.p === 'price' ? idr(p.price) : p[el.dataset.p] || '';
const BL = LOOK.colours.blue.photos, MA = LOOK.colours.maroon.photos;
$('#hero .shot').append(frame(BL[0], '', { eager: true, sizes: '100vw' }).firstChild);
const N = PHONE() ? 8 : 16;
const blinds = $('#hero .blinds');
blinds.style.setProperty('--n', N);
for (let i = 0; i < N; i++) blinds.append(h('i'));
$('#season .l').append(frame(find(/blue-pinstripe-button-up-shirt-season-the-world-back-female-full/)).firstChild);
$('#season .r').append(frame(find(/maroon-pinstripe-button-up-shirt-season-the-world-back-male-full/)).firstChild);
$('#doors .f1').append(frame(find(/white-fish-graphic-male-side/)).firstChild);
$('#doors .f2').append(frame(find(/pink-fish-graphic-male-closeup/)).firstChild);
$('#doors .l').append(frame(BL[0], '', { sizes: '50vw' }).firstChild);
$('#doors .r').append(frame(MA[0], '', { sizes: '50vw' }).firstChild);

const g = await boot();
const { gsap } = g;
const ch = chars($('#hero .ttl'));
const strips = $$('#hero .blinds i');
const origin = (i) => (i % 2 ? '50% 0%' : '50% 100%');
if (RM) gsap.set(strips, { scaleY: 0 });
else {
  // intro: the stripes lift away from the middle outwards, alternating up and down
  gsap.timeline({ defaults: { ease: 'expo.inOut' } })
    .fromTo(strips, { scaleY: 1, transformOrigin: origin }, { scaleY: 0, duration: 1.2, stagger: { each: 0.04, from: 'center' } })
    .fromTo(ch, { yPercent: 110, autoAlpha: 0 }, { yPercent: 0, autoAlpha: 1, duration: 0.9, stagger: 0.025, ease: 'expo.out' }, 0.6);
  pinned(g, '#hero', (tl) => {
    tl.fromTo('#hero .shot img', { scale: 1.12 }, { scale: 1, duration: 1 }, 0)
      .to('#hero .cap', { yPercent: -30, autoAlpha: 0.2, duration: 1 }, 0);
  }, { len: 0.9, plen: 0.7 });

  // season the world: the words slide along the wave, the fish swims it, the back prints drift
  pinned(g, '#season', (tl) => {
    tl.fromTo('#season textPath', { attr: { startOffset: '0%' } }, { attr: { startOffset: '-60%' }, duration: 1 }, 0)
      .fromTo('#season .fish', { autoAlpha: 1 }, { motionPath: { path: '#wv', align: '#wv', alignOrigin: [0.5, 0.5], autoRotate: true, start: 0.08, end: 0.92 }, duration: 1, immediateRender: true }, 0)
      .fromTo('#season .ph.l', { yPercent: 10 }, { yPercent: -8, duration: 1 }, 0)
      .fromTo('#season .ph.r', { yPercent: -8 }, { yPercent: 10, duration: 1 }, 0);
  }, { len: 1.8, plen: 1.4 });

  // doors: blue swings left, maroon swings right, the fish close-ups step forward
  pinned(g, '#doors', (tl) => {
    tl.to('#doors .door.l', { rotationY: -100, duration: 1 }, 0)
      .to('#doors .door.r', { rotationY: 100, duration: 1 }, 0)
      .fromTo('#doors .inside', { scale: 0.82, autoAlpha: 0.3 }, { scale: 1, autoAlpha: 1, duration: 1 }, 0);
  }, { len: 1.3, plen: 1 });
  rise(g, '#buy .info');
}
// fish sits on the path from the start, also with reduced motion
if (RM) gsap.set('#season .fish', { motionPath: { path: '#wv', align: '#wv', alignOrigin: [0.5, 0.5], autoRotate: true, start: 0.5, end: 0.5 } });
