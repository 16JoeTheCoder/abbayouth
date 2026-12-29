// Event: register, pass, resend, lost-my-QR.
import { json, body, fail, str, rateLimit, turnstile, ip } from '../lib/http.js';
import { config, publishedForm, audit } from '../lib/store.js';
import { checkAll, normalizeEmail, normalizePhone } from '../../../public/js/shared/form.js';
import { signToken, verifyToken, randomId, randomCode } from '../lib/sign.js';
import { passEmail } from '../lib/email.js';
import { page } from '../render.js';
import { qrPng } from '../lib/qr.js';
import { loadSkipIds, filterDefBySkipIds } from './walkin.js';

const regOpen = (cfg, now = Date.now()) => now <= Number(cfg.settings.reg_close);

export async function registerPage(req, env, { cfg, preview = false } = {}) {
  cfg = cfg || (await config(env));
  const form = await publishedForm(env);
  const open = regOpen(cfg) && !!form;
  return page(env, req, '/_pages/register.html', { cfg, music: 'register', frame: preview, data: { open, form: open ? form.def : null, version: form?.id || null, sitekey: env.TURNSTILE_SITEKEY || '', preview } });
}

// Studio preview of the pass page with sample data (no real registration is read).
export async function passPreview(req, env, { cfg }) {
  return page(env, req, '/_pages/pass.html', { cfg, frame: true, data: { name: 'Sample Person', code: '00000', url: (env.SITE_URL || new URL(req.url).origin) + '/ditl', token: '', preview: true } });
}

export async function quickRegisterPage(req, env) {
  const [form, skip_ids] = await Promise.all([publishedForm(env), loadSkipIds(env)]);
  return page(env, req, '/_pages/quick-register.html', {
    injectTheme: false,
    data: {
      open: !!form,
      form: form ? form.def : null,
      version: form?.id || null,
      sitekey: env.TURNSTILE_SITEKEY || '',
      quick: true,
      skip_ids,
    },
  });
}

export async function qrPage(req, env) {
  return page(env, req, '/_pages/qr.html', { injectTheme: false, data: { sitekey: env.TURNSTILE_SITEKEY || '' } });
}

export async function lostPage(req, env) {
  return page(env, req, '/_pages/lost.html', { data: { sitekey: env.TURNSTILE_SITEKEY || '' } });
}

export async function register(req, env, ctx) {
  await rateLimit(env.RL_PUBLIC, 'reg:' + ip(req));
  const b = await body(req, 32 * 1024);
  const cfg = await config(env);
  if (b.quick !== true && !regOpen(cfg)) fail(403, cfg.content['register.closed.title'], { closed: true });
  await turnstile(env, b.turnstile, req);
  if (b.consent !== true) fail(400, 'please tick the consent box');
  const form = await publishedForm(env);
  if (!form) fail(503, 'registration is not set up yet');
  const def = b.quick === true ? filterDefBySkipIds(form.def, await loadSkipIds(env)) : form.def;
  const { answers, core, errors } = checkAll(def, b.answers);
  if (Object.keys(errors).length) fail(400, 'some answers need a look', { errors });
  const email = normalizeEmail(core.email);
  const whatsapp = normalizePhone(core.whatsapp);
  const name = str(core.name, 120);
  if (!email || !whatsapp || name.length < 2) fail(400, 'name, email and whatsapp are needed');

  const existing = await env.DB.prepare('SELECT id FROM registrations WHERE email = ?').bind(email).first();
  if (existing) return json({ already: true });

  const now = Date.now();
  for (let attempt = 0; attempt < 8; attempt++) {
    const id = randomId(10);
    const code = randomCode();
    try {
      await env.DB.prepare('INSERT INTO registrations (id, code, name, email, whatsapp, answers, form_version, registered_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
        .bind(id, code, name, email, whatsapp, JSON.stringify(answers), form.id, now)
        .run();
      const token = await signToken(env.PASS_SECRET, 'p', id);
      ctx.waitUntil(passEmail(env, cfg, { name, email, code }, token));
      return json({ ok: true, pass: `/p/${token}` });
    } catch (err) {
      const msg = String(err?.message || err);
      if (msg.includes('registrations.email')) return json({ already: true });
      if (msg.includes('UNIQUE')) continue; // id or code collision: retry
      throw err;
    }
  }
  fail(503, 'please try again in a moment');
}

async function regByToken(env, token) {
  const id = await verifyToken(env.PASS_SECRET, 'p', token);
  if (!id) return null;
  return env.DB.prepare('SELECT id, code, name, email FROM registrations WHERE id = ?').bind(id).first();
}

export async function passPage(req, env, token) {
  const reg = await regByToken(env, token);
  if (!reg) return page(env, req, '/_pages/404.html', { status: 404 });
  return page(env, req, '/_pages/pass.html', { music: 'pass', data: { name: reg.name, code: reg.code, url: `${env.SITE_URL || new URL(req.url).origin}/p/${token}`, token } });
}

export async function passQr(req, env, kind, token) {
  const secretKind = kind === 'p' ? 'p' : 'o';
  const id = await verifyToken(env.PASS_SECRET, secretKind, token);
  if (!id) return new Response('not found', { status: 404 });
  const png = await qrPng(`${env.SITE_URL || new URL(req.url).origin}/${secretKind}/${token}`, { scale: 10 });
  return new Response(png, { headers: { 'Content-Type': 'image/png', 'Cache-Control': 'private, max-age=86400' } });
}

export async function resend(req, env) {
  const b = await body(req);
  await rateLimit(env.RL_PUBLIC, 'resend:' + ip(req));
  const reg = await regByToken(env, str(b.token, 80));
  if (!reg) fail(404, 'we couldn’t find that pass');
  await rateLimit(env.RL_STRICT, 'resend:' + reg.id);
  const cfg = await config(env);
  const ok = await passEmail(env, cfg, reg, str(b.token, 80));
  if (!ok) fail(502, 'email didn’t send, please try again soon');
  return json({ ok: true });
}

// "Lost my QR": email or WhatsApp + Turnstile. Always answers the same way, and only ever
// sends to the registered inbox. Never shows a pass to someone who only typed an identifier.
export async function lost(req, env, ctx) {
  await rateLimit(env.RL_PUBLIC, 'lost:' + ip(req));
  const b = await body(req);
  await turnstile(env, b.turnstile, req);
  const id = str(b.identifier, 120);
  if (!id) fail(400, 'type your email or whatsapp');
  const isEmail = id.includes('@');
  const email = isEmail ? normalizeEmail(id) : '';
  const wa = isEmail ? '' : normalizePhone(id);
  const normId = isEmail ? (email || id.toLowerCase()) : (wa.length >= 9 ? wa : id.toLowerCase());
  await rateLimit(env.RL_STRICT, 'lost:' + normId);
  let reg = null;
  if (isEmail && email) reg = await env.DB.prepare('SELECT id, code, name, email FROM registrations WHERE email = ?').bind(email).first();
  else if (!isEmail && wa.length >= 9) reg = await env.DB.prepare('SELECT id, code, name, email FROM registrations WHERE whatsapp = ? ORDER BY registered_at DESC LIMIT 1').bind(wa).first();
  if (reg) {
    const cfg = await config(env);
    const token = await signToken(env.PASS_SECRET, 'p', reg.id);
    ctx.waitUntil(passEmail(env, cfg, reg, token));
    ctx.waitUntil(audit(env, 'public', 'pass.lost_resend', reg.id));
  }
  return json({ ok: true });
}

// Registered user who hit "already registered": resend to that inbox.
export async function resendByEmail(req, env, ctx) {
  return lost(req, env, ctx);
}
