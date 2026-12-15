// tgbtg tee: one tee, three prints. Cards dealt and spread, a ring of words around the back print,
// a crossword that opens onto the white tee, and worship filling in. Every scroll tween is scrubbed, so it reverses.
import { boot, $, $$, h, frame, find, chars, pinned, rise, RM, PHONE, idr, p, onColour, setColour } from './kit.js';

const LEAD = [find(/jesus-at-the-center-tee-male-back-closeup/), find(/worship-tee-green-graphic-male-front/), find(/gooddeeds-crossword-tee-male-front-full/)];
const KEYS = ['black jesus', 'black worship', 'white crossword'];
for (const el of $$('[data-p]')) el.textContent = el.dataset.p === 'price' ? idr(p.price) : p[el.dataset.p] || '';

// hero cards
const deck = $('#hero .deck');
const cards = LEAD.map((ph, i) => { const c = frame(ph, 'card', { eager: true, sizes: '(max-width:760px) 60vw, 36svh' }); c.style.zIndex = i === 1 ? 3 : 2; deck.append(c); return c; });
// ring + crossword + worship photos
$('#ring .disc').append(frame(find(/jesus-at-the-center-tee-female-back-full/)).firstChild);
$('#xw .shot').append(frame(find(/gooddeeds-crossword-tee-male-back-seated/)).firstChild);
$('#wor .a').append(frame(find(/worship-tee-green-graphic-male-front/)).firstChild);
$('#wor .b').append(frame(find(/worship-tee-green-graphic-female-front/)).firstChild);
const [cx, cy] = PHONE() ? [5, 7] : [6, 9];
const cellsBox = $('#xw .cells');
cellsBox.style.setProperty('--cx', cx); cellsBox.style.setProperty('--cy', cy);
const WORDS = { [`${Math.floor(cy / 2) - 1}`]: 'good', [`${Math.floor(cy / 2) + 1}`]: 'deeds' };
const cells = [];
for (let y = 0; y < cy; y++) for (let x = 0; x < cx; x++) {
  const w = WORDS[y];
  const off = w ? Math.floor((cx - w.length) / 2) : 0;
  const ch = w && x >= off && x < off + w.length ? w[x - off] : '';
  const k = !ch && (x * 5 + y * 3) % 7 === 0;
  const c = h('div.cell' + (k ? '.k' : ''), h('span', ch));
  cells.push(c); cellsBox.append(c);
}
// clicking a card picks that print in the buy block
cards.forEach((c, i) => c.addEventListener('click', () => { setColour(KEYS[i]); document.getElementById('buy').scrollIntoView({ behavior: RM ? 'auto' : 'smooth' }); }));

const g = await boot();
const { gsap } = g;
const title = $('#hero .ttl');
const ch = chars(title);
if (RM) {
  gsap.set(cards, { x: (i) => (i - 1) * (PHONE() ? 110 : 260), rotation: (i) => (i - 1) * 6 });
} else {
  // intro: dealt from below into a fan
  const fan = (i) => ({ x: (i - 1) * (PHONE() ? 70 : 120), rotation: (i - 1) * 8, y: Math.abs(i - 1) * 14 });
  gsap.timeline({ defaults: { ease: 'expo.out' } })
    .fromTo(cards, { y: () => innerHeight, rotation: (i) => (i - 1) * 30 }, { ...{ x: (i) => fan(i).x, rotation: (i) => fan(i).rotation, y: (i) => fan(i).y }, duration: 1.3, stagger: 0.12 })
    .fromTo(ch, { yPercent: 110, autoAlpha: 0 }, { yPercent: 0, autoAlpha: 1, duration: 1, stagger: 0.025 }, 0.35);

  g.mm.add('(min-width:761px)', () => {
    pinned(g, '#hero', (tl) => {
      const w = cards[0].offsetWidth;
      tl.to(cards, { x: (i) => (i - 1) * w * 1.1, rotation: 0, y: 0, duration: 1 }, 0)
        .to('#hero .names span', { opacity: 1, duration: 0.3, stagger: 0.1 }, 0.6)
        .to(title, { scale: 0.55, transformOrigin: '0% 100%', duration: 1 }, 0);
    }, { len: 1.2 });
  });
  g.mm.add('(max-width:760px)', () => {
    pinned(g, '#hero', (tl) => {
      tl.to(cards, { x: (i) => (i - 1) * innerWidth * 0.3, rotation: (i) => (i - 1) * 4, scale: 0.86, duration: 1 }, 0).to(title, { scale: 0.7, transformOrigin: '0% 100%', duration: 1 }, 0);
    }, { plen: 0.8 });
  });

  // ring: the photo opens out of a small circle while the words turn around it
  pinned(g, '#ring', (tl) => {
    tl.fromTo('#ring .disc', { clipPath: 'circle(22% at 50% 50%)' }, { clipPath: 'circle(50% at 50% 50%)', duration: 1 }, 0)
      .fromTo('#ring .disc img', { scale: 1.6 }, { scale: 1, duration: 1 }, 0)
      .fromTo('#ring .rt', { rotation: -40, scale: 0.72 }, { rotation: 160, scale: 1, duration: 1 }, 0)
      .fromTo('#ring .txt > *', { y: 40, autoAlpha: 0 }, { y: 0, autoAlpha: 1, stagger: 0.08, duration: 0.3 }, 0.15);
  });

  // crossword: letters drop into place, then every square flips away onto the white tee
  pinned(g, '#xw', (tl) => {
    const lettered = cells.filter((c) => c.textContent);
    tl.fromTo(lettered.map((c) => c.firstChild), { scale: 0, rotation: -20 }, { scale: 1, rotation: 0, stagger: 0.04, duration: 0.25, ease: 'back.out(2)' }, 0)
      .fromTo('#xw .txt > *', { y: 40, autoAlpha: 0 }, { y: 0, autoAlpha: 1, stagger: 0.08, duration: 0.25 }, 0)
      .to(cells, { rotationX: 90, autoAlpha: 0, duration: 0.3, stagger: { each: 0.012, from: 'random' } }, 0.55);
  }, { len: 1.8, plen: 1.4 });

  // worship: the outline fills in green as it crosses the screen; the photos drift apart
  gsap.fromTo('#wor .word .f', { clipPath: 'inset(0 100% 0 0)' }, { clipPath: 'inset(0 0% 0 0)', ease: 'none', scrollTrigger: { trigger: '#wor', start: 'top 70%', end: 'center 45%', scrub: 0.5 } });
  gsap.fromTo('#wor .a', { y: 60, rotation: -4 }, { y: -40, rotation: -2, ease: 'none', scrollTrigger: { trigger: '#wor', start: 'top bottom', end: 'bottom top', scrub: 0.5 } });
  gsap.fromTo('#wor .b', { y: 100, rotation: 4 }, { y: -20, rotation: 2, ease: 'none', scrollTrigger: { trigger: '#wor', start: 'top bottom', end: 'bottom top', scrub: 0.5 } });
  rise(g, '#buy .info');
}
// the buy block's print switch shows that print in the hero too (front card)
onColour((c) => { const i = KEYS.indexOf(c.key); cards.forEach((el, j) => (el.style.zIndex = j === i ? 4 : 2)); });
