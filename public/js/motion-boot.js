// Shared GSAP + ScrollTrigger + Lenis smooth-scroll bootstrapper for all frontend pages.
// Loads vendor scripts only if not already present, boots Lenis synced to gsap.ticker,
// and wires smooth anchor scrolling. Respects prefers-reduced-motion.
const loaded = new Map();

export function loadScript(src) {
  if (loaded.has(src)) return loaded.get(src);
  const p = new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[src="${src}"]`);
    if (existing) {
      if (existing.dataset.ready === '1') return resolve();
      existing.addEventListener('load', () => { existing.dataset.ready = '1'; resolve(); }, { once: true });
      existing.addEventListener('error', reject, { once: true });
      return;
    }
    const s = document.createElement('script');
    s.src = src;
    s.defer = true;
    s.onload = () => { s.dataset.ready = '1'; resolve(); };
    s.onerror = reject;
    document.head.appendChild(s);
  });
  loaded.set(src, p);
  return p;
}

let bootPromise = null;

export function bootMotion({ lerp = 0.1, smoothWheel = true, skipLenis = false } = {}) {
  if (bootPromise) return bootPromise;
  const rm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const isTouch = matchMedia('(pointer: coarse)').matches || innerWidth <= 760;
  const useLenis = !isTouch && !skipLenis && !rm;
  bootPromise = (async () => {
    try {
      if (!window.gsap) await loadScript('/vendor/gsap.min.js');
      if (!window.ScrollTrigger) await loadScript('/vendor/ScrollTrigger.min.js');
      if (useLenis && !window.Lenis) await loadScript('/vendor/lenis.min.js').catch(() => null);
    } catch {
      return { gsap: window.gsap || null, ST: window.ScrollTrigger || null, lenis: window.__ayLenis || null, rm };
    }
    const gsap = window.gsap || null;
    const ST = window.ScrollTrigger || null;
    if (gsap && ST) {
      gsap.registerPlugin(ST);
      ST.config({ ignoreMobileResize: true });
    }
    let lenis = window.__ayLenis || null;
    if (useLenis && !lenis && window.Lenis && gsap) {
      lenis = new window.Lenis({ lerp, smoothWheel, syncTouch: false, autoRaf: false });
      window.__ayLenis = lenis;
      if (ST) lenis.on('scroll', ST.update);
      gsap.ticker.add((t) => lenis.raf(t * 1000));
      gsap.ticker.lagSmoothing(0);
    }
    // Smooth anchor navigation across the page
    for (const a of document.querySelectorAll('a[href^="#"]')) {
      if (a.dataset.lenisBound) continue;
      a.dataset.lenisBound = '1';
      a.addEventListener('click', (e) => {
        const href = a.getAttribute('href');
        if (!href || href.length < 2) return;
        const target = document.querySelector(href);
        if (!target) return;
        e.preventDefault();
        if (lenis) lenis.scrollTo(target, { duration: 1.15, offset: -56 });
        else target.scrollIntoView({ behavior: rm ? 'auto' : 'smooth' });
      });
    }
    return { gsap, ST, lenis, rm };
  })();
  return bootPromise;
}
