// Community home (/): spine + bottom bar progress, menu panel, spotlight, countdown, serve tabs,
// lookbook, elastic wordmark, music. No library: rAF + CSS. Reduced motion is respected everywhere.

// Old event anchors (/#register, /#faq …) now live on /ditl.
const OLD = ['welcome', 'lastyear', 'steps', 'verse', 'faq', 'register'];
if (OLD.includes(location.hash.slice(1))) location.replace('/ditl' + location.hash);

const D = JSON.parse(document.getElementById('page-data')?.textContent || '{}');
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const mq = (q) => {
  try {
    return matchMedia(q);
  } catch {
    return { matches: false, addEventListener() {} };
  }
};
const RM = mq('(prefers-reduced-motion: reduce)');
const FINE = mq('(hover: hover) and (pointer: fine)');
const DESK = mq('(min-width: 900px)');
const LABELS = ['featured', 'who we are', 'sundays', 'serve', 'merch'];
const LIGHT = [false, true, true, true, false];

// ---------------------------------------------------------------- pill: register → this sunday
const left = D.eventAt - Date.now();
const days = Math.max(0, Math.floor(left / 864e5));
for (const p of $$('[data-pill]')) {
  if (left > 0) {
    p.textContent = days ? `register · ${days}d` : 'register · today';
    p.href = '/ditl';
  } else {
    p.textContent = 'this sunday';
    p.href = '#sundays';
    p.classList.add('sun-pill');
  }
}

// ---------------------------------------------------------------- countdown
const cdD = $('#cd-d');
if (cdD) {
  const cd = $('#cd');
  const tick = () => {
    const ms = Math.max(0, D.eventAt - Date.now());
    const d = Math.floor(ms / 864e5);
    const h = Math.floor((ms % 864e5) / 36e5);
    cdD.textContent = String(d).padStart(2, '0');
    $('#cd-h').textContent = String(h).padStart(2, '0');
    cd.setAttribute('aria-label', `${d} days and ${h} hours to go`);
  };
  tick();
  setInterval(tick, 60_000);
}

// ---------------------------------------------------------------- section progress
const secs = $$('[data-sec]');
const spine = $('#spine');
const bbar = $('#bbar');
const ticks = $$('.tk');
const rows = $$('.rb[data-i]');
const label = $('#sp-label');
const bbN = $('#bb-n');
const bbT = $('#bb-t');
const segs = $$('.bb-seg i');
let cur = -1;
function progress() {
  const mid = scrollY + innerHeight / 2;
  let i = 0;
  for (let k = 0; k < secs.length; k++) if (secs[k].offsetTop <= mid) i = k;
  const s = secs[i];
  const p = Math.max(0, Math.min(1, (mid - s.offsetTop) / s.offsetHeight));
  ticks.forEach((t, k) => {
    t.querySelector('.tk-bar span').style.transform = `scaleY(${k < i ? 1 : k === i ? p : 0})`;
  });
  segs.forEach((g, k) => g.style.setProperty('--f', k < i ? 1 : k === i ? p.toFixed(3) : 0));
  if (i !== cur) {
    cur = i;
    for (const t of ticks) t.setAttribute('aria-current', String(Number(t.dataset.i) === i));
    for (const r of rows) r.setAttribute('aria-current', String(Number(r.dataset.i) === i));
    label.textContent = LABELS[i];
    bbN.textContent = '0' + (i + 1);
    bbT.textContent = LABELS[i];
    spine.classList.toggle('is-light', LIGHT[i]);
    bbar.classList.toggle('is-light', LIGHT[i]);
  }
}
let queued = false;
const onScroll = () => {
  if (queued) return;
  queued = true;
  requestAnimationFrame(() => {
    queued = false;
    progress();
  });
};
addEventListener('scroll', onScroll, { passive: true });
addEventListener('resize', onScroll, { passive: true });
progress();

// Anchor jumps: smooth unless reduced motion; never on touch (no scroll-jacking).
document.addEventListener('click', (e) => {
  const a = e.target.closest('a[href^="#"]');
  if (!a) return;
  const t = document.getElementById(a.getAttribute('href').slice(1));
  if (!t) return;
  e.preventDefault();
  t.scrollIntoView({ behavior: RM.matches || !FINE.matches ? 'auto' : 'smooth' });
  history.replaceState(null, '', a.getAttribute('href'));
  if (menu.classList.contains('on')) setMenu(false, false);
  const f = t.querySelector('h1, h2');
  if (f) {
    f.setAttribute('tabindex', '-1');
    f.focus({ preventScroll: true });
  }
});

// ---------------------------------------------------------------- menu panel (desktop)
const menu = $('#menu');
const scrim = $('#scrim');
const tg = $('#tg');
function setMenu(on, focus = true) {
  tg.setAttribute('aria-expanded', String(on));
  tg.setAttribute('aria-label', on ? 'close menu' : 'open menu');
  menu.classList.toggle('on', on);
  menu.inert = !on;
  if (on) {
    scrim.hidden = false;
    requestAnimationFrame(() => scrim.classList.add('on'));
    if (focus) menu.querySelector('a').focus();
  } else {
    scrim.classList.remove('on');
    setTimeout(() => !menu.classList.contains('on') && (scrim.hidden = true), RM.matches ? 0 : 400);
    if (focus) tg.focus();
  }
}
tg.addEventListener('click', () => setMenu(!menu.classList.contains('on')));
scrim.addEventListener('click', () => setMenu(false));
addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && menu.classList.contains('on')) setMenu(false);
});

// ---------------------------------------------------------------- spotlight
// The lit copy shows through a soft radial mask. The mask glides to the cursor at a constant
// ~520 px/s (never snaps); idle, it drifts on a slow Lissajous path (~120 px/s). One rAF loop
// writes mask-position directly; it only runs while the photo is on screen.
const spot = $('#spot');
const lit = $('#spot-lit');
if (spot && lit) {
  const R = () => (DESK.matches ? 220 : 150); // half the mask size
  const pos = { x: spot.clientWidth / 2, y: spot.clientHeight / 2 };
  let target = null;
  let raf = 0;
  let last = 0;
  const t0 = performance.now();
  const write = () => {
    const v = `${(pos.x - R()).toFixed(1)}px ${(pos.y - R()).toFixed(1)}px`;
    lit.style.webkitMaskPosition = v;
    lit.style.maskPosition = v;
  };
  const frame = (ts) => {
    const dt = last ? Math.min(0.05, (ts - last) / 1000) : 0;
    last = ts;
    const W = spot.clientWidth;
    const H = spot.clientHeight;
    let tx;
    let ty;
    let sp;
    if (target) [tx, ty, sp] = [target.x, target.y, RM.matches ? 1e6 : 520];
    else if (RM.matches) [tx, ty, sp] = [W / 2, H / 2, 1e6];
    else {
      const t = (ts - t0) / 1000;
      [tx, ty, sp] = [W * (0.5 + 0.38 * Math.sin(t * 0.3)), H * (0.5 + 0.3 * Math.sin(t * 0.47 + 1)), 120];
    }
    const dx = tx - pos.x;
    const dy = ty - pos.y;
    const d = Math.hypot(dx, dy);
    if (d > 0.5) {
      const st = Math.min(d, sp * dt);
      pos.x += (dx / d) * st;
      pos.y += (dy / d) * st;
      write();
    }
    raf = requestAnimationFrame(frame);
  };
  const start = () => {
    if (!raf) {
      last = 0;
      raf = requestAnimationFrame(frame);
    }
  };
  const stop = () => {
    cancelAnimationFrame(raf);
    raf = 0;
  };
  write();
  // Mouse only: touch devices get the slow drift (no finger-chasing, no scroll capture).
  spot.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse') return;
    const r = spot.getBoundingClientRect();
    target = { x: e.clientX - r.left, y: e.clientY - r.top };
  });
  spot.addEventListener('pointerleave', () => (target = null));
  new IntersectionObserver(([en]) => (en.isIntersecting ? start() : stop())).observe(spot);
}

// ---------------------------------------------------------------- serve tabs
const tabs = $$('.tab');
const cta = $('#serve-cta');
const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
function pick(k, focus) {
  tabs.forEach((t, j) => {
    const on = j === k;
    t.setAttribute('aria-selected', String(on));
    t.tabIndex = on ? 0 : -1;
  });
  for (const p of $$('.team')) p.hidden = Number(p.dataset.k) !== k;
  $('#team-panel').setAttribute('aria-labelledby', 'tab-' + k);
  if (cta) cta.href = '/serve?team=' + encodeURIComponent(slug(tabs[k].querySelector('.tab-t').textContent));
  if (focus) tabs[k].focus();
}
tabs.forEach((t, k) => {
  t.addEventListener('click', () => pick(k));
  t.addEventListener('keydown', (e) => {
    const n = tabs.length;
    const go = { ArrowDown: k + 1, ArrowRight: k + 1, ArrowUp: k - 1, ArrowLeft: k - 1, Home: 0, End: n - 1 }[e.key];
    if (go == null) return;
    e.preventDefault();
    pick((go + n) % n, true);
  });
});
if (tabs.length) pick(0);

// ---------------------------------------------------------------- lookbook
// Reduced motion: a native horizontal scroll, so the duplicated loop items go.
const applyLook = () => {
  if (RM.matches) for (const a of $$('.lk[aria-hidden="true"]')) a.remove();
};
applyLook();
RM.addEventListener?.('change', applyLook);

// ---------------------------------------------------------------- elastic wordmark
// At the very bottom, extra scroll lifts the wordmark (up to 110px); ~380ms after scrolling
// stops it springs back with cubic-bezier(.34,1.56,.64,1) (the CSS transition).
const wm = $('#wm');
if (wm) {
  const base = () => (DESK.matches ? 110 : 60);
  let pull = 0;
  let timer = 0;
  const atBottom = () => innerHeight + scrollY >= document.documentElement.scrollHeight - 2;
  const set = (v) => {
    pull = Math.max(0, Math.min(base(), v));
    wm.classList.toggle('pull', pull > 0);
    wm.style.transform = `translateY(${(base() - pull).toFixed(1)}px)`;
    clearTimeout(timer);
    timer = setTimeout(() => {
      pull = 0;
      wm.classList.remove('pull');
      wm.style.transform = '';
    }, 380);
  };
  addEventListener('wheel', (e) => {
    if (e.deltaY > 0 && atBottom()) set(pull + e.deltaY * 0.35);
  }, { passive: true });
  let ty = null;
  addEventListener('touchstart', (e) => (ty = e.touches[0].clientY), { passive: true });
  addEventListener('touchmove', (e) => {
    if (ty == null || !atBottom()) return;
    const dy = ty - e.touches[0].clientY;
    ty = e.touches[0].clientY;
    if (dy > 0) set(pull + dy * 0.6);
  }, { passive: true });
  addEventListener('touchend', () => (ty = null), { passive: true });
}

// ---------------------------------------------------------------- music (muted until tapped)
import('/js/music.js').then((m) => m.initMusic()).catch(() => {});
