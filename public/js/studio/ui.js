// Studio UI helpers. Everything user-typed is rendered as text (h() never parses HTML).
import { h, api } from '../lib.js';
export { h, api };

export const S = { boot: null }; // bootstrap data (registry, config, media, caps)

export function toast(msg, { err = false, undo = null, ms = 4000 } = {}) {
  const box = document.getElementById('toasts');
  const t = h('div.toast' + (err ? '.err' : ''), { role: err ? 'alert' : 'status' }, h('span', msg));
  let timer;
  if (undo) t.append(h('button', { type: 'button', onclick: () => { clearTimeout(timer); t.remove(); undo(); } }, 'undo'));
  box.append(t);
  timer = setTimeout(() => t.remove(), undo ? 6000 : ms);
}

// Wraps an async action: disables the button, shows plain-language success or error.
export async function act(btn, fn, okMsg) {
  if (btn) btn.disabled = true;
  try {
    const r = await fn();
    if (okMsg) toast(okMsg);
    return r;
  } catch (e) {
    toast(e.message || 'something went wrong', { err: true });
    if (e.signin) location.reload();
    throw e;
  } finally {
    if (btn) btn.disabled = false;
  }
}
export const quiet = (p) => p.catch(() => {});

export function confirmDlg(title, body, { danger = false, ok = 'yes, do it', typed = null } = {}) {
  return new Promise((resolve) => {
    const input = typed ? h('input', { type: 'text', autocomplete: 'off', 'aria-label': `type ${typed} to confirm` }) : null;
    const okBtn = h('button.btn' + (danger ? '.danger' : ''), { type: 'button' }, ok);
    const d = h('dialog', { 'aria-labelledby': 'cdt' }, h('h2', { id: 'cdt' }, title), h('p.lead', body), typed ? h('label.f', `type ${typed} to confirm`, input) : null,
      h('div.row', okBtn, h('button.btn.line', { type: 'button', onclick: () => d.close() }, 'cancel')));
    okBtn.onclick = () => {
      if (typed && input.value.trim() !== typed) return input.focus();
      d.returnValue = 'ok';
      d.close();
    };
    d.addEventListener('close', () => { resolve(d.returnValue === 'ok'); d.remove(); });
    document.body.append(d);
    d.showModal();
    (input || okBtn).focus();
  });
}

export function field(label, input, hint) {
  return h('label.f', h('span', label), input, hint ? h('span.hint', hint) : null);
}

// Text input with a live character count against the limit.
export function textField(label, value, max, { multiline = false, hint } = {}) {
  const el = multiline ? h('textarea', { maxlength: max, rows: 3 }) : h('input', { type: 'text', maxlength: max });
  el.value = value ?? '';
  const c = h('span.count');
  const upd = () => { c.textContent = `${el.value.length} / ${max}`; c.classList.toggle('over', el.value.length > max); };
  el.addEventListener('input', upd);
  upd();
  const w = field(label, el, hint);
  w.append(c);
  return { el, wrap: w };
}

export const img = (id, w = 480) => (id ? `/img/${id}/${w}.webp` : '');
export function fmtTime(ms) {
  if (!ms) return '';
  const d = new Date(ms + 7 * 3600e3);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`;
}
// datetime-local in WIB <-> ms
export const toLocalInput = (ms) => (ms ? fmtTime(ms).replace(' ', 'T') : '');
export const fromLocalInput = (s) => (s ? Date.parse(s + ':00+07:00') : null);
export const idr = (n) => 'idr ' + Number(n || 0).toLocaleString('id-ID');

export function download(name, text, type = 'text/csv;charset=utf-8') {
  const a = h('a', { href: URL.createObjectURL(new Blob([text], { type })), download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

// Upload one photo; returns media {id,...}.
export async function uploadPhoto(file) {
  if (file.size > 25 * 1024 * 1024) throw new Error('that photo is over 25 MB');
  const fd = new FormData();
  fd.append('file', file);
  const r = await api('/api/studio/media', { method: 'POST', form: fd });
  S.boot.media.unshift({ id: r.id, name: file.name, width: r.width, height: r.height, source: 'upload', created_at: Date.now() });
  return r;
}

// Library picker dialog with upload. Resolves to a media id or null.
export function pickMedia(title = 'choose a photo') {
  return new Promise((resolve) => {
    let chosen = null;
    const file = h('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp,image/gif' });
    const grid = h('div.lib');
    const draw = () => grid.replaceChildren(...S.boot.media.map((m) => h('button', { type: 'button', title: m.name, onclick: () => { chosen = m.id; d.close(); } }, h('img', { src: img(m.id), alt: '', loading: 'lazy' }), h('span', m.name))));
    draw();
    const up = h('button.btn', { type: 'button' }, 'upload');
    up.onclick = () => act(up, async () => {
      if (!file.files[0]) throw new Error('choose a file first');
      const r = await uploadPhoto(file.files[0]);
      chosen = r.id;
      d.close();
    }, 'photo uploaded');
    const d = h('dialog', h('h2', title), h('div.row', file, up), h('p.muted', 'jpg, png, webp or gif, up to 25 MB. We make the small sizes automatically.'), h('h3', 'or pick from the library'), grid, h('div.row', { style: { marginTop: '12px' } }, h('button.btn.line', { type: 'button', onclick: () => d.close() }, 'cancel')));
    d.addEventListener('close', () => { resolve(chosen); d.remove(); });
    document.body.append(d);
    d.showModal();
  });
}

// A slot editor row: current image, replace, alt text, clear.
export function slotRow(slot, label, current, { onChange } = {}) {
  let cur = current ? { ...current } : null;
  const pic = h('div');
  const alt = h('input', { type: 'text', maxlength: 140, placeholder: 'describe the photo (for screen readers)' });
  alt.value = cur?.alt || '';
  const draw = () => pic.replaceChildren(cur ? h('img', { src: img(cur.media), alt: '' }) : h('div.noimg', 'no photo'));
  draw();
  const save = (media, btn) => act(btn, async () => {
    await api('/api/studio/slot', { method: 'PUT', body: { slot, media, alt: alt.value } });
    cur = media ? { media, alt: alt.value } : null;
    draw();
    onChange?.(cur);
  }, media ? 'photo is live' : 'photo removed');
  const rep = h('button.btn.sm', { type: 'button' }, 'replace');
  rep.onclick = async () => { const id = await pickMedia(`photo for: ${label}`); if (id) save(id, rep); };
  const saveAlt = h('button.btn.line.sm', { type: 'button', onclick: (e) => cur && save(cur.media, e.currentTarget) }, 'save description');
  const clr = h('button.btn.danger.sm', { type: 'button' }, 'remove');
  clr.onclick = async () => { if (cur && (await confirmDlg('remove this photo?', `The “${label}” spot will show no photo until you pick a new one.`, { danger: true, ok: 'remove' }))) save(null, clr); };
  return h('div.slot.box', pic, h('div.col', h('b', label), h('span.muted', slot), alt, h('div.row', rep, saveAlt, clr)));
}
