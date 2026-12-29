// tgbtg cap: a camera flash on the front shot with a frame counter; a turntable from front to back read off a dial;
// the cap worn with the rest of the drop, each linking to that piece.
import { boot, $, $$, h, img, frame, find, chars, pinned, rise, RM, idr, p, LOOK, drop, P } from './kit.js';

for (const el of $$('[data-p]')) el.textContent = el.dataset.p === 'price' ? idr(p.price) : p[el.dataset.p] || '';
const C = LOOK.colours[''].photos;
$('#hero .shot').append(frame(C[0], '', { eager: true, sizes: '(max-width:760px) 80vw, 45svh' }).firstChild);
$('#spin .fr').append(frame(C[0], '', { sizes: '(max-width:760px) 70vw, 40svh' }).firstChild);
$('#spin .bk').append(frame(C[1], '', { sizes: '(max-width:760px) 70vw, 40svh' }).firstChild);
const ticks = $('#spin .ticks');
for (let a = 0; a < 360; a += 10) {
  const r = (a * Math.PI) / 180, k = a % 90 === 0, r1 = 190, r2 = k ? 166 : 178;
  ticks.insertAdjacentHTML('beforeend', `<line ${k ? 'class="k" ' : ''}x1="${200 + r1 * Math.sin(r)}" y1="${200 - r1 * Math.cos(r)}" x2="${200 + r2 * Math.sin(r)}" y2="${200 - r2 * Math.cos(r)}"/>`);
}
// worn with: the cap in other looks, linking to the piece in each photo
const has = (s) => P.find((x) => x.slug === s);
const pairs = [
  [C[3], 'tee', 'with the white tee'],
  [C[2], 'longsleeve', 'with the navy longsleeve'],
  [{ n: 'white-gooddeeds-crossword-tee-with-navy-cap-male-back-full-body', pos: '50% 84%', z: 1.9 }, 'jorts', 'with the charcoal jorts'],
].filter(([, s]) => has(s));
$('#pairs .grid').append(...pairs.map(([ph, s, t]) => h('a', { href: `/aboveall/${drop.slug}/${s}` }, h('div.ph', img(ph, { sizes: '(max-width:760px) 64vw, 30vw', alt: t })), h('b', has(s).name), h('span', t))));

const g = await boot();
const { gsap } = g;
const ch = chars($('#hero .ttl'));
const deg = $('#spin .deg'), fr = $('#hero .frame b');
if (!RM) {
  // intro: flash, then the title widens behind the photo
  gsap.timeline()
    .set('#hero .flash', { opacity: 1 })
    .to('#hero .flash', { opacity: 0, duration: 0.9, ease: 'power2.out' }, 0.15)
    .fromTo('#hero .shot', { scale: 1.08 }, { scale: 1, duration: 1.4, ease: 'expo.out' }, 0.15)
    .fromTo(ch, { yPercent: 100, autoAlpha: 0 }, { yPercent: 0, autoAlpha: 1, stagger: 0.03, duration: 1, ease: 'expo.out' }, 0.3);
  // scroll: the photo steps back, the title opens up, the frame counter ticks (flashing again at each frame)
  let last = 1;
  pinned(g, '#hero', (tl) => {
    tl.fromTo('#hero .ttl', { '--w': 90 }, { '--w': 125, scale: 1.08, duration: 1 }, 0)
      .fromTo('#hero .shot', { scale: 1 }, { scale: 0.82, duration: 1, onUpdate() { const f = 1 + Math.floor(this.progress() * 3.99); if (f !== last) { last = f; fr.textContent = String(f).padStart(2, '0'); gsap.fromTo('#hero .flash', { opacity: 0.5 }, { opacity: 0, duration: 0.4, overwrite: true }); } } }, 0);
  }, { len: 1, plen: 0.8 });

  // turntable: the front narrows to its edge, the back opens out of it; the dial turns with it
  pinned(g, '#spin', (tl) => {
    tl.fromTo('#spin .fr', { scaleX: 1 }, { scaleX: 0, duration: 0.5, ease: 'power1.in' }, 0)
      .fromTo('#spin .bk', { scaleX: 0 }, { scaleX: 1, duration: 0.5, ease: 'power1.out' }, 0.5)
      .fromTo('#spin .ticks', { rotation: 0 }, { rotation: 180, svgOrigin: '200 200', duration: 1 }, 0)
      .fromTo('#spin h2', { autoAlpha: 0, y: 30 }, { autoAlpha: 1, y: 0, duration: 0.3 }, 0.1);
    tl.eventCallback('onUpdate', () => (deg.textContent = Math.round(tl.progress() * 180) + '°'));
  }, { len: 1.4, plen: 1.1 });
  rise(g, ['#pairs h2', ...$$('#pairs a'), '#buy .info']);
} else gsap.set('#spin .fr', { autoAlpha: 0 });
