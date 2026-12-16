// TGBTG photo map: which shoot photos belong to which product and colourway.
// Keys match products.slug; colour keys match the part of a variant label before " · " (e.g. "blue · m").
// A photo is a file name in /assets/tgbtg (640/1200/1800 webp), or {n, pos, z} to crop: object-position + zoom.
const RB = 'white-and-blue-horse-raglan-tee-';
const RY = 'white-and-yellow-horse-raglan-tee-';
const BU = 'blue-pinstripe-button-up-shirt-';
const MA = 'maroon-pinstripe-button-up-shirt-';
const BR = 'brown-9017-layered-longsleeve-tee-';
const NV = 'navy-2808-layered-longsleeve-tee-';
const WT = 'white-gooddeeds-crossword-tee-';
const JORTS = { pos: '50% 84%', z: 1.9 };

export const GROUP = 'group-shot-four-models-capsule-outfits';

export const LOOKS = {
  tee: {
    scene: 'tee',
    word: 'tee',
    colours: {
      'black jesus': { name: 'black · jesus at the center', hex: '#111111', photos: ['black-jesus-at-the-center-tee-male-back-closeup', 'black-jesus-at-the-center-tee-female-back-full-body', 'black-jesus-at-the-center-tee-female-back-closeup-flash'] },
      'black worship': { name: 'black · worship', hex: '#3E5B2A', photos: ['black-worship-tee-green-graphic-male-front-full-body', 'black-worship-tee-green-graphic-female-front-full-body'] },
      'white crossword': { name: 'white · good deeds', hex: '#F4EDE1', photos: [WT + 'male-front-full-body', WT + 'male-back-seated', WT + 'female-back-closeup-flash', WT + 'male-front-closeup-flash', WT + 'male-back-full-body', WT + 'with-navy-cap-male-back-full-body'] },
    },
  },
  'raglan-tee': {
    scene: 'wipe',
    word: 'raglan',
    colours: {
      blue: { name: 'blue horse', hex: '#2747C9', photos: [RB + 'female-front-full-body', RB + 'female-front-closeup-flash', RB + 'female-back-full-body', 'white-horse-print-tee-layered-female-side-detail-flash'] },
      yellow: { name: 'yellow horse', hex: '#F2D35B', photos: [RY + 'female-front-full-body', RY + 'male-front-full-body', RB + 'male-front-overhead', RY + 'male-back-full-body', 'white-horse-print-tee-layered-female-hip-detail-flash'] },
    },
  },
  'button-up': {
    scene: 'doors',
    word: 'button up',
    colours: {
      blue: { name: 'blue pinstripe', hex: '#6E9BC8', photos: [BU + 'female-front-full-body', BU + 'season-the-world-back-male-closeup', BU + 'white-fish-graphic-male-side-closeup', BU + 'season-the-world-back-female-full-body'] },
      maroon: { name: 'maroon pinstripe', hex: '#7A2634', photos: [MA + 'season-the-world-male-front-full-body', MA + 'pink-fish-graphic-male-closeup', MA + 'season-the-world-back-female-closeup', MA + 'season-the-world-back-male-full-body'] },
    },
  },
  longsleeve: {
    scene: 'peel',
    word: 'longsleeve',
    colours: {
      'brown 9017': { name: 'brown 9017', hex: '#5B3A26', photos: [BR + 'male-front-full-body', BR + 'female-front-closeup-flash', BR + 'male-back-full-body', { n: 'navy-tgbtg-cap-male-front-closeup-flash', pos: '50% 80%', z: 1.3 }] },
      'navy 2808': { name: 'navy 2808', hex: '#232A3D', photos: [NV + 'female-front-full-body', NV + 'sleeve-text-detail-flash', NV + 'female-front-pose', 'navy-and-white-layered-longsleeve-tee-sleeve-text-detail-flash', NV + 'female-back-full-body'] },
    },
  },
  'black-tee': {
    scene: 'ring',
    word: 'black tee',
    ring: 'jesus at the center',
    colours: {
      jesus: { name: 'jesus at the center', hex: '#111', photos: ['black-jesus-at-the-center-tee-male-back-closeup', 'black-jesus-at-the-center-tee-female-back-full-body', 'black-jesus-at-the-center-tee-female-back-closeup-flash'] },
      worship: { name: 'worship', hex: '#3E5B2A', photos: ['black-worship-tee-green-graphic-male-front-full-body', 'black-worship-tee-green-graphic-female-front-full-body'] },
    },
  },
  'white-tee': {
    scene: 'grid',
    word: 'white tee',
    colours: {
      '': { name: 'gooddeeds crossword', hex: '#F4EDE1', photos: [WT + 'male-back-seated', WT + 'male-front-full-body', WT + 'female-back-closeup-flash', WT + 'male-front-closeup-flash', WT + 'male-back-full-body', WT + 'with-navy-cap-male-back-full-body'] },
    },
  },
  jorts: {
    scene: 'zoom',
    word: 'jorts',
    colours: {
      cream: { name: 'cream, black horse', hex: '#D9D0BE', photos: [{ n: NV + 'female-front-full-body', ...JORTS }, { n: NV + 'female-back-full-body', ...JORTS }, { n: NV + 'female-front-pose', ...JORTS }, { n: BU + 'female-front-full-body', ...JORTS }, NV + 'female-front-full-body'] },
      charcoal: { name: 'charcoal, white horse', hex: '#3A3B40', photos: [{ n: WT + 'male-front-full-body', ...JORTS }, { n: WT + 'with-navy-cap-male-back-full-body', ...JORTS }, { n: WT + 'male-back-full-body', ...JORTS }, WT + 'male-front-full-body'] },
    },
  },
  cap: {
    scene: 'flash',
    word: 'cap',
    colours: {
      '': { name: 'navy', hex: '#1D2B4F', photos: ['navy-tgbtg-cap-male-front-closeup-flash', 'navy-tgbtg-cap-male-back-closeup-flash', { n: NV + 'female-front-pose', pos: '50% 12%', z: 1.9 }, { n: WT + 'with-navy-cap-male-back-full-body', pos: '50% 10%', z: 2 }] },
    },
  },
};

const norm = (p) => (typeof p === 'string' ? { n: p } : p);
export const src = (p, w = 1200) => `/assets/tgbtg/${norm(p).n}-${w}.webp`;

// <img> for a shoot photo. Crops (pos/z) are applied with object-position + scale.
export function img(p, { sizes = '100vw', eager = false, cls = '', alt = '' } = {}) {
  const x = norm(p);
  const el = document.createElement('img');
  el.src = src(x, 1200);
  el.srcset = [640, 1200, 1800].map((w) => `${src(x, w)} ${w}w`).join(', ');
  el.sizes = sizes;
  el.alt = alt;
  el.decoding = 'async';
  el.loading = eager ? 'eager' : 'lazy';
  if (eager) el.fetchPriority = 'high';
  if (cls) el.className = cls;
  if (x.pos) el.style.objectPosition = x.pos;
  if (x.z) {
    el.style.transformOrigin = x.pos || '50% 50%';
    el.style.setProperty('--z', x.z);
    el.classList.add('crop');
  }
  return el;
}

export const colourOf = (label) => (String(label).includes(' · ') ? String(label).split(' · ')[0] : '');
export const sizeOf = (label) => (String(label).includes(' · ') ? String(label).split(' · ').slice(1).join(' · ') : String(label));

// The look for a product, or a plain one built from its variants (studio-made products have no photos).
export function lookFor(p) {
  const L = LOOKS[p.slug];
  if (L) return L;
  const colours = {};
  for (const v of p.variants) colours[colourOf(v.label)] ||= { name: colourOf(v.label) || p.name, hex: '#2B2724', photos: [] };
  return { scene: 'none', word: p.name, colours };
}

// Colours this product actually sells, in variant order, each with its look entry.
export function coloursOf(p) {
  const L = lookFor(p);
  const keys = [...new Set(p.variants.map((v) => colourOf(v.label)))];
  return keys.map((k) => ({ key: k, ...(L.colours[k] || { name: k || p.name, hex: '#2B2724', photos: [] }) }));
}
export const leadPhoto = (p) => coloursOf(p).find((c) => c.photos.length)?.photos[0] || null;
