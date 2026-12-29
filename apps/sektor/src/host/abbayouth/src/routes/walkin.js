// Walk-In Registration Desk API (/api/admin/walkin/*) and shared quick-register skip-list helpers.
import { json, body, fail, str } from '../lib/http.js';
import { can } from '../lib/auth.js';
import { config, publishedForm, putKv, audit } from '../lib/store.js';
import { checkAll, normalizeEmail, normalizePhone, CORE } from '../../../public/js/shared/form.js';
import { signToken, randomId, randomCode } from '../lib/sign.js';
import { passEmail } from '../lib/email.js';

const SKIP_KV_KEY = 'set:quick_reg_skip';
const JAKARTA_OFFSET_MS = 7 * 3600 * 1000;

function jakartaStartOfDayMs(now = Date.now()) {
  const d = new Date(now + JAKARTA_OFFSET_MS);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - JAKARTA_OFFSET_MS;
}

export async function loadSkipIds(env) {
  try {
    const row = await env.DB.prepare('SELECT value FROM kv WHERE key = ?').bind(SKIP_KV_KEY).first();
    if (!row || !row.value) return [];
    const parsed = JSON.parse(row.value);
    if (!Array.isArray(parsed)) return [];
    return [...new Set(parsed.filter((x) => typeof x === 'string' && x.trim()).map((x) => x.trim()))];
  } catch {
    return [];
  }
}

export function filterDefBySkipIds(def, skipIds) {
  if (!def || !Array.isArray(def.questions) || !skipIds?.length) return def;
  const skip = new Set(skipIds);
  return {
    ...def,
    questions: def.questions.filter((q) => Boolean(q.core) || CORE.includes(q.id) || !skip.has(q.id)),
  };
}

export async function boot(req, env, user) {
  if (!can(user, 'door')) fail(403, 'no access');
  const startOfDay = jakartaStartOfDayMs();
  const [form, skip_ids, countRow] = await Promise.all([
    publishedForm(env),
    loadSkipIds(env),
    env.DB.prepare("SELECT COUNT(*) AS n FROM audit WHERE action = 'walkin.register' AND at >= ?")
      .bind(startOfDay)
      .first(),
  ]);
  return json({
    form: form ? form.def : null,
    version: form?.id || null,
    skip_ids,
    can_config: can(user, 'form'),
    today_walkins: Number(countRow?.n || 0),
  });
}

export async function saveConfig(req, env, user) {
  if (!can(user, 'form')) fail(403, 'no access');
  const b = await body(req);
  const form = await publishedForm(env);
  const allowed = new Set();
  for (const q of form?.def?.questions || []) {
    if (q.retired) continue;
    if (q.core || CORE.includes(q.id)) continue;
    allowed.add(q.id);
  }
  const raw = Array.isArray(b.skip_ids) ? b.skip_ids : [];
  const skip_ids = [...new Set(raw.filter((id) => typeof id === 'string' && allowed.has(id)))];
  await putKv(env, SKIP_KV_KEY, skip_ids, user.email);
  await audit(env, user.email, 'walkin.config', null, { skip_ids });
  return json({ ok: true, skip_ids });
}

export async function register(req, env, ctx, user) {
  if (!can(user, 'door')) fail(403, 'no access');
  const b = await body(req, 32 * 1024);
  const [form, skip_ids, cfg] = await Promise.all([publishedForm(env), loadSkipIds(env), config(env)]);
  if (!form) fail(503, 'registration is not set up yet');

  const filteredDef = filterDefBySkipIds(form.def, skip_ids);
  const { answers, core, errors } = checkAll(filteredDef, b.answers || {});
  if (Object.keys(errors).length) fail(400, 'some answers need a look', { errors });

  const email = normalizeEmail(core.email);
  const whatsapp = normalizePhone(core.whatsapp);
  const name = str(core.name, 120);
  if (!email || !whatsapp || name.length < 2) fail(400, 'name, email and whatsapp are needed');

  const existing = await env.DB.prepare('SELECT id, name, code, email, checked_in_at FROM registrations WHERE email = ?')
    .bind(email)
    .first();
  if (existing) {
    return json({
      already: true,
      existing: {
        id: existing.id,
        name: existing.name,
        code: existing.code,
        email: existing.email,
        checked_in_at: existing.checked_in_at ?? null,
      },
    });
  }

  const checkInNow = b.check_in_now !== false;
  const now = Date.now();
  const checkedInAt = checkInNow ? now : null;
  const checkedInBy = checkInNow ? user.email : null;

  for (let attempt = 0; attempt < 8; attempt++) {
    const id = randomId(10);
    const code = randomCode();
    try {
      await env.DB.prepare(
        'INSERT INTO registrations (id, code, name, email, whatsapp, answers, form_version, registered_at, checked_in_at, checked_in_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      )
        .bind(id, code, name, email, whatsapp, JSON.stringify(answers), form.id, now, checkedInAt, checkedInBy)
        .run();
      const token = await signToken(env.PASS_SECRET, 'p', id);
      ctx.waitUntil(passEmail(env, cfg, { name, email, code }, token));
      await audit(env, user.email, 'walkin.register', id, { checked_in: checkInNow });
      return json({
        ok: true,
        id,
        name,
        email,
        code,
        checked_in_at: checkedInAt,
        pass_url: `/p/${token}`,
        qr_png_url: `/qr/p/${token}.png`,
      });
    } catch (err) {
      const msg = String(err?.message || err);
      if (msg.includes('registrations.email')) {
        const dup = await env.DB.prepare('SELECT id, name, code, email, checked_in_at FROM registrations WHERE email = ?')
          .bind(email)
          .first();
        return json({
          already: true,
          existing: dup
            ? { id: dup.id, name: dup.name, code: dup.code, email: dup.email, checked_in_at: dup.checked_in_at ?? null }
            : null,
        });
      }
      if (msg.includes('UNIQUE')) continue;
      throw err;
    }
  }
  fail(503, 'please try again in a moment');
}
