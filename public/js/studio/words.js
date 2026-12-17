// Ctrl+K word editor: change, replace or clear any words on the site from the search box, with the page previewed beside it.
// Edits save as drafts (the same draft → publish → undo as the Pages editor); Publish puts the page's drafts live.
import { h, api, act, toast, confirmDlg } from './ui.js';

const previewSrc = (e) => (e.path && e.path.startsWith('/aboveall/') && e.path.split('/').length === 4 ? `/admin/preview/item/${e.path.split('/')[2]}/${e.path.split('/')[3]}` : `/admin/preview/${e.page}`);
const flat = (s) => String(s || '').replace(/\s+/g, ' ').trim();
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Point at the edited words inside the preview (same origin), so they are easy to see.
function spot(frame, text) {
  try {
    const doc = frame.contentDocument;
    if (!doc || !text) return;
    const want = flat(text).toLowerCase();
    const walk = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT);
    let best = null;
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      const t = flat(n.textContent).toLowerCase();
      if (t && (t === want || (want.length > 6 && t.includes(want)))) { best = n.parentElement; break; }
    }
    if (!best) {
      // a field that spans lines (a title with a line break): match on its first line
      const first = want.split(' ').slice(0, 3).join(' ');
      for (const el of doc.querySelectorAll('body *')) if (!el.children.length && flat(el.textContent).toLowerCase().startsWith(first)) { best = el; break; }
    }
    if (!best) return;
    best.scrollIntoView({ block: 'center' });
    best.style.outline = '3px solid #FFFC00';
    best.style.outlineOffset = '4px';
    best.style.boxShadow = '0 0 0 9999px rgba(0,0,0,.35)';
    setTimeout(() => { best.style.outline = ''; best.style.boxShadow = ''; }, 2400);
  } catch { /* preview not ready */ }
}

export function wordEditor(e, query = '') {
  const multi = e.multiline;
  const input = multi ? h('textarea', { rows: 4, maxlength: e.max }) : h('textarea.wd-one', { rows: 2, maxlength: e.max });
  input.value = e.value;
  const count = h('span.mute.small');
  const status = h('span.chip.neu', e.draft ? 'Draft, not published' : 'Live');
  const frame = h('iframe.wd-frame', { title: 'Preview of the page with this change', src: previewSrc(e) + '?t=' + Date.now(), loading: 'lazy' });
  frame.addEventListener('load', () => spot(frame, input.value || e.def));
  let dirty = 0;
  let timer = 0;
  let saving = Promise.resolve();
  const save = () => {
    clearTimeout(timer);
    status.textContent = 'Saving…';
    status.className = 'chip neu';
    saving = api('/api/studio/draft', { method: 'PUT', body: { entity: e.entity, key: e.key, value: input.value } })
      .then((r) => {
        dirty = r.dirty;
        status.textContent = dirty ? 'Draft, not published' : 'Live';
        status.className = 'chip ' + (dirty ? 'warn' : 'okc');
        pub.disabled = !dirty;
        frame.src = previewSrc(e) + '?t=' + Date.now();
      })
      .catch((err) => {
        status.textContent = 'Not saved';
        status.className = 'chip bad';
        toast(err.message, { err: true });
      });
    return saving;
  };
  const upd = () => {
    count.textContent = `${input.value.length} / ${e.max}`;
    orig.hidden = flat(input.value) === flat(e.def);
  };
  input.addEventListener('input', () => { upd(); clearTimeout(timer); timer = setTimeout(save, 700); });

  // replace one word or phrase inside these words
  const from = h('input', { type: 'text', value: query, 'aria-label': 'Find' });
  const to = h('input', { type: 'text', placeholder: 'with…', 'aria-label': 'Replace with' });
  const rep = h('button.btn.sm', { type: 'button', onclick: () => {
    if (!from.value) return;
    const n = (input.value.match(new RegExp(esc(from.value), 'gi')) || []).length;
    if (!n) return toast(`“${from.value}” isn’t in these words`, { err: true });
    input.value = input.value.replace(new RegExp(esc(from.value), 'gi'), to.value);
    upd();
    save();
  } }, 'Replace');

  const orig = h('p.small.mute.wd-orig', 'Original: ', h('span', flat(e.def)), ' ', h('button.btn.ghost.sm', { type: 'button', onclick: () => { input.value = e.def; upd(); save(); } }, 'Use original'));
  const clear = h('button.btn.ghost', { type: 'button', onclick: async () => {
    if (!(await confirmDlg('Remove these words from the page?', 'They stop showing once you publish. You can bring them back with Use original.', { ok: 'Remove' }))) return;
    input.value = '';
    upd();
    save();
  } }, 'Remove words');
  const pub = h('button.btn.pri.wd-pub', { type: 'button', disabled: !e.draft }, 'Publish');
  pub.onclick = () => act(pub, async () => {
    await saving;
    if (dirty > 1 && !(await confirmDlg(`Publish ${dirty} changes?`, `This also puts the other unpublished changes on this page live. They are listed in Website › Pages.`, { ok: 'Publish all' }))) return;
    await api('/api/studio/publish', { method: 'POST', body: { page: e.page } });
    dirty = 0;
    pub.disabled = true;
    status.textContent = 'Live';
    status.className = 'chip okc';
    e.liveValue = input.value;
  }, 'Published. Visitors see it within a minute.');

  const d = h('dialog.wd', { 'aria-label': 'Edit words' },
    h('div.wd-l',
      h('div.wd-hd', h('div', h('p.se-kick', e.label), h('h2', 'Edit words')), status),
      input, h('div.wd-row', count, e.link ? h('span.small.mute', 'A link: starts with https://, / or #') : null), orig,
      h('div.wd-rep', h('span.small.bold', 'Replace'), from, to, rep),
      h('div.row.wd-act', pub, h('button.btn', { type: 'button', onclick: () => d.close() }, 'Done'), clear,
        e.entity === 'content' ? h('a.btn.ghost', { href: '#/pages/' + e.page, onclick: () => d.close() }, 'Open in Pages') : null),
      h('p.small.mute', 'Changes save as you type and show in the preview. Visitors see them after you publish.')),
    h('div.wd-r', frame));
  d.addEventListener('close', async () => {
    clearTimeout(timer);
    if (input.value !== e.value && status.textContent === 'Saving…') await saving;
    d.remove();
  });
  document.body.append(d);
  upd();
  d.showModal();
  input.focus();
  input.setSelectionRange(input.value.length, input.value.length);
}

// Replace a word or phrase in every place the search found it, one draft per place, then preview each page.
export function replaceAll(hits, query) {
  const to = h('input', { type: 'text', placeholder: 'new words', 'aria-label': 'Replace with' });
  const rows = hits.map((x) => ({ x, cb: h('input', { type: 'checkbox', checked: true }) }));
  const go = h('button.btn.pri', { type: 'button' }, 'Replace as drafts');
  const d = h('dialog', h('h2', `Replace “${query}”`),
    h('p.small.mute', 'Each place becomes a draft. Check the page previews in Website › Pages, then publish.'),
    h('label.f', h('span', 'With'), to),
    h('ul.wd-list', rows.map(({ x, cb }) => h('li', h('label', cb, h('span', h('b', x.l), h('span.small.mute', ' · ' + x.sub)))))),
    h('div.row', go, h('button.btn', { type: 'button', onclick: () => d.close() }, 'Cancel')));
  go.onclick = () => act(go, async () => {
    const re = new RegExp(esc(query), 'gi');
    let n = 0;
    for (const { x, cb } of rows) {
      if (!cb.checked) continue;
      await api('/api/studio/draft', { method: 'PUT', body: { entity: x.edit.entity, key: x.edit.key, value: x.edit.value.replace(re, to.value) } });
      n++;
    }
    d.close();
    toast(`${n} draft${n === 1 ? '' : 's'} saved. Publish them from Website › Pages.`);
  });
  d.addEventListener('close', () => d.remove());
  document.body.append(d);
  d.showModal();
  to.focus();
}
