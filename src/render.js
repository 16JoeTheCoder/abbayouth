// Serves a static HTML page with studio content injected by HTMLRewriter.
// Text is always set as text (escaped). Images get responsive srcsets. Theme becomes CSS vars.
import { config, imgSrc, srcset } from './lib/store.js';
import { SLOTS, IMAGE_WIDTHS } from './defaults.js';
import { secure, escapeHtml } from './lib/http.js';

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
export async function page(env, req, path, { data, status = 200, cfg, slotPrefix = '' } = {}) {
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
        el.setInnerContent(v);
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
  return secure(res, { html: true });
}
