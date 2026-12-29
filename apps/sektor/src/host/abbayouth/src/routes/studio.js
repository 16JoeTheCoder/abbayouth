// Studio API. Every endpoint checks capabilities server-side. Inputs are validated and
// only ever stored as plain text / numbers / known JSON shapes. No code or HTML is accepted.
import { json, body, fail, str, int, has } from '../lib/http.js';
import { can } from '../lib/auth.js';
import { config, putKv, audit, publishedForm, bust } from '../lib/store.js';
import { CONTENT, SLOTS, THEME, SECTIONS, SETTINGS, TEMPLATES, HEX, IMAGE_WIDTHS } from '../defaults.js';
import { validateDefinition, normalizeEmail, normalizePhone, checkAll, live, communityQuestion, otherKey, check, DEFAULT_SERVE_FORM } from '../../../public/js/shared/form.js';
import { toCsv, localTime, parseCsv, localDate } from '../../../public/js/shared/csv.js';
import { attendeeCsv, attendeeFilename } from '../../../public/js/shared/export.js';
import { MAX_LIVE, available } from '../../../public/js/shared/stock.js';
import { loadDrops, orderItems, releaseStatements, settleStatements, isConstraint, refreshSoldOut } from '../lib/shop.js';
import { signUrl, signToken, randomId, randomCode } from '../lib/sign.js';
import { ticketEmail, rejectedEmail, bulkPassEmail } from '../lib/email.js';
import { upload, listMedia } from './media.js';
import { handleV2 } from './studio-v2.js';
import { edgePurge } from '../lib/edge.js';
import { sha256Hex, getMcpSettings } from './mcp.js';
import { LISTS, PAGES } from '../defaults.js';

const need = (user, cap) => {
  if (!can(user, cap)) fail(403, 'your account can’t do that');
};
const caps = (user) => Object.fromEntries(['attendees', 'bulk', 'form', 'site', 'shop', 'door', 'collect', 'settings', 'shopSettings', 'roles', 'purge', 'audit'].map((c) => [c, can(user, c)]));

// Content groups the shop manager may edit.
const SHOP_GROUPS = new Set(['shop', 'aboveall', 'aboveall-verses']);
const contentCap = (key) => (SHOP_GROUPS.has(CONTENT[key]?.group) ? 'shop' : 'site');
const slotCap = (slot) => (slot.startsWith('drop:') ? 'shop' : 'site');

export async function handle(req, env, ctx, user, path) {
  const m = req.method;
  const seg = path.split('/').filter(Boolean); // after /api/studio/
  const [a, b, c] = seg;

  if (a === 'me') return json({ email: user.email, roles: user.roles, caps: caps(user) });

  if (a === 'bootstrap') {
    need(user, 'studio');
    const cfg = await config(env, true);
    ctx.waitUntil(env.DB.prepare('INSERT INTO staff_seen (email, at) VALUES (?, ?) ON CONFLICT(email) DO UPDATE SET at = excluded.at').bind(user.email, Date.now()).run().catch(() => {}));
    return json({
      email: user.email,
      roles: user.roles,
      caps: caps(user),
      registry: { content: CONTENT, slots: SLOTS, theme: THEME, sections: SECTIONS, templates: TEMPLATES, widths: IMAGE_WIDTHS, lists: LISTS, pages: PAGES },
      config: cfg,
      media: await listMedia(env),
    });
  }

  const v2 = await handleV2(req, env, ctx, user, a, seg.slice(1));
  if (v2) return v2;

  // ---- content / theme / sections / slots / media
  if (a === 'content' && m === 'PUT') {
    const v = await body(req);
    const key = str(v.key, 80);
    const def = has(CONTENT, key) ? CONTENT[key] : null;
    if (!def) fail(400, 'unknown field');
    need(user, contentCap(key));
    let value = String(v.value ?? '').replace(/\r\n?/g, '\n');
    if (!def.multiline) value = value.replace(/\n/g, ' ');
    value = value.trim();
    if (value.length > def.max) fail(400, `keep it under ${def.max} characters`);
    if (v.reset) await env.DB.prepare('DELETE FROM kv WHERE key = ?').bind('c:' + key).run(), bust();
    else await putKv(env, 'c:' + key, value, user.email);
    await audit(env, user.email, 'content.edit', key);
    return json({ ok: true, value: v.reset ? def.def : value });
  }

  if (a === 'theme') {
    need(user, 'site');
    if (m === 'DELETE') {
      await env.DB.prepare("DELETE FROM kv WHERE key = 'theme'").run();
      bust();
      await audit(env, user.email, 'theme.reset');
      return json({ ok: true });
    }
    if (m !== 'PUT') fail(405, 'use PUT');
    const v = await body(req);
    const colors = {};
    const effects = {};
    for (const k of Object.keys(THEME.colors)) {
      const x = v.colors?.[k];
      if (x != null && (typeof x !== 'string' || !HEX.test(x))) fail(400, `${THEME.colors[k][0]} must be a colour like #FFFC00`);
      if (x) colors[k] = x.toUpperCase();
    }
    for (const k of Object.keys(THEME.effects)) if (typeof v.effects?.[k] === 'boolean') effects[k] = v.effects[k];
    await putKv(env, 'theme', { colors, effects }, user.email);
    await audit(env, user.email, 'theme.edit');
    return json({ ok: true });
  }

  if (a === 'sections' && m === 'PUT') {
    const rawId = str(b, 20);
    const pageId = rawId === 'aboveall' ? 'shop' : rawId;
    if (!has(SECTIONS, pageId)) fail(404, 'unknown page');
    need(user, pageId === 'shop' ? 'shop' : 'site');
    const v = await body(req);
    const ids = SECTIONS[pageId].map(([id]) => id);
    const order = (Array.isArray(v.order) ? v.order : []).filter((x) => ids.includes(x));
    if (order.length !== ids.length || new Set(order).size !== ids.length) fail(400, 'the order is incomplete');
    const hidden = (Array.isArray(v.hidden) ? v.hidden : []).filter((x) => ids.includes(x));
    if (hidden.length === ids.length) fail(400, 'keep at least one section visible');
    await putKv(env, 'sections:' + pageId, { order, hidden }, user.email);
    await audit(env, user.email, 'sections.edit', pageId);
    return json({ ok: true });
  }

  if (a === 'slot' && m === 'PUT') {
    const v = await body(req);
    const slot = str(v.slot, 120);
    const isDrop = /^drop:[a-z0-9-]{1,40}:[a-z0-9-]{1,30}$/.test(slot);
    if (!has(SLOTS, slot) && !isDrop) fail(400, 'unknown image slot');
    need(user, slotCap(slot));
    if (v.media === null) {
      await env.DB.prepare('DELETE FROM kv WHERE key = ?').bind('slot:' + slot).run();
      bust();
    } else {
      const media = str(v.media, 40);
      const ok = await env.DB.prepare('SELECT id FROM media WHERE id = ?').bind(media).first();
      if (!ok) fail(400, 'that photo is missing');
      await putKv(env, 'slot:' + slot, { media, alt: str(v.alt, 140) }, user.email);
    }
    await audit(env, user.email, 'slot.set', slot, { media: v.media });
    return json({ ok: true });
  }

  if (a === 'media') {
    if (m === 'GET') {
      need(user, 'studio');
      return json({ media: await listMedia(env) });
    }
    if (m === 'POST') {
      if (!can(user, 'site') && !can(user, 'shop')) fail(403, 'your account can’t upload');
      return json({ ok: true, ...(await upload(req, env, ctx, user)) });
    }
  }

  // ---- attendees
  if (a === 'attendees') return attendees(req, env, user, seg.slice(1), ctx);
  if (a === 'purge' && m === 'POST') return purge(req, env, user);

  // ---- form builder
  if (a === 'form') return form(req, env, user, seg.slice(1));

  // ---- shop
  if (a === 'shop' && m === 'GET') {
    need(user, 'shop');
    const drops = await loadDrops(env, { drafts: true });
    return json({ drops, templates: TEMPLATES, maxLive: MAX_LIVE });
  }
  if (a === 'drops') return drops(req, env, ctx, user, seg.slice(1));
  if (a === 'products') return products(req, env, ctx, user, seg.slice(1));
  if (a === 'variants') return variants(req, env, ctx, user, seg.slice(1));
  if (a === 'orders') return orders(req, env, ctx, user, seg.slice(1));
  if (a === 'sales') return sales(req, env, user, seg.slice(1));
  if (a === 'import') return importCsv(req, env, user, b);
  if (a === 'export') return exportCsv(req, env, user, b);

  // ---- settings / roles / audit / mcp
  if (a === 'mcp') return mcpAdmin(req, env, user, seg.slice(1));
  if (a === 'settings') return settings(req, env, user);
  if (a === 'roles') return roles(req, env, user);
  if (a === 'audit' && m === 'GET') {
    need(user, 'audit');
    const { results } = await env.DB.prepare('SELECT * FROM audit ORDER BY id DESC LIMIT 300').all();
    return json({ audit: results });
  }

  fail(404, 'not found');
}

// ===================================================================== attendees
async function formVersions(env) {
  const { results } = await env.DB.prepare("SELECT id, status, definition FROM form_versions WHERE form = 'register' ORDER BY id").all();
  return results.map((r) => ({ id: r.id, status: r.status, def: JSON.parse(r.definition) }));
}

async function attendees(req, env, user, seg, ctx) {
  need(user, 'attendees');
  const m = req.method;
  const [id, action] = seg;
  if (id === 'bulk' && m === 'POST') {
    need(user, 'bulk');
    return bulkAdd(req, env, ctx, user);
  }
  if (id === 'batches' && m === 'GET') {
    const { results } = await env.DB.prepare(
      'SELECT b.id, b.label, b.created_by, b.created_at, b.revoked_at, COUNT(r.id) AS count FROM bulk_batches b LEFT JOIN registrations r ON r.batch_id = b.id GROUP BY b.id ORDER BY b.created_at DESC LIMIT 60',
    ).all();
    const origin = env.SITE_URL || new URL(req.url).origin;
    const batches = [];
    for (const row of results || []) {
      const token = await signToken(env.PASS_SECRET, 'b', row.id);
      batches.push({
        id: row.id,
        label: row.label || '',
        created_by: row.created_by || '',
        created_at: row.created_at,
        revoked: !!row.revoked_at,
        count: Number(row.count) || 0,
        portalUrl: `${origin}/b/${token}`,
      });
    }
    return json({ batches });
  }
  if (!id && m === 'GET') {
    const { results } = await env.DB.prepare('SELECT id, code, name, email, whatsapp, answers, form_version, registered_at, checked_in_at FROM registrations ORDER BY registered_at DESC').all();
    const versions = await formVersions(env);
    const pub = [...versions].reverse().find((v) => v.status === 'published');
    return json({ regs: results.map((r) => ({ ...r, answers: JSON.parse(r.answers || '{}') })), current: pub?.def || null, versions: versions.map((v) => v.def) });
  }
  if (id === 'export.csv' && m === 'GET') {
    const { results } = await env.DB.prepare('SELECT * FROM registrations ORDER BY registered_at').all();
    const versions = await formVersions(env);
    const pub = [...versions].reverse().find((v) => v.status === 'published');
    await audit(env, user.email, 'attendees.export_full', null, { rows: results.length });
    return new Response(attendeeCsv(pub.def, versions.map((v) => v.def), results), {
      headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="${attendeeFilename()}"`, 'Cache-Control': 'no-store' },
    });
  }
  if (id === 'export-log' && m === 'POST') {
    const v = await body(req);
    await audit(env, user.email, 'attendees.export', null, { rows: int(v.rows, { min: 0, max: 1e6, def: 0 }), filter: str(v.filter, 80) });
    return json({ ok: true });
  }
  const reg = await env.DB.prepare('SELECT * FROM registrations WHERE id = ?').bind(str(id, 20)).first();
  if (!reg) fail(404, 'registration not found');
  if (action === 'checkin' && m === 'POST') {
    const v = await body(req);
    const now = Date.now();
    if (v.in) await env.DB.prepare('UPDATE registrations SET checked_in_at = COALESCE(checked_in_at, ?), checked_in_by = COALESCE(checked_in_by, ?) WHERE id = ?').bind(now, user.email, reg.id).run();
    else await env.DB.prepare('UPDATE registrations SET checked_in_at = NULL, checked_in_by = NULL WHERE id = ?').bind(reg.id).run();
    await audit(env, user.email, v.in ? 'checkin.manual' : 'checkin.undo', reg.id);
    const r = await env.DB.prepare('SELECT checked_in_at FROM registrations WHERE id = ?').bind(reg.id).first();
    return json({ ok: true, checked_in_at: r.checked_in_at });
  }
  if (!action && m === 'PUT') {
    const v = await body(req, 32 * 1024);
    const name = str(v.name, 120);
    const email = normalizeEmail(v.email);
    const whatsapp = normalizePhone(v.whatsapp);
    if (name.length < 2) fail(400, 'name needs 2+ characters');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) fail(400, 'that email doesn’t look right');
    if (whatsapp && whatsapp.replace(/\D/g, '').length < 8) fail(400, 'whatsapp needs 8+ digits');
    const answers = {};
    if (v.answers && typeof v.answers === 'object') for (const [k, x] of Object.entries(v.answers)) {
      if (!/^[a-z][a-z0-9_]{0,31}(\.other)?$/.test(k) || Object.keys(answers).length > 80) continue;
      answers[k] = Array.isArray(x) ? x.map((y) => str(y, 200)).slice(0, 30) : str(x, 2000);
    }
    try {
      await env.DB.prepare('UPDATE registrations SET name = ?, email = ?, whatsapp = ?, answers = ?, updated_at = ? WHERE id = ?').bind(name, email, whatsapp || null, JSON.stringify(answers), Date.now(), reg.id).run();
    } catch (err) {
      throw err;
    }
    await audit(env, user.email, 'attendee.edit', reg.id);
    return json({ ok: true });
  }
  fail(404, 'not found');
}

// Admin-only bulk add: name + community answer per attendee, one shared delivery email.
// Public required questions #2, #3, #5, #6 and #7 are bypassed and stored as omitted/null.
async function bulkAdd(req, env, ctx, user) {
  const b = await body(req, 512 * 1024);
  const form = await publishedForm(env);
  if (!form) fail(503, 'registration is not set up yet');
  const qs = live(form.def);
  const nameQ = qs.find((q) => q.core === 'name') || { id: 'name', type: 'text' };
  const emailQ = qs.find((q) => q.core === 'email') || { id: 'email', type: 'email' };
  const q8 = communityQuestion(form.def);
  if (!q8) fail(400, 'the registration form has no community question');
  const rawEmail = b.sharedEmail ?? b.email;
  const emailCheck = check(emailQ, rawEmail);
  const sharedEmail = normalizeEmail(emailCheck.value || rawEmail);
  if (!sharedEmail || emailCheck.error || !/^[^\s@<>"',;]+@[^\s@<>"',;]+\.[^\s@<>"',;]{2,}$/.test(sharedEmail)) {
    fail(400, 'a valid shared email is needed');
  }
  const list = Array.isArray(b.attendees) ? b.attendees : [];
  if (!list.length) fail(400, 'add at least one attendee');
  if (list.length > 500) fail(400, 'keep a batch to 500 attendees or fewer');

  const rows = [];
  for (let i = 0; i < list.length; i++) {
    const att = list[i] && typeof list[i] === 'object' ? list[i] : {};
    const rowNo = i + 1;
    const name = str(att.name, 120);
    if (!name) fail(400, `attendee ${rowNo}: name is needed`);
    const answersIn = att.answers && typeof att.answers === 'object' ? att.answers : {};
    let raw = att.community ?? att.communityAnswer ?? att[q8.id] ?? answersIn[q8.id];
    if (q8.type === 'multi' && typeof raw === 'string' && raw) raw = [raw];
    const other = att.other ?? att[otherKey(q8.id)] ?? answersIn[otherKey(q8.id)];
    const r = check(q8, raw, other);
    if (r.error) fail(400, `attendee ${rowNo}: ${r.error === 'pick at least one' ? 'pick at least one community option' : r.error === 'pick one' ? 'pick a community option' : r.error}`);
    const empty = Array.isArray(r.value) ? !r.value.length : !r.value;
    if (empty) fail(400, `attendee ${rowNo}: pick a community option`);
    const answers = { [nameQ.id]: name, [emailQ.id]: sharedEmail, [q8.id]: r.value };
    if (q8.other && other != null && (r.value === 'other' || (Array.isArray(r.value) && r.value.includes('other')))) {
      answers[otherKey(q8.id)] = String(other).trim().slice(0, 200);
    }
    rows.push({ name, answers });
  }

  // Pre-allocate unique ids/codes so one batch insert is atomic.
  const { results: existing } = await env.DB.prepare('SELECT code FROM registrations').all();
  const usedCodes = new Set(existing.map((r) => r.code));
  const usedIds = new Set();
  for (const row of rows) {
    let id, code;
    do id = randomId(10); while (usedIds.has(id));
    do code = randomCode(); while (usedCodes.has(code));
    usedIds.add(id);
    usedCodes.add(code);
    row.id = id;
    row.code = code;
  }
  const now = Date.now();
  // Hyphen-only batch id so signed token always matches TOKEN regex ([A-Za-z0-9-]{4,40})
  const batchId = 'b-' + randomId(10);
  const label = str(b.label, 120) || null;
  await env.DB.batch([
    env.DB.prepare('INSERT INTO bulk_batches (id, label, shared_email, created_by, created_at) VALUES (?, ?, ?, ?, ?)')
      .bind(batchId, label, sharedEmail, user.email, now),
    ...rows.map((row) => env.DB.prepare(
      'INSERT INTO registrations (id, code, name, email, whatsapp, answers, form_version, registered_at, source, created_by, batch_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    ).bind(row.id, row.code, row.name, sharedEmail, null, JSON.stringify(row.answers), form.id, now, 'admin_bulk', user.email, batchId)),
  ]);

  const cfg = await config(env);
  const passes = [];
  for (const row of rows) passes.push({ name: row.name, code: row.code, token: await signToken(env.PASS_SECRET, 'p', row.id) });
  const batchToken = await signToken(env.PASS_SECRET, 'b', batchId);
  const origin = env.SITE_URL || new URL(req.url).origin;
  const portalUrl = `${origin}/b/${batchToken}`;
  ctx.waitUntil(bulkPassEmail(env, cfg, sharedEmail, { label, portalUrl, regs: passes }).catch((e) => console.error('bulk pass email', e?.message)));
  await audit(env, user.email, 'attendees.bulk_add', batchId, { count: rows.length, label, email: sharedEmail, ids: rows.map((r) => r.id) });
  return json({ ok: true, count: rows.length, batchId, label, portalUrl, attendees: rows.map((r) => ({ id: r.id, code: r.code, name: r.name })) });
}

async function purge(req, env, user) {
  need(user, 'purge');
  const v = await body(req);
  if (v.confirm !== 'DELETE') fail(400, 'type DELETE to confirm');
  const since = Date.now() - 15 * 60 * 1000;
  const ex = await env.DB.prepare("SELECT id FROM audit WHERE action = 'attendees.export_full' AND actor = ? AND at > ? LIMIT 1").bind(user.email, since).first();
  if (!ex) fail(409, 'download the full export first (in the last 15 minutes), then purge');
  const n = await env.DB.prepare('SELECT COUNT(*) AS n FROM registrations').first();
  await env.DB.prepare('DELETE FROM registrations').run();
  await audit(env, user.email, 'attendees.purge', null, { rows: n.n });
  return json({ ok: true, deleted: n.n });
}

// ===================================================================== form builder
const FORMS = ['register', 'serve'];
async function form(req, env, user, seg) {
  need(user, 'form');
  const m = req.method;
  const [what] = seg;
  const F = new URL(req.url).searchParams.get('form') || 'register';
  if (!FORMS.includes(F)) fail(404, 'unknown form');
  if (!what && m === 'GET') {
    const { results } = await env.DB.prepare('SELECT id, status, definition, note, created_at, created_by, published_at FROM form_versions WHERE form = ? ORDER BY id DESC LIMIT 50').bind(F).all();
    const rows = results.map((r) => ({ ...r, definition: JSON.parse(r.definition) }));
    const published = rows.find((r) => r.status === 'published') || (F === 'serve' ? { id: 0, status: 'published', definition: DEFAULT_SERVE_FORM } : null);
    return json({ form: F, draft: rows.find((r) => r.status === 'draft') || null, published, history: rows.filter((r) => r.status !== 'draft') });
  }
  if (what === 'draft' && m === 'PUT') {
    const v = await body(req, 128 * 1024);
    const def = cleanDef(v.definition);
    const errors = await defErrors(env, def, F);
    if (errors.length) fail(400, errors[0], { errors });
    const now = Date.now();
    const d = await env.DB.prepare("SELECT id FROM form_versions WHERE status = 'draft' AND form = ?").bind(F).first();
    if (d) await env.DB.prepare('UPDATE form_versions SET definition = ?, created_at = ?, created_by = ? WHERE id = ?').bind(JSON.stringify(def), now, user.email, d.id).run();
    else await env.DB.prepare("INSERT INTO form_versions (status, definition, created_at, created_by, form) VALUES ('draft', ?, ?, ?, ?)").bind(JSON.stringify(def), now, user.email, F).run();
    return json({ ok: true });
  }
  if (what === 'draft' && m === 'DELETE') {
    await env.DB.prepare("DELETE FROM form_versions WHERE status = 'draft' AND form = ?").bind(F).run();
    return json({ ok: true });
  }
  if (what === 'publish' && m === 'POST') {
    const v = await body(req);
    const d = await env.DB.prepare("SELECT id, definition FROM form_versions WHERE status = 'draft' AND form = ?").bind(F).first();
    if (!d) fail(409, 'there is no draft to publish');
    const errors = await defErrors(env, JSON.parse(d.definition), F);
    if (errors.length) fail(400, errors[0], { errors });
    const now = Date.now();
    await env.DB.batch([
      env.DB.prepare("UPDATE form_versions SET status = 'superseded' WHERE status = 'published' AND form = ?").bind(F),
      env.DB.prepare("UPDATE form_versions SET status = 'published', published_at = ?, note = ? WHERE id = ?").bind(now, str(v.note, 140) || null, d.id),
    ]);
    await audit(env, user.email, 'form.publish', d.id, { form: F });
    return json({ ok: true, id: d.id });
  }
  if (what === 'rollback' && m === 'POST') {
    const v = await body(req);
    const src = await env.DB.prepare("SELECT id, definition FROM form_versions WHERE id = ? AND status != 'draft' AND form = ?").bind(int(v.id, { min: 1 }), F).first();
    if (!src) fail(404, 'version not found');
    const def = JSON.parse(src.definition);
    // Questions added after that version are kept as retired, so their answers stay readable.
    const pub = await publishedForm(env, F);
    for (const q of pub?.def.questions || []) if (!def.questions.some((x) => x.id === q.id)) def.questions.push(q.core ? q : { ...q, retired: true });
    const errors = await defErrors(env, def, F);
    if (errors.length) fail(400, 'that version can’t be restored: ' + errors[0]);
    const now = Date.now();
    await env.DB.batch([
      env.DB.prepare("UPDATE form_versions SET status = 'superseded' WHERE status = 'published' AND form = ?").bind(F),
      env.DB.prepare("INSERT INTO form_versions (status, definition, note, created_at, created_by, published_at, form) VALUES ('published', ?, ?, ?, ?, ?, ?)").bind(JSON.stringify(def), `restored from version ${src.id}`, now, user.email, now, F),
    ]);
    await audit(env, user.email, 'form.rollback', src.id);
    return json({ ok: true });
  }
  fail(404, 'not found');
}

const QKEYS = ['id', 'type', 'label', 'hint', 'placeholder', 'required', 'minLength', 'minDigits', 'inputmode', 'enterkeyhint', 'autocomplete', 'options', 'other', 'core', 'when', 'labelBy', 'retired', 'default_country', 'allowed_countries'];
const INPUTMODES = ['', 'text', 'email', 'tel', 'numeric', 'decimal', 'url', 'search', 'none'];
const ENTERKEYS = ['', 'next', 'done', 'go', 'enter', 'send', 'search', 'previous'];
const AUTOCOMPLETE = /^[a-z -]{0,40}$/;

// Keeps only known keys and types, so stored definitions are always plain data.
function cleanDef(def) {
  if (!def || !Array.isArray(def.questions)) fail(400, 'the form is broken');
  if (def.questions.length > 60) fail(400, 'too many questions (60 max)');
  const questions = def.questions.slice(0, 60).map((q) => {
    const o = {};
    for (const k of QKEYS) if (q?.[k] !== undefined) o[k] = q[k];
    o.id = str(o.id, 32);
    o.type = str(o.type, 12);
    o.label = str(o.label, 120);
    for (const k of ['hint', 'placeholder']) if (o[k] != null) o[k] = str(o[k], 200);
    o.required = !!o.required;
    o.retired = !!o.retired || undefined;
    o.other = !!o.other || undefined;
    if (o.minLength != null) o.minLength = Math.max(0, Math.min(200, Number(o.minLength) | 0)) || undefined;
    if (o.minDigits != null) o.minDigits = Math.max(0, Math.min(15, Number(o.minDigits) | 0)) || undefined;
    if (!INPUTMODES.includes(o.inputmode ?? '')) delete o.inputmode;
    if (!ENTERKEYS.includes(o.enterkeyhint ?? '')) delete o.enterkeyhint;
    if (o.autocomplete != null && !AUTOCOMPLETE.test(String(o.autocomplete))) delete o.autocomplete;
    if (o.options) o.options = (Array.isArray(o.options) ? o.options : []).slice(0, 30).map((x) => ({ value: str(x?.value, 40), label: str(x?.label, 80) }));
    if (o.when) o.when = (Array.isArray(o.when) ? o.when : []).slice(0, 5).map((r) => ({ q: str(r?.q, 32), values: (Array.isArray(r?.values) ? r.values : []).slice(0, 30).map((x) => str(x, 40)) }));
    if (o.labelBy) {
      const map = {};
      for (const [k, x] of Object.entries(o.labelBy.map || {}).slice(0, 30)) if (str(x, 120)) map[str(k, 40)] = str(x, 120);
      o.labelBy = { q: str(o.labelBy.q, 32), map };
      if (!o.labelBy.q) delete o.labelBy;
    }
    if (o.core && !['name', 'email', 'whatsapp'].includes(o.core)) delete o.core;
    if (o.type !== 'phone') delete o.default_country, delete o.allowed_countries;
    else {
      o.default_country = /^[A-Z]{2}$/.test(String(o.default_country)) ? o.default_country : 'ID';
      o.allowed_countries = Array.isArray(o.allowed_countries) ? o.allowed_countries.slice(0, 50).map((c) => str(c, 2)).filter((c) => /^[A-Z]{2}$/.test(c)) : 'any';
      if (Array.isArray(o.allowed_countries) && !o.allowed_countries.length) o.allowed_countries = 'any';
    }
    for (const k of Object.keys(o)) if (o[k] === undefined || o[k] === '') delete o[k];
    o.required = !!q?.required;
    return o;
  });
  return { questions, consent: str(def.consent, 400) };
}

// Ids that were ever used keep their meaning: a question id can't be reused for a different type.
async function defErrors(env, def, F = 'register') {
  const errs = validateDefinition(def);
  const pub = await publishedForm(env, F);
  if (pub) {
    const old = new Map(pub.def.questions.map((q) => [q.id, q]));
    for (const q of def.questions) {
      const o = old.get(q.id);
      if (o && o.type !== q.type && !(isChoiceType(o.type) && isChoiceType(q.type))) errs.push(`“${q.label}” changed type; add a new question instead so old answers stay readable`);
    }
    for (const o of pub.def.questions) {
      if (!def.questions.some((q) => q.id === o.id)) errs.push(`“${o.label}” was deleted; retire it instead so old answers stay readable`);
    }
  }
  return errs;
}
const isChoiceType = (t) => t === 'single' || t === 'multi' || t === 'yesno';

// ===================================================================== drops / products / variants
const SLUG = /^[a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])?$/;
const ts = (v) => {
  if (v === '' || v == null) return null;
  const n = typeof v === 'number' ? v : Date.parse(v);
  if (!Number.isFinite(n)) fail(400, 'that date doesn’t look right');
  return n;
};

function cleanCopy(c, template, prev = {}) {
  const o = {};
  // switches set by the shop editor (online orders, TGBTG hub): kept unless the edit sends them
  for (const k of ['online', 'hub']) {
    const val = c?.[k] ?? prev?.[k];
    if (typeof val === 'boolean') o[k] = val;
  }
  for (const k of ['tagline', 'body', 'details', 'kicker', 'cta']) if (c?.[k] != null) o[k] = str(c[k], k === 'body' ? 600 : 160);
  const n = TEMPLATES[template]?.captions || 0;
  o.captions = (Array.isArray(c?.captions) ? c.captions : []).slice(0, n).map((x) => ({ title: str(x?.title, 40), body: str(x?.body, 160) }));
  o.facts = (Array.isArray(c?.facts) ? c.facts : []).slice(0, 6).map((x) => ({ k: str(x?.k, 30), v: str(x?.v, 80) })).filter((x) => x.k && x.v);
  return o;
}

const parseCopy = (c) => {
  if (c && typeof c === 'object') return { ...c };
  try {
    return JSON.parse(c || '{}') || {};
  } catch {
    return {};
  }
};

async function checkLiveLimit(env, exceptId) {
  const r = await env.DB.prepare("SELECT COUNT(*) AS n FROM drops WHERE status = 'published' AND archived_at IS NULL AND (sold_out_at IS NULL OR sold_out_at + archive_after_days * 86400000 > ?) AND id != ?").bind(Date.now(), exceptId || 0).first();
  if (r.n >= MAX_LIVE) fail(409, `at most ${MAX_LIVE} drops can be live or scheduled at once. archive one first`);
}

async function hasOnsiteSales(env, variantIds) {
  const idSet = new Set(variantIds.map(Number));
  if (!idSet.size) return false;
  const { results } = await env.DB.prepare('SELECT items FROM onsite_sales').all();
  for (const row of results || []) {
    try {
      const items = JSON.parse(row.items || '[]');
      if (Array.isArray(items) && items.some((i) => idSet.has(Number(i?.variant_id)))) return true;
    } catch {}
  }
  return false;
}

async function drops(req, env, ctx, user, seg) {
  need(user, 'shop');
  const m = req.method;
  const [id, action] = seg;
  if (!id && m === 'POST') {
    const v = await body(req);
    const slug = str(v.slug, 40).toLowerCase();
    if (!SLUG.test(slug)) fail(400, 'the link name uses a–z, 0–9 and dashes');
    if (['bag', 'archive', 'find', 'order'].includes(slug)) fail(400, `“${slug}” is used by the shop itself, pick another link name`);
    if (!has(TEMPLATES, v.template)) fail(400, 'pick a template');
    const name = str(v.name, 60);
    if (!name) fail(400, 'give the drop a name');
    try {
      const r = await env.DB.prepare("INSERT INTO drops (slug, name, number, template, status, copy, created_at) VALUES (?, ?, ?, ?, 'draft', ?, ?)")
        .bind(slug, name, str(v.number, 20) || null, v.template, JSON.stringify(cleanCopy(v.copy, v.template)), Date.now())
        .run();
      await audit(env, user.email, 'drop.create', slug);
      return json({ ok: true, id: r.meta.last_row_id });
    } catch (err) {
      if (String(err?.message).includes('UNIQUE')) fail(409, 'another drop already uses that link name');
      throw err;
    }
  }
  const d = await env.DB.prepare('SELECT * FROM drops WHERE id = ?').bind(int(id, { min: 1 })).first();
  if (!d) fail(404, 'drop not found');
  if (!action && m === 'PUT') {
    const v = await body(req, 32 * 1024);
    const template = has(TEMPLATES, v.template) ? v.template : d.template;
    const status = v.status === undefined ? d.status : v.status === 'published' ? 'published' : 'draft';
    if (status === 'published' && d.status !== 'published') await checkLiveLimit(env, d.id);
    const days = int(v.archive_after_days, { min: 0, max: 365, def: d.archive_after_days });
    await env.DB.prepare('UPDATE drops SET name = ?, number = ?, template = ?, status = ?, opens_at = ?, archive_after_days = ?, copy = ?, sort = ?, scene = ? WHERE id = ?')
      .bind(str(v.name, 60) || d.name, str(v.number, 20) || null, template, status, ts(v.opens_at), days, JSON.stringify(cleanCopy(v.copy, template, parseCopy(d.copy))), int(v.sort, { min: -999, max: 999, def: d.sort }), /^[a-z0-9-]{0,40}$/.test(v.scene || '') ? v.scene || null : d.scene, d.id)
      .run();
    await refreshSoldOut(env);
    await audit(env, user.email, 'drop.edit', d.slug);
    return json({ ok: true });
  }
  // The shop editor's two switches: published / draft, and online orders on / off (off = order in person only).
  if (action === 'switch' && m === 'POST') {
    const v = await body(req);
    const copy = parseCopy(d.copy);
    if (typeof v.online === 'boolean') copy.online = v.online;
    let status = d.status;
    if (typeof v.published === 'boolean') {
      status = v.published ? 'published' : 'draft';
      if (status === 'published' && d.status !== 'published') await checkLiveLimit(env, d.id);
    }
    await env.DB.prepare('UPDATE drops SET status = ?, copy = ? WHERE id = ?').bind(status, JSON.stringify(copy), d.id).run();
    await refreshSoldOut(env);
    await audit(env, user.email, 'drop.switch', d.slug, { online: v.online, published: v.published });
    return json({ ok: true, status, online: copy.online !== false });
  }
  if (action === 'archive' && m === 'POST') {
    const v = await body(req);
    if (v.archived) await env.DB.prepare('UPDATE drops SET archived_at = ? WHERE id = ?').bind(Date.now(), d.id).run();
    else {
      await checkLiveLimit(env, d.id);
      await env.DB.prepare('UPDATE drops SET archived_at = NULL, sold_out_at = NULL WHERE id = ?').bind(d.id).run();
      await refreshSoldOut(env);
    }
    await audit(env, user.email, v.archived ? 'drop.archive' : 'drop.unarchive', d.slug);
    return json({ ok: true });
  }
  if (!action && m === 'DELETE') {
    const { results: vRows } = await env.DB.prepare(
      'SELECT v.id, v.sold_paid, v.held, v.sold_onsite FROM variants v JOIN products p ON p.id = v.product_id WHERE p.drop_id = ?',
    ).bind(d.id).all();
    const vids = (vRows || []).map((r) => r.id);
    let blocked = (vRows || []).some((r) => r.sold_paid + r.held + r.sold_onsite > 0);
    if (!blocked && vids.length) {
      const ordHit = await env.DB.prepare(
        `SELECT 1 FROM order_items WHERE variant_id IN (${vids.map(() => '?').join(',')}) LIMIT 1`,
      ).bind(...vids).first();
      if (ordHit) blocked = true;
    }
    if (!blocked && vids.length) blocked = await hasOnsiteSales(env, vids);
    if (blocked) fail(409, 'drop has orders — archive it instead');
    await env.DB.batch([
      env.DB.prepare('DELETE FROM variants WHERE product_id IN (SELECT id FROM products WHERE drop_id = ?)').bind(d.id),
      env.DB.prepare('DELETE FROM products WHERE drop_id = ?').bind(d.id),
      env.DB.prepare('DELETE FROM drops WHERE id = ?').bind(d.id),
    ]);
    await audit(env, user.email, 'drop.delete', d.slug, { id: d.id, name: d.name });
    bust();
    const origin = env.SITE_URL || new URL(req.url).origin;
    ctx.waitUntil(edgePurge(env, origin));
    return json({ ok: true });
  }
  fail(404, 'not found');
}

async function products(req, env, ctx, user, seg) {
  need(user, 'shop');
  const m = req.method;
  const [id] = seg;
  const v = m === 'DELETE' ? {} : await body(req, 32 * 1024);
  const fields = (p = {}) => {
    const name = str(v.name ?? p.name, 60);
    if (!name) fail(400, 'give the product a name');
    const price = int(v.price ?? p.price, { min: 0, max: 100_000_000 });
    const maxp = v.max_per_order === '' || v.max_per_order == null ? null : int(v.max_per_order, { min: 1, max: 99 });
    return [name, str(v.subtitle ?? p.subtitle, 80) || null, str(v.description ?? p.description, 600) || null, price, maxp, str(v.size_guide ?? p.size_guide, 600) || null, int(v.sort ?? p.sort, { min: -999, max: 999, def: 0 }), v.active === undefined ? (p.active ?? 1) : v.active ? 1 : 0];
  };
  if (!id && m === 'POST') {
    const drop = await env.DB.prepare('SELECT id FROM drops WHERE id = ?').bind(int(v.drop_id, { min: 1 })).first();
    if (!drop) fail(404, 'drop not found');
    const r = await env.DB.prepare('INSERT INTO products (drop_id, name, subtitle, description, price, max_per_order, size_guide, sort, active) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)').bind(drop.id, ...fields()).run();
    await audit(env, user.email, 'product.create', r.meta.last_row_id);
    return json({ ok: true, id: r.meta.last_row_id });
  }
  const p = await env.DB.prepare('SELECT * FROM products WHERE id = ?').bind(int(id, { min: 1 })).first();
  if (!p) fail(404, 'product not found');
  if (m === 'PUT') {
    await env.DB.prepare('UPDATE products SET name = ?, subtitle = ?, description = ?, price = ?, max_per_order = ?, size_guide = ?, sort = ?, active = ? WHERE id = ?').bind(...fields(p), p.id).run();
    await audit(env, user.email, 'product.edit', p.id, { price: v.price });
    await refreshSoldOut(env);
    return json({ ok: true });
  }
  if (m === 'DELETE') {
    // A piece nobody has bought or ordered can go; otherwise hide it so sales history stays intact.
    const { results: vRows } = await env.DB.prepare(
      'SELECT id, sold_paid, held, sold_onsite FROM variants WHERE product_id = ?',
    ).bind(p.id).all();
    const vids = (vRows || []).map((r) => r.id);
    let blocked = (vRows || []).some((r) => r.sold_paid + r.held + r.sold_onsite > 0);
    if (!blocked && vids.length) {
      const ordHit = await env.DB.prepare(
        `SELECT 1 FROM order_items WHERE variant_id IN (${vids.map(() => '?').join(',')}) LIMIT 1`,
      ).bind(...vids).first();
      if (ordHit) blocked = true;
    }
    if (!blocked && vids.length) blocked = await hasOnsiteSales(env, vids);
    if (blocked) fail(409, 'piece has orders — hide it instead');
    await env.DB.batch([
      env.DB.prepare('DELETE FROM variants WHERE product_id = ?').bind(p.id),
      env.DB.prepare('DELETE FROM products WHERE id = ?').bind(p.id),
    ]);
    await refreshSoldOut(env);
    await audit(env, user.email, 'product.delete', p.id, { name: p.name, drop_id: p.drop_id });
    bust();
    const origin = env.SITE_URL || new URL(req.url).origin;
    ctx.waitUntil(edgePurge(env, origin));
    return json({ ok: true });
  }
  fail(404, 'not found');
}

async function variants(req, env, ctx, user, seg) {
  need(user, 'shop');
  const m = req.method;
  const [id, action] = seg;
  const v = m === 'DELETE' ? {} : await body(req);
  if (!id && m === 'POST') {
    const p = await env.DB.prepare('SELECT id FROM products WHERE id = ?').bind(int(v.product_id, { min: 1 })).first();
    if (!p) fail(404, 'product not found');
    const label = str(v.label, 60);
    if (!label) fail(400, 'give the size a label');
    const r = await env.DB.prepare('INSERT INTO variants (product_id, label, total, sort) VALUES (?, ?, ?, ?)').bind(p.id, label, int(v.total, { min: 0, max: 100000, def: 0 }), int(v.sort, { min: -999, max: 999, def: 0 })).run();
    await audit(env, user.email, 'variant.create', r.meta.last_row_id, { total: v.total });
    await refreshSoldOut(env);
    return json({ ok: true, id: r.meta.last_row_id });
  }
  const x = await env.DB.prepare('SELECT * FROM variants WHERE id = ?').bind(int(id, { min: 1 })).first();
  if (!x) fail(404, 'size not found');
  if (!action && m === 'PUT') {
    const inStock = typeof v.in_stock === 'boolean' ? (v.in_stock ? 1 : 0) : x.in_stock ?? 1;
    await env.DB.prepare('UPDATE variants SET label = ?, sort = ?, in_stock = ? WHERE id = ?').bind(str(v.label, 60) || x.label, int(v.sort, { min: -999, max: 999, def: x.sort }), inStock, x.id).run();
    await audit(env, user.email, 'variant.edit', x.id, { label: v.label, in_stock: v.in_stock });
    await refreshSoldOut(env);
    return json({ ok: true, variant: { ...x, label: str(v.label, 60) || x.label, in_stock: inStock } });
  }
  if (!action && m === 'DELETE') {
    // Only a variant nobody has bought or ordered can go; otherwise set stock to 0.
    const used =
      x.sold_paid + x.held + x.sold_onsite > 0 ||
      Boolean(await env.DB.prepare('SELECT 1 FROM order_items WHERE variant_id = ? LIMIT 1').bind(x.id).first()) ||
      (await hasOnsiteSales(env, [x.id]));
    if (used) fail(409, 'has existing sales — set stock to 0 instead');
    await env.DB.prepare('DELETE FROM variants WHERE id = ?').bind(x.id).run();
    await refreshSoldOut(env);
    await audit(env, user.email, 'variant.delete', x.id, { label: x.label, product_id: x.product_id });
    bust();
    const origin = env.SITE_URL || new URL(req.url).origin;
    ctx.waitUntil(edgePurge(env, origin));
    return json({ ok: true });
  }
  if (action === 'stock' && m === 'POST') {
    const n = int(v.n, { min: 0, max: 100000 });
    const committed = x.sold_paid + x.held + x.sold_onsite;
    let stmt;
    if (v.op === 'add') stmt = env.DB.prepare('UPDATE variants SET total = total + ? WHERE id = ?').bind(n, x.id);
    else if (v.op === 'set') {
      // Set how many are left to sell; total follows. Can't go below what is already sold/held.
      stmt = env.DB.prepare('UPDATE variants SET total = sold_paid + held + sold_onsite + ? WHERE id = ?').bind(n, x.id);
    } else if (v.op === 'total') {
      if (n < committed) fail(409, `can’t set the total below ${committed} (already sold or held)`);
      stmt = env.DB.prepare('UPDATE variants SET total = ? WHERE id = ?').bind(n, x.id);
    } else if (v.op === 'sold') {
      // Mark items sold elsewhere (counts as on-site sales, no order).
      stmt = env.DB.prepare('UPDATE variants SET sold_onsite = sold_onsite + ? WHERE id = ?').bind(n, x.id);
    } else fail(400, 'unknown stock action');
    try {
      await stmt.run();
    } catch (err) {
      if (isConstraint(err)) fail(409, `only ${available(x)} left to mark`);
      throw err;
    }
    await audit(env, user.email, 'stock.' + v.op, x.id, { n, before: { total: x.total, available: available(x) } });
    await refreshSoldOut(env);
    const now = await env.DB.prepare('SELECT * FROM variants WHERE id = ?').bind(x.id).first();
    return json({ ok: true, variant: { ...now, available: available(now) } });
  }
  fail(404, 'not found');
}

// ===================================================================== orders
async function orders(req, env, ctx, user, seg) {
  need(user, 'shop');
  const m = req.method;
  const [id, action] = seg;
  if (!id && m === 'GET') {
    const status = new URL(req.url).searchParams.get('status');
    const q = status && status !== 'all' ? env.DB.prepare('SELECT * FROM orders WHERE status = ? ORDER BY created_at DESC LIMIT 500').bind(status) : env.DB.prepare('SELECT * FROM orders ORDER BY created_at DESC LIMIT 500');
    const [o, it, counts] = await env.DB.batch([q, env.DB.prepare('SELECT * FROM order_items'), env.DB.prepare('SELECT status, COUNT(*) AS n FROM orders GROUP BY status')]);
    const items = new Map();
    for (const i of it.results) (items.get(i.order_id) || items.set(i.order_id, []).get(i.order_id)).push(i);
    const list = [];
    for (const x of o.results) {
      const { ip: _ip, ...rest } = x;
      list.push({ ...rest, items: items.get(x.id) || [], proof_url: x.proof_key ? await signUrl(env.PASS_SECRET, `/files/proof/${x.id}`, 10 * 60 * 1000) : null });
    }
    return json({ orders: list, counts: Object.fromEntries(counts.results.map((r) => [r.status, r.n])) });
  }
  const o = await env.DB.prepare('SELECT * FROM orders WHERE id = ?').bind(str(id, 20)).first();
  if (!o) fail(404, 'order not found');
  const items = await orderItems(env, o.id);
  const now = Date.now();
  if (action === 'approve' && m === 'POST') {
    const res = await env.DB.batch([
      env.DB.prepare("UPDATE orders SET status = 'paid', decided_at = ?, decided_by = ? WHERE id = ? AND status IN ('proof','pending')").bind(now, user.email, o.id),
      ...settleStatements(env, o.id, items),
    ]);
    if (!res[0].meta.changes) fail(409, 'this order was already decided. refresh the list');
    await audit(env, user.email, 'order.approve', o.id);
    if (o.email) ctx.waitUntil(ticketEmail(env, o, items, await signToken(env.PASS_SECRET, 'o', o.id)));
    return json({ ok: true });
  }
  if (action === 'reject' && m === 'POST') {
    const v = await body(req);
    const res = await env.DB.batch([
      env.DB.prepare("UPDATE orders SET status = 'rejected', decided_at = ?, decided_by = ?, reject_reason = ? WHERE id = ? AND status IN ('proof','pending')").bind(now, user.email, str(v.reason, 200) || null, o.id),
      ...releaseStatements(env, o.id, items),
    ]);
    if (!res[0].meta.changes) fail(409, 'this order was already decided. refresh the list');
    await refreshSoldOut(env);
    await audit(env, user.email, 'order.reject', o.id, { reason: v.reason });
    if (o.email) {
      const cfg = await config(env);
      ctx.waitUntil(rejectedEmail(env, o, str(v.reason, 200), cfg.settings.manager_whatsapp));
    }
    return json({ ok: true });
  }
  if (action === 'resend' && m === 'POST') {
    if (!['paid', 'collected'].includes(o.status)) fail(409, 'only paid orders have a ticket');
    if (!o.email) fail(400, 'this order has no email address — contact the customer on WhatsApp');
    ctx.waitUntil(ticketEmail(env, o, items, await signToken(env.PASS_SECRET, 'o', o.id)));
    return json({ ok: true });
  }
  if (action === 'collect' && m === 'POST') {
    const v = await body(req);
    const r = v.undo
      ? await env.DB.prepare("UPDATE orders SET status = 'paid', collected_at = NULL, collected_by = NULL WHERE id = ? AND status = 'collected'").bind(o.id).run()
      : await env.DB.prepare("UPDATE orders SET status = 'collected', collected_at = ?, collected_by = ? WHERE id = ? AND status = 'paid'").bind(now, user.email, o.id).run();
    if (!r.meta.changes) fail(409, 'that can’t be done for this order now');
    await audit(env, user.email, v.undo ? 'order.collect_undo' : 'order.collect', o.id);
    return json({ ok: true });
  }
  fail(404, 'not found');
}

// ===================================================================== on-site sales
async function sales(req, env, user, seg) {
  need(user, 'shop');
  const m = req.method;
  const [id, action] = seg;
  if (!id && m === 'GET') {
    const { results } = await env.DB.prepare('SELECT * FROM onsite_sales ORDER BY at DESC LIMIT 1000').all();
    return json({ sales: results.map((s) => ({ ...s, items: JSON.parse(s.items) })) });
  }
  if (!id && m === 'POST') {
    const v = await body(req);
    const method = v.method === 'qris' ? 'qris' : v.method === 'cash' ? 'cash' : fail(400, 'paid cash or qris?');
    const merged = new Map();
    for (const l of Array.isArray(v.lines) ? v.lines.slice(0, 50) : []) {
      const vid = int(l?.variant_id, { min: 1 });
      merged.set(vid, (merged.get(vid) || 0) + int(l?.qty ?? 1, { min: 1, max: 99 }));
    }
    if (!merged.size) fail(400, 'nothing to sell');
    const ids = [...merged.keys()];
    const { results } = await env.DB.prepare(`SELECT v.id, v.label, p.name, p.price FROM variants v JOIN products p ON p.id = v.product_id WHERE v.id IN (${ids.map(() => '?').join(',')})`).bind(...ids).all();
    if (results.length !== ids.length) fail(400, 'an item is missing');
    const items = results.map((r) => ({ variant_id: r.id, qty: merged.get(r.id), price: r.price, product_name: r.name, variant_label: r.label }));
    const total = items.reduce((s, i) => s + i.price * i.qty, 0);
    const now = Date.now();
    try {
      const res = await env.DB.batch([
        ...items.map((i) => env.DB.prepare('UPDATE variants SET sold_onsite = sold_onsite + ? WHERE id = ?').bind(i.qty, i.variant_id)),
        env.DB.prepare('INSERT INTO onsite_sales (at, by, buyer_name, items, total, method) VALUES (?, ?, ?, ?, ?, ?)').bind(now, user.email, str(v.buyer_name, 80) || null, JSON.stringify(items), total, method),
      ]);
      await audit(env, user.email, 'sale.create', res[res.length - 1].meta.last_row_id, { total, method });
      await refreshSoldOut(env);
      return json({ ok: true, id: res[res.length - 1].meta.last_row_id, total });
    } catch (err) {
      if (isConstraint(err)) fail(409, 'one of those just sold out. refresh the stock and try again');
      throw err;
    }
  }
  if (action === 'void' && m === 'POST') {
    const s = await env.DB.prepare('SELECT * FROM onsite_sales WHERE id = ? AND voided_at IS NULL').bind(int(id, { min: 1 })).first();
    if (!s) fail(409, 'that sale is already voided');
    const items = JSON.parse(s.items);
    const guard = 'EXISTS (SELECT 1 FROM onsite_sales WHERE id = ? AND voided_at IS NULL)';
    const res = await env.DB.batch([
      ...items.map((i) => env.DB.prepare(`UPDATE variants SET sold_onsite = sold_onsite - ? WHERE id = ? AND ${guard}`).bind(i.qty, i.variant_id, s.id)),
      env.DB.prepare('UPDATE onsite_sales SET voided_at = ?, voided_by = ? WHERE id = ? AND voided_at IS NULL').bind(Date.now(), user.email, s.id),
    ]);
    if (!res[res.length - 1].meta.changes) fail(409, 'that sale is already voided');
    await audit(env, user.email, 'sale.void', s.id);
    await refreshSoldOut(env);
    return json({ ok: true });
  }
  fail(404, 'not found');
}

// ===================================================================== CSV import / export
const IMPORT_HEADER = ['drop_slug', 'product', 'price_idr', 'max_per_order', 'size', 'total_stock', 'in_stock'];

function parseInStockCell(raw) {
  const v = String(raw ?? '').trim().toLowerCase();
  if (v === '') return { value: null, ok: true };
  if (v === '1' || v === 'true' || v === 'yes' || v === 'y' || v === 'on') return { value: 1, ok: true };
  if (v === '0' || v === 'false' || v === 'no' || v === 'n' || v === 'off') return { value: 0, ok: true };
  return { value: null, ok: false };
}

async function importCsv(req, env, user, mode) {
  need(user, 'shop');
  const v = await body(req, 512 * 1024);
  const rows = parseCsv(String(v.csv || ''));
  if (!rows.length) fail(400, 'the file is empty');
  const header = rows[0].map((h) => h.trim().toLowerCase());
  const col = Object.fromEntries(IMPORT_HEADER.map((h) => [h, header.indexOf(h)]));
  if (col.drop_slug < 0 || col.product < 0 || col.size < 0) fail(400, `the first row must name the columns: ${IMPORT_HEADER.join(', ')}`);
  const drops = await loadDrops(env, { drafts: true });
  const plan = [];
  const problems = [];
  const seenRows = new Set();
  rows.slice(1, 1001).forEach((r, i) => {
    const line = i + 2;
    const g = (k) => (col[k] >= 0 ? String(r[col[k]] ?? '').trim() : '');
    const d = drops.find((x) => x.slug === g('drop_slug').toLowerCase());
    if (!d) return problems.push(`row ${line}: no drop called “${g('drop_slug')}”`);
    const pname = g('product');
    if (!pname) return problems.push(`row ${line}: product name is empty`);
    const size = g('size');
    if (!size) return problems.push(`row ${line}: size is empty`);
    const price = g('price_idr') === '' ? null : Number(g('price_idr').replace(/[.\s,]/g, ''));
    if (price != null && (!Number.isInteger(price) || price < 0 || price > 100_000_000)) return problems.push(`row ${line}: price “${g('price_idr')}” must be a whole number up to 100.000.000`);
    const maxp = g('max_per_order') === '' ? null : Number(g('max_per_order'));
    if (maxp != null && (!Number.isInteger(maxp) || maxp < 1 || maxp > 99)) return problems.push(`row ${line}: max per order must be 1–99 or empty`);
    const total = g('total_stock') === '' ? null : Number(g('total_stock'));
    if (total != null && (!Number.isInteger(total) || total < 0 || total > 100000)) return problems.push(`row ${line}: total stock must be a whole number up to 100000`);
    const inStockParsed = parseInStockCell(g('in_stock'));
    if (!inStockParsed.ok) return problems.push(`row ${line}: in_stock “${g('in_stock')}” must be 1/0, true/false, or yes/no`);
    const inStock = inStockParsed.value;
    const dupKey = `${d.slug}|${pname.toLowerCase()}|${size.toLowerCase()}`;
    if (seenRows.has(dupKey)) return problems.push(`row ${line}: ${pname} · ${size} appears twice`);
    seenRows.add(dupKey);
    const p = d.products.find((x) => x.name.toLowerCase() === pname.toLowerCase());
    const vr = p?.variants.find((x) => x.label.toLowerCase() === size.toLowerCase());
    if (vr && total != null && total < vr.sold_paid + vr.held + vr.sold_onsite) return problems.push(`row ${line}: total ${total} is below the ${vr.sold_paid + vr.held + vr.sold_onsite} already sold or held`);
    if (!p && price == null) return problems.push(`row ${line}: new product “${pname}” needs a price`);
    plan.push({ line, drop: d.slug, drop_id: d.id, product: pname, product_id: p?.id || null, price, max_per_order: maxp, size, variant_id: vr?.id || null, total, in_stock: inStock, action: !p ? 'new product + size' : !vr ? 'new size' : 'update' });
  });
  if (mode !== 'commit' || problems.length) return json({ plan, problems });
  const newProducts = new Map();
  for (const x of plan) {
    let pid = x.product_id || newProducts.get(x.drop_id + ':' + x.product.toLowerCase());
    if (!pid) {
      const r = await env.DB.prepare('INSERT INTO products (drop_id, name, price, max_per_order) VALUES (?, ?, ?, ?)').bind(x.drop_id, x.product, x.price, x.max_per_order).run();
      pid = r.meta.last_row_id;
      newProducts.set(x.drop_id + ':' + x.product.toLowerCase(), pid);
    } else if (x.product_id) {
      if (x.price != null) await env.DB.prepare('UPDATE products SET price = ? WHERE id = ?').bind(x.price, pid).run();
      if (x.max_per_order != null) await env.DB.prepare('UPDATE products SET max_per_order = ? WHERE id = ?').bind(x.max_per_order, pid).run();
    }
    if (x.variant_id) {
      if (x.total != null) await env.DB.prepare('UPDATE variants SET total = ? WHERE id = ?').bind(x.total, x.variant_id).run();
      if (x.in_stock != null) await env.DB.prepare('UPDATE variants SET in_stock = ? WHERE id = ?').bind(x.in_stock, x.variant_id).run();
    } else {
      await env.DB.prepare('INSERT INTO variants (product_id, label, total, in_stock) VALUES (?, ?, ?, ?)').bind(pid, x.size, x.total ?? 0, x.in_stock ?? 1).run();
    }
  }
  await audit(env, user.email, 'import.commit', null, { rows: plan.length });
  await refreshSoldOut(env);
  return json({ ok: true, rows: plan.length });
}

async function exportCsv(req, env, user, what) {
  need(user, 'shop');
  const day = localDate(Date.now());
  let csv;
  let name;
  if (what === 'orders.csv') {
    const [o, it] = await env.DB.batch([env.DB.prepare('SELECT * FROM orders ORDER BY created_at'), env.DB.prepare('SELECT * FROM order_items')]);
    const items = new Map();
    for (const i of it.results) (items.get(i.order_id) || items.set(i.order_id, []).get(i.order_id)).push(i);
    csv = toCsv(
      ['order_id', 'status', 'order_source', 'name', 'whatsapp', 'email', 'items', 'subtotal_idr', 'fulfillment_method', 'pickup_location', 'delivery_address', 'delivery_notes', 'delivery_fee_status', 'created_at', 'decided_at', 'decided_by', 'collected_at'],
      o.results.map((x) => [
        x.id,
        x.status,
        x.order_source || 'web',
        x.name,
        x.whatsapp,
        x.email,
        (items.get(x.id) || []).map((i) => `${i.product_name} ${i.variant_label} x${i.qty}`).join('; '),
        x.subtotal,
        x.fulfillment_method || 'pickup',
        x.pickup_location || '',
        x.delivery_address || '',
        x.delivery_notes || '',
        x.delivery_fee_status || 'none',
        localTime(x.created_at),
        localTime(x.decided_at),
        x.decided_by || '',
        localTime(x.collected_at),
      ]),
    );
    name = `ditl-orders-${day}.csv`;
  } else if (what === 'orders.json') {
    const [o, it] = await env.DB.batch([env.DB.prepare('SELECT * FROM orders ORDER BY created_at DESC'), env.DB.prepare('SELECT * FROM order_items')]);
    const items = new Map();
    for (const i of it.results) (items.get(i.order_id) || items.set(i.order_id, []).get(i.order_id)).push(i);
    const payload = {
      exported_at: localTime(Date.now()),
      count: o.results.length,
      orders: o.results.map((x) => ({
        order_id: x.id,
        status: x.status,
        order_source: x.order_source || 'web',
        name: x.name,
        whatsapp: x.whatsapp,
        email: x.email,
        items: (items.get(x.id) || []).map((i) => ({
          variant_id: i.variant_id,
          product_name: i.product_name,
          variant_label: i.variant_label,
          qty: i.qty,
          price: i.price,
        })),
        subtotal_idr: x.subtotal,
        fulfillment_method: x.fulfillment_method || 'pickup',
        pickup_location: x.pickup_location || null,
        delivery_address: x.delivery_address || null,
        delivery_notes: x.delivery_notes || null,
        delivery_fee_status: x.delivery_fee_status || 'none',
        created_at: localTime(x.created_at),
        decided_at: localTime(x.decided_at) || null,
        decided_by: x.decided_by || null,
        collected_at: localTime(x.collected_at) || null,
      })),
    };
    await audit(env, user.email, 'export.orders.json');
    return new Response(JSON.stringify(payload, null, 2), {
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Disposition': `attachment; filename="ditl-orders-${day}.json"`,
        'Cache-Control': 'no-store',
      },
    });
  } else if (what === 'sales.csv') {
    const { results } = await env.DB.prepare('SELECT * FROM onsite_sales ORDER BY at').all();
    csv = toCsv(['sale_id', 'at', 'by', 'buyer_name', 'items', 'total_idr', 'method', 'voided_at'],
      results.map((s) => [s.id, localTime(s.at), s.by, s.buyer_name, JSON.parse(s.items).map((i) => `${i.product_name} ${i.variant_label} x${i.qty}`).join('; '), s.total, s.method, localTime(s.voided_at)]));
    name = `ditl-onsite-sales-${day}.csv`;
  } else if (what === 'stock.csv') {
    const drops = await loadDrops(env, { drafts: true });
    const rows = [];
    for (const d of drops) for (const p of d.products) for (const v of p.variants) rows.push([d.slug, p.name, p.price, p.max_per_order ?? '', v.label, v.total, v.in_stock ? 1 : 0]);
    csv = toCsv(IMPORT_HEADER, rows);
    name = `ditl-stock-${day}.csv`;
  } else if (what === 'stock-template.csv') {
    const drops = await loadDrops(env, { drafts: true });
    const rows = [];
    for (const d of drops) {
      if (d.archived_at || d.state === 'archived') continue;
      for (const p of d.products) {
        if (!p.active) continue;
        for (const v of p.variants) rows.push([d.slug, p.name, p.price, p.max_per_order ?? '', v.label, v.total, v.in_stock ? 1 : 0]);
      }
    }
    csv = toCsv(IMPORT_HEADER, rows);
    name = `aboveall-stock-template-${day}.csv`;
  } else fail(404, 'unknown export');
  await audit(env, user.email, 'export.' + what);
  return new Response(csv, { headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="${name}"`, 'Cache-Control': 'no-store' } });
}

// ===================================================================== settings / roles
const SHOP_SETTINGS = new Set(['manager_whatsapp', 'bank_details', 'qris_media', 'alert_email', 'count_stock', 'online_orders', 'show_orders_menu']);
const SWITCHES = new Set(['count_stock', 'online_orders', 'show_orders_menu']);

async function settings(req, env, user) {
  if (!can(user, 'settings') && !can(user, 'shopSettings')) fail(403, 'your account can’t do that');
  const cfg = await config(env, true);
  if (req.method === 'GET') return json({ settings: cfg.settings });
  const v = await body(req, 16 * 1024);
  for (const [k, x] of Object.entries(v)) {
    if (!has(SETTINGS, k)) continue;
    if (!SHOP_SETTINGS.has(k)) need(user, 'settings');
    let val;
    if (k === 'alert_email') {
      val = str(x, 400).toLowerCase();
      for (const e of val.split(/[,\s]+/).filter(Boolean)) if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e)) fail(400, `“${e}” isn’t an email`);
    } else if (k === 'manager_whatsapp') {
      val = x ? normalizePhone(x) : '';
      if (val && val.replace(/\D/g, '').length < 8) fail(400, 'manager whatsapp needs 8+ digits with country code');
    } else if (k === 'bank_details') val = str(x, 400);
    else if (k === 'qris_media') {
      val = str(x, 40);
      if (val && !(await env.DB.prepare('SELECT id FROM media WHERE id = ?').bind(val).first())) fail(400, 'that QRIS image is missing');
    } else if (SWITCHES.has(k)) {
      if (typeof x !== 'boolean') fail(400, 'that switch is on or off');
      val = x;
    } else if (k === 'reg_close' || k === 'event_at') {
      val = ts(x);
      if (!val) fail(400, 'pick a date and time');
    } else continue; // music_on has its own endpoint (studio › photos & music)
    await putKv(env, 'set:' + k, val, user.email);
    await audit(env, user.email, 'settings.edit', k);
  }
  return json({ ok: true });
}

export async function roles(req, env, user) {
  need(user, 'roles');
  if (req.method === 'GET') {
    const { results } = await env.DB.prepare('SELECT r.email, r.role, r.added_at, r.added_by, s.at AS last_seen FROM roles r LEFT JOIN staff_seen s ON s.email = r.email ORDER BY r.email, r.role').all();
    return json({ roles: results, canManage: user.has('creator') ? ['creator', 'admin', 'shop_manager', 'registration'] : ['shop_manager', 'registration'] });
  }
  const v = await body(req);
  const email = normalizeEmail(v.email);
  const role = str(v.role, 20);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) fail(400, 'that email doesn’t look right');
  if (!['creator', 'admin', 'shop_manager', 'registration'].includes(role)) fail(400, 'unknown role');
  // Creator manages admins and creators; admins manage shop_manager and registration only.
  if ((role === 'admin' || role === 'creator') && !user.roles.includes('creator')) fail(403, 'only the creator can change admins');
  if (v.set) {
    // One role per person (People & roles). The creator row is locked.
    if (role === 'creator') fail(400, 'the creator role can’t be given here');
    const cur = (await env.DB.prepare('SELECT role FROM roles WHERE email = ?').bind(email).all()).results.map((r) => r.role);
    if (cur.includes('creator')) fail(409, 'the creator’s access can’t be changed');
    if (cur.includes('admin') && !user.roles.includes('creator')) fail(403, 'only the creator can change admins');
    if (email === user.email) fail(409, 'you can’t change your own role');
    await env.DB.batch([
      env.DB.prepare("DELETE FROM roles WHERE email = ? AND role != 'creator'").bind(email),
      env.DB.prepare('INSERT INTO roles (email, role, added_at, added_by) VALUES (?, ?, ?, ?)').bind(email, role, Date.now(), user.email),
    ]);
    await audit(env, user.email, 'role.set', email, { role, was: cur });
    return json({ ok: true });
  }
  if (v.remove_all) {
    const cur = (await env.DB.prepare('SELECT role FROM roles WHERE email = ?').bind(email).all()).results.map((r) => r.role);
    if (cur.includes('creator')) fail(409, 'the creator’s access can’t be removed');
    if (cur.includes('admin') && !user.roles.includes('creator')) fail(403, 'only the creator can remove admins');
    if (email === user.email) fail(409, 'you can’t remove yourself');
    await env.DB.prepare('DELETE FROM roles WHERE email = ?').bind(email).run();
    await audit(env, user.email, 'role.remove_all', email, { was: cur });
    return json({ ok: true });
  }
  if (v.on) {
    await env.DB.prepare('INSERT OR IGNORE INTO roles (email, role, added_at, added_by) VALUES (?, ?, ?, ?)').bind(email, role, Date.now(), user.email).run();
  } else {
    if (role === 'creator') {
      const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM roles WHERE role = 'creator'").first();
      if (n.n <= 1) fail(409, 'there must always be one creator');
    }
    if (email === user.email && (role === 'creator' || role === 'admin')) fail(409, 'you can’t remove your own ' + role + ' role');
    await env.DB.prepare('DELETE FROM roles WHERE email = ? AND role = ?').bind(email, role).run();
  }
  await audit(env, user.email, v.on ? 'role.add' : 'role.remove', email, { role });
  return json({ ok: true });
}

// ===================================================================== MCP Admin Console
const MCP_ALPHA = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
function randomMcpSecret(len = 32) {
  const bytes = new Uint8Array(len);
  crypto.getRandomValues(bytes);
  let out = '';
  for (let i = 0; i < len; i++) out += MCP_ALPHA[bytes[i] % MCP_ALPHA.length];
  return 'ay_mcp_' + out;
}

async function mcpAdmin(req, env, user, seg) {
  need(user, 'settings');
  const m = req.method;
  const [sub, id, action] = seg;
  const origin = env.SITE_URL || new URL(req.url).origin;
  const endpoint = `${origin}/api/mcp`;

  if (sub === 'overview' && m === 'GET') {
    const raw = await getMcpSettings(env);
    const now = Date.now();
    const since24h = now - 86_400_000;
    const since7d = now - 7 * 86_400_000;
    const [keysRes, kpi24, kpi7, logsRes] = await Promise.all([
      env.DB.prepare(
        'SELECT id, name, prefix, scope, created_by, created_at, last_used_at, use_count, revoked_at FROM mcp_keys ORDER BY created_at DESC',
      ).all(),
      env.DB.prepare(
        'SELECT COUNT(*) AS calls, COALESCE(SUM(CASE WHEN ok = 0 THEN 1 ELSE 0 END), 0) AS errors, COALESCE(SUM(CASE WHEN dry_run = 1 THEN 1 ELSE 0 END), 0) AS dry_runs, COALESCE(ROUND(AVG(duration_ms)), 0) AS avg_ms FROM mcp_logs WHERE at >= ?',
      ).bind(since24h).first(),
      env.DB.prepare(
        'SELECT COUNT(*) AS calls, COALESCE(SUM(CASE WHEN ok = 0 THEN 1 ELSE 0 END), 0) AS errors, COALESCE(SUM(CASE WHEN dry_run = 1 THEN 1 ELSE 0 END), 0) AS dry_runs, COALESCE(ROUND(AVG(duration_ms)), 0) AS avg_ms FROM mcp_logs WHERE at >= ?',
      ).bind(since7d).first(),
      env.DB.prepare(
        'SELECT id, key_id, actor, tool, dry_run, ok, status, duration_ms, summary, error, at FROM mcp_logs ORDER BY at DESC, id DESC LIMIT 50',
      ).all(),
    ]);
    return json({
      endpoint,
      has_env_key: Boolean(env.MCP_API_KEY),
      settings: {
        enabled: raw.mcp_enabled,
        read_only: raw.mcp_read_only,
        allow_studio_call: raw.mcp_allow_studio_call,
      },
      keys: keysRes.results || [],
      kpis: {
        h24: {
          calls: Number(kpi24?.calls || 0),
          errors: Number(kpi24?.errors || 0),
          dry_runs: Number(kpi24?.dry_runs || 0),
          avg_ms: Number(kpi24?.avg_ms || 0),
        },
        d7: {
          calls: Number(kpi7?.calls || 0),
          errors: Number(kpi7?.errors || 0),
          dry_runs: Number(kpi7?.dry_runs || 0),
          avg_ms: Number(kpi7?.avg_ms || 0),
        },
      },
      logs: logsRes.results || [],
    });
  }

  if (sub === 'settings' && m === 'PUT') {
    const v = await body(req, 8 * 1024);
    const map = [
      ['enabled', 'mcp_enabled', 'set:mcp_enabled'],
      ['read_only', 'mcp_read_only', 'set:mcp_read_only'],
      ['allow_studio_call', 'mcp_allow_studio_call', 'set:mcp_allow_studio_call'],
    ];
    const changed = {};
    for (const [shortK, longK, kvKey] of map) {
      const val = v[shortK] !== undefined ? v[shortK] : v[longK];
      if (val === undefined) continue;
      if (typeof val !== 'boolean') fail(400, `${shortK} must be a boolean`);
      await putKv(env, kvKey, val, user.email);
      changed[shortK] = val;
    }
    if (Object.keys(changed).length) await audit(env, user.email, 'mcp.settings', null, changed);
    const raw = await getMcpSettings(env);
    return json({
      ok: true,
      settings: {
        enabled: raw.mcp_enabled,
        read_only: raw.mcp_read_only,
        allow_studio_call: raw.mcp_allow_studio_call,
      },
    });
  }

  if (sub === 'keys' && !id && m === 'POST') {
    const v = await body(req, 8 * 1024);
    const name = str(v.name, 80);
    if (!name) fail(400, 'give the key a name');
    const rawScope = v.scope === undefined ? 'write' : str(v.scope, 16).toLowerCase();
    if (rawScope !== 'write' && rawScope !== 'read') fail(400, 'scope must be "write" or "read"');
    const token = randomMcpSecret(32);
    const prefix = token.slice(0, 14);
    const keyHash = await sha256Hex(token);
    const keyId = 'mk-' + randomId(10);
    const now = Date.now();
    await env.DB.prepare(
      'INSERT INTO mcp_keys (id, name, prefix, key_hash, scope, created_by, created_at, use_count) VALUES (?, ?, ?, ?, ?, ?, ?, 0)',
    ).bind(keyId, name, prefix, keyHash, rawScope, user.email, now).run();
    await audit(env, user.email, 'mcp.key_create', keyId, { name, scope: rawScope, prefix });
    const configJson = {
      mcpServers: {
        abbayouth: {
          url: endpoint,
          headers: {
            Authorization: `Bearer ${token}`,
            'X-MCP-Actor': name,
          },
        },
      },
    };
    return json({
      ok: true,
      token,
      endpoint,
      config: configJson,
      configText: JSON.stringify(configJson, null, 2),
      key: {
        id: keyId,
        name,
        prefix,
        scope: rawScope,
        created_by: user.email,
        created_at: now,
        last_used_at: null,
        use_count: 0,
        revoked_at: null,
      },
    });
  }

  if (sub === 'keys' && id && action === 'revoke' && m === 'POST') {
    const keyId = str(id, 40);
    const row = await env.DB.prepare('SELECT id, name, prefix, revoked_at FROM mcp_keys WHERE id = ?').bind(keyId).first();
    if (!row) fail(404, 'key not found');
    const now = row.revoked_at || Date.now();
    if (!row.revoked_at) {
      await env.DB.prepare('UPDATE mcp_keys SET revoked_at = ? WHERE id = ?').bind(now, keyId).run();
      await audit(env, user.email, 'mcp.key_revoke', keyId, { name: row.name, prefix: row.prefix });
    }
    return json({ ok: true, id: keyId, revoked_at: now });
  }

  fail(404, 'not found');
}

export { live, checkAll };
