// The one site footer (abbayouth xyz). Every public page has <footer data-foot>; render.js fills it from here,
// so the home, the aboveall shop, the piece pages and the event pages all end the same way.
import { escapeHtml } from './lib/http.js';

const IG_DEF = 'https://www.instagram.com/abbayouthxyz/';
const YT_DEF = 'https://www.youtube.com/c/abbalovexyz';
const okLink = (v, def) => (/^https:\/\/[^\s"'<>]+$/i.test(String(v || '').trim()) ? String(v).trim() : def);

export function footHtml(content = {}, { home = false } = {}) {
  const t = (k, d) => escapeHtml(content[k] != null && content[k] !== '' ? content[k] : d);
  const ig = okLink(content['ay.foot.ig'], IG_DEF);
  const yt = okLink(content['ay.foot.yt'], YT_DEF);
  const serve = home ? '#serve' : '/serve';
  return (
    `<p class="d wm" aria-hidden="true"><span class="ln">abbayouth </span><span class="ln x">xyz</span></p>` +
    `<div class="cols">` +
    `<div class="blurb"><img class="ay-logo" src="/assets/brand/ay-logo-256.webp" alt="AbbaYouth XYZ" width="96" height="96" loading="lazy" decoding="async">` +
    `<div><p data-c="ay.foot.blurb">${t('ay.foot.blurb', 'Teens and students in Pluit, figuring out faith together.')}</p><p class="id" lang="id">Gereja anak muda di Pluit, Jakarta Utara.</p></div></div>` +
    `<div><h3>visit</h3><p>Sundays · 10:00 AM</p><p>HOM, 3rd Floor<br>Jl. Pluit Raya No. 40–43<br>North Jakarta</p></div>` +
    `<div><h3>explore</h3><a href="/ditl">dwell in the light</a><a href="/aboveall">aboveall</a><a href="${serve}">serve with us</a></div>` +
    `<div><h3>follow</h3><a href="${escapeHtml(ig)}" rel="me noopener">instagram</a><a href="${escapeHtml(yt)}" rel="me noopener">youtube</a></div>` +
    `</div>` +
    `<div class="legal"><span>© ${new Date().getUTCFullYear()} AbbaYouth XYZ · <a href="/privacy">privacy</a> · <a href="/terms">terms</a></span><span data-c="ay.foot.credit">${t('ay.foot.credit', 'built by josef')}</span></div>`
  );
}

// Standalone streetwear footer for /aboveall and all drop/piece/bag/order pages.
export function aboveallFootHtml(content = {}) {
  const t = (k, d) => escapeHtml(content[k] != null && content[k] !== '' ? content[k] : d);
  const ig = okLink(content['ay.foot.ig'], IG_DEF);
  return (
    `<div class="aa-f-top">` +
    `<a class="aa-f-mark" href="/aboveall" aria-label="aboveall home"><img src="/assets/brand/aboveall-logo.webp" alt="aboveALL" width="160" height="50" loading="lazy" decoding="async"></a>` +
    `<p class="aa-f-tag" data-c="shop.footer">${t('shop.footer', 'To God Be The Glory · Est. Pluit')}</p>` +
    `</div>` +
    `<div class="aa-f-grid">` +
    `<div><h3>drop 01</h3><a href="/aboveall#drop">the drop</a><a href="/aboveall#list">price list</a><a href="/aboveall#look">every look</a><a href="/aboveall#how">how to get it</a></div>` +
    `<div><h3>orders</h3><a href="/aboveall/find">find my order</a><a href="/aboveall/bag">bag</a><a href="${escapeHtml(ig)}" rel="me noopener">instagram</a></div>` +
    `<div><h3>house</h3><a href="/">abbayouth xyz ↗</a><a href="/ditl">dwell in the light</a></div>` +
    `</div>` +
    `<div class="legal"><span>© ${new Date().getUTCFullYear()} aboveall · To God Be The Glory · Est. Pluit · <a href="/privacy">privacy</a> · <a href="/terms">terms</a></span><a class="aa-f-ay" href="/">abbayouth xyz</a></div>`
  );
}
