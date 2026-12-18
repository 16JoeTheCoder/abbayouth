// Shared motion + chrome for the TGBTG shop and item pages. GSAP + ScrollTrigger come from /vendor (deferred classic scripts).
export const RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
export const PHONE = () => innerWidth <= 760;
export const TOUCH = () => matchMedia('(pointer: coarse)').matches || innerWidth <= 760;
export const HOVER = matchMedia('(hover: hover)').matches;

export function ready() {
  return new Promise((ok) => {
    const go = () => {
      const { gsap, ScrollTrigger } = window;
      if (gsap && ScrollTrigger) gsap.registerPlugin(ScrollTrigger);
      ScrollTrigger?.config({ ignoreMobileResize: true });
      ok({ gsap, ST: ScrollTrigger });
    };
    if (document.readyState === 'complete' || document.readyState === 'interactive') queueMicrotask(go);
    else addEventListener('DOMContentLoaded', go, { once: true });
  });
}

// Header goes solid once you scroll past the first screen's top.
export function chrome() {
  const sh = document.querySelector('.sh');
  if (!sh) return;
  const on = () => sh.classList.toggle('solid', scrollY > 40);
  on();
  addEventListener('scroll', on, { passive: true });
}

// "word" → <span class="ch"><span class="ci">w</span></span>… so intro and scroll tweens never share an element.
export function chars(el) {
  const text = el.textContent;
  el.setAttribute('aria-label', text);
  el.textContent = '';
  const out = [];
  for (const w of text.split(/(\s+)/)) {
    if (/^\s+$/.test(w)) { el.append(' '); continue; }
    const word = document.createElement('span');
    word.className = 'wd';
    word.setAttribute('aria-hidden', 'true');
    for (const c of w) {
      const o = document.createElement('span');
      o.className = 'ch';
      const i = document.createElement('span');
      i.className = 'ci';
      i.textContent = c;
      o.append(i);
      word.append(o);
      out.push(o);
    }
    el.append(word);
  }
  return out;
}

// Headline that blasts from narrow (wdth 62) to wide (125) as it crosses the screen on desktop.
// On touch / mobile, uses compositor-only transform + opacity free-flow scrub.
export function blast(gsap, el, { start = 'top 90%', end = 'top 30%' } = {}) {
  if (RM) return;
  if (TOUCH()) {
    gsap.fromTo(el, { y: 24, opacity: 0.35 }, { y: 0, opacity: 1, ease: 'none', scrollTrigger: { trigger: el, start, end, scrub: true } });
    return;
  }
  gsap.fromTo(el, { '--w': 62 }, { '--w': 125, ease: 'none', scrollTrigger: { trigger: el, start, end, scrub: 0.6 } });
}

// Fade + rise in, reversed on the way back up.
export function rise(gsap, els, { y = 40, stagger = 0.06, start = 'top 88%' } = {}) {
  if (RM) return;
  const list = gsap.utils.toArray(els);
  if (TOUCH()) {
    for (const el of list) {
      gsap.fromTo(el, { y: Math.min(y, 28), opacity: 0 }, { y: 0, opacity: 1, ease: 'none', scrollTrigger: { trigger: el, start: 'top 94%', end: 'top 68%', scrub: true } });
    }
    return;
  }
  for (const el of list) {
    gsap.fromTo(el, { y, autoAlpha: 0 }, { y: 0, autoAlpha: 1, duration: 0.9, ease: 'expo.out', scrollTrigger: { trigger: el, start, toggleActions: 'play none none reverse' } });
  }
}

// Photo frames: clip in from the bottom and the image settles from 1.25 scale on desktop.
// On touch / mobile, skip clipPath and use compositor-only transform + opacity free-flow scrub.
export function frames(gsap, els) {
  if (RM) return;
  const touch = TOUCH();
  for (const f of gsap.utils.toArray(els)) {
    const im = f.querySelector('img');
    if (touch) {
      gsap.fromTo(f, { y: 22, opacity: 0.25 }, { y: 0, opacity: 1, ease: 'none', scrollTrigger: { trigger: f, start: 'top 96%', end: 'top 62%', scrub: true } });
      const z = +(im?.style.getPropertyValue('--z')) || 1;
      if (im) gsap.fromTo(im, { scale: 1.08 * z }, { scale: z, ease: 'none', scrollTrigger: { trigger: f, start: 'top bottom', end: 'bottom top', scrub: true } });
      continue;
    }
    gsap.fromTo(f, { clipPath: 'inset(18% 8% 0% 8%)' }, { clipPath: 'inset(0% 0% 0% 0%)', ease: 'none', scrollTrigger: { trigger: f, start: 'top 98%', end: 'top 45%', scrub: 0.5 } });
    const z = +(im?.style.getPropertyValue('--z')) || 1;
    if (im) gsap.fromTo(im, { scale: 1.25 * z }, { scale: z, ease: 'none', scrollTrigger: { trigger: f, start: 'top bottom', end: 'bottom top', scrub: 0.5 } });
  }
}

// Images that finish loading change layout; tell ScrollTrigger once they're in.
export function refreshOnLoad(ST, root = document) {
  let t;
  for (const im of root.querySelectorAll('img')) if (!im.complete) im.addEventListener('load', () => { clearTimeout(t); t = setTimeout(() => ST?.refresh(), 150); }, { once: true });
}

export const idr = (n) => 'idr ' + Number(n || 0).toLocaleString('id-ID');
