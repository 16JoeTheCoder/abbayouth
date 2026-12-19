// abbayouthpluit.com: one Worker serving pages (static assets + injected content) and /api/*.
import { json, body, secure, HttpError, sameOrigin } from './lib/http.js';
import { identify, can } from './lib/auth.js';
import { page } from './render.js';
import * as ev from './routes/event.js';
import * as shop from './routes/shop.js';
import * as scan from './routes/scan.js';
import * as studio from './routes/studio.js';
import * as batch from './routes/batch.js';
import * as walkin from './routes/walkin.js';
import * as preorder from './routes/preorder.js';
import * as po from './routes/po.js';
import { handleMcp } from './routes/mcp.js';
import { serveImage, serveProof } from './routes/media.js';
import * as site from './routes/site.js';
import { draftConfig } from './routes/studio-v2.js';
import { PAGES } from './defaults.js';
import { scheduled } from './cron.js';
import { edgeKey, edgeGet, edgePut, edgePurge } from './lib/edge.js';
import { createSoftRun, listSoftRuns, deleteSoftRun, deleteAllSoftRuns } from './lib/soft-run.js';

const TOKEN = '([A-Za-z0-9-]{4,40}\\.[A-Za-z0-9_-]{22})';
const re = (s) => new RegExp('^' + s + '$');
const R = {
  pass: re(`/p/${TOKEN}`),
  batchPage: re(`/b/${TOKEN}`),
  batchApi: re(`/api/batch/${TOKEN}`),
  batchMembers: re(`/api/batch/${TOKEN}/members`),
  batchMember: re(`/api/batch/${TOKEN}/members/([A-Za-z0-9-]{4,30})`),
  batchRevoke: re(`/api/batch/${TOKEN}/revoke`),
  ticket: re(`/o/${TOKEN}`),
  qr: re(`/qr/(p|o)/${TOKEN}\\.png`),
  img: re('/img/([a-z0-9-]{4,40})/(\\d{3,4})\\.webp'),
  proof: re('/files/proof/(XYZ-[A-Z0-9]{5})'),
  order: re(`/aboveall/order/${TOKEN}`),
  orderApi: re(`/api/shop/order/${TOKEN}`),
  proofApi: re(`/api/shop/order/${TOKEN}/proof`),
  drop: re('/aboveall/([a-z0-9][a-z0-9-]{0,39})'),
  item: re('/aboveall/([a-z0-9][a-z0-9-]{0,39})/([a-z0-9][a-z0-9-]{0,59})'),
  q: re('/q/([^/]{1,40})'),
  music: re('/music/([a-z0-9]{6,24})'),
  preview: re('/admin/preview/(home|ditl|register|pass|shop|aboveall)'),
  previewItem: re('/admin/preview/item/([a-z0-9][a-z0-9-]{0,39})/([a-z0-9][a-z0-9-]{0,59})'),
  softRunId: re('/api/admin/soft-run/([A-Za-z0-9-]{2,50})'),
};

async function route(req, env, ctx) {
  const url = new URL(req.url);
  let p = url.pathname;
  const m = req.method;

  if (url.hostname.startsWith('www.')) {
    url.hostname = url.hostname.slice(4);
    return Response.redirect(url.toString(), 301);
  }
  if (p.length > 1 && p.endsWith('/')) p = p.slice(0, -1);
  if (p === '/api/mcp') return handleMcp(req, env, ctx);
  if (p.startsWith('/_pages')) return new Response('not found', { status: 404 });
  if (m !== 'GET' && m !== 'HEAD' && !sameOrigin(req)) return json({ error: 'cross-site request blocked' }, 403);

  let x;
  // ---- images and files
  if ((x = R.img.exec(p))) return serveImage(req, env, ctx, x[1], x[2]);
  if ((x = R.qr.exec(p))) return ev.passQr(req, env, x[1], x[2]);
  if ((x = R.proof.exec(p))) return serveProof(req, env, x[1]);

  // ---- public API
  if (p.startsWith('/api/')) {
    if (p === '/api/register' && m === 'POST') return ev.register(req, env, ctx);
    if (p === '/api/pass/resend' && m === 'POST') return ev.resend(req, env);
    if (p === '/api/lost' && m === 'POST') return ev.lost(req, env, ctx);
    if (p === '/api/serve' && m === 'POST') return site.serveSubmit(req, env);
    if (p === '/api/shop/stock' && m === 'GET') return shop.stock(req, env);
    if (p === '/api/po/catalog' && m === 'GET') return po.catalog(req, env);
    if (p === '/api/po/submit' && m === 'POST') return po.submit(req, env, ctx);
    if (p === '/api/shop/checkout' && m === 'POST') return shop.checkout(req, env, ctx);
    if (p === '/api/shop/find' && m === 'POST') return shop.find(req, env, ctx);
    if ((x = R.proofApi.exec(p)) && m === 'POST') return shop.uploadProof(req, env, ctx, x[1]);
    if ((x = R.orderApi.exec(p)) && m === 'GET') return shop.orderStatus(req, env, x[1]);
    if ((x = R.batchApi.exec(p)) && m === 'GET') return batch.getBatch(req, env, x[1]);
    if ((x = R.batchMembers.exec(p)) && m === 'POST') return batch.addMember(req, env, x[1]);
    if ((x = R.batchMember.exec(p)) && m === 'PUT') return batch.updateMember(req, env, x[1], x[2]);
    if ((x = R.batchMember.exec(p)) && m === 'DELETE') return batch.deleteMember(req, env, x[1], x[2]);
    if ((x = R.batchRevoke.exec(p)) && m === 'POST') return batch.toggleRevoke(req, env, x[1]);

    if (p.startsWith('/api/scan/') || p.startsWith('/api/studio/') || p.startsWith('/api/admin/')) {
      const user = await identify(req, env);
      if (!user) return json({ error: 'please sign in again', signin: true }, 401);
      if (!user.roles.length) return json({ error: 'your account has no access yet' }, 403);
      if (p === '/api/scan/me') return scan.me(req, env, user);
      if (p === '/api/scan/guests' && m === 'GET') return scan.guests(req, env, user);
      if (p === '/api/scan/activity' && m === 'GET') return scan.activity(req, env, user);
      if (p === '/api/scan/activity/clear' && m === 'POST') return scan.clearActivity(req, env, user);
      if (p === '/api/scan/door' && m === 'POST') return scan.door(req, env, user);
      if (p === '/api/scan/collect/lookup' && m === 'POST') return scan.collectLookup(req, env, user);
      if (p === '/api/scan/collect/mark' && m === 'POST') return scan.collectMark(req, env, user);
      if (p === '/api/admin/soft-run' && m === 'GET') {
        if (!can(user, 'bulk')) return json({ error: 'no access' }, 403);
        return json(await listSoftRuns(env, env.SITE_URL || url.origin));
      }
      if (p === '/api/admin/soft-run' && m === 'POST') {
        if (!can(user, 'bulk')) return json({ error: 'no access' }, 403);
        const b = await body(req);
        const res = await createSoftRun(env, env.SITE_URL || url.origin, user.email, b);
        ctx.waitUntil(edgePurge(env, url.origin));
        return json(res);
      }
      if ((x = R.softRunId.exec(p)) && m === 'DELETE') {
        if (!can(user, 'bulk')) return json({ error: 'no access' }, 403);
        const id = x[1];
        const res = id === 'all' ? await deleteAllSoftRuns(env, user.email) : await deleteSoftRun(env, user.email, id);
        if (!res.ok) return json(res, 404);
        ctx.waitUntil(edgePurge(env, url.origin));
        return json(res);
      }
      if (p === '/api/admin/walkin/boot' && m === 'GET') {
        if (!can(user, 'door')) return json({ error: 'no access' }, 403);
        return walkin.boot(req, env, user);
      }
      if (p === '/api/admin/walkin/config' && m === 'POST') {
        if (!can(user, 'form')) return json({ error: 'no access' }, 403);
        const res = await walkin.saveConfig(req, env, user);
        if (res.status < 400) ctx.waitUntil(edgePurge(env, url.origin));
        return res;
      }
      if (p === '/api/admin/walkin/register' && m === 'POST') {
        if (!can(user, 'door')) return json({ error: 'no access' }, 403);
        const res = await walkin.register(req, env, ctx, user);
        if (res.status < 400) ctx.waitUntil(edgePurge(env, url.origin));
        return res;
      }
      if (p === '/api/admin/preorder/boot' && m === 'GET') {
        if (!can(user, 'shop')) return json({ error: 'no access' }, 403);
        return preorder.boot(req, env, user);
      }
      if (p === '/api/admin/preorder/fulfillment' && m === 'POST') {
        if (!can(user, 'shop')) return json({ error: 'no access' }, 403);
        const res = await preorder.setFulfillment(req, env, user);
        if (res.status < 400) ctx.waitUntil(edgePurge(env, url.origin));
        return res;
      }
      if (p === '/api/admin/preorder/create' && m === 'POST') {
        if (!can(user, 'shop')) return json({ error: 'no access' }, 403);
        const res = await preorder.create(req, env, ctx, user);
        if (res.status < 400) ctx.waitUntil(edgePurge(env, url.origin));
        return res;
      }
      if (
        m === 'GET' &&
        (p === '/api/studio/bootstrap' || p === '/api/admin/bootstrap' || p === '/api/studio/boot' || p === '/api/admin/boot') &&
        !can(user, 'studio') &&
        can(user, 'door')
      ) {
        return json({
          email: user.email,
          roles: user.roles,
          caps: {
            studio: false,
            attendees: false,
            bulk: false,
            form: false,
            site: false,
            shop: false,
            door: true,
            collect: can(user, 'collect'),
            settings: false,
            shopSettings: false,
            roles: false,
            purge: false,
            audit: false,
          },
          config: { settings: {} },
        });
      }
      if (p.startsWith('/api/studio/') || p.startsWith('/api/admin/')) {
        const sub = p.startsWith('/api/admin/') ? p.slice('/api/admin/'.length) : p.slice('/api/studio/'.length);
        const res = await studio.handle(req, env, ctx, user, sub);
        // any saved change: drop this data centre's cached pages so the change shows at once
        if (m !== 'GET' && res.status < 400) ctx.waitUntil(edgePurge(env, url.origin));
        return res;
      }
    }
    return json({ error: 'not found' }, 404);
  }

  if (m !== 'GET' && m !== 'HEAD') return new Response('method not allowed', { status: 405 });

  // ---- community home + event pages
  if (p === '/') return site.homePage(req, env);
  if (p === '/ditl') return site.ditlPage(req, env);
  if (p === '/register') return ev.registerPage(req, env);
  if (p === '/quick-register') return ev.quickRegisterPage(req, env);
  // old addresses: the form lives at /register; the event page at /ditl
  if (p === '/ditl/register') return Response.redirect(new URL('/register' + url.search, req.url).href, 301);
  if (p === '/event' || p === '/home') return Response.redirect(new URL('/ditl', req.url).href, 301);
  if (p === '/serve') return site.servePage(req, env);
  if (p === '/privacy' || p === '/terms') return page(env, req, '/_pages' + p + '.html');
  if (p === '/sitemap.xml') return site.sitemap(env, req);
  if (p === '/robots.txt') return site.robots(env, req);
  if ((x = R.q.exec(p))) return site.qrRedirect(req, env, ctx, x[1].toLowerCase());
  if ((x = R.music.exec(p))) return site.serveMusic(req, env, x[1]);
  if (p === '/qr') return ev.qrPage(req, env);
  if (p === '/lost') return Response.redirect(new URL('/qr' + url.search, req.url).href, 301);
  if ((x = R.pass.exec(p))) return ev.passPage(req, env, x[1]);
  if ((x = R.batchPage.exec(p))) return batch.portalPage(req, env, x[1]);
  if ((x = R.ticket.exec(p))) return shop.ticketPage(req, env, x[1]);

  // ---- aboveall pages (301 redirect legacy /shop & /shop/* preserving subpath and query)
  if (p === '/shop' || p.startsWith('/shop/')) {
    return Response.redirect(new URL('/aboveall' + p.slice(5) + url.search, req.url).href, 301);
  }
  if (p === '/po') return Response.redirect(new URL('/aboveall/po' + url.search, req.url).href, 301);
  if (p === '/aboveall') return shop.hubPage(req, env);
  if (p === '/aboveall/po') return po.poPage(req, env);
  if (p === '/aboveall/cart') return Response.redirect(new URL('/aboveall/bag' + url.search, req.url).href, 302);
  if (p === '/aboveall/archive') return Response.redirect(new URL('/aboveall' + url.search, req.url).href, 302);
  if (p === '/aboveall/bag') return shop.simplePage(req, env, 'bag');
  if (p === '/aboveall/find') return shop.simplePage(req, env, 'find');
  if ((x = R.order.exec(p))) return shop.orderPage(req, env, x[1]);
  if ((x = R.drop.exec(p))) return shop.dropPage(req, env, x[1]);
  if ((x = R.item.exec(p))) return shop.itemPage(req, env, x[1], x[2]);

  // ---- staff apps (Cloudflare Access in front; roles checked here and on every API call)
  if (p === '/studio' || p.startsWith('/studio/')) {
    return Response.redirect(new URL('/admin' + p.slice(7) + url.search, req.url).href, 301);
  }
  if ((x = R.previewItem.exec(p))) {
    // A product page for the admin shop editor, drafts included (iframe; the editor pushes unsaved edits by postMessage).
    const user = await identify(req, env);
    if (!can(user, 'shop')) return page(env, req, '/_pages/no-access.html', { status: 403, data: { email: user?.email || null } });
    return shop.itemPage(req, env, x[1], x[2], { preview: true, cfg: await draftConfig(env, 'shop') });
  }
  if ((x = R.preview.exec(p))) {
    // Live preview of a page with its unpublished drafts, for the admin Pages editor (iframe).
    const user = await identify(req, env);
    const pg = x[1] === 'aboveall' ? 'shop' : x[1];
    if (!can(user, pg === 'shop' ? 'shop' : 'site')) return page(env, req, '/_pages/no-access.html', { status: 403, data: { email: user?.email || null } });
    const cfg = await draftConfig(env, pg);
    if (pg === 'home') return site.homePage(req, env, { cfg, preview: true });
    if (pg === 'register') return ev.registerPage(req, env, { cfg, preview: true });
    if (pg === 'pass') return ev.passPreview(req, env, { cfg });
    if (pg === 'shop') return shop.hubPage(req, env, { cfg, preview: true });
    return page(env, req, '/_pages/home.html', { cfg, frame: true });
  }
  if (p === '/admin/preview') {
    const user = await identify(req, env);
    if (!can(user, 'form')) return page(env, req, '/_pages/no-access.html', { status: 403, data: { email: user?.email || null } });
    const row = await env.DB.prepare("SELECT id, definition FROM form_versions WHERE status IN ('draft','published') ORDER BY CASE status WHEN 'draft' THEN 0 ELSE 1 END, id DESC LIMIT 1").first();
    return page(env, req, '/_pages/register.html', { data: { open: true, preview: true, form: row ? JSON.parse(row.definition) : null, version: 'p' + (row?.id || 0), sitekey: '' } });
  }
  if (p === '/desk') {
    const user = await identify(req, env);
    if (!user) {
      return new Response(null, {
        status: 302,
        headers: { Location: new URL('/admin?next=%2Fdesk', req.url).href, 'Cache-Control': 'no-store' },
      });
    }
    if (!(can(user, 'door') || can(user, 'shop') || can(user, 'collect'))) {
      return page(env, req, '/_pages/no-access.html', { status: 403, data: { email: user.email } });
    }
    return page(env, req, '/_pages/desk.html', {
      data: {
        email: user.email,
        can_door: can(user, 'door'),
        can_shop: can(user, 'shop'),
        can_collect: can(user, 'collect'),
        can_form: can(user, 'form'),
        can_clear_log: scan.canClearActivity(user),
        is_admin: can(user, 'studio'),
      },
      injectTheme: false,
      pwaAppTitle: 'AY Event Desk',
    });
  }
  if (p === '/scan' || p === '/admin' || p.startsWith('/admin/')) {
    const user = await identify(req, env);
    if (p === '/scan') {
      if (!user || !(can(user, 'door') || can(user, 'collect'))) {
        return page(env, req, '/_pages/no-access.html', { status: user ? 403 : 401, data: { email: user?.email || null } });
      }
      return page(env, req, '/_pages/scan.html', { data: { email: user.email, roles: user.roles, can_clear_log: scan.canClearActivity(user) }, manifest: '/scan.webmanifest', injectTheme: false, pwaAppTitle: 'AY Scanner' });
    }
    if (p === '/admin/walkin') {
      if (!user || !(can(user, 'studio') || can(user, 'door'))) {
        return page(env, req, '/_pages/no-access.html', { status: user ? 403 : 401, data: { email: user?.email || null } });
      }
      return page(env, req, '/_pages/studio.html', { data: { email: user.email, roles: user.roles, initialRoute: 'walkin' } });
    }
    if (user && !can(user, 'studio') && (can(user, 'door') || can(user, 'collect'))) {
      return new Response(null, { status: 302, headers: { Location: new URL('/scan', req.url).href, 'Cache-Control': 'no-store' } });
    }
    if (!user || !can(user, 'studio')) {
      return page(env, req, '/_pages/no-access.html', { status: user ? 403 : 401, data: { email: user?.email || null } });
    }
    return page(env, req, '/_pages/studio.html', { data: { email: user.email, roles: user.roles } });
  }

  // ---- static assets (css, js, fonts, vendor)
  const res = await env.ASSETS.fetch(req);
  if (res.status === 404) return page(env, req, '/_pages/404.html', { status: 404 });
  return res;
}

export default {
  async fetch(req, env, ctx) {
    try {
      const key = edgeKey(req, env);
      if (key) {
        const hit = await edgeGet(key);
        if (hit) return hit;
        return edgePut(key, secure(await route(req, env, ctx)), ctx);
      }
      const res = await route(req, env, ctx);
      return secure(res);
    } catch (err) {
      if (err instanceof HttpError) return secure(json({ error: err.message, ...(err.extra || {}) }, err.status));
      console.error('unhandled', err && (err.stack || err.message));
      return secure(json({ error: 'something went wrong on our side. please try again' }, 500));
    }
  },
  scheduled(event, env, ctx) {
    ctx.waitUntil(scheduled(event, env));
  },
};
