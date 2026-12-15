// tgbtg longsleeve: the two colour codes scramble in and slide past each other; a compare slider (drag it, or let the
// scroll move it) between brown 9017 and navy 2808; a stack of layers peeling off while the sleeve text runs down the side.
import { boot, $, $$, frame, find, chars, scramble, pinned, rise, RM, idr, p, LOOK, onColour } from './kit.js';

for (const el of $$('[data-p]')) el.textContent = el.dataset.p === 'price' ? idr(p.price) : p[el.dataset.p] || '';
const BR = LOOK.colours['brown 9017'].photos, NV = LOOK.colours['navy 2808'].photos;
$('#hero .a').append(frame(BR[0], '', { eager: true, sizes: '(max-width:760px) 50vw, 30vw' }).firstChild);
$('#hero .b').append(frame(NV[0], '', { eager: true, sizes: '(max-width:760px) 50vw, 30vw' }).firstChild);
$('#cmp .bot').append(frame(NV[2], '', { sizes: '(max-width:760px) 100vw, 60vw' }).firstChild);
$('#cmp .top').append(frame(BR[0], '', { sizes: '(max-width:760px) 100vw, 60vw' }).firstChild);
const layers = [find(/navy-2808-layered-longsleeve-tee-sleeve-text-detail/), find(/navy-and-white-layered-longsleeve-tee-sleeve-text/), BR[1], NV[4]];
$('#layers .stack').append(...layers.map((ph) => frame(ph, '', { sizes: '(max-width:760px) 80vw, 40vw' })));

const g = await boot();
const { gsap } = g;
onColour((c) => gsap.to(document.body, { '--acc': c.key.startsWith('navy') ? '#8E9CC8' : '#D79A6A', duration: RM ? 0 : 0.6 }));
const ch = chars($('#hero .ttl'));

// compare: one value drives the split, from the scroll or from a drag/arrow keys
const stage = $('#cmp .stage'), knob = $('#cmp .knob');
const setX = (v) => stage.style.setProperty('--x', `${gsap.utils.clamp(0, 100, v)}%`);
knob.addEventListener('keydown', (e) => { if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return; e.preventDefault(); setX(parseFloat(stage.style.getPropertyValue('--x') || 50) + (e.key === 'ArrowLeft' ? -5 : 5)); });
if (window.Draggable) Draggable.create(document.createElement('div'), { trigger: knob, type: 'x', onDrag() { const r = stage.getBoundingClientRect(); setX(((this.pointerX - r.left) / r.width) * 100); } });

if (!RM) {
  // intro: both codes scramble into place, the photos rise
  for (const el of $$('#hero .num')) { const s = scramble(el, el.textContent); gsap.to(s.o, { t: 1, duration: 1.4, ease: 'power2.out', onUpdate: s.run }); }
  gsap.timeline({ defaults: { ease: 'expo.out' } })
    .fromTo('#hero .ph', { yPercent: 30, autoAlpha: 0 }, { yPercent: 0, autoAlpha: 1, duration: 1.2, stagger: 0.12 })
    .fromTo(ch, { yPercent: 110, autoAlpha: 0 }, { yPercent: 0, autoAlpha: 1, duration: 0.9, stagger: 0.02 }, 0.4);
  pinned(g, '#hero', (tl) => {
    tl.to('#hero .n1', { xPercent: 40, duration: 1 }, 0)
      .to('#hero .n2', { xPercent: -40, duration: 1 }, 0)
      .to('#hero .a', { yPercent: -12, duration: 1 }, 0)
      .to('#hero .b', { yPercent: 8, duration: 1 }, 0);
  }, { len: 0.9, plen: 0.7 });

  const o = { x: 88 };
  pinned(g, '#cmp', (tl) => tl.fromTo(o, { x: 88 }, { x: 12, duration: 1, onUpdate: () => setX(o.x) }), { len: 1.4, plen: 1.2 });

  // layers: each photo peels up off the one below; the counter follows
  const ph = $$('#layers .stack .ph'), n = $('#layers .n');
  pinned(g, '#layers', (tl) => {
    ph.slice(0, -1).forEach((el, i) => tl.fromTo(el, { clipPath: 'inset(0% 0% 0% 0%)' }, { clipPath: 'inset(0% 0% 100% 0%)', duration: 1, onUpdate() { n.textContent = String(i + (this.progress() > 0.5 ? 2 : 1)).padStart(2, '0'); } }, i));
    tl.fromTo('#layers .vm p', { yPercent: 0 }, { yPercent: -50, duration: ph.length - 1 }, 0)
      .fromTo('#layers .txt > *', { y: 40, autoAlpha: 0 }, { y: 0, autoAlpha: 1, stagger: 0.1, duration: 0.4 }, 0);
  }, { len: 2.4, plen: 2 });
  // the stack paints in reverse so the first photo is on top
  ph.forEach((el, i) => (el.style.zIndex = ph.length - i));
  rise(g, '#buy .info');
} else $$('#layers .stack .ph').forEach((el, i, a) => (el.style.zIndex = a.length - i));
