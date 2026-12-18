// Soft-Run Test QR Folders: zero-migration practice batches stored in bulk_batches + registrations,
// with TTL metadata tracked in kv under `soft_run:<batch_id>`.
// Never sends real emails; delete strictly refuses any batch_id not registered in kv as soft_run:<id>.
import { str } from './http.js';
import { putKv, audit, publishedForm, bust } from './store.js';
import { signToken, randomId, randomCode } from './sign.js';

const KV_PREFIX = 'soft_run:';

function clampInt(v, min, max, def) {
  if (v === '' || v == null) return def;
  const n = Number(v);
  if (!Number.isFinite(n)) return def;
  return Math.min(max, Math.max(min, Math.round(n)));
}

function safeJson(s) {
  try {
    return JSON.parse(s);
  } catch {
    return null;
  }
}

export async function createSoftRun(
  env,
  origin,
  actor,
  { count = 10, label = 'Soft Run Practice', ttl_minutes = 240, prefix = 'Test Guest' } = {},
) {
  const n = clampInt(count, 1, 50, 10);
  const ttlMinutes = clampInt(ttl_minutes, 15, 1440, 240);
  const cleanLabel = str(label || 'Soft Run Practice', 80) || 'Soft Run Practice';
  const cleanPrefix = str(prefix || 'Test Guest', 40) || 'Test Guest';
  const baseOrigin = String(origin || '').replace(/\/+$/, '');
  const who = actor || 'admin';
  const now = Date.now();
  const expiresAt = now + ttlMinutes * 60_000;
  const batchId = 'sr-' + randomId(8);
  const sharedEmail = `soft-run+${batchId}@test.invalid`;

  await env.DB.prepare(
    'INSERT INTO bulk_batches (id, label, shared_email, created_by, created_at) VALUES (?, ?, ?, ?, ?)',
  )
    .bind(batchId, cleanLabel, sharedEmail, who, now)
    .run();

  const form = await publishedForm(env);
  let formVersion = form?.id ?? null;
  if (formVersion == null) {
    const fallback = await env.DB.prepare('SELECT id FROM form_versions ORDER BY id DESC LIMIT 1')
      .first()
      .catch(() => null);
    formVersion = fallback?.id ?? null;
  }

  const { results: existing } = await env.DB.prepare('SELECT code FROM registrations').all();
  const usedCodes = new Set((existing || []).map((r) => r.code));
  const passes = [];

  for (let i = 1; i <= n; i++) {
    const num = String(i).padStart(2, '0');
    const name = `${cleanPrefix} ${num}`;
    const email = `soft-run+${batchId}+${num}@test.invalid`;
    const whatsapp = '+620000000000';
    let inserted = null;

    for (let attempt = 0; attempt < 8; attempt++) {
      const id = randomId(10);
      let code;
      do {
        code = randomCode();
      } while (usedCodes.has(code));
      usedCodes.add(code);
      try {
        await env.DB.prepare(
          'INSERT INTO registrations (id, code, name, email, whatsapp, answers, form_version, registered_at, source, created_by, batch_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        )
          .bind(id, code, name, email, whatsapp, JSON.stringify({}), formVersion, now, 'admin_bulk', who, batchId)
          .run();
        inserted = { id, name, code };
        break;
      } catch (err) {
        if (String(err?.message || err).includes('UNIQUE')) continue;
        throw err;
      }
    }

    if (!inserted) {
      throw new Error('failed to allocate unique soft-run guest id/code');
    }

    const passToken = await signToken(env.PASS_SECRET, 'p', inserted.id);
    passes.push({
      id: inserted.id,
      name: inserted.name,
      code: inserted.code,
      pass_url: `${baseOrigin}/p/${passToken}`,
      qr_png_url: `${baseOrigin}/qr/p/${passToken}.png`,
    });
  }

  const meta = {
    batch_id: batchId,
    label: cleanLabel,
    expires_at: expiresAt,
    created_at: now,
    created_by: who,
    count: passes.length,
  };
  await putKv(env, KV_PREFIX + batchId, meta, who);
  await audit(env, who, 'soft_run.create', batchId, {
    count: passes.length,
    ttl_minutes: ttlMinutes,
    expires_at: expiresAt,
  });

  const batchToken = await signToken(env.PASS_SECRET, 'b', batchId);
  return {
    ok: true,
    batch_id: batchId,
    label: cleanLabel,
    folder_url: `${baseOrigin}/b/${batchToken}`,
    expires_at: expiresAt,
    expires_in_minutes: ttlMinutes,
    count: passes.length,
    passes,
  };
}

export async function listSoftRuns(env, origin) {
  const baseOrigin = String(origin || '').replace(/\/+$/, '');
  const now = Date.now();
  const { results } = await env.DB.prepare("SELECT key, value FROM kv WHERE key LIKE 'soft_run:%'").all();
  const runs = [];

  for (const row of results || []) {
    const meta = safeJson(row.value) || {};
    const batchId = meta.batch_id || row.key.slice(KV_PREFIX.length);
    const counts = await env.DB.prepare(
      'SELECT COUNT(*) AS total, COUNT(checked_in_at) AS checked_in FROM registrations WHERE batch_id = ?',
    )
      .bind(batchId)
      .first();
    const batchToken = await signToken(env.PASS_SECRET, 'b', batchId);
    const expiresAt = Number(meta.expires_at) || 0;
    runs.push({
      batch_id: batchId,
      label: meta.label || 'Soft Run Practice',
      folder_url: `${baseOrigin}/b/${batchToken}`,
      created_at: meta.created_at || null,
      created_by: meta.created_by || null,
      expires_at: expiresAt || null,
      remaining_minutes: expiresAt ? Math.max(0, Math.ceil((expiresAt - now) / 60_000)) : 0,
      count: Number(meta.count || counts?.total || 0),
      total: Number(counts?.total || 0),
      checked_in: Number(counts?.checked_in || 0),
    });
  }

  runs.sort((a, b) => (b.created_at || 0) - (a.created_at || 0));
  return { ok: true, runs };
}

export async function deleteSoftRun(env, actor, batchId) {
  const id = str(batchId, 60);
  const kvKey = KV_PREFIX + id;
  if (!id) {
    return { ok: false, error: 'not a soft-run batch (refusing to delete production data)', refused: true };
  }
  const row = await env.DB.prepare('SELECT key FROM kv WHERE key = ?').bind(kvKey).first();
  if (!row) {
    return { ok: false, error: 'not a soft-run batch (refusing to delete production data)', refused: true };
  }

  const delReg = await env.DB.prepare('DELETE FROM registrations WHERE batch_id = ?').bind(id).run();
  const deleted_registrations = Number(delReg?.meta?.changes || 0);
  await env.DB.prepare('DELETE FROM bulk_batches WHERE id = ?').bind(id).run();
  await env.DB.prepare('DELETE FROM kv WHERE key = ?').bind(kvKey).run();
  bust();

  await audit(env, actor || 'admin', 'soft_run.delete', id, { deleted_registrations });
  return { ok: true, batch_id: id, deleted_registrations };
}

export async function deleteAllSoftRuns(env, actor) {
  const { results } = await env.DB.prepare("SELECT key FROM kv WHERE key LIKE 'soft_run:%'").all();
  let deleted_batches = 0;
  let deleted_registrations = 0;

  for (const row of results || []) {
    const batchId = row.key.slice(KV_PREFIX.length);
    const res = await deleteSoftRun(env, actor, batchId);
    if (res.ok) {
      deleted_batches++;
      deleted_registrations += res.deleted_registrations;
    }
  }

  return { ok: true, deleted_batches, deleted_registrations };
}

export async function purgeExpiredSoftRuns(env, now = Date.now()) {
  const { results } = await env.DB.prepare("SELECT key, value FROM kv WHERE key LIKE 'soft_run:%'").all();
  let purged_batches = 0;
  let deleted_registrations = 0;

  for (const row of results || []) {
    const meta = safeJson(row.value);
    const exp = Number(meta?.expires_at);
    if (!Number.isFinite(exp) || exp > now) continue;
    const batchId = meta?.batch_id || row.key.slice(KV_PREFIX.length);
    const res = await deleteSoftRun(env, 'system:cron', batchId);
    if (res.ok) {
      purged_batches++;
      deleted_registrations += res.deleted_registrations;
    }
  }

  return { purged_batches, deleted_registrations };
}
