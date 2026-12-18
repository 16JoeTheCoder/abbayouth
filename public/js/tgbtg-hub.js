// aboveall Drop 01 (TGBTG): pre-GSAP section reorder, 6-chapter ESV scripture arc, pinned hero,
// image-led tiles, velocity marquee, pinned lookbook with direct-flash shutter pop, desktop Lenis.
// Every section query is null-guarded so Admin / MCP can hide any section cleanly with zero errors.
import { D, h, idr } from './shop-common.js';
import { menu } from './tg/menu.js';
import { LOOKS, GROUP, img, coloursOf, leadPhoto } from './tg/looks.js';
import { ready, chars, blast, rise, frames, refreshOnLoad, RM, PHONE, HOVER } from './tg/core.js';

// ---------------- 0. Pre-GSAP DOM reorder matching SSR data-order (prevents ScrollTrigger pin offsets)
const mainEl = document.getElementById('main');
if (mainEl) {
  const secs = [...mainEl.querySelectorAll(':scope > [data-section]')];
  secs.sort((a, b) => (Number(a.dataset.order ?? 999) - Number(b.dataset.order ?? 999)));
  for (const s of secs) {
    s.style.order = '';
    mainEl.appendChild(s);
  }
  mainEl.classList.add('sorted');
}

// ---------------- 1. First-visit skippable manifesto curtain (once per session, skipped in preview / RM)
const curtain = document.getElementById('aa-curtain');
if (curtain && !D.preview && !RM) {
  let seen = false;
  try { seen = sessionStorage.getItem('aa.curtain') === '1'; } catch {}
  if (!seen) {
    curtain.hidden = false;
    try { sessionStorage.setItem('aa.curtain', '1'); } catch {}
    let closed = false;
    const dismiss = () => {
      if (closed) return;
      closed = true;
      const g = window.gsap;
      if (g) {
        g.to(curtain, { clipPath: 'inset(0 0 100% 0)', duration: 0.65, ease: 'expo.inOut', onComplete: () => { curtain.hidden = true; } });
      } else {
        curtain.hidden = true;
      }
    };
    document.getElementById('aa-curtain-skip')?.addEventListener('click', dismiss);
    addEventListener('keydown', (e) => { if (e.key === 'Escape') dismiss(); }, { once: true });
    setTimeout(dismiss, 1450);
  }
}

const all = [...(D.live || []), ...(D.upcoming || [])];
const hub = all.filter((d) => d.copy?.hub);
const others = all.filter((d) => !d.copy?.hub);
const items = hub.flatMap((d) => d.products.map((p) => ({ p, d })));
const ONLINE = hub.some((d) => d.online !== false && d.state === 'live');
const date = (t) => new Date(t).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).toLowerCase();

// ---------------- 2. Hero (null-guarded)
const hf = document.getElementById('hhf');
if (hf) hf.append(img(GROUP, { eager: true, sizes: '(max-width:760px) 100vw, 67svh', alt: 'Four models wearing aboveall drop 01, to god be the glory' }));
const flyPhotos = [
  'white-and-blue-horse-raglan-tee-female-front-closeup-flash',
  'blue-pinstripe-button-up-shirt-season-the-world-back-male-closeup',
  'navy-2808-layered-longsleeve-tee-sleeve-text-detail-flash',
  'navy-tgbtg-cap-male-front-closeup-flash',
];
const fly = document.getElementById('fly');
if (fly) for (const n of flyPhotos) fly.append(h('div.fp', img(n, { sizes: '20vw', eager: true })));
const d0 = hub[0];
const hhN = document.getElementById('hh-n');
if (hhN) hhN.textContent = items.length || 6;
const hhState = document.getElementById('hh-state');
if (hhState) {
  hhState.textContent = !d0
    ? 'coming soon'
    : d0.state === 'upcoming'
      ? `${d0.number || 'drop 01'} · opens ${date(d0.opens_at)}`
      : d0.state === 'soldout'
        ? `${d0.number || 'drop 01'} · sold out`
        : d0.online === false
          ? `${d0.number || 'drop 01'} · out now · order in person`
          : `${d0.number || 'drop 01'} · live now`;
}

// ---------------- 3. Tiles (null-guarded)
const tiles = document.getElementById('tiles');
const dropMeta = document.getElementById('drop-meta');
if (dropMeta) dropMeta.textContent = items.length ? (ONLINE ? `${items.length} pieces · stock updates live` : `${items.length} pieces · order in person or at our booth`) : '';
const emptyEl = document.getElementById('empty');
if (!items.length && emptyEl) emptyEl.hidden = false;
if (tiles) {
  items.forEach(({ p, d }, k) => {
    const cols = coloursOf(p);
    const photos = cols.flatMap((c) => c.photos);
    const lead = leadPhoto(p);
    const alt = photos[1] || null;
    const offline = d.online === false;
    const sold = !offline && (d.state === 'soldout' || p.available <= 0);
    const fig = h('figure.fr', lead ? img(lead, { sizes: '(max-width:760px) 100vw, 60vw', alt: p.name }) : h('div.noph', p.name));
    if (alt && HOVER) fig.append(img(alt, { sizes: '(max-width:760px) 100vw, 60vw', cls: 'alt' }));
    const state = d.state === 'upcoming' ? `opens ${date(d.opens_at)}` : offline ? '' : sold ? 'sold out' : p.available <= 5 ? `${p.available} left` : '';
    tiles.append(h(`a.tile.t${k % 7}`, { href: `/aboveall/${d.slug}/${p.slug}`, 'data-sold': String(sold) },
      fig,
      h('div.tmeta',
        h('span.tn.num', String(k + 1).padStart(2, '0')),
        h('span.tname.disp', p.name),
        h('span.tprice.num', idr(p.price)),
        h('span.tdots', cols.map((c) => h('i', { style: { background: c.hex }, title: c.name }))),
        state ? h('span.tstate', state) : null,
        p.subtitle ? h('span.tsub', p.subtitle) : null,
        p.description ? h('p.tdesc', p.description) : null)));
  });
}

// ---------------- 4. Price list (null-guarded)
const rows = document.getElementById('rows');
const listEl = document.getElementById('list');
if (!items.length && listEl) listEl.hidden = true;
if (rows) {
  items.forEach(({ p, d }, k) => {
    const cols = coloursOf(p);
    const lead = leadPhoto(p);
    const names = cols.map((c) => c.name).join(', ');
    rows.append(h('li', h('a', { href: `/aboveall/${d.slug}/${p.slug}` },
      h('span.rn.num', String(k + 1).padStart(2, '0')),
      h('span.rim', lead ? img(lead, { sizes: '72px', alt: '' }) : null),
      h('span.rname', p.name, h('small', names || p.subtitle || '')),
      h('p.rdesc', p.description || p.subtitle || ''),
      h('span.rp.num', idr(p.price), h('span.tdots', cols.map((c) => h('i', { style: { background: c.hex }, title: c.name })))),
      h('span.ra', { 'aria-hidden': 'true' }, '→'))));
  });
}

// ---------------- 5. How to get it (null-guarded)
const stepsEl = document.getElementById('steps');
const howGo = document.getElementById('how-go');
if (ONLINE) {
  if (stepsEl) {
    stepsEl.replaceChildren(
      h('li', h('b', '01'), h('span', 'pick your pieces'), h('small', 'add them to your bag, then check out with your name, whatsapp and email.')),
      h('li', h('b', '02'), h('span', 'pay within 60 min'), h('small', { 'data-c': 'shop.payment' }, 'qris or bank transfer')),
      h('li', h('b', '03'), h('span', 'pick up'), h('small', { 'data-c': 'shop.pickup' }, 'at church, after payment is approved')));
  }
  if (howGo) howGo.replaceChildren(h('a.how-find', { href: '/aboveall/find' }, 'find my order ', h('span', { 'aria-hidden': 'true' }, '→')));
} else if (D.manager && howGo) {
  howGo.prepend(h('a.how-find', { href: `https://wa.me/${D.manager}?text=${encodeURIComponent('hi! i want to order tgbtg merch')}`, rel: 'noopener', target: '_blank' }, 'message the merch team ', h('span', { 'aria-hidden': 'true' }, '→')));
}

// Other live drops
const moreEl = document.getElementById('more');
const moreRow = document.getElementById('more-row');
if (others.length && moreEl && moreRow) {
  moreEl.hidden = false;
  for (const d of others) moreRow.append(h('a.mcard', { href: `/aboveall/${d.slug}` }, h('span.disp', d.name), h('span.mute', d.number || ''), h('span', '→')));
}

// ---------------- 6. Marquee + Lookbook (null-guarded)
const mq = document.getElementById('mq');
if (mq) {
  const words = (items.length ? items.map(({ p }) => `${p.name} ${idr(p.price)}`) : Object.values(LOOKS).map((l) => l.word));
  const line = () => h('span.mq-line', words.flatMap((w) => [h('span', w), h('i', '✶')]));
  mq.append(line(), line());
}

const track = document.getElementById('track');
if (track) {
  const bySlug = Object.fromEntries(items.map(({ p, d }) => [p.slug, `/aboveall/${d.slug}/${p.slug}`]));
  for (const [slug, L] of Object.entries(LOOKS)) {
    if (slug === 'black-tee' || slug === 'white-tee') continue;
    for (const c of Object.values(L.colours)) {
      const ph = c.photos.find((x) => typeof x === 'string');
      if (!ph) continue;
      const card = h(bySlug[slug] ? 'a.lk' : 'div.lk', bySlug[slug] ? { href: bySlug[slug] } : {}, h('div.lk-im', img(ph, { sizes: '(max-width:760px) 72vw, 30vw', alt: `${L.word}, ${c.name}` })), h('span.lk-c', h('b', L.word), ' ', c.name));
      track.append(card);
    }
  }
}

// ---------------- Helper: safely highlight a phrase inside a leaf blockquote
function wrapPhrase(el, re, cls) {
  if (!el) return null;
  const txt = el.textContent || '';
  const m = re.exec(txt);
  if (!m) return null;
  const before = txt.slice(0, m.index);
  const hit = m[0];
  const after = txt.slice(m.index + hit.length);
  const span = h(`span.${cls}`, hit);
  el.replaceChildren(before, span, after);
  return span;
}

// ---------------- Helper: Desktop-only single-clock Lenis (zero Lenis on touch/mobile)
function bootDesktopLenis(gsap, ST) {
  const isTouch = matchMedia('(pointer: coarse)').matches || innerWidth <= 760;
  if (RM || D.preview || isTouch || window.__ayLenis) return;
  const start = () => {
    if (!window.Lenis || window.__ayLenis) return;
    const lenis = new window.Lenis({ lerp: 0.1, smoothWheel: true, syncTouch: false, autoRaf: false });
    window.__ayLenis = lenis;
    lenis.on('scroll', ST.update);
    gsap.ticker.add((time) => lenis.raf(time * 1000));
    gsap.ticker.lagSmoothing(0);
    for (const a of document.querySelectorAll('a[href^="#"]')) {
      a.addEventListener('click', (e) => {
        const href = a.getAttribute('href');
        if (!href || href.length < 2) return;
        const target = document.querySelector(href);
        if (!target) return;
        e.preventDefault();
        lenis.scrollTo(target, { duration: 1.15, offset: -56 });
      });
    }
  };
  if (window.Lenis) return start();
  const s = document.createElement('script');
  s.src = '/vendor/lenis.min.js';
  s.defer = true;
  s.onload = start;
  document.head.appendChild(s);
}

// ---------------- 7. Motion + 6-Chapter ESV Scripture Choreography
ready().then(({ gsap, ST }) => {
  if (!gsap || !ST) return;
  if (window.SplitText) gsap.registerPlugin(window.SplitText);
  const Split = window.SplitText;
  menu({ gsap, ST, online: ONLINE, eventAt: D.eventAt });
  refreshOnLoad(ST);
  bootDesktopLenis(gsap, ST);

  // Hero intro
  const hhEl = document.getElementById('hh');
  const hhT = document.getElementById('hh-t');
  const lines = [...document.querySelectorAll('.hh-type span')];
  if (hhEl && hhT && !RM) {
    const hc = chars(hhT);
    gsap.from(hc.map((c) => c.firstChild), { yPercent: 110, duration: 1.1, ease: 'expo.out', stagger: 0.05, delay: 0.1 });
    if (hf) gsap.from('.hh-frame', { autoAlpha: 0, duration: 1.2, ease: 'expo.out' });
    if (fly) gsap.from('.fp img', { scale: 1.4, autoAlpha: 0, duration: 1.2, ease: 'expo.out', stagger: 0.08, delay: 0.15 });
  }

  // Highlight key phrases statically even when reduced-motion is enabled
  const veBand = document.getElementById('v-exalted');
  const veQuote = veBand?.querySelector('.v-quote');
  const veHi = wrapPhrase(veQuote, /above every name/i, 'v-hi');

  const vdBand = document.getElementById('v-deeds');
  const vdQuote = vdBand?.querySelector('.v-quote');
  const vdXw = wrapPhrase(vdQuote, /good (?:works|deeds)/i, 'v-xw');

  const vrBand = document.getElementById('v-ready');
  const vrQuote = vrBand?.querySelector('.v-quote');
  let vrRowA = null;
  let vrRowB = null;
  let vrHi = null;
  if (vrQuote) {
    const raw = (vrQuote.textContent || '').trim();
    const comma = raw.indexOf(',');
    if (comma > 0 && comma < raw.length - 4) {
      vrRowA = h('span.vr-row.vr-a', raw.slice(0, comma + 1));
      vrRowB = h('span.vr-row.vr-b', raw.slice(comma + 1).trim());
      vrQuote.replaceChildren(vrRowA, vrRowB);
      vrHi = wrapPhrase(vrRowB, /(?:the )?victory (?:belongs to|rests with) the lord/i, 'v-hi-fire');
    } else {
      vrHi = wrapPhrase(vrQuote, /(?:the )?victory (?:belongs to|rests with) the lord/i, 'v-hi-fire');
    }
  }

  const vcBand = document.getElementById('v-center');
  const vcQuote = vcBand?.querySelector('.v-quote');
  let vcL = null;
  let vcR = null;
  if (vcQuote) {
    const raw = (vcQuote.textContent || '').trim();
    const comma = raw.indexOf(',');
    if (comma > 0 && comma < raw.length - 4) {
      vcL = h('span.vc-l', raw.slice(0, comma + 1) + ' ');
      vcR = h('span.vc-r', raw.slice(comma + 1).trim());
      vcQuote.replaceChildren(vcL, vcR);
    }
  }

  const mm = gsap.matchMedia();
  mm.add({ phone: '(max-width: 760px)', coarse: '(pointer: coarse)', desk: '(min-width: 761px) and (pointer: fine)', rm: '(prefers-reduced-motion: reduce)' }, (c) => {
    const { phone, coarse, rm } = c.conditions;
    const touch = phone || coarse;
    if (rm) return;

    // Hero scrub: desktop pinned show vs mobile/touch compositor-only free-flow scrub (zero pin:true, zero --w)
    if (hhEl) {
      if (touch) {
        const tl = gsap.timeline({ scrollTrigger: { trigger: '#hh', start: 'top top', end: 'bottom top', scrub: true } });
        if (hf) tl.fromTo('.hh-frame', { scale: 0.92 }, { scale: 1.04, ease: 'none' }, 0);
        if (lines.length) tl.fromTo(lines, { yPercent: 0 }, { yPercent: (i) => (i - 1) * 18, ease: 'none' }, 0);
        tl.fromTo('.hh-type', { opacity: 1 }, { opacity: 0.35, ease: 'none' }, 0.25)
          .fromTo('.hh-copy', { y: 0 }, { y: -14, ease: 'none' }, 0);
      } else {
        const out = [[-48, -38], [-46, 40], [48, -36], [46, 42]];
        const tl = gsap.timeline({ scrollTrigger: { trigger: '#hh', start: 'top top', end: '+=120%', scrub: 0.6, pin: true, anticipatePin: 1 } });
        if (hf) tl.fromTo('.hh-frame', { scale: 0.62 }, { scale: 1, ease: 'none' }, 0);
        if (fly) tl.fromTo('.fp', { xPercent: 0, yPercent: 0 }, { xPercent: (i) => out[i][0] * 4, yPercent: (i) => out[i][1] * 4, rotation: (i) => (i % 2 ? 14 : -14), ease: 'none' }, 0);
        if (lines.length) tl.fromTo(lines, { '--w': 100, yPercent: 0 }, { '--w': 125, yPercent: (i) => (i - 1) * 30, ease: 'none' }, 0);
        tl.fromTo('.hh-type', { autoAlpha: 1 }, { autoAlpha: 0.35, ease: 'none' }, 0.3)
          .fromTo('.hh-copy', { y: 0 }, { y: -24, ease: 'none' }, 0);
      }
    }

    // Lookbook: native horizontal swipe rail on phone/touch (zero pin:true), pinned horizontal scroll on desktop (zero forced reflow)
    const lookEl = document.getElementById('look');
    let lookCleanup = null;
    if (lookEl && track && track.children.length) {
      const lbar = document.getElementById('lbar');
      const cards = [...track.querySelectorAll('.lk')];
      if (touch) {
        const rail = track.parentElement || lookEl;
        const prevOverflowX = rail.style.overflowX;
        const prevSnap = rail.style.scrollSnapType;
        const prevOverscroll = rail.style.overscrollBehaviorX;
        rail.style.overflowX = 'auto';
        rail.style.scrollSnapType = 'x mandatory';
        rail.style.overscrollBehaviorX = 'contain';
        cards.forEach((card) => { card.style.scrollSnapAlign = 'start'; });
        let rafId = 0;
        const onRailScroll = () => {
          if (rafId) return;
          rafId = requestAnimationFrame(() => {
            rafId = 0;
            const max = rail.scrollWidth - rail.clientWidth;
            if (lbar) lbar.style.transform = `scaleX(${max > 0 ? rail.scrollLeft / max : 0})`;
          });
        };
        rail.addEventListener('scroll', onRailScroll, { passive: true });
        lookCleanup = () => {
          rail.removeEventListener('scroll', onRailScroll);
          rail.style.overflowX = prevOverflowX;
          rail.style.scrollSnapType = prevSnap;
          rail.style.overscrollBehaviorX = prevOverscroll;
          cards.forEach((card) => { card.style.scrollSnapAlign = ''; });
        };
      } else {
        const dist = () => Math.max(0, track.scrollWidth - innerWidth + 96);
        let lastFlash = -1;
        gsap.fromTo(track, { x: 0 }, {
          x: () => -dist(),
          ease: 'none',
          scrollTrigger: {
            trigger: '#look',
            start: 'top top',
            end: () => '+=' + dist(),
            scrub: 0.6,
            pin: true,
            invalidateOnRefresh: true,
            anticipatePin: 1,
            onUpdate: (s) => {
              if (lbar) gsap.set(lbar, { scaleX: s.progress });
              const idx = Math.min(cards.length - 1, Math.floor(s.progress * cards.length));
              if (idx !== lastFlash && cards[idx]) {
                lastFlash = idx;
                const el = cards[idx];
                el.classList.remove('flash-pop');
                requestAnimationFrame(() => el.classList.add('flash-pop'));
              }
            },
          },
        });
        gsap.utils.toArray('.lk-im img').forEach((im) => gsap.fromTo(im, { xPercent: -8 }, { xPercent: 8, ease: 'none', scrollTrigger: { trigger: '#look', start: 'top top', end: () => '+=' + dist(), scrub: 0.6 } }));
      }
    }

    // --- 01A · v-exalted (Phil 2:9 ESV)
    if (veBand && veQuote) {
      const rule = veBand.querySelector('.v-rule i');
      if (!touch && Split) {
        const sp = Split.create(veQuote, { type: 'lines', mask: 'lines' });
        gsap.from(sp.lines, { yPercent: 105, duration: 0.95, ease: 'expo.out', stagger: 0.08, scrollTrigger: { trigger: veBand, start: 'top 78%', once: true } });
      } else {
        gsap.fromTo(veQuote, { y: 24, opacity: 0.25 }, { y: 0, opacity: 1, ease: 'none', scrollTrigger: { trigger: veBand, start: 'top 90%', end: 'top 45%', scrub: true } });
      }
      const veHis = veBand.querySelectorAll('.v-hi');
      if (veHis.length && !touch) {
        gsap.fromTo(veHis, { '--w': 65 }, { '--w': 125, ease: 'none', scrollTrigger: { trigger: veBand, start: 'top 80%', end: 'bottom 35%', scrub: 0.5 } });
      }
      if (rule) {
        gsap.fromTo(rule, { scaleX: 0 }, { scaleX: 1, ease: 'none', scrollTrigger: { trigger: veBand, start: 'top 75%', end: 'center 45%', scrub: touch ? true : 0.4 } });
      }
    }

    // --- 02A · v-center (Col 1:17 ESV)
    if (vcBand && vcL && vcR) {
      gsap.fromTo(vcL, { xPercent: -6, opacity: 0.65 }, { xPercent: 0, opacity: 1, ease: 'none', scrollTrigger: { trigger: vcBand, start: 'top 82%', end: 'center 48%', scrub: touch ? true : 0.5 } });
      gsap.fromTo(vcR, { xPercent: 6, opacity: 0.65 }, { xPercent: 0, opacity: 1, ease: 'none', scrollTrigger: { trigger: vcBand, start: 'top 82%', end: 'center 48%', scrub: touch ? true : 0.5 } });
    }

    // --- 03A · v-salt (Col 4:6 ESV)
    const vsBand = document.getElementById('v-salt');
    const vsQuote = vsBand?.querySelector('.v-quote');
    if (vsBand && vsQuote) {
      if (touch) {
        gsap.fromTo(vsQuote, { y: 22, opacity: 0.2 }, { y: 0, opacity: 1, ease: 'none', scrollTrigger: { trigger: vsBand, start: 'top 90%', end: 'top 48%', scrub: true } });
      } else if (Split) {
        const sp = Split.create(vsQuote, { type: 'words' });
        gsap.fromTo(sp.words, { clipPath: 'inset(0 100% 0 0)', opacity: 0.25 }, {
          clipPath: 'inset(0 0% 0 0)',
          opacity: 1,
          duration: 0.65,
          ease: 'expo.out',
          stagger: 0.035,
          scrollTrigger: { trigger: vsBand, start: 'top 78%', once: true },
        });
      } else {
        gsap.fromTo(vsQuote, { clipPath: 'inset(0 100% 0 0)' }, { clipPath: 'inset(0 0% 0 0)', duration: 0.9, ease: 'expo.out', scrollTrigger: { trigger: vsBand, start: 'top 78%', once: true } });
      }
    }

    // --- 04A · v-deeds (Matt 5:16 ESV)
    if (vdBand && vdQuote) {
      if (touch) {
        gsap.fromTo(vdQuote, { y: 22, opacity: 0.2 }, { y: 0, opacity: 1, ease: 'none', scrollTrigger: { trigger: vdBand, start: 'top 90%', end: 'top 48%', scrub: true } });
      } else {
        if (vdXw && Split) {
          const sp = Split.create(vdXw, { type: 'chars', charsClass: 'v-ch' });
          gsap.from(sp.chars, { scale: 0.65, opacity: 0, yPercent: 30, duration: 0.55, ease: 'back.out(1.7)', stagger: { amount: 0.45, from: 'random' }, scrollTrigger: { trigger: vdBand, start: 'top 76%', once: true } });
        }
        gsap.fromTo(vdBand, { clipPath: 'inset(0 0 12% 0)' }, { clipPath: 'inset(0 0 0% 0)', ease: 'none', scrollTrigger: { trigger: vdBand, start: 'top 85%', end: 'top 35%', scrub: 0.5 } });
      }
    }

    // --- 05A · v-ready (Prov 21:31 ESV)
    if (vrBand) {
      if (vrRowA) gsap.fromTo(vrRowA, { xPercent: -4 }, { xPercent: 2, ease: 'none', scrollTrigger: { trigger: vrBand, start: 'top bottom', end: 'bottom top', scrub: touch ? true : 0.6 } });
      if (vrRowB) gsap.fromTo(vrRowB, { xPercent: 4 }, { xPercent: -2, ease: 'none', scrollTrigger: { trigger: vrBand, start: 'top bottom', end: 'bottom top', scrub: touch ? true : 0.6 } });
      if (vrHi && !touch) gsap.fromTo(vrHi, { '--w': 75 }, { '--w': 125, ease: 'none', scrollTrigger: { trigger: vrBand, start: 'top 82%', end: 'bottom 38%', scrub: 0.5 } });
    }

    // --- 06A · v-glory (1 Cor 10:31 ESV)
    const vgBand = document.getElementById('v-glory');
    const vgQuote = vgBand?.querySelector('.v-quote');
    if (vgBand && vgQuote) {
      if (touch) {
        gsap.fromTo(vgQuote, { y: 22, opacity: 0.2 }, { y: 0, opacity: 1, ease: 'none', scrollTrigger: { trigger: vgBand, start: 'top 90%', end: 'top 48%', scrub: true } });
      } else if (Split) {
        const sp = Split.create(vgQuote, { type: 'lines', mask: 'lines' });
        gsap.from(sp.lines, { yPercent: 90, opacity: 0, duration: 0.9, ease: 'expo.out', stagger: 0.08, scrollTrigger: { trigger: vgBand, start: 'top 80%', once: true } });
      } else {
        gsap.from(vgQuote, { y: 36, opacity: 0, duration: 0.9, ease: 'expo.out', scrollTrigger: { trigger: vgBand, start: 'top 80%', once: true } });
      }
    }
    // Subtle manifesto caption fade-up across all visible scripture bands
    gsap.utils.toArray('.v-band .v-sub').forEach((sub) => {
      if (touch) {
        gsap.fromTo(sub, { y: 14, opacity: 0.2 }, { y: 0, opacity: 1, ease: 'none', scrollTrigger: { trigger: sub, start: 'top 96%', end: 'top 72%', scrub: true } });
      } else {
        gsap.from(sub, { y: 18, opacity: 0, duration: 0.75, ease: 'expo.out', scrollTrigger: { trigger: sub, start: 'top 98%', once: true } });
      }
    });

    const tfWord = document.querySelector('.tf-word');
    if (tfWord) {
      if (touch) {
        gsap.fromTo(tfWord, { scale: 0.88, opacity: 0.35 }, { scale: 1, opacity: 1, ease: 'none', scrollTrigger: { trigger: tfWord.closest('.tf') || tfWord, start: 'top bottom', end: 'bottom bottom', scrub: true } });
      } else {
        gsap.fromTo(tfWord, { '--w': 62, scale: 0.86 }, { '--w': 125, scale: 1, ease: 'none', scrollTrigger: { trigger: tfWord.closest('.tf') || tfWord, start: 'top bottom', end: 'bottom bottom', scrub: 0.6 } });
      }
    }

    return () => { if (lookCleanup) lookCleanup(); };
  });

  // Tiles, headings, steps, rows (all null-guarded)
  if (document.querySelector('.tile .fr')) frames(gsap, '.tile .fr');
  if (document.querySelector('.tmeta')) rise(gsap, '.tmeta', { y: 24 });
  for (const el of document.querySelectorAll('.blast')) blast(gsap, el);

  // Marquee velocity drift (cached width via ResizeObserver + resize — zero per-frame offsetWidth reads)
  if (!RM && mq && mq.firstChild) {
    let x = 0;
    let dir = -1;
    let boost = 0;
    let mqW = mq.firstChild.offsetWidth || 1;
    const measureMq = () => {
      const next = mq.firstChild?.offsetWidth;
      if (next && next > 0) mqW = next;
    };
    if (window.ResizeObserver) {
      const ro = new ResizeObserver(measureMq);
      ro.observe(mq.firstChild);
    }
    addEventListener('resize', measureMq, { passive: true });
    ST.create({ trigger: '.mq', start: 'top bottom', end: 'bottom top', onUpdate: (s) => { const v = s.getVelocity(); dir = v < 0 ? 1 : -1; boost = Math.min(12, Math.abs(v) / 180); } });
    gsap.ticker.add(() => {
      x += dir * (1 + boost);
      boost *= 0.92;
      if (x <= -mqW) x += mqW;
      if (x > 0) x -= mqW;
      mq.style.transform = `translate3d(${x}px,0,0)`;
    });
  }

  if (document.querySelector('.steps li')) rise(gsap, '.steps li', { y: 60 });
  if (document.querySelector('.rows li')) rise(gsap, '.rows li', { y: 28 });
  ST.refresh();
});

if (PHONE()) document.documentElement.classList.add('phone');
