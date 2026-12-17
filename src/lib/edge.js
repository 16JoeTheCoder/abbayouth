// A short edge cache for the public pages (Cache API, kept per Cloudflare data centre).
// A visitor near a data centre that served the page in the last minute gets it without a database read.
// Any studio change purges this data centre's copies at once; other data centres catch up within EDGE_TTL.
// The cache key carries the deployed version, so a deploy never serves an old page.
export const EDGE_TTL = 60;

const PAGES = /^\/(|ditl|serve|privacy|terms|aboveall|aboveall\/[a-z0-9][a-z0-9-]{0,39}(\/[a-z0-9][a-z0-9-]{0,59})?)$/;
const NEVER = /^\/aboveall\/(bag|find|cart|archive|order)(\/|$)/;
// Ad and share trackers don't change a page, so they don't split the cache.
const TRACKERS = /^(utm_[a-z]+|fbclid|gclid|igshid|si|ref)$/;

export const version = (env) => String(env.CF_VERSION_METADATA?.id || 'dev').slice(0, 8);

export function edgeKey(req, env) {
  if (req.method !== 'GET') return null;
  const url = new URL(req.url);
  let p = url.pathname;
  if (p.length > 1 && p.endsWith('/')) p = p.slice(0, -1);
  if (!PAGES.test(p) || NEVER.test(p)) return null;
  for (const k of url.searchParams.keys()) if (!TRACKERS.test(k)) return null;
  return `${url.origin}${p}?__v=${version(env)}`;
}

export async function edgeGet(key) {
  const hit = await caches.default.match(key);
  if (!hit) return null;
  const r = new Response(hit.body, hit);
  r.headers.set('Cache-Control', 'public, max-age=0, must-revalidate');
  r.headers.set('X-Edge', 'hit');
  return r;
}

// Stores a copy of a finished 200 HTML page; returns the response for the visitor.
export function edgePut(key, res, ctx) {
  if (res.status !== 200 || !(res.headers.get('Content-Type') || '').includes('text/html')) return res;
  const [a, b] = res.body.tee();
  const store = new Response(a, res);
  store.headers.set('Cache-Control', `public, max-age=${EDGE_TTL}`);
  store.headers.delete('Set-Cookie');
  ctx.waitUntil(caches.default.put(key, store).catch(() => {}));
  const out = new Response(b, res);
  out.headers.set('Cache-Control', 'public, max-age=0, must-revalidate');
  out.headers.set('X-Edge', 'miss');
  return out;
}

// Drops this data centre's copies of every public page (called after any studio change).
export async function edgePurge(env, origin) {
  if (typeof caches === 'undefined' || !caches?.default) return;
  const paths = ['/', '/ditl', '/serve', '/privacy', '/terms', '/aboveall'];
  try {
    const { results } = await env.DB.prepare('SELECT d.slug AS d, p.slug AS p FROM products p JOIN drops d ON d.id = p.drop_id WHERE p.slug IS NOT NULL').all();
    const drops = new Set();
    for (const r of results || []) { drops.add(r.d); paths.push(`/aboveall/${r.d}/${r.p}`); }
    for (const d of drops) paths.push(`/aboveall/${d}`);
  } catch (e) { /* the fixed pages still get purged */ }
  const v = version(env);
  await Promise.all(paths.map((p) => caches.default.delete(`${origin}${p}?__v=${v}`).catch(() => false)));
}
