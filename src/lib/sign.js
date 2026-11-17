// HMAC-SHA256 signed tokens: "<id>.<sig>", sig = base64url(first 16 bytes of HMAC(secret, kind:id)).
// 128-bit tags are unforgeable and keep the QR small. Compare is constant-time.

const enc = new TextEncoder();
const keyCache = new Map();

async function key(secret) {
  let k = keyCache.get(secret);
  if (!k) {
    if (!secret || secret.length < 32) throw new Error('signing secret missing or too short');
    k = crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    keyCache.set(secret, k);
  }
  return k;
}

export function b64url(bytes) {
  let s = '';
  for (const b of new Uint8Array(bytes)) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export async function mac(secret, msg, len = 16) {
  const sig = await crypto.subtle.sign('HMAC', await key(secret), enc.encode(msg));
  return b64url(new Uint8Array(sig).slice(0, len));
}

export function safeEqual(a, b) {
  a = String(a);
  b = String(b);
  let diff = a.length ^ b.length;
  const n = Math.max(a.length, b.length);
  for (let i = 0; i < n; i++) diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return diff === 0;
}

export async function signToken(secret, kind, id) {
  return `${id}.${await mac(secret, `${kind}:${id}`)}`;
}

// Returns the id when the token is genuine, else null.
export async function verifyToken(secret, kind, token) {
  const m = /^([A-Za-z0-9-]{4,40})\.([A-Za-z0-9_-]{22})$/.exec(String(token || ''));
  if (!m) return null;
  const want = await mac(secret, `${kind}:${m[1]}`);
  return safeEqual(want, m[2]) ? m[1] : null;
}

// Pulls a token out of whatever a scanner read: a full URL, a path, or the bare token.
export function tokenFrom(text, prefix) {
  const s = String(text || '').trim();
  const m = new RegExp(`(?:^|/)${prefix}/([A-Za-z0-9-]{4,40}\\.[A-Za-z0-9_-]{22})(?:[?#/].*)?$`).exec(s);
  if (m) return m[1];
  return /^[A-Za-z0-9-]{4,40}\.[A-Za-z0-9_-]{22}$/.test(s) ? s : null;
}

// Short-lived signed URLs (payment proofs). exp in ms.
export async function signUrl(secret, path, ttlMs, now = Date.now()) {
  const exp = now + ttlMs;
  return `${path}?exp=${exp}&sig=${await mac(secret, `url:${path}:${exp}`)}`;
}
export async function verifyUrl(secret, path, exp, sig, now = Date.now()) {
  if (!/^\d{10,16}$/.test(String(exp)) || Number(exp) < now) return false;
  return safeEqual(await mac(secret, `url:${path}:${exp}`), String(sig || ''));
}

export function randomId(len = 10, alphabet = 'abcdefghijkmnpqrstuvwxyz23456789') {
  const out = [];
  const max = 256 - (256 % alphabet.length);
  while (out.length < len) {
    for (const b of crypto.getRandomValues(new Uint8Array(len * 2))) {
      if (b < max && out.length < len) out.push(alphabet[b % alphabet.length]);
    }
  }
  return out.join('');
}

export function randomCode() {
  const b = crypto.getRandomValues(new Uint32Array(1))[0];
  return String(10000 + (b % 90000));
}
