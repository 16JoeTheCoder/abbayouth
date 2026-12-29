// Phone-first QR Batch Portal (/b/<token>) + shared Cloudflare Access Admin editing (/api/batch/<token>*).
// Privacy rule: public responses NEVER expose shared_email, email, or whatsapp.
import { json, body, fail, str } from '../lib/http.js';
import { identify, can } from '../lib/auth.js';
import { config, audit, publishedForm } from '../lib/store.js';
import { signToken, verifyToken, randomId, randomCode } from '../lib/sign.js';
import { page } from '../render.js';
import { communityQuestion, optionsOf, optionLabel, check, otherKey, live } from '../../../public/js/shared/form.js';

async function loadBatch(env, token) {
  const batchId = await verifyToken(env.PASS_SECRET, 'b', token);
  if (!batchId) return null;
  const batch = await env.DB.prepare('SELECT id, label, shared_email, created_by, created_at, revoked_at FROM bulk_batches WHERE id = ?').bind(batchId).first();
  return batch || null;
}

async function communityMeta(env) {
  const form = await publishedForm(env);
  if (!form) return { form: null, q: null, meta: null };
  const q = communityQuestion(form.def);
  if (!q) return { form, q: null, meta: null };
  return {
    form,
    q,
    meta: { id: q.id, label: q.label, type: q.type, other: !!q.other, options: optionsOf(q) },
  };
}

function memberCommunity(row, q) {
  if (!q) return { value: '', label: '' };
  let ans = {};
  try { ans = JSON.parse(row.answers || '{}'); } catch {}
  const val = ans[q.id];
  if (val == null || val === '') return { value: '', label: '' };
  if (Array.isArray(val)) return { value: val, label: val.map((x) => optionLabel(q, x)).join(', ') };
  return { value: String(val), label: optionLabel(q, String(val)) };
}

async function serializeMember(env, origin, row, q) {
  const passToken = await signToken(env.PASS_SECRET, 'p', row.id);
  const comm = memberCommunity(row, q);
  return {
    id: row.id,
    name: row.name,
    code: row.code,
    community: comm.value,
    communityLabel: comm.label,
    checkedIn: !!row.checked_in_at,
    passToken,
    qr: `/qr/p/${passToken}.png`,
    passUrl: `${origin}/p/${passToken}`,
  };
}

async function buildPayload(req, env, token, batch, user) {
  const isAdmin = !!(user && (can(user, 'bulk') || can(user, 'attendees')));
  const canEdit = !!(user && can(user, 'bulk'));
  const cfg = await config(env);
  const origin = env.SITE_URL || new URL(req.url).origin;
  const event = {
    name: cfg.content['event.name'] || 'dwell in the light',
    when: cfg.content['event.when'] || '',
    venue: cfg.content['event.venue'] || '',
  };
  if (batch.revoked_at && !isAdmin) {
    return { cfg, status: 410, payload: { ok: false, revoked: true, token, batch: { id: batch.id, label: batch.label || '', revoked: true }, event, admin: null, members: [] } };
  }
  const { q, meta } = await communityMeta(env);
  // Intentionally omit email / whatsapp from SELECT so PII can never leak publicly.
  const { results } = await env.DB.prepare(
    'SELECT id, code, name, answers, checked_in_at FROM registrations WHERE batch_id = ? ORDER BY lower(name) ASC, name ASC',
  ).bind(batch.id).all();
  const members = [];
  for (const row of results || []) members.push(await serializeMember(env, origin, row, q));
  return {
    cfg,
    status: 200,
    payload: {
      ok: true,
      revoked: !!batch.revoked_at,
      token,
      batch: { id: batch.id, label: batch.label || '', created_at: batch.created_at, revoked: !!batch.revoked_at },
      event,
      admin: isAdmin ? { email: user.email, canEdit } : null,
      community: meta,
      members,
    },
  };
}

async function requireBulkAdmin(req, env) {
  const user = await identify(req, env);
  if (!user) fail(401, 'please sign in again');
  if (!can(user, 'bulk')) fail(403, 'your account can’t do that');
  return user;
}

// GET /b/<token>
export async function portalPage(req, env, token) {
  const batch = await loadBatch(env, token);
  if (!batch) return page(env, req, '/_pages/404.html', { status: 404 });
  const user = await identify(req, env);
  const { cfg, status, payload } = await buildPayload(req, env, token, batch, user);
  return page(env, req, '/_pages/batch.html', { cfg, status: status === 410 ? 200 : status, data: payload });
}

// GET /api/batch/<token>
export async function getBatch(req, env, token) {
  const batch = await loadBatch(env, token);
  if (!batch) fail(404, 'qr portal not found');
  const user = await identify(req, env);
  const { status, payload } = await buildPayload(req, env, token, batch, user);
  if (status === 410) return json({ error: 'this qr portal link has been revoked', revoked: true }, 410);
  return json(payload);
}

// POST /api/batch/<token>/members
export async function addMember(req, env, token) {
  const user = await requireBulkAdmin(req, env);
  const batch = await loadBatch(env, token);
  if (!batch) fail(404, 'qr portal not found');
  const b = await body(req, 32 * 1024);
  const name = str(b.name, 120);
  if (name.length < 2) fail(400, 'name needs 2+ characters');

  const { form, q } = await communityMeta(env);
  const qs = form ? live(form.def) : [];
  const nameQ = qs.find((x) => x.core === 'name') || { id: 'name' };
  const emailQ = qs.find((x) => x.core === 'email') || { id: 'email' };
  const email = batch.shared_email || user.email;
  const answers = { [nameQ.id]: name, [emailQ.id]: email };

  if (q) {
    let raw = b.community ?? b[q.id];
    if (raw != null && raw !== '' && !(Array.isArray(raw) && !raw.length)) {
      if (q.type === 'multi' && typeof raw === 'string') raw = [raw];
      const other = b.other ?? b[otherKey(q.id)];
      const r = check(q, raw, other);
      if (r.error) fail(400, r.error);
      answers[q.id] = r.value;
      if (q.other && other != null && (r.value === 'other' || (Array.isArray(r.value) && r.value.includes('other')))) {
        answers[otherKey(q.id)] = String(other).trim().slice(0, 200);
      }
    }
  }

  const { results: existing } = await env.DB.prepare('SELECT code FROM registrations').all();
  const usedCodes = new Set((existing || []).map((r) => r.code));
  const id = randomId(10);
  let code;
  do code = randomCode(); while (usedCodes.has(code));
  const now = Date.now();

  await env.DB.prepare(
    'INSERT INTO registrations (id, code, name, email, whatsapp, answers, form_version, registered_at, source, created_by, batch_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
  ).bind(id, code, name, email, null, JSON.stringify(answers), form?.id || null, now, 'admin_bulk', user.email, batch.id).run();

  await audit(env, user.email, 'batch.member_add', batch.id, { id, name });
  const origin = env.SITE_URL || new URL(req.url).origin;
  const member = await serializeMember(env, origin, { id, code, name, answers: JSON.stringify(answers), checked_in_at: null }, q);
  return json({ ok: true, member }, 201);
}

// PUT /api/batch/<token>/members/:id
export async function updateMember(req, env, token, memberId) {
  const user = await requireBulkAdmin(req, env);
  const batch = await loadBatch(env, token);
  if (!batch) fail(404, 'qr portal not found');
  const reg = await env.DB.prepare('SELECT id, code, name, answers, checked_in_at FROM registrations WHERE id = ? AND batch_id = ?').bind(memberId, batch.id).first();
  if (!reg) fail(404, 'member not found in this batch');

  const b = await body(req, 32 * 1024);
  const name = b.name != null ? str(b.name, 120) : reg.name;
  if (name.length < 2) fail(400, 'name needs 2+ characters');

  const { form, q } = await communityMeta(env);
  let answers = {};
  try { answers = JSON.parse(reg.answers || '{}'); } catch {}
  const nameQ = form ? live(form.def).find((x) => x.core === 'name') : null;
  if (nameQ) answers[nameQ.id] = name;

  if (q && ('community' in b || q.id in b)) {
    let raw = b.community ?? b[q.id];
    if (raw === '' || raw == null || (Array.isArray(raw) && !raw.length)) {
      delete answers[q.id];
      delete answers[otherKey(q.id)];
    } else {
      if (q.type === 'multi' && typeof raw === 'string') raw = [raw];
      const other = b.other ?? b[otherKey(q.id)];
      const r = check(q, raw, other);
      if (r.error) fail(400, r.error);
      answers[q.id] = r.value;
      if (q.other && other != null && (r.value === 'other' || (Array.isArray(r.value) && r.value.includes('other')))) {
        answers[otherKey(q.id)] = String(other).trim().slice(0, 200);
      }
    }
  }

  const ansJson = JSON.stringify(answers);
  await env.DB.prepare('UPDATE registrations SET name = ?, answers = ?, updated_at = ? WHERE id = ? AND batch_id = ?')
    .bind(name, ansJson, Date.now(), reg.id, batch.id).run();

  await audit(env, user.email, 'batch.member_edit', reg.id, { batchId: batch.id, name });
  const origin = env.SITE_URL || new URL(req.url).origin;
  const member = await serializeMember(env, origin, { ...reg, name, answers: ansJson }, q);
  return json({ ok: true, member });
}

// DELETE /api/batch/<token>/members/:id
export async function deleteMember(req, env, token, memberId) {
  const user = await requireBulkAdmin(req, env);
  const batch = await loadBatch(env, token);
  if (!batch) fail(404, 'qr portal not found');
  const reg = await env.DB.prepare('SELECT id, name FROM registrations WHERE id = ? AND batch_id = ?').bind(memberId, batch.id).first();
  if (!reg) fail(404, 'member not found in this batch');

  await env.DB.prepare('DELETE FROM registrations WHERE id = ? AND batch_id = ?').bind(reg.id, batch.id).run();
  await audit(env, user.email, 'batch.member_delete', reg.id, { batchId: batch.id, name: reg.name });
  return json({ ok: true, id: reg.id });
}

// POST /api/batch/<token>/revoke
export async function toggleRevoke(req, env, token) {
  const user = await requireBulkAdmin(req, env);
  const batch = await loadBatch(env, token);
  if (!batch) fail(404, 'qr portal not found');
  let b = {};
  try { b = await body(req); } catch {}
  const nextRevoked = typeof b.revoked === 'boolean' ? b.revoked : !batch.revoked_at;
  const val = nextRevoked ? Date.now() : null;
  await env.DB.prepare('UPDATE bulk_batches SET revoked_at = ? WHERE id = ?').bind(val, batch.id).run();
  await audit(env, user.email, nextRevoked ? 'batch.revoke' : 'batch.restore', batch.id);
  return json({ ok: true, revoked: nextRevoked });
}
