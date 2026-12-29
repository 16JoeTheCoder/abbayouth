// tgbtg raglan: blue and yellow halves with galloping letters, parting onto the overhead shot; a pinned racetrack of
// every photo with speed skew; the horse print up close. Picking a colour turns the page's accent blue or yellow.
import { boot, $, $$, frame, find, chars, pinned, rise, RM, PHONE, idr, p, LOOK, onColour } from './kit.js';

for (const el of $$('[data-p]')) el.textContent = el.dataset.p === 'price' ? idr(p.price) : p[el.dataset.p] || '';
const B = LOOK.colours.blue.photos, Y = LOOK.colours.yellow.photos;
$('#hero .l .ph').append(frame(B[0], '', { eager: true, sizes: '(max-width:760px) 50vw, 30vw' }).firstChild);
$('#hero .r .ph').append(frame(Y[0], '', { eager: true, sizes: '(max-width:760px) 50vw, 30vw' }).firstChild);
$('#hero .under').append(frame(find(/blue-horse-raglan-tee-male-front-overhead/), '', { sizes: '100vw' }).firstChild);
const all = [B[0], Y[1], B[1], Y[3], B[2], Y[2], B[3], Y[0]];
$('#track .strip').append(...all.map((ph) => frame(ph, '', { sizes: '(max-width:760px) 70vw, 28vw' })));
$('#track .of').textContent = String(all.length).padStart(2, '0');
$('#horse .a').append(frame(find(/hip-detail-flash/)).firstChild);
$('#horse .b').append(frame(find(/side-detail-flash/)).firstChild);

const g = await boot();
const { gsap } = g;
const ch = chars($('#hero .ttl'));
onColour((c) => gsap.to(document.body, { '--acc': c.key === 'yellow' ? '#B8931A' : '#2747C9', duration: RM ? 0 : 0.6 }));

if (!RM) {
  // intro: halves slam in from the sides, letters gallop in a loop while the hero is on screen
  gsap.timeline({ defaults: { ease: 'expo.out' } })
    .fromTo('#hero .l', { xPercent: -100 }, { xPercent: 0, duration: 1.1 })
    .fromTo('#hero .r', { xPercent: 100 }, { xPercent: 0, duration: 1.1 }, 0)
    .fromTo(ch, { yPercent: 120 }, { yPercent: 0, duration: 0.9, stagger: 0.03, onComplete: () => (ready = true) }, 0.3);
  // gallop: a small hop runs through the letters, only while the hero is in view
  let ready = false, inView = true;
  const gallop = gsap.timeline({ repeat: -1, repeatDelay: 0.6, paused: true }).to(ch, { y: -14, duration: 0.16, ease: 'power2.out', stagger: { each: 0.05, repeat: 1, yoyo: true } });
  g.ST.create({ trigger: '#hero', start: 'top bottom', end: 'bottom top', onToggle: (s) => { inView = s.isActive; inView && ready ? gallop.play() : gallop.pause(); } });
  gsap.delayedCall(1.6, () => inView && gallop.play());

  // scroll: the halves part onto the overhead shot
  pinned(g, '#hero', (tl) => {
    tl.to('#hero .l', { xPercent: -100, duration: 1 }, 0)
      .to('#hero .r', { xPercent: 100, duration: 1 }, 0)
      .fromTo('#hero .under img', { scale: 1.25 }, { scale: 1, duration: 1 }, 0)
      .to('#hero .ttl, #hero .meta', { autoAlpha: 0, duration: 0.4 }, 0.3)
      .to('#hero .under-t', { opacity: 1, duration: 0.3 }, 0.6);
  }, { len: 1.1, plen: 0.9 });

  // racetrack: the strip runs left as you scroll; speed leans the photos
  const strip = $('#track .strip');
  const dist = () => Math.max(0, strip.scrollWidth - innerWidth + parseFloat(getComputedStyle(strip).paddingLeft));
  const skew = gsap.quickTo('#track .strip .ph', 'skewX', { duration: 0.4, ease: 'power3' });
  const n = $('#track .n');
  const tl = pinned(g, '#track', (t) => t.to(strip, { x: () => -dist(), duration: 1 }), { len: 2.2, plen: 2.2, scrub: 0.8 });
  g.ST.create({ trigger: '#track', start: 'top top', end: () => '+=' + innerHeight * 2.2, onUpdate: (s) => { skew(gsap.utils.clamp(-10, 10, s.getVelocity() / -250)); n.textContent = String(1 + Math.round(s.progress * (all.length - 1))).padStart(2, '0'); }, onLeave: () => skew(0), onLeaveBack: () => skew(0) });

  // horse close-ups open from their middles
  for (const [i, el] of $$('#horse .ph').entries()) gsap.fromTo(el, { clipPath: 'inset(50% 0 50% 0)' }, { clipPath: 'inset(0% 0 0% 0)', ease: 'none', scrollTrigger: { trigger: '#horse', start: `top ${80 - i * 10}%`, end: 'center 60%', scrub: 0.5 } });
  rise(g, ['#horse h2', '#horse .note', '#buy .info']);
}
