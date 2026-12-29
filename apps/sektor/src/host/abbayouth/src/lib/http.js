// Responses, errors, security headers, input helpers.

export class HttpError extends Error {
  constructor(status, message, extra) {
    super(message);
    this.status = status;
    this.extra = extra;
  }
}
export const fail = (status, message, extra) => {
  throw new HttpError(status, message, extra);
};

export const CSP = [
  "default-src 'self'",
  "script-src 'self' https://challenges.cloudflare.com",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  "connect-src 'self'",
  "frame-src 'self' https://challenges.cloudflare.com",
  "media-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

export function secure(res, { html = false, frame = false } = {}) {
  const r = new Response(res.body, res);
  const h = r.headers;
  h.set('X-Content-Type-Options', 'nosniff');
  h.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  if (frame || h.get('X-Frame-Options') === 'SAMEORIGIN') h.set('X-Frame-Options', 'SAMEORIGIN');
  else h.set('X-Frame-Options', 'DENY');
  h.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  h.set('Permissions-Policy', 'camera=(self), microphone=(), geolocation=(), payment=()');
  const sameFrame = h.get('X-Frame-Options') === 'SAMEORIGIN';
  if (html || (h.get('Content-Type') || '').includes('text/html')) h.set('Content-Security-Policy', sameFrame ? CSP.replace("frame-ancestors 'none'", "frame-ancestors 'self'") : CSP);
  return r;
}

export function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers },
  });
}

export async function body(req, max = 64 * 1024) {
  const len = Number(req.headers.get('Content-Length') || 0);
  if (len > max) fail(413, 'that is too big');
  const text = await req.text();
  if (text.length > max) fail(413, 'that is too big');
  try {
    const v = JSON.parse(text || '{}');
    if (!v || typeof v !== 'object') throw 0;
    return v;
  } catch {
    fail(400, 'could not read the request');
  }
}

export const str = (v, max = 200) => (typeof v === 'string' || typeof v === 'number' ? String(v).trim().slice(0, max) : '');
export const has = (obj, k) => typeof k === 'string' && Object.hasOwn(obj, k);
export const int = (v, { min = -Infinity, max = Infinity, def } = {}) => {
  if ((v === '' || v == null) && def !== undefined) return def;
  const n = Number(v);
  if (!Number.isInteger(n) || n < min || n > max) fail(400, 'a number is out of range');
  return n;
};

// Same-origin check for state-changing requests (defence in depth on top of SameSite + Access).
export function sameOrigin(req) {
  const o = req.headers.get('Origin');
  if (!o) return true;
  return o === new URL(req.url).origin;
}

export const ip = (req) => req.headers.get('CF-Connecting-IP') || '0.0.0.0';

export async function rateLimit(binding, key) {
  if (!binding) return; // local dev without the binding
  let success = true;
  try {
    ({ success } = await binding.limit({ key }));
  } catch (err) {
    console.error('rate limiter unavailable', err?.message); // fail open: never block real users on an outage
  }
  if (!success) fail(429, 'too many tries, wait a minute and try again');
}

export async function turnstile(env, token, req) {
  // Local dev only: DEV_MODE lives in .dev.vars, which is never deployed.
  if (env.DEV_MODE === '1' && env.TURNSTILE_SECRET === 'dev-skip') return;
  if (!token || typeof token !== 'string') fail(400, 'please complete the check first', { turnstile: true });
  const form = new FormData();
  form.append('secret', env.TURNSTILE_SECRET || '');
  form.append('response', token);
  form.append('remoteip', ip(req));
  const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body: form });
  const out = await res.json().catch(() => ({}));
  if (!out.success) fail(400, 'the check didn’t pass, please try again', { turnstile: true });
}

export function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}
