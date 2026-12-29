// /api/host/staff: AbbaYouth staff roles for Sektor owners. The rules are the studio's own (routes/studio.js);
// a Sektor owner acts with the creator's rights.
import { body, fail, has, json, HttpError } from '../lib/http.js';
import { normalizeEmail } from '../../../public/js/shared/form.js';
import { roles } from './studio.js';

/** `whoami` returns the signed-in Sektor user ({ email, role }) or null. It is the only source of authority. */
export async function staff(req, env, whoami) {
  try {
    const me = await whoami();
    if (!me) fail(401, 'sign in to continue');
    if (me.role !== 'owner') fail(403, 'only an owner can manage staff');
    const actor = { email: normalizeEmail(me.email), roles: ['creator'], has: () => true };
    if (req.method === 'GET') return await roles(req, env, actor);
    if (req.method !== 'POST') fail(405, 'not allowed');
    if (req.headers.get('Origin') !== new URL(req.url).origin) fail(403, 'this request did not come from your own site');

    const v = await body(req);
    const email = normalizeEmail(has(v, 'email') ? v.email : '');
    if (!(await env.DB.prepare('SELECT 1 FROM roles WHERE email = ?').bind(email).first())) fail(404, 'that person is not on the staff list');
    // Only "change role" and "remove" are offered; studio.js refuses to touch a creator either way.
    const change = v.remove === true ? { email, role: 'registration', remove_all: true } : { email, role: v.role, set: true };
    return await roles(new Request(req.url, { method: 'POST', body: JSON.stringify(change) }), env, actor);
  } catch (error) {
    if (error instanceof HttpError) return json({ error: error.message }, error.status);
    throw error;
  }
}
