// Site config (settings, content, theme, sections, slots) from the kv table, with defaults.
import { CONTENT, SETTINGS, THEME, SECTIONS, LISTS } from '../defaults.js';

let cache = { at: 0, data: null };
const TTL = 3000; // ms; edits are live within seconds on every isolate

export function bust() {
  cache = { at: 0, data: null };
}

export async function config(env, fresh = false) {
  if (!fresh && cache.data && Date.now() - cache.at < TTL) return cache.data;
  const [kv, fq, pm] = await env.DB.batch([
    env.DB.prepare('SELECT key, value FROM kv'),
    env.DB.prepare('SELECT id, page, position, question, answer, visible FROM faqs ORDER BY page, position, id'),
    env.DB.prepare('SELECT pm.page, pm.track_id, pm.volume, pm.loop, t.name FROM page_music pm JOIN music_tracks t ON t.id = pm.track_id'),
  ]);
  const raw = new Map(kv.results.map((r) => [r.key, safe(r.value)]));
  const content = {};
  for (const [k, d] of Object.entries(CONTENT)) {
    const v = raw.get('c:' + k);
    content[k] = typeof v === 'string' ? v : d.def;
  }
  const settings = { ...SETTINGS };
  for (const k of Object.keys(SETTINGS)) if (raw.has('set:' + k)) settings[k] = raw.get('set:' + k);
  const t = raw.get('theme') || {};
  const theme = { colors: {}, effects: {} };
  for (const [k, [, d]] of Object.entries(THEME.colors)) theme.colors[k] = /^#[0-9a-fA-F]{6}$/.test(t.colors?.[k] || '') ? t.colors[k] : d;
  for (const [k, [, d]] of Object.entries(THEME.effects)) theme.effects[k] = typeof t.effects?.[k] === 'boolean' ? t.effects[k] : d;
  const sections = {};
  for (const [page, list] of Object.entries(SECTIONS)) {
    const saved = raw.get('sections:' + page);
    const ids = list.map(([id]) => id);
    let order = Array.isArray(saved?.order) ? saved.order.filter((id) => ids.includes(id)) : [];
    for (const id of ids) if (!order.includes(id)) order.push(id);
    const hidden = Array.isArray(saved?.hidden) ? saved.hidden.filter((id) => ids.includes(id)) : [];
    sections[page] = { order, hidden };
  }
  const slots = {};
  for (const [k, v] of raw) if (k.startsWith('slot:') && v && v.media) slots[k.slice(5)] = v;
  const lists = {};
  for (const [k, d] of Object.entries(LISTS)) {
    const v = raw.get('list:' + k);
    lists[k] = Array.isArray(v) ? v : d.def;
  }
  const faqs = {};
  for (const f of fq.results) (faqs[f.page] ||= []).push(f);
  const music = {};
  for (const r of pm.results) music[r.page] = { track: r.track_id, name: r.name, volume: r.volume, loop: !!r.loop };
  // word edits from studio Ctrl+K: text['ay']['1a2b3c4d'] = 'new words' (src/lib/text.js)
  const text = {};
  for (const [k, v] of raw) {
    const m = /^t:(.+)#([0-9a-f]{8})$/.exec(k);
    if (m && typeof v === 'string') (text[m[1]] ||= {})[m[2]] = v;
  }
  // search listings changed in Sektor's SEO tab, by page path
  const seo = {};
  for (const [k, v] of raw) if (k.startsWith('seo:') && v) seo[k.slice(4)] = v;
  const data = { content, settings, theme, sections, slots, lists, faqs, music, text, seo };
  cache = { at: Date.now(), data };
  return data;
}

function safe(s) {
  try {
    return JSON.parse(s);
  } catch {
    return null;
  }
}

export async function putKv(env, key, value, actor) {
  await env.DB.prepare('INSERT INTO kv (key, value, updated_at, updated_by) VALUES (?, ?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at, updated_by = excluded.updated_by')
    .bind(key, JSON.stringify(value), Date.now(), actor || null)
    .run();
  bust();
}

export async function audit(env, actor, action, target, detail) {
  await env.DB.prepare('INSERT INTO audit (at, actor, action, target, detail) VALUES (?, ?, ?, ?, ?)')
    .bind(Date.now(), actor || 'system', action, target == null ? null : String(target), detail == null ? null : JSON.stringify(detail))
    .run();
}

export async function publishedForm(env, form = 'register') {
  const row = await env.DB.prepare("SELECT id, definition FROM form_versions WHERE status = 'published' AND form = ? ORDER BY id DESC LIMIT 1").bind(form).first();
  if (!row) return null;
  return { id: row.id, def: JSON.parse(row.definition) };
}

// Image URL helpers. Variants are generated lazily from the original and cached in R2.
export function imgSrc(mediaId, w) {
  return `/img/${mediaId}/${w}.webp`;
}
export function srcset(mediaId, widths) {
  return widths.map((w) => `${imgSrc(mediaId, w)} ${w}w`).join(', ');
}
