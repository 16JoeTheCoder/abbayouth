// Cloudflare Access: verify Cf-Access-Jwt-Assertion against the team JWKS, read the email,
// map it to roles in D1. The client never supplies the email.

let jwks = { at: 0, keys: new Map(), team: '' };

function b64urlBytes(s) {
  s = s.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(s + '==='.slice((s.length + 3) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}
const json = (s) => JSON.parse(new TextDecoder().decode(b64urlBytes(s)));

async function loadKeys(team, force) {
  if (!force && jwks.team === team && Date.now() - jwks.at < 3600_000 && jwks.keys.size) return jwks.keys;
  const res = await fetch(`https://${team}/cdn-cgi/access/certs`);
  if (!res.ok) throw new Error('could not load Access certs');
  const body = await res.json();
  const keys = new Map();
  for (const k of body.keys || []) {
    if (k.kty !== 'RSA') continue;
    keys.set(k.kid, await crypto.subtle.importKey('jwk', k, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']));
  }
  jwks = { at: Date.now(), keys, team };
  return keys;
}

export async function verifyAccessJwt(token, env) {
  const team = env.ACCESS_TEAM_DOMAIN; // e.g. abbayouth.cloudflareaccess.com
  const aud = env.ACCESS_AUD;
  if (!team || !aud || !token) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  let header, payload;
  try {
    header = json(parts[0]);
    payload = json(parts[1]);
  } catch {
    return null;
  }
  if (header.alg !== 'RS256') return null;
  let keys = await loadKeys(team, false);
  if (!keys.has(header.kid)) keys = await loadKeys(team, true);
  const key = keys.get(header.kid);
  if (!key) return null;
  const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64urlBytes(parts[2]), new TextEncoder().encode(parts[0] + '.' + parts[1]));
  if (!ok) return null;
  const now = Math.floor(Date.now() / 1000);
  const auds = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
  if (!auds.includes(aud)) return null;
  if (payload.iss !== `https://${team}`) return null;
  if (!payload.exp || payload.exp < now - 30) return null;
  if (payload.nbf && payload.nbf > now + 30) return null;
  if (!payload.email) return null;
  return String(payload.email).trim().toLowerCase();
}

// Local development only: DEV_MODE=1 + DEV_AUTH_EMAIL in .dev.vars (never deployed).
// The X-Dev-Email header lets local tests act as other users.
function devEmail(req, env) {
  if (env.DEV_MODE !== '1' || !env.DEV_AUTH_EMAIL) return null;
  return (req.headers.get('X-Dev-Email') || env.DEV_AUTH_EMAIL).toLowerCase();
}

function accessCookie(req) {
  const raw = req.headers.get('Cookie') || '';
  const m = /(?:^|;\s*)CF_Authorization=([^;]+)/.exec(raw);
  if (!m) return null;
  try {
    return decodeURIComponent(m[1].trim());
  } catch {
    return m[1].trim();
  }
}

export async function identify(req, env) {
  let email = devEmail(req, env);
  if (!email) {
    const hdr = req.headers.get('Cf-Access-Jwt-Assertion');
    if (hdr) email = await verifyAccessJwt(hdr, env).catch(() => null);
  }
  if (!email) {
    const ck = accessCookie(req);
    if (ck) email = await verifyAccessJwt(ck, env).catch(() => null);
  }
  if (!email) return null;
  const { results } = await env.DB.prepare('SELECT role FROM roles WHERE email = ?').bind(email).all();
  const roles = new Set(results.map((r) => r.role));
  return { email, roles: [...roles], has: (...want) => want.some((w) => roles.has(w)) || roles.has('creator') };
}

// Capability map, server-side. A user may hold several roles.
export const CAN = {
  studio: ['creator', 'admin', 'shop_manager'],
  attendees: ['creator', 'admin'],
  bulk: ['creator', 'admin'],         // admin-only bulk add (never lower-tier staff)
  form: ['creator', 'admin'],
  site: ['creator', 'admin'],          // event media, content, theme, sections
  shop: ['creator', 'admin', 'shop_manager'],
  door: ['creator', 'admin', 'registration'],
  collect: ['creator', 'admin', 'shop_manager'],
  settings: ['creator', 'admin'],
  shopSettings: ['creator', 'admin', 'shop_manager'],
  roles: ['creator', 'admin'],
  purge: ['creator'],
  audit: ['creator', 'admin'],
};
export const can = (user, cap) => !!user && user.has(...CAN[cap]);
