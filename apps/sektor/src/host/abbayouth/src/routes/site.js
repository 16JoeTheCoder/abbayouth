// v2 public routes: community home (/), sitemap/robots, QR short links, music files, serve sign-up.
import { json, body, fail, str, rateLimit, turnstile, ip, escapeHtml } from '../lib/http.js';
import { config, publishedForm, audit, imgSrc, srcset } from '../lib/store.js';
import { page, safeHref } from '../render.js';
import { loadDrops } from '../lib/shop.js';
import { checkAll, normalizeEmail, normalizePhone, DEFAULT_SERVE_FORM } from '../../../public/js/shared/form.js';
import { IMAGE_WIDTHS } from '../defaults.js';
import { SITE, seoHead, churchLd, eventLd, websiteLd } from '../seo.js';
import { OWN_PAGES } from './shop.js';

const idr = (n) => 'Rp ' + Number(n || 0).toLocaleString('id-ID');
const W = (max) => IMAGE_WIDTHS.filter((w) => w <= max);
const imgTag = (media, { alt = '', sizes = '100vw', max = 1600, cls = '', pos = '', eager = false } = {}) => {
  if (!media) return '';
  const ws = W(max);
  return `<img${cls ? ` class="${cls}"` : ''} src="${imgSrc(media, ws[Math.min(1, ws.length - 1)])}" srcset="${srcset(media, ws)}" sizes="${escapeHtml(sizes)}" alt="${escapeHtml(alt)}"${pos ? ` style="object-position:${escapeHtml(pos)}"` : ''} ${eager ? 'fetchpriority="high"' : 'loading="lazy"'} decoding="async">`;
};
const POS = /^\d{1,3}% \d{1,3}%$/;

// "event" until the event evening is over (event_at + 8h), then the message; or whatever the team pinned.
export function featuredMode(mode, eventAt, now = Date.now()) {
  if (mode === 'event' || mode === 'message') return mode;
  return now < Number(eventAt) + 8 * 3600_000 ? 'event' : 'message';
}

// The coming Sunday in WIB (UTC+7), as { d: 'sun 23.11', iso: '2026-11-23' }. Today counts if it's Sunday.
export function nextSunday(now = Date.now()) {
  const wib = new Date(now + 7 * 3600_000);
  const add = (7 - wib.getUTCDay()) % 7;
  const s = new Date(wib.getTime() + add * 86400_000);
  const dd = String(s.getUTCDate()).padStart(2, '0');
  const mm = String(s.getUTCMonth() + 1).padStart(2, '0');
  return { d: `sun ${dd}.${mm}`, iso: `${s.getUTCFullYear()}-${mm}-${dd}` };
}

// Lookbook frames with live name, price and "N left" from D1 (only for products in a live drop).
export function lookbookFrames(items, drops) {
  const prods = new Map();
  for (const d of drops) for (const p of d.products) if (p.active) prods.set(String(p.id), { p, d });
  return (items || []).filter((x) => x && x.media).map((x) => {
    const hit = prods.get(String(x.product || ''));
    const live = hit && (hit.d.state === 'live' || hit.d.state === 'soldout');
    return {
      media: x.media,
      alt: x.alt || '',
      pos: POS.test(x.pos || '') ? x.pos : '50% 40%',
      name: live ? hit.p.name : x.label || '',
      price: live ? idr(hit.p.price) : '',
      left: live ? hit.p.available : null,
      href: live ? `/aboveall/${hit.d.slug}` : '/aboveall',
    };
  });
}

function lookHtml(frames) {
  const one = (f, dup) =>
    `<a class="lk" href="${escapeHtml(f.href)}"${dup ? ' aria-hidden="true" tabindex="-1"' : ''}>` +
    imgTag(f.media, { alt: dup ? '' : f.alt, sizes: '(max-width: 700px) 70vw, 360px', max: 960, pos: f.pos }) +
    `<span class="lk-cap"><span class="lk-t"><span class="lk-n">${escapeHtml(f.name)}</span>` +
    (f.left != null ? `<span class="lk-left">${f.left > 0 ? `${f.left} left` : 'sold out'}</span>` : '') +
    `</span>${f.price ? `<span class="lk-p">${escapeHtml(f.price)}</span>` : ''}</span></a>`;
  if (!frames.length) return '';
  return frames.map((f) => one(f, false)).join('') + frames.map((f) => one(f, true)).join('');
}

function teamsHtml(teams) {
  const tabs = teams
    .map((t, k) => `<button class="tab" role="tab" id="tab-${k}" aria-controls="team-panel" aria-selected="${k === 0}" tabindex="${k === 0 ? 0 : -1}" data-k="${k}"><span class="tab-t">${escapeHtml(t.t)}</span><span class="tab-n">${escapeHtml(t.need)}</span></button>`)
    .join('');
  const panels = teams
    .map((t, k) =>
      `<div class="team" data-k="${k}"${k ? ' hidden' : ''}><div class="team-img">${imgTag(t.media, { alt: t.alt, sizes: '(max-width: 900px) 100vw, 50vw', max: 1600, pos: POS.test(t.pos || '') ? t.pos : '50% 40%' })}</div>` +
      `<div class="team-tx"><span class="ey">you’ll</span><span class="team-d">${escapeHtml(t.d)}</span><span class="team-c">commitment: ${escapeHtml(t.c)}</span></div></div>`)
    .join('');
  return { tabs, panels };
}

export async function homePage(req, env, { cfg, preview = false } = {}) {
  cfg = cfg || (await config(env));
  const drops = await loadDrops(env);
  const frames = lookbookFrames(cfg.lists.lookbook, drops);
  const teams = (cfg.lists.teams || []).slice(0, 6);
  const t = teamsHtml(teams);
  const mode = featuredMode(cfg.content['ay.featured.mode'], cfg.settings.event_at);
  const sun = nextSunday();
  const hasDrop = drops.some((d) => d.state === 'live');
  const wa = normalizePhone(cfg.content['ay.sun.wa']).replace(/\D/g, '');
  const res = await page(env, req, '/_pages/ay.html', {
    cfg,
    music: 'home',
    frame: preview,
    seo: seoHead({ ld: [websiteLd(env.SITE_URL || SITE), churchLd(cfg, env.SITE_URL || SITE), eventLd(cfg, env.SITE_URL || SITE)] }),
    data: { eventAt: Number(cfg.settings.event_at), mode, hasDrop, sunday: sun },
  });
  const maps = safeHref(cfg.content['ay.sun.maps']) || `https://maps.google.com/?q=${encodeURIComponent(cfg.content['ay.sun.address'].replace(/\n/g, ', '))}`;
  return new HTMLRewriter()
    .on('[data-feat]', { element: (el) => (el.getAttribute('data-feat') !== mode ? el.remove() : null) })
    .on('[data-list="lookbook"]', { element: (el) => el.setInnerContent(lookHtml(frames), { html: true }) })
    .on('[data-empty-look]', { element: (el) => (frames.length ? el.remove() : null) })
    .on('[data-list="team-tabs"]', { element: (el) => el.setInnerContent(t.tabs, { html: true }) })
    .on('[data-list="team-panels"]', { element: (el) => el.setInnerContent(t.panels, { html: true }) })
    .on('[data-new-drop]', { element: (el) => (hasDrop ? null : el.remove()) })
    .on('[data-sun]', { element: (el) => el.setInnerContent(sun.d) })
    .on('[data-sun-iso]', { element: (el) => el.setAttribute('datetime', sun.iso) })
    .on('[data-maps]', { element: (el) => el.setAttribute('href', maps) })
    .on('[data-wa]', { element: (el) => (wa.length >= 8 ? el.setAttribute('href', `https://wa.me/${wa}`) : el.remove()) })
    .on('[data-year]', { element: (el) => el.setInnerContent(String(new Date().getUTCFullYear())) })
    .transform(res);
}

// /ditl: the event page, with its Event structured data while the event is still ahead.
export async function ditlPage(req, env) {
  const cfg = await config(env);
  const base = env.SITE_URL || SITE;
  return page(env, req, '/_pages/home.html', { cfg, music: 'ditl', seo: seoHead({ canonical: base + '/ditl', ld: [eventLd(cfg, base)] }) });
}

// ---------------------------------------------------------------- sitemap / robots
export async function sitemap(env, req) {
  const base = env.SITE_URL || new URL(req.url).origin;
  const day = new Date().toISOString().slice(0, 10);
  const urls = [['/', 'weekly', '1.0'], ['/aboveall', 'weekly', '0.8'], ['/ditl', 'weekly', '0.7'], ['/register', 'weekly', '0.6'], ['/serve', 'monthly', '0.6'], ['/privacy', 'yearly', '0.2'], ['/terms', 'yearly', '0.2']];
  // every visible piece page, so each one can be found on its own
  try {
    const drops = await loadDrops(env);
    for (const d of drops) {
      if (!['live', 'upcoming', 'soldout'].includes(d.state)) continue;
      for (const p of d.products) if (p.active && p.slug && (d.slug !== 'tgbtg' || OWN_PAGES.includes(p.slug))) urls.push([`/aboveall/${d.slug}/${p.slug}`, 'weekly', '0.7']);
    }
  } catch { /* the fixed pages still go out */ }
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map(([u, f, pr]) => `  <url><loc>${base}${u}</loc><lastmod>${day}</lastmod><changefreq>${f}</changefreq><priority>${pr}</priority></url>`).join('\n')}\n</urlset>\n`;
  return new Response(xml, { headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=3600' } });
}
export function robots(env, req) {
  const base = env.SITE_URL || new URL(req.url).origin;
  const txt = `User-agent: *\nDisallow: /admin\nDisallow: /studio\nDisallow: /scan\nDisallow: /api/\nDisallow: /p/\nDisallow: /o/\nDisallow: /q/\nDisallow: /b/\nSitemap: ${base}/sitemap.xml\n`;
  return new Response(txt, { headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'public, max-age=3600' } });
}

// ---------------------------------------------------------------- QR short links
export const QR_SLUG = /^[a-z0-9](?:[a-z0-9-]{0,30}[a-z0-9])?$/;

export function deviceClass(ua) {
  const s = String(ua || '');
  if (/iPad|Tablet|(Android(?!.*Mobile))/i.test(s)) return 'tablet';
  if (/Mobi|iPhone|Android/i.test(s)) return 'phone';
  if (/Windows|Macintosh|Linux|CrOS/i.test(s)) return 'desktop';
  return 'other';
}

// 302 (never 301) so the destination can change after printing. Unknown/archived → home.
export async function qrRedirect(req, env, ctx, slug) {
  const home = new URL('/', req.url).href;
  if (!QR_SLUG.test(slug)) return Response.redirect(home, 302);
  const q = await env.DB.prepare('SELECT id, target FROM qr_codes WHERE slug = ? AND archived_at IS NULL').bind(slug).first();
  if (!q) return Response.redirect(home, 302);
  const target = safeHref(q.target) || '/';
  const country = /^[A-Z]{2}$/.test(req.cf?.country || '') ? req.cf.country : null;
  // Logged after the response is sent. No IP, no user agent string, nothing personal.
  ctx.waitUntil(env.DB.prepare('INSERT INTO qr_scans (qr_id, at, device_class, country) VALUES (?, ?, ?, ?)').bind(q.id, Date.now(), deviceClass(req.headers.get('User-Agent')), country).run().catch((e) => console.error('qr scan log', e?.message)));
  return new Response(null, { status: 302, headers: { Location: new URL(target, req.url).href, 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' } });
}

// ---------------------------------------------------------------- music (R2 music/<id>)
export async function serveMusic(req, env, id) {
  if (!/^[a-z0-9]{6,24}$/.test(id)) return new Response('not found', { status: 404 });
  const range = req.headers.get('Range');
  const obj = await env.MEDIA.get(`music/${id}`, range ? { range: req.headers } : {});
  if (!obj) return new Response('not found', { status: 404 });
  const h = new Headers({ 'Content-Type': obj.httpMetadata?.contentType || 'audio/mpeg', 'Accept-Ranges': 'bytes', 'Cache-Control': 'public, max-age=31536000, immutable', ETag: obj.httpEtag });
  if (range && obj.range) {
    const { offset = 0, length = obj.size - offset } = obj.range;
    h.set('Content-Range', `bytes ${offset}-${offset + length - 1}/${obj.size}`);
    h.set('Content-Length', String(length));
    return new Response(obj.body, { status: 206, headers: h });
  }
  h.set('Content-Length', String(obj.size));
  return new Response(obj.body, { headers: h });
}

// ---------------------------------------------------------------- serve sign-up (/serve)
export async function serveForm(env) {
  return (await publishedForm(env, 'serve')) || { id: null, def: DEFAULT_SERVE_FORM };
}

export async function servePage(req, env) {
  const form = await serveForm(env);
  const team = new URL(req.url).searchParams.get('team') || '';
  return page(env, req, '/_pages/serve.html', { music: 'home', data: { kind: 'serve', open: true, form: form.def, version: 's' + (form.id || 0), sitekey: env.TURNSTILE_SITEKEY || '', team: /^[a-z0-9_-]{1,40}$/.test(team) ? team : '' } });
}

export async function serveSubmit(req, env) {
  await rateLimit(env.RL_PUBLIC, 'serve:' + ip(req));
  const b = await body(req, 32 * 1024);
  await turnstile(env, b.turnstile, req);
  if (b.consent !== true) fail(400, 'please tick the consent box');
  const form = await serveForm(env);
  const { answers, core, errors } = checkAll(form.def, b.answers);
  if (Object.keys(errors).length) fail(400, 'some answers need a look', { errors });
  const name = str(core.name, 120);
  const email = normalizeEmail(core.email);
  if (!email || !core.whatsapp || name.length < 2) fail(400, 'name, email and whatsapp are needed');
  const recent = await env.DB.prepare('SELECT COUNT(*) AS n FROM serve_signups WHERE email = ? AND created_at > ?').bind(email, Date.now() - 86400_000).first();
  if (recent.n >= 3) fail(429, 'we already have your sign-up. a team lead will message you');
  const r = await env.DB.prepare('INSERT INTO serve_signups (name, email, whatsapp, answers, form_version, created_at) VALUES (?, ?, ?, ?, ?, ?)').bind(name, email, core.whatsapp, JSON.stringify(answers), form.id, Date.now()).run();
  await audit(env, 'public', 'serve.signup', r.meta.last_row_id);
  return json({ ok: true });
}
