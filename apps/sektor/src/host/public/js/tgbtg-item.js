// One TGBTG product: a pinned photo scene unique to the piece, then photos + colour/size picker, the rest of the drop, next piece.
// Price, sizes and stock are the studio's (page data, refreshed every 20s); photos are from js/tg/looks.js.
import { D, h, bag, copy, updateCount } from './shop-common.js';
import { api } from './lib.js';
import { img, src, lookFor, coloursOf, colourOf, sizeOf, leadPhoto } from './tg/looks.js';
import { ready, chrome, chars, blast, rise, frames, refreshOnLoad, RM, idr } from './tg/core.js';

const drop = D.drop;
const P = drop.products;
const k = P.findIndex((x) => x.slug === D.slug);
const p = P[k];
const L = lookFor(p);
const COLS = coloursOf(p);
const upcoming = drop.state === 'upcoming';
let col = COLS.find((c) => p.variants.some((v) => colourOf(v.label) === c.key && v.available > 0)) || COLS[0];
let vid = null;
document.title = `${p.name} · aboveall · AbbaYouth XYZ`;
document.body.dataset.scene = L.scene;

// ---------------------------------------------------------------- scene
const stage = document.getElementById('stage');
document.getElementById('sc-t').textContent = p.name;
document.getElementById('sc-k').textContent = `aboveall · ${drop.number || 'drop 01'}`;
document.getElementById('sc-p').textContent = idr(p.price);
const ph = (c, i = 0) => c?.photos[i] || c?.photos[0];
const frame = (photo, cls = '') => h(`div.sf${cls}`, photo ? img(photo, { eager: true, sizes: '(max-width:760px) 100vw, 67svh' }) : h('div.noph', p.name));
const word = (t, cls = '') => h(`div.sw.disp${cls}`, t);
const [c0, c1] = [COLS[0], COLS[1] || COLS[0]];

const SCENES = {
  // raglan: blue and yellow start stacked, then split apart; on phones a wipe swaps them
  wipe() {
    stage.append(word(L.word), frame(ph(c1), '.b'), frame(ph(c0), '.a'), h('i.wline'));
    return (tl, phone) => {
      if (phone) tl.fromTo('.sf.a', { clipPath: 'inset(0% 0% 0% 0%)' }, { clipPath: 'inset(0% 0% 0% 100%)', ease: 'none' }, 0).fromTo('.wline', { left: '0%' }, { left: '100%', ease: 'none' }, 0);
      else tl.fromTo('.sf.a', { xPercent: 0 }, { xPercent: -56, rotation: -3, ease: 'none' }, 0).fromTo('.sf.b', { xPercent: 0 }, { xPercent: 56, rotation: 3, ease: 'none' }, 0);
      tl.fromTo('.sw', { '--w': 62, scale: 0.8 }, { '--w': 125, scale: 1, ease: 'none' }, 0);
    };
  },
  // button up: the front opens like a door onto the back print
  doors() {
    const back = c0.photos.find((x) => /back/.test(typeof x === 'string' ? x : x.n)) || ph(c0, 1);
    stage.append(word('season the world'), frame(back, '.back'), frame(ph(c0), '.dl'), frame(ph(c0), '.dr'));
    return (tl) => {
      tl.fromTo('.sf.dl', { xPercent: 0, rotationY: 0 }, { xPercent: -62, rotationY: 28, ease: 'none' }, 0)
        .fromTo('.sf.dr', { xPercent: 0, rotationY: 0 }, { xPercent: 62, rotationY: -28, ease: 'none' }, 0)
        .fromTo('.sf.back', { scale: 0.86 }, { scale: 1, ease: 'none' }, 0)
        .fromTo('.sw', { autoAlpha: 0.2, '--w': 62 }, { autoAlpha: 1, '--w': 125, ease: 'none' }, 0);
    };
  },
  // longsleeve: 9017 peels away to 2808, the numbers swap
  peel() {
    const n = (c) => (c.name.match(/\d{4}/) || [c.name])[0];
    stage.append(word(n(c0), '.n0'), word(n(c1), '.n1'), frame(ph(c1), '.b'), frame(ph(c0), '.a'));
    return (tl) => {
      tl.fromTo('.sf.a', { clipPath: 'inset(0% 0% 0% 0%)' }, { clipPath: 'inset(0% 0% 100% 0%)', ease: 'none' }, 0)
        .fromTo('.sf.b', { scale: 1.12 }, { scale: 1, ease: 'none' }, 0)
        .fromTo('.n0', { yPercent: 0, autoAlpha: 1 }, { yPercent: -60, autoAlpha: 0, ease: 'none' }, 0)
        .fromTo('.n1', { yPercent: 60, autoAlpha: 0 }, { yPercent: 0, autoAlpha: 1, ease: 'none' }, 0.2);
    };
  },
  // black tee: a ring of the back print's words turns while the camera pulls back from the print
  ring() {
    const t = `${L.ring} · `.repeat(4);
    const svg = `<svg viewBox="0 0 600 600" class="ring"><defs><path id="rp" d="M300,300 m-262,0 a262,262 0 1,1 524,0 a262,262 0 1,1 -524,0"/></defs><text><textPath href="#rp">${t}</textPath></text></svg>`;
    const r = h('div.ringw');
    r.innerHTML = svg;
    stage.append(r, frame(ph(c0), '.a'));
    return (tl) => {
      tl.fromTo('.ringw', { rotation: 0, scale: 0.9 }, { rotation: 200, scale: 1.08, ease: 'none' }, 0).fromTo('.sf.a img', { scale: 1.5 }, { scale: 1, ease: 'none' }, 0);
    };
  },
  // white tee: the photo as a crossword grid; black squares flip open and the gaps close
  grid() {
    const phone = innerWidth <= 760;
    const [cx, cy] = phone ? [4, 6] : [5, 7];
    const g = h('div.xw', { style: { '--cx': cx, '--cy': cy } });
    const url = src(ph(c0), 1200);
    for (let y = 0; y < cy; y++) for (let x = 0; x < cx; x++) {
      const black = (x * 7 + y * 3) % 5 === 0;
      g.append(h('div.xc', { style: { backgroundImage: `url(${url})`, backgroundPosition: `${(x / (cx - 1)) * 100}% ${(y / (cy - 1)) * 100}%`, backgroundSize: `${cx * 100}% ${cy * 100}%` } }, black ? h('i.xb') : null));
    }
    stage.append(word('gooddeeds'), g);
    return (tl) => {
      tl.fromTo('.xc', { scale: 0.9 }, { scale: 1.004, ease: 'none', stagger: { each: 0.01, from: 'random' } }, 0)
        .fromTo('.xb', { autoAlpha: 1 }, { autoAlpha: 0, ease: 'none', stagger: { each: 0.03, from: 'random' } }, 0.1)
        .fromTo('.sw', { autoAlpha: 1, '--w': 125 }, { autoAlpha: 0.15, '--w': 62, ease: 'none' }, 0);
    };
  },
  // jorts: full look, then the camera dives into the jorts
  zoom() {
    const full = typeof c0.photos.at(-1) === 'string' ? c0.photos.at(-1) : ph(c0);
    stage.append(word(L.word), frame(full, '.a'));
    return (tl) => {
      tl.fromTo('.sf.a img', { scale: 1, transformOrigin: '50% 80%' }, { scale: 2.1, ease: 'none' }, 0).fromTo('.sw', { scale: 0.5, '--w': 62 }, { scale: 1, '--w': 125, ease: 'none' }, 0);
    };
  },
  // cap: front, flash, back, flash, worn
  flash() {
    const shots = c0.photos.slice(0, 3);
    stage.append(word('one size'), ...shots.map((x, i) => frame(x, `.f${i}`)), h('i.flash'));
    return (tl) => {
      tl.set('.sf.f1,.sf.f2', { autoAlpha: 0 }, 0);
      for (const [at, show] of [[0.3, 1], [0.65, 2]]) {
        tl.fromTo('.flash', { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.05, ease: 'none' }, at - 0.05)
          .set(`.sf.f${show}`, { autoAlpha: 1 }, at)
          .set(`.sf.f${show - 1}`, { autoAlpha: 0 }, at)
          .fromTo('.flash', { autoAlpha: 1 }, { autoAlpha: 0, duration: 0.08, ease: 'none' }, at);
      }
      tl.fromTo('.sw', { '--w': 62 }, { '--w': 125, ease: 'none', duration: 1 }, 0);
    };
  },
  none() {
    stage.append(word(p.name), frame(leadPhoto(p), '.a'));
    return (tl) => tl.fromTo('.sw', { '--w': 62 }, { '--w': 125, ease: 'none' }, 0);
  },
};
const anim = (SCENES[L.scene] || SCENES.none)();

// ---------------------------------------------------------------- photos + picker
const gal = document.getElementById('gal');
const panel = document.getElementById('panel');
const cnt = h('div.gcount.num');
const bar = h('div.gbar', h('i'));

function renderGallery() {
  const photos = col.photos.length ? col.photos : [null];
  gal.replaceChildren(...photos.map((x, i) => h('figure.gf', x ? img(x, { sizes: '(max-width:760px) 100vw, 58vw', alt: `${p.name}, ${col.name}, photo ${i + 1}` }) : h('div.noph', p.name))), h('div.gui', cnt, bar));
  cnt.textContent = `01 / ${String(photos.length).padStart(2, '0')}`;
  gal.scrollLeft = 0;
  galFx?.();
  window.ScrollTrigger?.refresh();
}
gal.addEventListener('scroll', () => {
  const n = gal.querySelectorAll('.gf').length;
  const i = Math.round(gal.scrollLeft / gal.clientWidth);
  cnt.textContent = `${String(i + 1).padStart(2, '0')} / ${String(n).padStart(2, '0')}`;
  bar.firstChild.style.transform = `scaleX(${(i + 1) / n})`;
}, { passive: true });

let galFx = null;
let galCtx = null;
const msg = h('p.msg', { role: 'status' });
function variantsOf(c) {
  return p.variants.filter((v) => colourOf(v.label) === c.key);
}
function renderPanel() {
  const vs = variantsOf(col);
  if (vid == null && vs.length === 1 && vs[0].available > 0) vid = vs[0].id;
  const v = vs.find((x) => x.id === vid);
  const left = v ? v.available : vs.reduce((s, x) => s + x.available, 0);
  const soldAll = p.available <= 0 || drop.state === 'soldout';
  const add = h('button.add', { type: 'button', disabled: upcoming || soldAll || (v && v.available <= 0) }, upcoming ? `opens ${new Date(drop.opens_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }).toLowerCase()}` : soldAll ? 'sold out' : v ? 'add to bag' : 'pick a size', h('span', { 'aria-hidden': 'true' }, '→'));
  add.addEventListener('click', addToBag);
  panel.replaceChildren(...[
    h('p.kick', h('span.dot'), `aboveall · ${drop.number || 'drop 01'}`),
    h('h2.disp.pn', p.name),
    h('div.pp.num', idr(p.price), p.subtitle ? h('span.mute', p.subtitle) : null),
    COLS.length > 1 || COLS[0].key ? h('div.pick', h('span.lab', 'colour', h('b', col.name)), h('div.sw-row', { role: 'radiogroup', 'aria-label': 'colour' }, COLS.map((c) => h('button.swb', { type: 'button', role: 'radio', 'aria-checked': String(c === col), 'aria-label': c.name, onclick: () => { if (c === col) return; col = c; vid = null; msg.textContent = ''; renderPanel(); renderGallery(); dockText(); } }, h('i', { style: { background: c.hex } }), c.photos[0] ? img(c.photos[0], { sizes: '64px' }) : null)))) : null,
    h('div.pick', h('span.lab', 'size', v ? h('b', sizeOf(v.label)) : null), h('div.sizes', { role: 'group', 'aria-label': 'size' }, vs.map((x) => h('button.szb', { type: 'button', 'aria-pressed': String(x.id === vid), disabled: upcoming || x.available <= 0, 'aria-label': `${sizeOf(x.label)}${x.available <= 0 ? ', sold out' : `, ${x.available} left`}`, onclick: () => { vid = x.id; msg.textContent = ''; renderPanel(); dockText(); } }, sizeOf(x.label))))),
    upcoming ? null : h('p.left', left <= 0 ? 'sold out' : h('span', h('b.num', String(left)), v ? ` left in ${sizeOf(v.label)}` : ` left in ${col.name}`)),
    add,
    msg,
    p.description ? h('p.desc', p.description) : null,
    p.size_guide ? h('details.sg', h('summary', 'size guide'), h('p', p.size_guide)) : null,
    h('dl.facts', [['pickup', copy('pickup', 'at church, after payment is approved')], ['payment', copy('payment', 'qris or bank transfer')]].map(([a, b]) => h('div', h('dt', a), h('dd', b)))),
    D.manager ? h('a.wa', { href: `https://wa.me/${D.manager}?text=${encodeURIComponent(`hi! a question about the ${p.name} (aboveall, to god be the glory)`)}`, target: '_blank', rel: 'noopener' }, 'questions? message the shop manager') : null,
  ].filter(Boolean));
}

function addToBag() {
  if (!vid) {
    msg.className = 'msg';
    msg.textContent = 'pick a size first';
    panel.querySelector('.szb:not([disabled])')?.focus();
    return;
  }
  const v = p.variants.find((x) => x.id === vid);
  const inBag = bag.get().filter((l) => l.product_id === p.id).reduce((s, l) => s + l.qty, 0);
  if (p.max_per_order && inBag >= p.max_per_order) return (msg.textContent = `max ${p.max_per_order} per order`);
  const same = bag.get().find((l) => l.variant_id === vid)?.qty || 0;
  if (same >= v.available) return (msg.textContent = `only ${v.available} left in ${sizeOf(v.label)}`);
  bag.add({ variant_id: vid, qty: 1, product_id: p.id, name: p.name, label: v.label, price: p.price, slug: drop.slug, item: p.slug, img: col.photos[0] ? src(col.photos[0], 640) : null, max: p.max_per_order || null, avail: v.available });
  msg.className = 'msg ok';
  msg.replaceChildren('added. ', h('a', { href: '/aboveall/bag' }, 'view bag →'));
  const b = document.querySelector('.sh .bag');
  b?.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.35)' }, { transform: 'scale(1)' }], { duration: 450, easing: 'cubic-bezier(.16,1,.3,1)' });
}

// phone dock: "pick a size" until a size is chosen, then "add to bag"
const dock = document.getElementById('dock');
const dockB = document.getElementById('dock-b');
function dockText() {
  document.getElementById('dock-t').textContent = `${p.name} · ${idr(p.price)}`;
  dockB.textContent = vid ? 'add to bag' : 'pick a size';
  dockB.disabled = upcoming || p.available <= 0;
}
dockB.addEventListener('click', () => (vid ? addToBag() : panel.scrollIntoView({ behavior: RM ? 'auto' : 'smooth', block: 'start' })));

// live stock, as on every shop page
setInterval(async () => {
  if (document.hidden) return;
  try {
    const { variants } = await api('/api/shop/stock');
    let changed = false;
    for (const v of p.variants) if (variants[v.id] != null && variants[v.id] !== v.available) { v.available = variants[v.id]; changed = true; }
    p.available = p.variants.reduce((s, v) => s + v.available, 0);
    if (changed && !panel.contains(document.activeElement)) renderPanel();
  } catch {}
}, 20000);

// ---------------------------------------------------------------- the rest + next
const rest = document.getElementById('rest');
P.forEach((x, i) => {
  if (i === k) return;
  const lead = leadPhoto(x);
  rest.append(h('a.rc', { href: `/aboveall/${drop.slug}/${x.slug}` }, h('figure', lead ? img(lead, { sizes: '(max-width:760px) 70vw, 24vw', alt: x.name }) : h('div.noph', x.name)), h('span.rn', x.name), h('span.rp.num', idr(x.price))));
});
const nx = P[(k + 1) % P.length];
const next = document.getElementById('next');
if (nx && nx !== p) {
  next.href = `/aboveall/${drop.slug}/${nx.slug}`;
  const lead = leadPhoto(nx);
  next.append(h('span.nk', 'next piece →'), h('span.nt.disp', nx.name), h('figure', lead ? img(lead, { sizes: '(max-width:760px) 100vw, 40vw', alt: nx.name }) : null));
} else next.hidden = true;

renderGallery();
renderPanel();
dockText();
updateCount();
chrome();

// ---------------------------------------------------------------- motion
ready().then(({ gsap, ST }) => {
  if (!gsap || !ST) return;
  refreshOnLoad(ST);
  const t = chars(document.getElementById('sc-t'));
  if (!RM) {
    gsap.from(t.map((c) => c.firstChild), { yPercent: 110, duration: 1, ease: 'expo.out', stagger: 0.035, delay: 0.1 });
    gsap.from('.sc-stage', { autoAlpha: 0, duration: 1, ease: 'expo.out' });
  }
  const mm = gsap.matchMedia();
  mm.add({ phone: '(max-width: 760px)', rm: '(prefers-reduced-motion: reduce)' }, (c) => {
    if (c.conditions.rm) return;
    const tl = gsap.timeline({ scrollTrigger: { trigger: '#sc', start: 'top top', end: '+=100%', scrub: 0.6, pin: true, anticipatePin: 1 } });
    anim(tl, c.conditions.phone);
    tl.fromTo('.sc-copy', { y: 0 }, { y: -20, ease: 'none', duration: tl.duration() || 1 }, 0);
    // dock: after the scene, hidden while the picker itself is on screen
    if (c.conditions.phone) {
      const show = () => { dock.hidden = false; };
      ST.create({ trigger: '#buy', start: 'top 70%', end: 'max', onToggle: (s) => (s.isActive ? show() : (dock.hidden = true)) });
      ST.create({ trigger: panel, start: 'top bottom', end: 'bottom 30%', onToggle: (s) => dock.classList.toggle('away', s.isActive) });
    }
  });
  galFx = () => { galCtx?.revert(); galCtx = gsap.context(() => frames(gsap, '.gf')); };
  galFx();
  rise(gsap, '.rc', { y: 50 });
  for (const el of document.querySelectorAll('.blast')) blast(gsap, el);
  if (!RM) gsap.fromTo('.nt', { '--w': 62 }, { '--w': 125, ease: 'none', scrollTrigger: { trigger: '#next', start: 'top bottom', end: 'center center', scrub: 0.6 } });
  ST.refresh();
});
