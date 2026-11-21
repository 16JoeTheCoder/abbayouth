// Serves a static HTML page with studio content injected by HTMLRewriter.
// Text is always set as text (escaped). Images get responsive srcsets. Theme becomes CSS vars.
import { config, imgSrc, srcset } from './lib/store.js';
import { SLOTS, IMAGE_WIDTHS, CONTENT } from './defaults.js';
import { secure, escapeHtml } from './lib/http.js';
import { linkHtml } from '../public/js/shared/autolink.js';

// Only same-site paths, anchors, https and wa.me/mailto links are ever written into an href.
export function safeHref(v) {
  const s = String(v || '').trim();
  if (/^(\/(?!\/)|#)[^\s"'<>]*$/.test(s)) return s;
  if (/^(https:\/\/|mailto:)[^\s"'<>]+$/i.test(s)) return s;
  return '';
}

// Public music for one page, or null. Visitors always start muted (music.js).
export function musicFor(cfg, pageKey) {
  if (!cfg.settings.music_on || !pageKey) return null;
  const m = cfg.music?.[pageKey];
  return m ? { src: `/music/${m.track}`, volume: m.volume, loop: m.loop, name: m.name } : null;
}

function faqHtml(list) {
  return (list || [])
    .filter((f) => f.visible && String(f.question).trim())
    .map((f) => `<details><summary>${escapeHtml(f.question)}</summary><p>${linkHtml(f.answer)}</p></details>`)
    .join('');
}

const kebab = (s) => s.replace(/[A-Z]/g, (m) => '-' + m.toLowerCase());

export function themeCss(theme) {
  const vars = Object.entries(theme.colors).map(([k, v]) => `--${kebab(k)}:${v}`).join(';');
  return `:root{${vars}}`;
}

export function fxClasses(theme) {
  return Object.entries(theme.effects).filter(([, on]) => !on).map(([k]) => 'no-' + k).join(' ');
}

const jsonForHtml = (data) => JSON.stringify(data).replace(/</g, '\\u003c').replace(/[\u2028\u2029]/g, (c) => (c === '\u2028' ? '\\u2028' : '\\u2029'));

// path: asset path, e.g. "/index.html". data: object for <script id="page-data">.
// music: page key for the studio music settings (home | ditl | register | pass | shop).
// frame: true lets the studio preview show the page in an iframe (same origin only).
export async function page(env, req, path, { data, status = 200, cfg, slotPrefix = '', music, frame = false } = {}) {
  cfg = cfg || (await config(env));
  const url = new URL(path, req.url);
  const asset = await env.ASSETS.fetch(new Request(url, { headers: { Accept: 'text/html' } }));
  if (!asset.ok) return new Response('not found', { status: 404 });
  const { content, theme, sections, slots } = cfg;
  const widthsFor = (name) => {
    const max = SLOTS[name]?.w || 2400;
    return IMAGE_WIDTHS.filter((w) => w <= max);
  };
  const rw = new HTMLRewriter()
    .on('html', {
      element(el) {
        const fx = fxClasses(theme);
        if (fx) el.setAttribute('class', ((el.getAttribute('class') || '') + ' ' + fx).trim());
        const mu = musicFor(cfg, music);
        if (mu) el.setAttribute('data-music', JSON.stringify(mu));
      },
    })
    .on('head', {
      element(el) {
        el.append(`<style>${themeCss(theme)}</style>`, { html: true });
      },
    })
    .on('[data-c]', {
      element(el) {
        const k = el.getAttribute('data-c');
        if (!(k in content)) return;
        const v = content[k];
        if (!v && el.hasAttribute('data-c-hide')) return el.remove();
        // Body text (multiline fields) gets phone → WhatsApp, email and URL links. Text stays escaped.
        if (CONTENT[k]?.multiline && !el.hasAttribute('data-c-plain')) el.setInnerContent(linkHtml(v), { html: true });
        else el.setInnerContent(v);
      },
    })
    .on('[data-c-href]', {
      element(el) {
        const k = el.getAttribute('data-c-href');
        if (!(k in content)) return;
        const href = safeHref(content[k]);
        if (href) el.setAttribute('href', href);
        else if (el.hasAttribute('data-c-hide')) el.remove();
      },
    })
    .on('[data-faq]', {
      element(el) {
        el.setInnerContent(faqHtml(cfg.faqs?.[el.getAttribute('data-faq')]), { html: true });
      },
    })
    .on('[data-c-attr]', {
      // data-c-attr="aria-label:key"
      element(el) {
        const [attr, k] = (el.getAttribute('data-c-attr') || '').split(':');
        if (attr && k in content) el.setAttribute(attr, content[k]);
      },
    })
    .on('[data-hide-empty]', {
      element(el) {
        const k = el.getAttribute('data-hide-empty');
        if (k in content && !content[k]) el.remove();
      },
    })
    .on('img[data-m]', {
      element(el) {
        let name = el.getAttribute('data-m');
        if (slotPrefix && name.startsWith('~')) name = slotPrefix + name.slice(1);
        const s = slots[name];
        if (!s) {
          el.removeAttribute('src');
          el.setAttribute('hidden', '');
          return;
        }
        const ws = widthsFor(name);
        el.setAttribute('src', imgSrc(s.media, ws[Math.min(1, ws.length - 1)]));
        el.setAttribute('srcset', srcset(s.media, ws));
        if (!el.getAttribute('sizes')) el.setAttribute('sizes', '100vw');
        if (s.alt != null && el.getAttribute('alt') !== '') el.setAttribute('alt', s.alt);
        if (!el.getAttribute('loading')) el.setAttribute('loading', 'lazy');
        el.setAttribute('decoding', 'async');
      },
    })
    .on('[data-logo]', {
      // Text "DITL" in Bootzy until a logo is uploaded to the logo slot.
      element(el) {
        const s = slots.logo;
        if (!s) return;
        const h = el.getAttribute('data-logo') || '40';
        el.replace(`<img src="${imgSrc(s.media, 480)}" srcset="${srcset(s.media, [480, 960])}" sizes="${escapeHtml(h)}px" alt="DITL" class="logo-img" style="height:${Number(h) || 40}px">`, { html: true });
      },
    })
    .on('[data-section]', {
      element(el) {
        const [pg, id] = (el.getAttribute('data-section') || '').split(':');
        const s = sections[pg];
        if (!s) return;
        if (s.hidden.includes(id)) return el.remove();
        el.setAttribute('data-order', String(s.order.indexOf(id)));
      },
    })
    .on('script#page-data', {
      element(el) {
        el.setInnerContent(jsonForHtml(data || {}), { html: true });
      },
    });
  const out = rw.transform(asset);
  const res = new Response(out.body, { status, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });
  return secure(res, { html: true, frame });
}
