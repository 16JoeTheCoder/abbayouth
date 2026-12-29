// Every word on the public pages, editable from studio Ctrl+K without anyone hand-tagging the HTML.
// A text node in a page file gets an id from its own words (hash of the collapsed text). An edit is stored as
// kv 't:<file>#<id>' = the new words ('' hides it); render.js swaps it in as the page streams out.
// Text that already has its own field (data-c), that the page script fills (data-p, data-list) or that sits in
// <head>, <script>, <style> or <svg> is left out: those are edited elsewhere or are not words people read.

// file (as in /_pages/<file>.html) → the studio page whose preview and publish it belongs to
export const TEXT_FILES = {
  ay: 'home',
  home: 'ditl',
  register: 'register',
  shop: 'shop',
  'tg/tee': 'shop',
  'tg/raglan-tee': 'shop',
  'tg/button-up': 'shop',
  'tg/longsleeve': 'shop',
  'tg/jorts': 'shop',
  'tg/cap': 'shop',
};
export const fileOf = (path) => {
  const m = /^\/_pages\/(.+)\.html$/.exec(path);
  return m && TEXT_FILES[m[1]] ? m[1] : null;
};

const collapse = (s) => String(s).replace(/\s+/g, ' ').trim();
export function textId(raw) {
  let h = 0x811c9dc5;
  const s = collapse(raw);
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193) >>> 0;
  return h.toString(16).padStart(8, '0');
}
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', middot: '·', rarr: '→', larr: '←', darr: '↓', rsquo: '’', lsquo: '‘', ldquo: '“', rdquo: '”', hellip: '…', mdash: '—', ndash: '–', times: '×' };
export const decode = (s) => s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => (e[0] === '#' ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : +e.slice(1)) : ENT[e.toLowerCase()] ?? m));

const VOID = new Set(['img', 'br', 'meta', 'link', 'input', 'source', 'hr', 'wbr', 'area', 'col', 'embed', 'param', 'track', 'base']);
const SKIP_TAG = new Set(['script', 'style', 'svg', 'template', 'head', 'title', 'noscript', 'textarea']);
const SKIP_ATTR = /\sdata-(c|p|list|c-href|c-attr|sun|sun-iso|year|foot)(?:[\s=>]|$)/;

// [{ id, raw, text, near }] for each editable text node in a page file, in page order. `near` names the section
// it sits in, to tell two identical words apart in search results.
export function indexHtml(html) {
  const out = [];
  const seen = new Set();
  const stack = []; // [tag, skip]
  let near = '';
  const re = /<!--[\s\S]*?-->|<![^>]*>|<(\/?)([a-zA-Z][a-zA-Z0-9-]*)((?:[^>"']|"[^"]*"|'[^']*')*)>|([^<]+)/g;
  let m;
  while ((m = re.exec(html))) {
    if (m[4] !== undefined) {
      if (stack.some((x) => x[1])) continue;
      const text = collapse(decode(m[4]));
      if (text.length < 2 || !/[\p{L}\p{N}]/u.test(text)) continue;
      const id = textId(m[4]);
      if (!seen.has(id)) {
        seen.add(id);
        out.push({ id, raw: m[4], text, near });
      }
      continue;
    }
    if (m[2] === undefined) continue; // comment
    const tag = m[2].toLowerCase();
    if (m[1]) {
      for (let i = stack.length - 1; i >= 0; i--) if (stack[i][0] === tag) { stack.length = i; break; }
      continue;
    }
    if (VOID.has(tag) || /\/\s*$/.test(m[3])) continue;
    if (tag === 'section' || tag === 'header' || tag === 'footer') {
      const id = /\sid="([^"]+)"/.exec(m[3])?.[1] || /\sdata-chap="([^"]+)"/.exec(m[3])?.[1] || /\saria-label="([^"]+)"/.exec(m[3])?.[1];
      near = id ? id.replace(/[-_]/g, ' ') : tag;
    }
    const parentSkip = stack.length ? stack[stack.length - 1][1] : false;
    stack.push([tag, parentSkip || SKIP_TAG.has(tag) || SKIP_ATTR.test(' ' + m[3])]);
  }
  return out;
}

// The page file's index, read once per isolate from the static assets.
const cache = new Map();
export async function pageIndex(env, file, origin = 'https://x.invalid') {
  if (cache.has(file)) return cache.get(file);
  if (!env.ASSETS) return []; // tests and scripts have no static files
  const res = await env.ASSETS.fetch(new Request(`${origin}/_pages/${file}.html`, { headers: { Accept: 'text/html' } }));
  const list = res.ok ? indexHtml(await res.text()) : [];
  cache.set(file, list);
  return list;
}

// HTMLRewriter text handler that swaps edited words in as the page streams (chunks of one text node are joined first).
export function textSwapper(map) {
  let buf = '';
  return {
    text(t) {
      if (t.removed) return; // inside something another handler already replaced
      buf += t.text;
      if (!t.lastInTextNode) return t.remove();
      const raw = buf;
      buf = '';
      const to = map[textId(raw)];
      if (to === undefined) return t.replace(raw, { html: true });
      const lead = /^\s*/.exec(raw)[0];
      const trail = /\s*$/.exec(raw)[0];
      t.replace(to === '' ? '' : lead + to + trail);
    },
  };
}
