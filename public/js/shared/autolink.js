// Turns admin-typed text into safe linked HTML: phone numbers → WhatsApp, emails → mailto, URLs.
// Text is always escaped first; only <a> tags we build ourselves are added. Case is kept.
import { phonesIn, waLink } from './phone.js';

const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const URL_RE = /\bhttps?:\/\/[^\s<>"']+[^\s<>"'.,;:!?)\]]/g;
const WWW_RE = /\bwww\.[a-z0-9-]+(\.[a-z0-9-]+)+(\/[^\s<>"']*[^\s<>"'.,;:!?)\]])?/gi;

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// Returns [{ t, href?, kind? }] covering the whole text in order.
export function segments(text) {
  const s = String(text ?? '');
  const found = [];
  const add = (start, end, href, kind) => {
    if (found.some((f) => start < f.end && end > f.start)) return; // first match wins
    found.push({ start, end, href, kind });
  };
  for (const m of s.matchAll(URL_RE)) add(m.index, m.index + m[0].length, m[0], 'url');
  for (const m of s.matchAll(WWW_RE)) add(m.index, m.index + m[0].length, 'https://' + m[0], 'url');
  for (const m of s.matchAll(EMAIL)) add(m.index, m.index + m[0].length, 'mailto:' + m[0], 'email');
  for (const p of phonesIn(s)) add(p.start, p.end, waLink(p.e164), 'phone');
  found.sort((a, b) => a.start - b.start);
  const out = [];
  let at = 0;
  for (const f of found) {
    if (f.start > at) out.push({ t: s.slice(at, f.start) });
    out.push({ t: s.slice(f.start, f.end), href: f.href, kind: f.kind });
    at = f.end;
  }
  if (at < s.length) out.push({ t: s.slice(at) });
  return out;
}

export const hasPhone = (text) => segments(text).some((x) => x.kind === 'phone');

// Escaped HTML with links. Line breaks become <br>.
export function linkHtml(text) {
  return segments(text)
    .map((x) => {
      const t = esc(x.t).replace(/\n/g, '<br>');
      if (!x.href) return t;
      const ext = x.kind !== 'email';
      return `<a href="${esc(x.href)}"${ext ? ' target="_blank" rel="noopener"' : ''}>${t}</a>`;
    })
    .join('');
}
