// Media: uploads, server-side responsive variants (Images binding), private proof files.
import { json, fail, str } from '../lib/http.js';
import { IMAGE_WIDTHS } from '../defaults.js';
import { randomId, verifyUrl } from '../lib/sign.js';
import { audit } from '../lib/store.js';

const ID = /^[a-z0-9-]{4,40}$/;
export const MEDIA_MAX = 25 * 1024 * 1024;

function imageKind(b) {
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'image/png';
  if (b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57) return 'image/webp';
  if (b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46) return 'image/gif';
  return null;
}

async function makeVariant(env, id, w) {
  const orig = await env.MEDIA.get(`orig/${id}`);
  if (!orig) return null;
  if (!env.IMAGES) return { body: orig.body, type: orig.httpMetadata?.contentType || 'image/jpeg', store: false };
  const out = await env.IMAGES.input(orig.body).transform({ width: w, fit: 'scale-down' }).output({ format: 'image/webp', quality: 80 });
  const bytes = await new Response(out.image()).arrayBuffer();
  await env.MEDIA.put(`var/${id}/${w}.webp`, bytes, { httpMetadata: { contentType: 'image/webp' } });
  return { body: bytes, type: 'image/webp', store: true };
}

export async function serveImage(req, env, ctx, id, w) {
  w = Number(w);
  if (!ID.test(id) || !IMAGE_WIDTHS.includes(w)) return new Response('not found', { status: 404 });
  const cache = caches.default;
  const hit = await cache.match(req);
  if (hit) return hit;
  let body, type;
  const v = await env.MEDIA.get(`var/${id}/${w}.webp`);
  if (v) {
    body = v.body;
    type = 'image/webp';
  } else {
    const made = await makeVariant(env, id, w).catch((e) => {
      console.error('variant failed', id, w, e?.message);
      return null;
    });
    if (made) {
      body = made.body;
      type = made.type;
    } else {
      // Resizer unavailable: serve the original rather than a broken image.
      const orig = await env.MEDIA.get(`orig/${id}`);
      if (!orig) return new Response('not found', { status: 404 });
      return new Response(orig.body, { headers: { 'Content-Type': orig.httpMetadata?.contentType || 'image/jpeg', 'Cache-Control': 'public, max-age=300' } });
    }
  }
  const res = new Response(body, { headers: { 'Content-Type': type, 'Cache-Control': 'public, max-age=31536000, immutable', 'X-Content-Type-Options': 'nosniff' } });
  ctx.waitUntil(cache.put(req, res.clone()));
  return res;
}

export async function upload(req, env, ctx, user) {
  const len = Number(req.headers.get('Content-Length') || 0);
  if (len > MEDIA_MAX + 64 * 1024) fail(413, 'that photo is over 25 MB');
  const form = await req.formData().catch(() => fail(400, 'could not read the upload'));
  const file = form.get('file');
  if (!file || typeof file === 'string') fail(400, 'choose a photo first');
  if (file.size > MEDIA_MAX) fail(413, 'that photo is over 25 MB');
  const bytes = new Uint8Array(await file.arrayBuffer());
  const type = imageKind(bytes);
  if (!type) fail(415, 'upload a jpg, png, webp or gif photo');
  let width = null;
  let height = null;
  if (env.IMAGES) {
    const info = await env.IMAGES.info(new Blob([bytes]).stream()).catch(() => null);
    if (!info) fail(415, 'that file isn’t a photo we can read');
    width = info.width ?? null;
    height = info.height ?? null;
  }
  const id = 'm-' + randomId(12);
  await env.MEDIA.put(`orig/${id}`, bytes, { httpMetadata: { contentType: type } });
  await env.DB.prepare("INSERT INTO media (id, name, type, width, height, bytes, source, created_at, created_by) VALUES (?, ?, ?, ?, ?, ?, 'upload', ?, ?)")
    .bind(id, str(file.name, 120) || 'photo', type, width, height, bytes.length, Date.now(), user.email)
    .run();
  ctx.waitUntil(Promise.all([960, 1600].map((w) => makeVariant(env, id, w).catch(() => null))));
  await audit(env, user.email, 'media.upload', id);
  return { id, width, height };
}

export async function listMedia(env) {
  const { results } = await env.DB.prepare('SELECT id, name, width, height, source, created_at FROM media ORDER BY source DESC, created_at DESC, name').all();
  return results;
}

// Signed, short-lived URL; the studio hands it out only to shop roles.
export async function serveProof(req, env, orderId) {
  const url = new URL(req.url);
  const path = `/files/proof/${orderId}`;
  if (!(await verifyUrl(env.PASS_SECRET, path, url.searchParams.get('exp'), url.searchParams.get('sig')))) return new Response('link expired', { status: 403 });
  const o = await env.DB.prepare('SELECT proof_key, proof_type FROM orders WHERE id = ?').bind(orderId).first();
  if (!o?.proof_key) return new Response('not found', { status: 404 });
  const obj = await env.MEDIA.get(o.proof_key);
  if (!obj) return new Response('not found', { status: 404 });
  return new Response(obj.body, {
    headers: {
      'Content-Type': o.proof_type || 'application/octet-stream',
      'Content-Disposition': 'inline',
      'Cache-Control': 'private, no-store',
      'Content-Security-Policy': "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox",
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

export { json };
