// Home: 6 full-viewport sections. Desktop snaps sideways, mobile vertically.
// Wheel accumulates to a threshold, 600ms lock after a move, 420ms idle reset.
// Arrow keys only while the carousel has focus (no global key handlers). Hidden slides are inert.
const root = document.getElementById('home');
const track = document.getElementById('track');
const nav = document.getElementById('segs');
const curLabel = document.getElementById('curLabel');
const curCount = document.getElementById('curCount');
const floatReg = document.getElementById('floatReg');

// Studio order: the Worker writes data-order on each section; hidden ones are removed.
const slides = [...track.querySelectorAll('.slide')].sort((a, b) => (+a.dataset.order || 0) - (+b.dataset.order || 0));
slides.forEach((s) => track.appendChild(s));
const n = slides.length;
track.style.setProperty('--n', n);
root.style.setProperty('--n', n);

const labels = {};
for (const el of document.getElementById('labels').content.querySelectorAll('[data-k]')) labels[el.dataset.k] = el.textContent;

const THRESHOLD = 260;
const desk = matchMedia('(min-width: 900px)');
const reduce = matchMedia('(prefers-reduced-motion: reduce)');
let i = 0, p = 0, dir = 0, acc = 0, lock = 0, klock = 0, idle;

const pad = (k) => String(k).padStart(2, '0');
const segs = slides.map((s, k) => {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'seg';
  const label = labels[s.dataset.key] || s.getAttribute('aria-label');
  b.setAttribute('aria-label', `Section ${k + 1}: ${label}`);
  b.innerHTML = '<span class="bar"><span class="fill"></span></span><span class="seg-l"></span>';
  b.querySelector('.seg-l').textContent = `${pad(k + 1)} · ${label}`;
  b.addEventListener('click', () => jump(k));
  nav.appendChild(b);
  return { b, fill: b.querySelector('.fill'), label };
});

function render() {
  segs.forEach((s, k) => {
    let w = k <= i ? 100 : 0;
    if (dir > 0 && k === i + 1) w = p * 100;
    if (dir < 0 && k === i) w = (1 - p) * 100;
    s.fill.style.width = w.toFixed(1) + '%';
    s.b.setAttribute('aria-current', k === i ? 'true' : 'false');
  });
  const nudge = reduce.matches ? 0 : -dir * p * 26;
  const pct = (-i * 100) / n;
  track.style.transform = desk.matches ? `translateX(calc(${pct}% + ${nudge}px))` : `translateY(calc(${pct}% + ${nudge}px))`;
  slides.forEach((s, k) => (k === i ? s.removeAttribute('inert') : s.setAttribute('inert', '')));
  curLabel.textContent = segs[i].label;
  curCount.textContent = `${pad(i + 1)} / ${pad(n)}`;
  const key = slides[i].dataset.key;
  if (key === 'welcome' || key === 'register' || i === 0 || i === n - 1) floatReg.setAttribute('data-off', '');
  else floatReg.removeAttribute('data-off');
}

function jump(k) {
  k = Math.max(0, Math.min(n - 1, k));
  acc = 0;
  clearTimeout(idle);
  if (k !== i) lock = Date.now() + 600;
  i = k;
  p = 0;
  dir = 0;
  render();
}
const go = (d) => jump(i + d);

function push(d) {
  if (Date.now() < lock) return;
  if (d * acc < 0) acc = 0;
  acc += d;
  const dd = acc > 0 ? 1 : -1;
  if ((dd > 0 && i >= n - 1) || (dd < 0 && i <= 0)) {
    acc = 0; p = 0; dir = 0; render();
    return;
  }
  p = Math.min(1, Math.abs(acc) / THRESHOLD);
  if (p >= 1) return go(dd);
  dir = dd;
  render();
  clearTimeout(idle);
  idle = setTimeout(() => { acc = 0; p = 0; dir = 0; render(); }, 420);
}

root.addEventListener('wheel', (e) => {
  const mul = e.deltaMode === 1 ? 32 : 1;
  const d = (desk.matches && Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY) * mul;
  if (!d) return;
  e.preventDefault();
  push(d);
}, { passive: false });

root.addEventListener('keydown', (e) => {
  const k = e.key;
  const fwd = k === 'ArrowDown' || k === 'ArrowRight' || k === 'PageDown';
  const back = k === 'ArrowUp' || k === 'ArrowLeft' || k === 'PageUp';
  if (!fwd && !back) return;
  if (e.target.closest('input,textarea,select')) return;
  e.preventDefault();
  if (Date.now() < klock) return;
  klock = Date.now() + 450;
  go(fwd ? 1 : -1);
});
root.addEventListener('mouseenter', () => {
  if (!root.contains(document.activeElement)) root.focus({ preventScroll: true });
});

// Touch: follow the finger a little, commit past 45%.
let ty = null, tx = null;
root.addEventListener('touchstart', (e) => { ty = e.touches[0].clientY; tx = e.touches[0].clientX; }, { passive: true });
root.addEventListener('touchmove', (e) => {
  if (ty == null || Date.now() < lock) return;
  const delta = desk.matches ? tx - e.touches[0].clientX : ty - e.touches[0].clientY;
  const d2 = delta > 0 ? 1 : -1;
  if ((d2 > 0 && i >= n - 1) || (d2 < 0 && i <= 0)) { p = 0; dir = 0; render(); return; }
  p = Math.min(1, Math.abs(delta) / 160);
  dir = d2;
  render();
}, { passive: true });
root.addEventListener('touchend', () => {
  ty = tx = null;
  if (p >= 0.45 && dir) go(dir);
  else { p = 0; dir = 0; render(); }
});

// Deep links: /#register etc.
const fromHash = () => {
  const k = slides.findIndex((s) => s.dataset.key === location.hash.slice(1));
  if (k >= 0) jump(k);
};
addEventListener('hashchange', fromHash);
desk.addEventListener('change', render);
fromHash();
render();
