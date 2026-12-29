// Studio v2 API: pages editor (drafts → publish → undo, version history), FAQ rows, lists,
// QR codes, music, all-in-one search, combined sales, dashboard, serve sign-ups.
// Every endpoint checks capabilities server-side; every value is validated plain data.
import { json, body, fail, str, int, has } from '../lib/http.js';
import { can } from '../lib/auth.js';
import { config, audit, bust } from '../lib/store.js';
import { CONTENT, SLOTS, LISTS, PAGES, MUSIC_PAGES, SECTIONS } from '../defaults.js';
import { safeHref } from '../render.js';
import { QR_SLUG } from './site.js';
import { qrSvg } from '../lib/qrsvg.js';
import { randomId } from '../lib/sign.js';
import { loadDrops } from '../lib/shop.js';
import { salesSummary } from '../../../public/js/shared/stock.js';
import { TEXT_FILES, pageIndex } from '../lib/text.js';
import { toCsv, localTime, localDate } from '../../../public/js/shared/csv.js';

const need = (user, cap) => {
  if (!can(user, cap)) fail(403, 'your account can’t do that');
};
const parse = (s, d = null) => {
  try {
    return JSON.parse(s);
  } catch {
    return d;
  }
};

// ================================================================ draft model
// Which editor page an edit belongs to, and who may make it.
export function pageOf(entity, key) {
  if (entity === 'content') return CONTENT[key]?.page || null;
  if (entity === 'faq') return has(PAGES, key) ? key : null;
  if (entity === 'list') return LISTS[key]?.page || null;
  if (entity === 'text') return TEXT_FILES[String(key).split('#')[0]] || null;
  return null;
}
const pageCap = (pg) => (pg === 'shop' ? 'shop' : 'site');

// Validates one edit. Returns the clean value (or throws a plain-language 400).
export async function cleanValue(env, entity, key, value) {
  if (entity === 'content') {
    const def = CONTENT[key];
    let v = String(value ?? '').replace(/\r\n?/g, '\n');
    if (!def.multiline) v = v.replace(/\n/g, ' ');
    v = v.trim();
    if (v.length > def.max) fail(400, `keep “${def.label}” under ${def.max} characters`);
    if (def.choices && !def.choices.some(([c]) => c === v)) fail(400, `pick one of the options for “${def.label}”`);
    if (def.link && v && !safeHref(v)) fail(400, `“${def.label}” must start with https://, / or #`);
    return v;
  }
  if (entity === 'faq') {
    if (!Array.isArray(value)) fail(400, 'the questions list is broken');
    if (value.length > 50) fail(400, 'keep it to 50 questions');
    return value.map((f, i) => {
      const question = str(f?.question, 160);
      const answer = String(f?.answer ?? '').replace(/\r\n?/g, '\n').trim().slice(0, 800);
      if (!question && answer) fail(400, `question ${i + 1} needs the question itself`);
      return { question, answer, visible: f?.visible !== false };
    });
  }
  if (entity === 'list') {
    const L = LISTS[key];
    if (!Array.isArray(value)) fail(400, 'the list is broken');
    if (value.length < L.min) fail(400, `${L.label} needs at least ${L.min}`);
    if (value.length > L.max) fail(400, `${L.label} can have at most ${L.max}`);
    const out = value.map((x) => {
      const o = {};
      for (const [f, [, max]] of Object.entries(L.fields)) o[f] = str(x?.[f], max);
      if (o.pos && !/^\d{1,3}% \d{1,3}%$/.test(o.pos)) o.pos = '50% 50%';
      if (o.product && !/^\d{1,9}$/.test(o.product)) o.product = '';
      return o;
    });
    const ids = [...new Set(out.map((x) => x.media).filter(Boolean))];
    if (ids.length) {
      const { results } = await env.DB.prepare(`SELECT id FROM media WHERE id IN (${ids.map(() => '?').join(',')})`).bind(...ids).all();
      const okIds = new Set(results.map((r) => r.id));
      const miss = ids.find((i) => !okIds.has(i));
      if (miss) fail(400, 'one of the photos is missing from the library');
    }
    return out;
  }
  if (entity === 'text') {
    const [file, id] = String(key).split('#');
    const hit = (await pageIndex(env, file)).find((x) => x.id === id);
    if (!hit) fail(400, 'those words are no longer on the page');
    const v = String(value ?? '').replace(/\s+/g, ' ').trim();
    if (v.length > 400) fail(400, 'keep it under 400 characters');
    return v;
  }
  fail(400, 'unknown kind of edit');
}

// The live value of one entity, as stored in versions (null = code default / nothing).
async function liveValue(env, entity, key) {
  if (entity === 'content' || entity === 'list') {
    const r = await env.DB.prepare('SELECT value FROM kv WHERE key = ?').bind((entity === 'content' ? 'c:' : 'list:') + key).first();
    return r ? parse(r.value) : null;
  }
  if (entity === 'faq') {
    const { results } = await env.DB.prepare('SELECT question, answer, visible FROM faqs WHERE page = ? ORDER BY position, id').bind(key).all();
    return results.map((f) => ({ question: f.question, answer: f.answer, visible: !!f.visible }));
  }
  if (entity === 'text') {
    const r = await env.DB.prepare('SELECT value FROM kv WHERE key = ?').bind('t:' + key).first();
    return r ? parse(r.value) : null;
  }
  return null;
}

// Statements that make `value` live (null = back to the default).
function applyStatements(env, entity, key, value, actor, now) {
  if (entity === 'content' || entity === 'list') {
    const k = (entity === 'content' ? 'c:' : 'list:') + key;
    if (value == null || (entity === 'content' && value === CONTENT[key].def)) return [env.DB.prepare('DELETE FROM kv WHERE key = ?').bind(k)];
    return [env.DB.prepare('INSERT INTO kv (key, value, updated_at, updated_by) VALUES (?, ?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at, updated_by = excluded.updated_by').bind(k, JSON.stringify(value), now, actor)];
  }
  if (entity === 'text') {
    if (value == null) return [env.DB.prepare('DELETE FROM kv WHERE key = ?').bind('t:' + key)];
    return [env.DB.prepare('INSERT INTO kv (key, value, updated_at, updated_by) VALUES (?, ?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at, updated_by = excluded.updated_by').bind('t:' + key, JSON.stringify(value), now, actor)];
  }
  if (entity === 'faq') {
    const list = Array.isArray(value) ? value : [];
    return [
      env.DB.prepare('DELETE FROM faqs WHERE page = ?').bind(key),
      ...list.map((f, i) => env.DB.prepare('INSERT INTO faqs (page, position, question, answer, visible, updated_at) VALUES (?, ?, ?, ?, ?, ?)').bind(key, i + 1, f.question, f.answer, f.visible ? 1 : 0, now)),
    ];
  }
  return [];
}

// Publishes [{entity, key, value}] as one batch: live values + version rows, all-or-nothing.
export async function publishChanges(env, pg, changes, actor) {
  const now = Date.now();
  const stmts = [];
  for (const c of changes) {
    const prev = await liveValue(env, c.entity, c.key);
    stmts.push(...applyStatements(env, c.entity, c.key, c.value, actor, now));
    stmts.push(env.DB.prepare('INSERT INTO versions (batch, page, entity, key, value_json, prev_json, author, published_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').bind(now, pg, c.entity, c.key, c.value == null ? null : JSON.stringify(c.value), prev == null ? null : JSON.stringify(prev), actor, now));
    stmts.push(env.DB.prepare('DELETE FROM drafts WHERE entity = ? AND key = ?').bind(c.entity, c.key));
  }
  if (stmts.length) await env.DB.batch(stmts);
  bust();
  return now;
}

async function draftsFor(env, pg) {
  const { results } = await env.DB.prepare('SELECT entity, key, value_json, author, updated_at FROM drafts').all();
  return results.filter((d) => pageOf(d.entity, d.key) === pg).map((d) => ({ ...d, value: parse(d.value_json) }));
}

// Config with this page's drafts laid over it, for the studio preview.
export async function draftConfig(env, pg) {
  const cfg = structuredClone(await config(env, true));
  for (const d of await draftsFor(env, pg)) {
    if (d.entity === 'content') cfg.content[d.key] = d.value;
    if (d.entity === 'list') cfg.lists[d.key] = d.value;
    if (d.entity === 'faq') cfg.faqs[d.key] = d.value.map((f, i) => ({ ...f, id: i, position: i }));
    if (d.entity === 'text') {
      const [file, id] = d.key.split('#');
      if (d.value == null) delete cfg.text[file]?.[id];
      else (cfg.text[file] ||= {})[id] = d.value;
    }
  }
  return cfg;
}

async function pagesApi(req, env, user, seg) {
  const m = req.method;
  const [pg] = seg;
  if (!pg && m === 'GET') {
    need(user, 'studio');
    const { results } = await env.DB.prepare('SELECT entity, key FROM drafts').all();
    const dirty = {};
    for (const d of results) {
      const p = pageOf(d.entity, d.key);
      if (p) dirty[p] = (dirty[p] || 0) + 1;
    }
    return json({ pages: Object.entries(PAGES).filter(([k]) => can(user, pageCap(k))).map(([k, p]) => ({ key: k, ...p, dirty: dirty[k] || 0 })) });
  }
  if (!has(PAGES, pg)) fail(404, 'unknown page');
  need(user, pageCap(pg));
  if (m === 'GET') {
    const cfg = await config(env, true);
    const drafts = await draftsFor(env, pg);
    const dmap = new Map(drafts.map((d) => [d.entity + ':' + d.key, d.value]));
    const fields = Object.entries(CONTENT)
      .filter(([, d]) => d.page === pg)
      .map(([key, d]) => ({ key, label: d.label, group: d.group, max: d.max, multiline: d.multiline, choices: d.choices || null, link: !!d.link, def: d.def, live: cfg.content[key], draft: dmap.has('content:' + key) ? dmap.get('content:' + key) : null }));
    const faq = pg === 'ditl' ? { live: (cfg.faqs.ditl || []).map((f) => ({ question: f.question, answer: f.answer, visible: !!f.visible })), draft: dmap.get('faq:ditl') ?? null } : null;
    const lists = Object.fromEntries(Object.entries(LISTS).filter(([, L]) => L.page === pg).map(([k, L]) => [k, { label: L.label, fields: L.fields, min: L.min, max: L.max, live: cfg.lists[k], draft: dmap.get('list:' + k) ?? null }]));
    const secKey = pg === 'ditl' ? 'home' : pg;
    const sections = has(SECTIONS, secKey)
      ? { key: secKey, defs: SECTIONS[secKey], order: cfg.sections[secKey].order, hidden: cfg.sections[secKey].hidden }
      : null;
    const { results: vers } = await env.DB.prepare('SELECT batch, author, COUNT(*) AS n, MAX(published_at) AS at FROM versions WHERE page = ? GROUP BY batch, author ORDER BY batch DESC LIMIT 30').bind(pg).all();
    return json({ page: { key: pg, ...PAGES[pg] }, fields, faq, lists, sections, dirty: drafts.length, versions: vers });
  }
  fail(404, 'not found');
}

async function draftApi(req, env, user) {
  const m = req.method;
  if (m === 'DELETE') {
    const pg = str(new URL(req.url).searchParams.get('page'), 20);
    if (!has(PAGES, pg)) fail(404, 'unknown page');
    need(user, pageCap(pg));
    const drafts = await draftsFor(env, pg);
    if (drafts.length) await env.DB.batch(drafts.map((d) => env.DB.prepare('DELETE FROM drafts WHERE entity = ? AND key = ?').bind(d.entity, d.key)));
    await audit(env, user.email, 'page.discard', pg, { n: drafts.length });
    return json({ ok: true, discarded: drafts.length });
  }
  if (m !== 'PUT') fail(405, 'use PUT');
  const v = await body(req, 96 * 1024);
  const entity = str(v.entity, 10);
  const key = str(v.key, 80);
  if (entity === 'content' && !has(CONTENT, key)) fail(400, 'unknown field');
  if (entity === 'list' && !has(LISTS, key)) fail(400, 'unknown list');
  const pg = pageOf(entity, key);
  if (!pg) fail(400, 'unknown field');
  need(user, pageCap(pg));
  let value = await cleanValue(env, entity, key, v.value);
  // An edit that matches what's live is not a change: drop the draft instead of storing it.
  const cfg = await config(env, true);
  let live;
  if (entity === 'text') {
    const [file, id] = key.split('#');
    const orig = (await pageIndex(env, file)).find((x) => x.id === id).text;
    if (value === orig) value = null; // back to the words in the page file
    live = cfg.text?.[file]?.[id] ?? null;
  } else live = entity === 'content' ? cfg.content[key] : entity === 'list' ? cfg.lists[key] : (cfg.faqs[key] || []).map((f) => ({ question: f.question, answer: f.answer, visible: !!f.visible }));
  if (JSON.stringify(live) === JSON.stringify(value)) await env.DB.prepare('DELETE FROM drafts WHERE entity = ? AND key = ?').bind(entity, key).run();
  else await env.DB.prepare('INSERT INTO drafts (entity, key, value_json, author, updated_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(entity, key) DO UPDATE SET value_json = excluded.value_json, author = excluded.author, updated_at = excluded.updated_at').bind(entity, key, JSON.stringify(value), user.email, Date.now()).run();
  const { results } = await env.DB.prepare('SELECT entity, key FROM drafts').all();
  return json({ ok: true, value, dirty: results.filter((d) => pageOf(d.entity, d.key) === pg).length });
}

async function publishApi(req, env, user) {
  const v = await body(req);
  const pg = str(v.page, 20);
  if (!has(PAGES, pg)) fail(404, 'unknown page');
  need(user, pageCap(pg));
  const drafts = await draftsFor(env, pg);
  if (!drafts.length) fail(409, 'nothing to publish');
  const batch = await publishChanges(env, pg, drafts.map((d) => ({ entity: d.entity, key: d.key, value: d.value })), user.email);
  await audit(env, user.email, 'page.publish', pg, { batch, n: drafts.length });
  return json({ ok: true, batch, n: drafts.length });
}

// Undo a publish (back to what each field was before it), or restore an older version.
async function versionApi(req, env, user, seg) {
  const batch = int(seg[0], { min: 1 });
  const mode = seg[1] === 'restore' ? 'restore' : seg[1] === 'undo' ? 'undo' : fail(404, 'not found');
  const { results } = await env.DB.prepare('SELECT * FROM versions WHERE batch = ? ORDER BY id').bind(batch).all();
  if (!results.length) fail(404, 'that version is gone');
  const pg = results[0].page;
  need(user, pageCap(pg));
  const changes = results.map((r) => ({ entity: r.entity, key: r.key, value: parse(mode === 'undo' ? r.prev_json : r.value_json) }));
  const nb = await publishChanges(env, pg, changes, user.email);
  await audit(env, user.email, mode === 'undo' ? 'page.undo' : 'page.restore', pg, { batch, new_batch: nb });
  return json({ ok: true, batch: nb });
}

// ================================================================ QR codes
async function qrApi(req, env, user, seg) {
  need(user, 'site');
  const m = req.method;
  const [id] = seg;
  const origin = env.SITE_URL || new URL(req.url).origin;
  if (!id && m === 'GET') {
    const { results } = await env.DB.prepare('SELECT q.*, (SELECT COUNT(*) FROM qr_scans s WHERE s.qr_id = q.id) AS scans, (SELECT MAX(at) FROM qr_scans s WHERE s.qr_id = q.id) AS last_scan FROM qr_codes q ORDER BY q.archived_at IS NOT NULL, q.id DESC').all();
    return json({ qrs: results, origin });
  }
  const svgM = /^(\d+)\.svg$/.exec(id || '');
  if (svgM && m === 'GET') {
    const q = await env.DB.prepare('SELECT * FROM qr_codes WHERE id = ?').bind(Number(svgM[1])).first();
    if (!q) fail(404, 'not found');
    const host = origin.replace(/^https?:\/\//, '');
    const { svg } = qrSvg(`${origin}/q/${q.slug}`, `${host}/q/${q.slug}`);
    return new Response(svg, { headers: { 'Content-Type': 'image/svg+xml; charset=utf-8', 'Content-Disposition': `inline; filename="qr-${q.slug}.svg"`, 'Cache-Control': 'no-store' } });
  }
  const target = (v) => {
    const t = str(v, 300);
    const ok = safeHref(t);
    if (!ok || ok.startsWith('mailto:')) fail(400, 'the destination must start with / or https://');
    if (/^\/q\//.test(ok)) fail(400, 'a QR code can’t point at another QR code');
    return ok;
  };
  if (!id && m === 'POST') {
    const v = await body(req);
    const label = str(v.label, 80);
    if (!label) fail(400, 'give it a label, like “Poster 02 · school gate”');
    let slug = str(v.slug, 32).toLowerCase();
    if (slug && !QR_SLUG.test(slug)) fail(400, 'short link: lowercase letters, numbers and dashes only');
    const dest = target(v.target);
    for (let i = 0; i < 6; i++) {
      const s = slug || randomId(5).toLowerCase().replace(/[^a-z0-9]/g, 'x');
      try {
        const r = await env.DB.prepare('INSERT INTO qr_codes (slug, label, target, created_by, created_at) VALUES (?, ?, ?, ?, ?)').bind(s, label, dest, user.email, Date.now()).run();
        await audit(env, user.email, 'qr.create', s, { target: dest });
        return json({ ok: true, id: r.meta.last_row_id, slug: s });
      } catch (err) {
        if (!String(err?.message).includes('UNIQUE')) throw err;
        if (slug) fail(409, `/q/${slug} is already used. pick another short link`);
      }
    }
    fail(503, 'please try again');
  }
  const q = await env.DB.prepare('SELECT * FROM qr_codes WHERE id = ?').bind(int(id, { min: 1 })).first();
  if (!q) fail(404, 'that QR code is gone');
  if (m === 'PUT') {
    const v = await body(req);
    const label = v.label != null ? str(v.label, 80) : q.label;
    if (!label) fail(400, 'the label can’t be empty');
    const dest = v.target != null ? target(v.target) : q.target;
    const archived = v.archived == null ? q.archived_at : v.archived ? q.archived_at || Date.now() : null;
    await env.DB.prepare('UPDATE qr_codes SET label = ?, target = ?, archived_at = ? WHERE id = ?').bind(label, dest, archived, q.id).run();
    await audit(env, user.email, 'qr.edit', q.slug, { target: dest, archived: !!archived });
    return json({ ok: true });
  }
  fail(404, 'not found');
}

// ================================================================ music
const MUSIC_MAX = 8 * 1024 * 1024;
function audioKind(b) {
  if (b[0] === 0x49 && b[1] === 0x44 && b[2] === 0x33) return 'audio/mpeg'; // ID3
  if (b[0] === 0xff && (b[1] & 0xe0) === 0xe0) return 'audio/mpeg'; // MPEG frame sync
  if (b[4] === 0x66 && b[5] === 0x74 && b[6] === 0x79 && b[7] === 0x70) return 'audio/mp4'; // ftyp
  return null;
}

async function musicApi(req, env, ctx, user, seg) {
  const m = req.method;
  const [a] = seg;
  if (!a && m === 'GET') {
    need(user, 'studio');
    const cfg = await config(env, true);
    const [t, p] = await env.DB.batch([env.DB.prepare('SELECT * FROM music_tracks ORDER BY created_at DESC'), env.DB.prepare('SELECT * FROM page_music')]);
    return json({ tracks: t.results, pages: MUSIC_PAGES.map((pg) => ({ page: pg, label: PAGES[pg].label, ...(p.results.find((r) => r.page === pg) || { track_id: null, volume: 60, loop: 1 }) })), on: !!cfg.settings.music_on });
  }
  need(user, 'site');
  if (!a && m === 'POST') {
    const type = (req.headers.get('Content-Type') || '').split(';')[0].trim();
    if (!['audio/mpeg', 'audio/mp4', 'audio/x-m4a', 'audio/mp3'].includes(type)) fail(415, 'only MP3 or M4A files');
    const len = Number(req.headers.get('Content-Length') || 0);
    if (len > MUSIC_MAX) fail(413, 'keep tracks under 8 MB');
    const buf = await req.arrayBuffer();
    if (buf.byteLength > MUSIC_MAX) fail(413, 'keep tracks under 8 MB');
    if (buf.byteLength < 1024) fail(400, 'that file is empty');
    const kind = audioKind(new Uint8Array(buf.slice(0, 12)));
    if (!kind) fail(415, 'that isn’t an MP3 or M4A file');
    const id = randomId(12).toLowerCase().replace(/[^a-z0-9]/g, 'x');
    const name = str(decodeURIComponent(req.headers.get('X-Name') || 'track'), 80).replace(/\.(mp3|m4a|mp4)$/i, '') || 'track';
    const dur = Number(req.headers.get('X-Duration')) || null;
    await env.MEDIA.put(`music/${id}`, buf, { httpMetadata: { contentType: kind, cacheControl: 'public, max-age=31536000, immutable' } });
    await env.DB.prepare('INSERT INTO music_tracks (id, r2_key, name, type, bytes, duration_s, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').bind(id, `music/${id}`, name, kind, buf.byteLength, dur && dur < 3600 ? Math.round(dur) : null, user.email, Date.now()).run();
    await audit(env, user.email, 'music.upload', id, { name, bytes: buf.byteLength });
    return json({ ok: true, id });
  }
  if (a === 'on' && m === 'PUT') {
    const v = await body(req);
    await env.DB.prepare("INSERT INTO kv (key, value, updated_at, updated_by) VALUES ('set:music_on', ?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at, updated_by = excluded.updated_by").bind(JSON.stringify(!!v.on), Date.now(), user.email).run();
    bust();
    await audit(env, user.email, 'music.switch', v.on ? 'on' : 'off');
    return json({ ok: true });
  }
  if (a === 'page' && m === 'PUT') {
    const v = await body(req);
    const pg = str(v.page, 20);
    if (!MUSIC_PAGES.includes(pg)) fail(400, 'unknown page');
    const track = v.track_id ? str(v.track_id, 24) : null;
    if (track && !(await env.DB.prepare('SELECT id FROM music_tracks WHERE id = ?').bind(track).first())) fail(400, 'that track is gone');
    const vol = int(v.volume ?? 60, { min: 0, max: 100 });
    await env.DB.prepare('INSERT INTO page_music (page, track_id, volume, loop) VALUES (?, ?, ?, ?) ON CONFLICT(page) DO UPDATE SET track_id = excluded.track_id, volume = excluded.volume, loop = excluded.loop').bind(pg, track, vol, v.loop === false ? 0 : 1).run();
    bust();
    await audit(env, user.email, 'music.page', pg, { track, vol });
    return json({ ok: true });
  }
  if (a && m === 'DELETE') {
    const t = await env.DB.prepare('SELECT * FROM music_tracks WHERE id = ?').bind(str(a, 24)).first();
    if (!t) fail(404, 'that track is gone');
    await env.DB.batch([env.DB.prepare('UPDATE page_music SET track_id = NULL WHERE track_id = ?').bind(t.id), env.DB.prepare('DELETE FROM music_tracks WHERE id = ?').bind(t.id)]);
    ctx.waitUntil(env.MEDIA.delete(t.r2_key));
    bust();
    await audit(env, user.email, 'music.delete', t.id, { name: t.name });
    return json({ ok: true });
  }
  fail(404, 'not found');
}

// ================================================================ search
// Tabs a role can open. Mirrors the studio sidebar; the server is the one that filters.
export const TABS = [
  ['Dashboard', '', 'studio', 'Studio'],
  ['Registrations', 'reg', 'attendees', 'Event'],
  ['Form', 'form', 'form', 'Event'],
  ['Door scanner', 'door', 'door', 'Event'],
  ['Pages', 'pages', 'site', 'Website'],
  ['Photos & music', 'media', 'site', 'Website'],
  ['QR codes', 'qr', 'site', 'Website'],
  ['Look', 'look', 'site', 'Website'],
  ['Merch', 'drops', 'shop', 'Merch'],
  ['Orders', 'orders', 'shop', 'Merch'],
  ['Sales', 'sales', 'shop', 'Merch'],
  ['Merch table', 'merch', 'shop', 'Merch'],
  ['Import / export', 'import', 'shop', 'Merch'],
  ['People & roles', 'people', 'roles', 'Team'],
  ['Activity', 'activity', 'audit', 'Team'],
  ['Settings', 'settings', 'shopSettings', 'Team'],
];
const tabAllowed = (user, cap) => (cap === 'shopSettings' ? can(user, 'settings') || can(user, 'shopSettings') : can(user, cap));

export async function search(env, user, raw, origin) {
  const q = String(raw || '').trim().slice(0, 60);
  const groups = [];
  if (!q) return groups;
  const lq = q.toLowerCase();
  const tabs = TABS.filter(([l, , cap, g]) => tabAllowed(user, cap) && (l.toLowerCase().includes(lq) || g.toLowerCase().includes(lq)))
    .map(([l, h, , g]) => ({ l, sub: g, href: '#/' + h }));
  for (const [k, p] of Object.entries(PAGES)) if (can(user, pageCap(k)) && p.label.toLowerCase().includes(lq)) tabs.push({ l: p.label + ' page', sub: 'Pages', href: '#/pages/' + k });
  if (tabs.length) groups.push({ t: 'Go to', items: tabs.slice(0, 6) });
  if (q.length < 2) return groups;
  const words = await searchWords(env, user, q, 12, origin);
  if (words.length) groups.push({ t: 'Words on the site', items: words });
  const like = '%' + q.replace(/[\\%_]/g, (c) => '\\' + c) + '%';
  const digits = q.replace(/\D/g, '');
  const stmts = [];
  const kinds = [];
  if (can(user, 'attendees')) {
    kinds.push('people');
    stmts.push(env.DB.prepare("SELECT id, name, email, whatsapp, code FROM registrations WHERE name LIKE ?1 ESCAPE '\\' OR email LIKE ?1 ESCAPE '\\' OR code = ?2 OR (length(?3) >= 4 AND whatsapp LIKE ?4) ORDER BY registered_at DESC LIMIT 5").bind(like, q, digits, '%' + digits + '%'));
  }
  if (can(user, 'shop')) {
    kinds.push('orders', 'drops', 'products');
    stmts.push(env.DB.prepare("SELECT id, name, status, subtotal FROM orders WHERE id LIKE ?1 ESCAPE '\\' OR name LIKE ?1 ESCAPE '\\' OR email LIKE ?1 ESCAPE '\\' OR (length(?2) >= 4 AND whatsapp LIKE ?3) ORDER BY created_at DESC LIMIT 5").bind(like, digits, '%' + digits + '%'));
    stmts.push(env.DB.prepare("SELECT id, name, slug, status FROM drops WHERE name LIKE ?1 ESCAPE '\\' OR slug LIKE ?1 ESCAPE '\\' LIMIT 4").bind(like));
    stmts.push(env.DB.prepare("SELECT p.id, p.name, d.name AS drop_name, d.id AS drop_id, CASE WHEN p.name LIKE ?1 ESCAPE '\\' THEN '' ELSE coalesce(p.subtitle, '') || ' ' || coalesce(p.description, '') END AS hit FROM products p JOIN drops d ON d.id = p.drop_id WHERE p.name LIKE ?1 ESCAPE '\\' OR p.description LIKE ?1 ESCAPE '\\' OR p.subtitle LIKE ?1 ESCAPE '\\' LIMIT 5").bind(like));
  }
  if (can(user, 'site')) {
    kinds.push('qr', 'faq');
    stmts.push(env.DB.prepare("SELECT id, slug, label, target FROM qr_codes WHERE label LIKE ?1 ESCAPE '\\' OR slug LIKE ?1 ESCAPE '\\' OR target LIKE ?1 ESCAPE '\\' LIMIT 4").bind(like));
    stmts.push(env.DB.prepare("SELECT id, page, question FROM faqs WHERE question LIKE ?1 ESCAPE '\\' OR answer LIKE ?1 ESCAPE '\\' LIMIT 4").bind(like));
  }
  const res = stmts.length ? await env.DB.batch(stmts) : [];
  const STATUS = { pending: 'Awaiting payment', proof: 'Proof to check', paid: 'Paid', collected: 'Collected', rejected: 'Rejected', expired: 'Expired' };
  res.forEach((r, i) => {
    const rows = r.results;
    if (!rows.length) return;
    const k = kinds[i];
    if (k === 'people') groups.push({ t: 'People', items: rows.map((x) => ({ l: x.name, sub: 'Registration · ' + x.code, href: '#/reg/' + x.id })) });
    if (k === 'orders') groups.push({ t: 'Orders', items: rows.map((x) => ({ l: x.id + ' · ' + x.name, sub: STATUS[x.status] || x.status, href: '#/orders/' + x.id })) });
    if (k === 'drops') groups.push({ t: 'Drops', items: rows.map((x) => ({ l: x.name, sub: x.status === 'published' ? 'Drop · published' : 'Drop · draft', href: '#/drops/' + x.id })) });
    if (k === 'products') groups.push({ t: 'Products', items: rows.map((x) => ({ l: x.name, sub: x.hit.trim() ? `${x.drop_name} · “${around(x.hit, q, 60)}”` : x.drop_name, href: '#/drops/' + x.drop_id + '/' + x.id })) });
    if (k === 'qr') groups.push({ t: 'QR codes', items: rows.map((x) => ({ l: x.label, sub: '/q/' + x.slug, href: '#/qr/' + x.id })) });
    if (k === 'faq') groups.push({ t: 'FAQ questions', items: rows.map((x) => ({ l: x.question, sub: PAGES[x.page]?.label || x.page, href: '#/pages/' + x.page })) });
  });
  return groups;
}

// A short piece of `text` around the first match of `q`, for search results.
export function around(text, q, n = 80) {
  const t = String(text || '').replace(/\s+/g, ' ').trim();
  const i = t.toLowerCase().indexOf(String(q).toLowerCase());
  if (i < 0 || t.length <= n) return t.slice(0, n) + (t.length > n ? '…' : '');
  const start = Math.max(0, Math.min(i - Math.floor((n - q.length) / 2), t.length - n));
  return (start > 0 ? '…' : '') + t.slice(start, start + n).trim() + (start + n < t.length ? '…' : '');
}

// Ctrl+K over every editable word on the site: each content field's label and its text (the unpublished draft
// when there is one). Each hit carries what the inline editor needs; saving goes through the normal draft → publish.
export async function searchWords(env, user, q, limit = 12, origin) {
  const lq = q.toLowerCase();
  const cfg = await config(env, true);
  const { results } = await env.DB.prepare("SELECT entity, key, value_json FROM drafts WHERE entity IN ('content', 'text')").all();
  const drafts = new Map(results.filter((r) => r.entity === 'content').map((r) => [r.key, parse(r.value_json)]));
  const tdrafts = new Map(results.filter((r) => r.entity === 'text').map((r) => [r.key, parse(r.value_json)]));
  const out = [];
  for (const [key, d] of Object.entries(CONTENT)) {
    if (!d.page || !can(user, pageCap(d.page))) continue;
    const draft = drafts.has(key);
    const value = String(draft ? drafts.get(key) : cfg.content[key] ?? '');
    const inText = value.toLowerCase().includes(lq);
    if (!inText && !d.label.toLowerCase().includes(lq) && !key.toLowerCase().includes(lq)) continue;
    out.push({
      l: value ? around(value, inText ? q : value.slice(0, 1), 70) : '(empty)',
      sub: `${PAGES[d.page]?.label || d.page} · ${d.label}${draft ? ' · not published yet' : ''}`,
      href: '#/pages/' + d.page,
      edit: { entity: 'content', key, page: d.page, label: d.label, value, def: d.def, max: d.max, multiline: !!d.multiline, link: !!d.link, choices: d.choices || null, draft },
      score: inText ? 0 : 1,
    });
  }
  // every other word in the page files
  const FILE_LABEL = (f) => (f.startsWith('tg/') ? `${f.slice(3).replace(/-/g, ' ')} page` : PAGES[TEXT_FILES[f]]?.label || f);
  for (const [file, pg] of Object.entries(TEXT_FILES)) {
    if (!can(user, pageCap(pg))) continue;
    for (const x of await pageIndex(env, file, origin)) {
      const key = `${file}#${x.id}`;
      const draft = tdrafts.has(key);
      const live = cfg.text?.[file]?.[x.id];
      const value = draft ? (tdrafts.get(key) ?? x.text) : live ?? x.text;
      const lv = value.toLowerCase();
      if (!lv.includes(lq) && !x.text.toLowerCase().includes(lq)) continue;
      out.push({
        l: value ? around(value, lv.includes(lq) ? q : value.slice(0, 1), 70) : `(removed: ${around(x.text, q, 50)})`,
        sub: `${FILE_LABEL(file)}${x.near ? ' · ' + x.near : ''}${draft ? ' · not published yet' : live !== undefined ? ' · edited' : ''}`,
        href: '#/pages/' + pg,
        edit: { entity: 'text', key, page: pg, label: `Words on the ${FILE_LABEL(file)}${file.startsWith('tg/') ? '' : ' page'}`, value, def: x.text, max: 400, multiline: false, link: false, choices: null, draft, path: file.startsWith('tg/') ? `/aboveall/tgbtg/${file.slice(3)}` : PAGES[pg]?.path },
        score: 2,
      });
    }
  }
  // a field whose words also sit loose in the page is not what the page shows (the page has its own copy): keep the page's
  const flat = (v) => String(v).replace(/\s+/g, ' ').trim().toLowerCase();
  const loose = new Set(out.filter((x) => x.edit.entity === 'text').map((x) => x.edit.page + '|' + flat(x.edit.def)));
  const keep = out.filter((x) => x.edit.entity === 'text' || !loose.has(x.edit.page + '|' + flat(x.edit.value)));
  return keep.sort((a, b) => a.score - b.score).slice(0, limit).map(({ score, ...x }) => x);
}

// ================================================================ sales (online + on-site)
async function loadSales(env) {
  const [o, it, s] = await env.DB.batch([
    env.DB.prepare("SELECT id, name, status, subtotal, created_at, decided_at FROM orders WHERE status IN ('paid','collected')"),
    env.DB.prepare("SELECT oi.* FROM order_items oi JOIN orders o ON o.id = oi.order_id WHERE o.status IN ('paid','collected')"),
    env.DB.prepare('SELECT * FROM onsite_sales WHERE voided_at IS NULL'),
  ]);
  const items = new Map();
  for (const i of it.results) (items.get(i.order_id) || items.set(i.order_id, []).get(i.order_id)).push(i);
  return {
    orders: o.results.map((x) => ({ ...x, items: items.get(x.id) || [] })),
    onsite: s.results.map((x) => ({ ...x, items: parse(x.items, []) })),
  };
}

async function salesAllApi(req, env, user, seg) {
  need(user, 'shop');
  const { orders, onsite } = await loadSales(env);
  const sum = salesSummary(orders, onsite);
  if (seg[0] === 'export.csv') {
    const ch = new URL(req.url).searchParams.get('channel') || 'all';
    const rows = sum.sales.filter((x) => ch === 'all' || x.channel === ch);
    await audit(env, user.email, 'export.sales_all', null, { channel: ch, rows: rows.length });
    const csv = toCsv(['when', 'channel', 'reference', 'items', 'paid_by', 'amount_idr'], rows.map((x) => [localTime(x.at), x.channel, x.ref, x.items.map((i) => `${i.product_name} ${i.variant_label} x${i.qty}`).join('; '), x.method, x.total]));
    return new Response(csv, { headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="abbayouth-sales-${ch}-${localDate(Date.now())}.csv"`, 'Cache-Control': 'no-store' } });
  }
  return json(sum);
}

// ================================================================ dashboard
async function dashboard(env, user) {
  const cfg = await config(env, true);
  const todo = [];
  const out = { todo };
  const st = [];
  const K = [];
  if (can(user, 'attendees')) {
    K.push('reg');
    st.push(env.DB.prepare('SELECT COUNT(*) AS n, SUM(checked_in_at IS NOT NULL) AS i FROM registrations'));
    K.push('serve');
    st.push(env.DB.prepare('SELECT COUNT(*) AS n FROM serve_signups WHERE contacted_at IS NULL'));
  }
  if (can(user, 'shop')) {
    K.push('ord');
    st.push(env.DB.prepare("SELECT status, COUNT(*) AS n, SUM(subtotal) AS s FROM orders GROUP BY status"));
  }
  if (can(user, 'site')) {
    K.push('drafts');
    st.push(env.DB.prepare('SELECT entity, key FROM drafts'));
  }
  if (can(user, 'form')) {
    K.push('formDraft');
    st.push(env.DB.prepare("SELECT form FROM form_versions WHERE status = 'draft'"));
  }
  const res = st.length ? await env.DB.batch(st) : [];
  const R = Object.fromEntries(K.map((k, i) => [k, res[i].results]));
  if (R.reg) {
    out.event = { registered: R.reg[0].n || 0, checkedIn: R.reg[0].i || 0, closes: Number(cfg.settings.reg_close), at: Number(cfg.settings.event_at) };
    if (R.serve[0].n) todo.push({ kind: 'serve', t: `${R.serve[0].n} serve sign-up${R.serve[0].n > 1 ? 's' : ''} to follow up`, d: 'Message them on WhatsApp, then mark them contacted.', href: '#/reg/serve', cta: 'Open' });
  }
  if (R.ord) {
    const by = Object.fromEntries(R.ord.map((r) => [r.status, r]));
    const drops = await loadDrops(env, { drafts: true });
    out.shop = { proofs: by.proof?.n || 0, ready: by.paid?.n || 0, sales: (by.paid?.s || 0) + (by.collected?.s || 0), live: drops.filter((d) => d.state === 'live' || d.state === 'upcoming').length };
    const onsite = await env.DB.prepare('SELECT COALESCE(SUM(total), 0) AS s FROM onsite_sales WHERE voided_at IS NULL').first();
    out.shop.sales += onsite.s;
    if (out.shop.proofs) todo.push({ kind: 'proof', t: `${out.shop.proofs} payment proof${out.shop.proofs > 1 ? 's' : ''} to check`, d: 'Stock is held while they wait.', href: '#/orders?tab=proof', cta: 'Review' });
    const missingDesc = drops.filter((d) => d.state !== 'archived').flatMap((d) => d.products.filter((p) => p.active && !String(p.description || '').trim()).map((p) => p.name));
    if (missingDesc.length) todo.push({ kind: 'desc', t: `${missingDesc.length} product${missingDesc.length > 1 ? 's' : ''} without a description`, d: missingDesc.slice(0, 3).join(', '), href: '#/drops', cta: 'Edit' });
  }
  if (R.drafts) {
    const by = {};
    for (const d of R.drafts) {
      const p = pageOf(d.entity, d.key);
      if (p) by[p] = (by[p] || 0) + 1;
    }
    for (const [p, n] of Object.entries(by)) todo.push({ kind: 'draft', t: `${PAGES[p].label} page has ${n} unpublished change${n > 1 ? 's' : ''}`, d: 'Visitors still see the published version.', href: '#/pages/' + p, cta: 'Review' });
    const empty = Object.keys(SLOTS).filter((s) => !cfg.slots[s]);
    if (empty.length) todo.push({ kind: 'slot', t: `${empty.length} photo slot${empty.length > 1 ? 's are' : ' is'} empty`, d: empty.map((s) => SLOTS[s].label).slice(0, 3).join(', '), href: '#/media', cta: 'Add' });
    const noAlt = Object.entries(cfg.slots).filter(([s, v]) => SLOTS[s] && !String(v.alt || '').trim()).length + Object.values(cfg.lists).flat().filter((x) => x.media && !String(x.alt || '').trim()).length;
    if (noAlt) todo.push({ kind: 'alt', t: `${noAlt} photo${noAlt > 1 ? 's need' : ' needs'} a description`, d: 'Screen readers read it out, and it shows if a photo can’t load.', href: '#/media', cta: 'Describe' });
    if (!cfg.settings.music_on || !cfg.music.home) todo.push({ kind: 'music', t: 'Music isn’t set', d: cfg.settings.music_on ? 'Music is on, but the Home page has no track.' : 'Upload a track and switch music on, or leave it off.', href: '#/media?tab=music', cta: 'Set up' });
  }
  if (R.formDraft?.length) todo.push({ kind: 'form', t: 'The form has an unpublished draft', d: R.formDraft.map((r) => (r.form === 'serve' ? 'Serve sign-up' : 'Registration')).join(' and '), href: '#/form', cta: 'Review' });
  return json(out);
}

// ================================================================ serve sign-ups
async function serveSignups(req, env, user, seg) {
  need(user, 'attendees');
  const [id, action] = seg;
  if (!id && req.method === 'GET') {
    const { results } = await env.DB.prepare('SELECT * FROM serve_signups ORDER BY created_at DESC LIMIT 1000').all();
    return json({ signups: results.map((r) => ({ ...r, answers: parse(r.answers, {}) })) });
  }
  if (action === 'contacted' && req.method === 'POST') {
    const v = await body(req);
    await env.DB.prepare('UPDATE serve_signups SET contacted_at = ? WHERE id = ?').bind(v.on ? Date.now() : null, int(id, { min: 1 })).run();
    await audit(env, user.email, 'serve.contacted', id, { on: !!v.on });
    return json({ ok: true });
  }
  fail(404, 'not found');
}

// Router for the v2 endpoints. Returns null when the path isn't one of ours.
export async function handleV2(req, env, ctx, user, a, seg) {
  if (a === 'pages') return pagesApi(req, env, user, seg);
  if (a === 'draft') return draftApi(req, env, user);
  if (a === 'publish' && req.method === 'POST') return publishApi(req, env, user);
  if (a === 'versions' && req.method === 'POST') return versionApi(req, env, user, seg);
  if (a === 'qr') return qrApi(req, env, user, seg);
  if (a === 'music') return musicApi(req, env, ctx, user, seg);
  if (a === 'search' && req.method === 'GET') {
    need(user, 'studio');
    return json({ groups: await search(env, user, new URL(req.url).searchParams.get('q'), new URL(req.url).origin) });
  }
  if (a === 'sales-all') return salesAllApi(req, env, user, seg);
  if (a === 'dashboard' && req.method === 'GET') return dashboard(env, user);
  if (a === 'serve-signups') return serveSignups(req, env, user, seg);
  return null;
}

export { SECTIONS };
