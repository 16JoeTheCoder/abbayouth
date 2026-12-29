// Search: structured data (JSON-LD) and per-page titles. render.js page() takes { seo } and writes these into <head>.
// Facts the editor leaves as a [placeholder] fall back to the known ones below, so Google never sees "[venue name]".

export const SITE = 'https://abbayouthpluit.com';
const FACT = {
  name: 'AbbaYouth XYZ',
  alt: ['Abbalove XYZ', 'XYZ Church', 'Gereja XYZ Pluit', 'Abbayouth Pluit', 'AbbaYouth Pluit', 'Gereja Abbalove XYZ'],
  street: 'HOM 3rd floor, Jl. Pluit Raya No. 40–43',
  locality: 'Penjaringan, Jakarta Utara',
  region: 'DKI Jakarta',
  postal: '14450',
  sunday: '10:00',
  ig: 'https://www.instagram.com/abbayouthxyz/',
  yt: 'https://www.youtube.com/c/abbalovexyz',
};
// Titles and descriptions that name the church the ways people search for it.
export const SEO_DEFAULTS = {
  '/': {
    title: 'AbbaYouth Pluit (XYZ Church) · Gereja Anak Muda di Pluit',
    desc: 'AbbaYouth XYZ Pluit, also known as XYZ Church (Abbalove XYZ): a youth church in North Jakarta. Ibadah anak muda tiap Minggu 10:00, Jl. Pluit Raya 40–43.',
  },
  '/ditl': {
    title: 'Dwell in the Light · Christmas with AbbaYouth XYZ Pluit',
    desc: 'Dwell in the Light, the Christmas celebration by AbbaYouth XYZ, a youth church (XYZ Church) in Pluit, North Jakarta.',
  },
  '/register': {
    title: 'Register for Dwell in the Light · AbbaYouth XYZ Pluit',
    desc: 'Register free for Dwell in the Light by AbbaYouth XYZ in Pluit, North Jakarta, and get your entry pass.',
  },
  '/serve': {
    title: 'Serve with us · AbbaYouth XYZ Church Pluit',
    desc: 'Sign up to serve on a Sunday team at AbbaYouth XYZ in Pluit: worship, guest experience, production, creative and design.',
  },
  '/qr': {
    title: 'Find your QR pass · AbbaYouth XYZ Pluit',
    desc: 'Find or create your QR pass for Dwell in the Light, the AbbaYouth XYZ celebration in Pluit, North Jakarta.',
  },
  '/aboveall/po': {
    title: 'aboveall purchase order · AbbaYouth XYZ Pluit',
    desc: 'Order aboveall merch from AbbaYouth XYZ Pluit: leave your name and WhatsApp number and the team confirms your order.',
  },
};

// Tells search engines the site's name and the other names it goes by.
export const websiteLd = (base = SITE) => ({
  '@context': 'https://schema.org',
  '@type': 'WebSite',
  name: 'AbbaYouth XYZ Pluit',
  alternateName: ['AbbaYouth Pluit', 'AbbaYouth XYZ', 'XYZ Church', 'XYZ Church Pluit'],
  url: base + '/',
});

const real = (v) => (typeof v === 'string' && v.trim() && !v.includes('[') ? v.trim() : '');
const abs = (base, p) => (p.startsWith('http') ? p : base + p);

// JSON inside <script> must not be able to close the tag.
const ldTag = (obj) => `<script type="application/ld+json">${JSON.stringify(obj).replace(/</g, '\\u003c')}</script>`;

export function churchLd(cfg, base = SITE) {
  const c = cfg.content || {};
  const same = [real(c['ay.foot.ig']) || FACT.ig, real(c['ay.foot.yt']) || FACT.yt].filter((u) => /^https:\/\//.test(u));
  const time = /^\d{1,2}[:.]\d{2}$/.test(real(c['ay.sun.time'])) ? real(c['ay.sun.time']).replace('.', ':').padStart(5, '0') : FACT.sunday;
  return {
    '@context': 'https://schema.org',
    '@type': 'Church',
    '@id': base + '/#church',
    name: FACT.name,
    alternateName: FACT.alt,
    url: base + '/',
    logo: base + '/assets/icons/icon-512.png',
    image: base + '/assets/og/home.jpg',
    description: 'Youth church (gereja anak muda) in Pluit, North Jakarta. Sunday service at 10:00, serving teams and events for teens and students.',
    address: { '@type': 'PostalAddress', streetAddress: FACT.street, addressLocality: FACT.locality, addressRegion: FACT.region, postalCode: FACT.postal, addressCountry: 'ID' },
    areaServed: ['Pluit', 'Jakarta Utara', 'Jakarta'],
    openingHoursSpecification: [{ '@type': 'OpeningHoursSpecification', dayOfWeek: 'https://schema.org/Sunday', opens: time, closes: '12:00' }],
    sameAs: same,
    knowsLanguage: ['id', 'en'],
  };
}

export function eventLd(cfg, base = SITE, now = Date.now()) {
  const at = Number(cfg.settings?.event_at) || 0;
  if (!at || now > at + 6 * 3600e3) return null;
  const c = cfg.content || {};
  const name = real(c['event.name']) || 'Dwell in the Light';
  const iso = (ms) => new Date(ms + 7 * 3600e3).toISOString().slice(0, 19) + '+07:00';
  return {
    '@context': 'https://schema.org',
    '@type': 'Event',
    name: name.replace(/\b\w/g, (m) => m.toUpperCase()),
    description: 'Christmas celebration by AbbaYouth XYZ. Free entry, register online for your pass.',
    startDate: iso(at),
    endDate: iso(at + 3 * 3600e3),
    eventStatus: 'https://schema.org/EventScheduled',
    eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
    isAccessibleForFree: true,
    url: base + '/ditl',
    image: base + '/assets/og/ditl.jpg',
    location: { '@type': 'Place', name: real(c['event.venue']) || 'HOM, Pluit', address: { '@type': 'PostalAddress', streetAddress: FACT.street, addressLocality: FACT.locality, addressRegion: FACT.region, addressCountry: 'ID' } },
    organizer: { '@type': 'Organization', '@id': base + '/#church', name: FACT.name, url: base + '/' },
    offers: { '@type': 'Offer', price: 0, priceCurrency: 'IDR', availability: 'https://schema.org/InStock', url: base + '/register' },
  };
}

export function crumbsLd(items, base = SITE) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map(([name, path], i) => ({ '@type': 'ListItem', position: i + 1, name, item: abs(base, path) })),
  };
}

// One piece on its own page. `image` is a site path to its lead photo.
export function productLd(drop, p, { base = SITE, image = '' } = {}) {
  const vs = p.variants || [];
  const inStock = vs.some((v) => v.in_stock !== false && v.available !== 0);
  return {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: p.name,
    description: p.description || p.subtitle || `${p.name} from aboveall drop ${drop.number || '01'}, ${drop.name}.`,
    brand: { '@type': 'Brand', name: 'aboveall' },
    category: 'Apparel',
    ...(image ? { image: [abs(base, image)] } : {}),
    url: `${base}/aboveall/${drop.slug}/${p.slug}`,
    offers: {
      '@type': 'Offer',
      price: Number(p.price) || 0,
      priceCurrency: 'IDR',
      availability: inStock ? 'https://schema.org/InStoreOnly' : 'https://schema.org/OutOfStock',
      url: `${base}/aboveall/${drop.slug}/${p.slug}`,
      seller: { '@type': 'Organization', '@id': base + '/#church', name: FACT.name },
    },
  };
}

// What page() writes into <head>: a title, a description, a canonical address and any JSON-LD blocks.
export function seoHead({ title, desc, canonical, ld = [] } = {}) {
  return {
    title: title || null,
    desc: desc || null,
    canonical: canonical || null,
    tags: ld.filter(Boolean).map(ldTag).join(''),
  };
}
