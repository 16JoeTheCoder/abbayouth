// Website group: Pages editor (drafts → publish → undo, live preview), Photos & music, QR codes, Look.
import { S, h, api, act, toast, confirmDlg, field, img, pickMedia, uploadPhoto, fmtTime } from './ui.js';
import { svg, ICON, pubbar, reroute } from './app.js';
import { hasPhone } from '../shared/autolink.js';

const LEGEND = { feat: 'Featured', who: 'Who we are', sun: 'Sundays', serve: 'Serve', merch: 'Wear the light', foot: 'Footer', event: 'Event details', home: 'Event page', register: 'Register', pass: 'Pass', shop: 'Shop', aboveall: 'aboveall Brand', 'aboveall-verses': 'aboveall · 6-Chapter ESV Scripture Arc' };
const SEC_NAME = {
  hero: 'Hero (TGBTG)',
  'v-exalted': '01A · Phil 2:9 (The Name)',
  drop: 'The Drop (6 Pieces)',
  'v-center': '02A · Col 1:17 (The Center)',
  marquee: 'Ticker Marquee',
  pricelist: 'Price List',
  'v-salt': '03A · Col 4:6 (Season the World)',
  lookbook: 'Every Look (Lookbook)',
  'v-deeds': '04A · Matt 5:16 (Good Deeds)',
  how: 'How to Get It',
  'v-ready': '05A · Prov 21:31 (The Charge)',
  'v-glory': '06A · 1 Cor 10:31 (TGBTG Closing)',
};
const debounce = (fn, ms) => {
  let t;
  const d = (...a) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...a), ms);
  };
  d.flush = () => clearTimeout(t);
  return d;
};

// ================================================================ pages editor
export async function pagesView(v, [pg]) {
  if (!pg) {
    const r = await api('/api/studio/pages');
    if (!r.pages.length) throw new Error('No pages on your account.');
    location.replace('#/pages/' + r.pages[0].key);
    return;
  }
  const [list, data] = await Promise.all([api('/api/studio/pages'), api('/api/studio/pages/' + pg)]);
  const needsProducts = Object.keys(data.lists).includes('lookbook');
  const products = needsProducts && S.boot.caps.shop ? (await api('/api/studio/shop')).drops.flatMap((d) => d.products.map((p) => ({ id: String(p.id), name: `${p.name} · ${d.name}${d.status !== 'published' ? ' (draft drop)' : ''}` }))) : [];
  let dirty = data.dirty;
  const status = h('span.chip.neu', dirty ? 'Draft saved' : 'Published');
  const frame = h('iframe.ed-frame', { title: `Live preview of the ${data.page.label} page`, src: `/admin/preview/${pg}` });
  const reload = debounce(() => {
    try {
      const y = frame.contentWindow?.scrollY || 0;
      frame.onload = () => frame.contentWindow?.scrollTo(0, y);
    } catch {}
    frame.src = `/admin/preview/${pg}?t=${Date.now()}`;
  }, 400);
  const showBar = () => pubbar(dirty ? { n: dirty, onDiscard: discard, onPublish: publish } : null);
  const saved = (n) => {
    dirty = n;
    status.textContent = n ? 'Draft saved' : 'Published';
    status.className = 'chip neu';
    showBar();
    reload();
  };
  const saveDraft = async (entity, key, value) => {
    status.textContent = 'Saving…';
    try {
      const r = await api('/api/studio/draft', { method: 'PUT', body: { entity, key, value } });
      saved(r.dirty);
      return r.value;
    } catch (e) {
      status.textContent = 'Not saved';
      status.className = 'chip warn';
      toast(e.message, { err: true });
      throw e;
    }
  };
  async function discard() {
    if (!(await confirmDlg(`Discard ${dirty} unpublished change${dirty > 1 ? 's' : ''}?`, 'The page goes back to what visitors see now. This can’t be undone.', { danger: true, ok: 'Discard' }))) return;
    await act(null, () => api('/api/studio/draft?page=' + pg, { method: 'DELETE' }), 'Changes discarded');
    reroute();
  }
  async function publish() {
    pubbar({ n: dirty, busy: true });
    try {
      const r = await api('/api/studio/publish', { method: 'POST', body: { page: pg } });
      dirty = 0;
      status.textContent = 'Published';
      pubbar({
        done: true,
        onUndo: async () => {
          await act(null, () => api(`/api/studio/versions/${r.batch}/undo`, { method: 'POST' }), 'Undone. The page is back to how it was');
          reroute();
        },
      });
      drawVersions((await api('/api/studio/pages/' + pg)).versions);
    } catch (e) {
      toast(e.message, { err: true });
      showBar();
    }
  }

  // ---- sections (Hide/Show + Up/Down reorder, saved live immediately + reloads preview)
  let secBox = null;
  if (data.sections) {
    const secKey = data.sections.key;
    const labels = Object.fromEntries((data.sections.defs || []).map(([id, lab]) => [id, SEC_NAME[id] || lab]));
    let order = [...data.sections.order];
    let hidden = new Set(data.sections.hidden || []);
    const secList = h('div.col', { style: { gap: '8px' } });
    let busy = false;
    const commitSec = async () => {
      if (busy) return;
      busy = true;
      status.textContent = 'Saving sections…';
      try {
        await api('/api/studio/sections/' + secKey, { method: 'PUT', body: { order, hidden: [...hidden] } });
        status.textContent = dirty ? 'Draft saved' : 'Published';
        status.className = 'chip neu';
        reload();
      } catch (e) {
        status.textContent = 'Not saved';
        status.className = 'chip warn';
        toast(e.message, { err: true });
      } finally {
        busy = false;
      }
    };
    const drawSec = () => {
      secList.replaceChildren(...order.map((id, i) => {
        const isHidden = hidden.has(id);
        const visibleCount = order.length - hidden.size;
        const move = (d) => {
          const j = i + d;
          if (j < 0 || j >= order.length) return;
          [order[i], order[j]] = [order[j], order[i]];
          drawSec();
          commitSec();
        };
        const toggle = () => {
          if (!isHidden && visibleCount <= 1) return toast('Keep at least one section visible.', { err: true });
          if (isHidden) hidden.delete(id);
          else hidden.add(id);
          drawSec();
          commitSec();
        };
        return h('div.row', { style: { justifyContent: 'space-between', alignItems: 'center', padding: '8px 10px', border: '1px solid var(--line)', borderRadius: '8px', opacity: isHidden ? '0.52' : '1' } },
          h('div', { style: { minWidth: 0, flex: 1 } },
            h('div.bold', { style: { fontSize: '13px', textDecoration: isHidden ? 'line-through' : 'none' } }, labels[id] || id),
            h('div.mute.xs', id + (isHidden ? ' · hidden' : ''))),
          h('div.row', { style: { gap: '4px', flex: 'none' } },
            h('button.ico', { type: 'button', disabled: i === 0, 'aria-label': `Move ${labels[id] || id} up`, onclick: () => move(-1) }, svg(ICON.up, 16)),
            h('button.ico', { type: 'button', disabled: i === order.length - 1, 'aria-label': `Move ${labels[id] || id} down`, onclick: () => move(1) }, svg(ICON.down, 16)),
            h('button.ico', { type: 'button', 'aria-pressed': String(isHidden), 'aria-label': isHidden ? `Show ${labels[id] || id}` : `Hide ${labels[id] || id}`, onclick: toggle }, svg(isHidden ? ICON.eyeOff : ICON.eye, 16))));
      }));
    };
    drawSec();
    secBox = h('fieldset', h('legend', 'Sections (Order & Visibility)'), h('p.mute.xs', { style: { margin: '-4px 0 8px' } }, 'Hide, show, or reorder sections on this page. Changes apply live immediately.'), secList);
  }

  // ---- fields grouped by section
  const groups = {};
  for (const f of data.fields) (groups[f.group] ||= []).push(f);
  const sets = Object.entries(groups).map(([g, fs]) => h('fieldset', h('legend', LEGEND[g] || g), fs.map(fieldEditor)));
  function fieldEditor(f) {
    const val = f.draft ?? f.live;
    const id = 'f-' + f.key.replace(/\W/g, '-');
    let el;
    if (f.choices) el = h('select', { id }, f.choices.map(([c, l]) => h('option', { value: c, selected: c === val }, l)));
    else if (f.multiline) el = h('textarea', { id, rows: Math.min(5, Math.max(2, Math.ceil((val || '').length / 48))), maxlength: f.max });
    else el = h('input', { id, type: f.link ? 'url' : 'text', maxlength: f.max, inputmode: f.link ? 'url' : null });
    if (!f.choices) el.value = val ?? '';
    const count = h('span.count', '');
    const wa = h('span.chip.okc.wa-tag', { hidden: true }, svg(ICON.link, 12, 2.4), 'Phone number links to WhatsApp');
    const upd = () => {
      if (!f.choices) {
        count.textContent = `${el.value.length} / ${f.max}`;
        count.classList.toggle('over', el.value.length > f.max);
      }
      wa.hidden = !(f.multiline && hasPhone(el.value));
    };
    upd();
    const save = debounce(() => saveDraft('content', f.key, el.value).catch(() => {}), 600);
    el.addEventListener('input', () => {
      upd();
      status.textContent = 'Editing…';
      save();
    });
    el.addEventListener('change', () => (f.choices ? saveDraft('content', f.key, el.value).catch(() => {}) : null));
    const reset = f.def !== (el.value ?? '') ? h('button.btn.ghost.sm', { type: 'button', onclick: () => { el.value = f.def; upd(); save.flush(); saveDraft('content', f.key, f.def).catch(() => {}); reset.remove(); } }, 'Use original') : null;
    const hint = f.multiline ? 'Shows exactly as typed, capitals included.' : f.link ? 'A page on this site (/aboveall, #sundays) or a full https:// link.' : null;
    return h('div.lbl', h('label', { for: id, style: { fontSize: '13px' } }, f.label), el, h('div.row', { style: { justifyContent: 'space-between', gap: '6px' } }, hint ? h('span.hint', { style: { flex: 1 } }, hint) : h('span'), f.choices ? null : count), wa, reset);
  }

  // ---- FAQ (unlimited, drag to reorder, hide, delete)
  let faqBox = null;
  if (data.faq) {
    let faqs = (data.faq.draft ?? data.faq.live).map((x) => ({ ...x }));
    const saveFaq = debounce(() => saveDraft('faq', pg, faqs).catch(() => {}), 600);
    const countEl = h('span.mute.small');
    const listEl = h('div.faqs');
    let dragFrom = null;
    const drawFaq = () => {
      countEl.textContent = `${faqs.length} question${faqs.length === 1 ? '' : 's'} · drag to reorder`;
      listEl.replaceChildren(...faqs.map((f, k) => {
        const qi = h('input.in', { type: 'text', maxlength: 160, value: f.question, 'aria-label': `Question ${k + 1}`, style: { fontWeight: 'var(--sw)' } });
        const ai = h('textarea.in.faq-a', { rows: 2, maxlength: 800, 'aria-label': `Answer ${k + 1}` });
        ai.value = f.answer;
        const wa = h('span.chip.okc.wa-tag', { hidden: !hasPhone(f.answer) }, svg(ICON.link, 12, 2.4), 'Phone number links to WhatsApp');
        qi.oninput = () => { f.question = qi.value; saveFaq(); };
        ai.oninput = () => { f.answer = ai.value; wa.hidden = !hasPhone(ai.value); saveFaq(); };
        const move = (d) => {
          const j = k + d;
          if (j < 0 || j >= faqs.length) return;
          [faqs[k], faqs[j]] = [faqs[j], faqs[k]];
          drawFaq();
          saveFaq();
          listEl.children[j]?.querySelector('.grip')?.focus();
        };
        const grip = h('span.grip', { tabindex: 0, role: 'button', 'aria-label': `Reorder question ${k + 1}. Use arrow up and down.`, onkeydown: (e) => { if (e.key === 'ArrowUp') { e.preventDefault(); move(-1); } if (e.key === 'ArrowDown') { e.preventDefault(); move(1); } } }, svg(ICON.grip, 16, 3));
        const item = h('div.faq-i' + (f.visible ? '' : '.off'), {
          draggable: 'true',
          ondragstart: (e) => { dragFrom = k; item.classList.add('dragging'); e.dataTransfer.effectAllowed = 'move'; },
          ondragend: () => item.classList.remove('dragging'),
          ondragover: (e) => { e.preventDefault(); item.classList.add('over'); },
          ondragleave: () => item.classList.remove('over'),
          ondrop: (e) => { e.preventDefault(); item.classList.remove('over'); if (dragFrom == null || dragFrom === k) return; const [x] = faqs.splice(dragFrom, 1); faqs.splice(k, 0, x); dragFrom = null; drawFaq(); saveFaq(); },
        },
        h('div.faq-h', grip, qi,
          h('button.ico', { type: 'button', disabled: k === 0, 'aria-label': `Move question ${k + 1} up`, onclick: () => move(-1) }, svg(ICON.up, 16, 2.2)),
          h('button.ico', { type: 'button', 'aria-pressed': String(!f.visible), 'aria-label': f.visible ? `Hide question ${k + 1}` : `Show question ${k + 1}`, onclick: () => { f.visible = !f.visible; drawFaq(); saveFaq(); } }, svg(f.visible ? ICON.eye : ICON.eyeOff, 16)),
          h('button.ico', { type: 'button', 'aria-label': `Delete question ${k + 1}`, onclick: async () => { if (await confirmDlg('Delete this question?', f.question || '(empty question)', { danger: true, ok: 'Delete' })) { faqs.splice(k, 1); drawFaq(); saveFaq(); } } }, svg(ICON.trash, 16))),
        ai, wa);
        return item;
      }));
      if (!faqs.length) listEl.append(h('div.empty', 'No questions yet.'));
    };
    drawFaq();
    const add = h('button.btn', { type: 'button', onclick: () => { faqs.push({ question: '', answer: '', visible: true }); drawFaq(); listEl.lastElementChild?.querySelector('input')?.focus(); } }, svg(ICON.plus, 14, 2.4), 'Add question');
    faqBox = h('fieldset', h('legend', 'Questions'), h('div.row', { style: { justifyContent: 'space-between', marginTop: '-6px' } }, countEl, add), listEl);
  }

  // ---- lists (serving teams, lookbook)
  const listBoxes = Object.entries(data.lists).map(([key, L]) => {
    let items = (L.draft ?? L.live).map((x) => ({ ...x }));
    const save = debounce(() => saveDraft('list', key, items).catch(() => {}), 600);
    const box = h('div.col');
    const draw = () => {
      box.replaceChildren(...items.map((it, k) => {
        const pic = it.media ? h('img', { src: img(it.media), alt: '' }) : h('div.noimg');
        const change = h('button.btn.sm', { type: 'button', onclick: async () => { const id = await pickMedia(`Photo for ${it.t || it.label || 'this item'}`); if (id) { it.media = id; draw(); save(); } } }, it.media ? 'Change photo' : 'Add photo');
        const flds = Object.entries(L.fields).filter(([f]) => f !== 'media' && f !== 'pos').map(([f, [label, max]]) => {
          if (f === 'product') {
            const sel = h('select', h('option', { value: '' }, products.length ? 'Not linked (shows the name below)' : 'No products yet'), products.map((p) => h('option', { value: p.id, selected: p.id === it.product }, p.name)));
            sel.onchange = () => { it.product = sel.value; save(); };
            return field(label, sel, 'Linked frames show the live price and “N left”.');
          }
          const i = h(f === 'd' ? 'textarea' : 'input', { type: 'text', maxlength: max, rows: 2 });
          i.value = it[f] || '';
          i.oninput = () => { it[f] = i.value; save(); };
          return field(label, i, f === 'alt' && !it.alt ? 'Needed: screen readers read this out.' : null);
        });
        const acts = h('div.row', { style: { gap: '4px' } },
          h('button.ico', { type: 'button', disabled: k === 0, 'aria-label': 'Move up', onclick: () => { [items[k - 1], items[k]] = [items[k], items[k - 1]]; draw(); save(); } }, svg(ICON.up, 16)),
          h('button.ico', { type: 'button', disabled: k === items.length - 1, 'aria-label': 'Move down', onclick: () => { [items[k + 1], items[k]] = [items[k], items[k + 1]]; draw(); save(); } }, svg(ICON.down, 16)),
          h('button.ico', { type: 'button', disabled: items.length <= L.min, 'aria-label': 'Delete', onclick: async () => { if (await confirmDlg('Remove this item?', 'It disappears from the page when you publish.', { danger: true, ok: 'Remove' })) { items.splice(k, 1); draw(); save(); } } }, svg(ICON.trash, 16)));
        return h('div.list-i', h('div.col', { style: { gap: '8px' } }, pic, change), h('div.col', { style: { gap: '10px', minWidth: 0 } }, flds, acts));
      }));
      if (items.length < L.max) box.append(h('button.btn', { type: 'button', style: { alignSelf: 'flex-start' }, onclick: () => { items.push(Object.fromEntries(Object.keys(L.fields).map((f) => [f, f === 'pos' ? '50% 40%' : '']))); draw(); } }, svg(ICON.plus, 14, 2.4), 'Add'));
    };
    draw();
    return h('fieldset', h('legend', L.label), box);
  });

  // ---- version history
  const verBox = h('div');
  function drawVersions(vs) {
    verBox.replaceChildren(...(vs.length ? vs.map((x, i) => h('div.ver', h('div', { style: { flex: 1, minWidth: 0 } }, h('div.bold', fmtTime(x.at)), h('div.mute.xs.ell', `${x.author || 'someone'} · ${x.n} change${x.n > 1 ? 's' : ''}`)),
      i === 0 ? h('button.btn.sm', { type: 'button', onclick: async (e) => { if (await confirmDlg('Undo this publish?', 'Everything it changed goes back to how it was before. That undo is saved as a new version.', { ok: 'Undo' })) { await act(e.currentTarget, () => api(`/api/studio/versions/${x.batch}/undo`, { method: 'POST' }), 'Undone'); reroute(); } } }, 'Undo') : null,
      h('button.btn.ghost.sm', { type: 'button', onclick: async (e) => { if (await confirmDlg('Restore this version?', 'The fields changed in that publish go live again with the values they had then.', { ok: 'Restore' })) { await act(e.currentTarget, () => api(`/api/studio/versions/${x.batch}/restore`, { method: 'POST' }), 'Restored'); reroute(); } } }, 'Restore'))) : [h('p.mute.small', 'No published versions yet. Every publish is kept here.')]));
  }
  drawVersions(data.versions);

  // ---- page picker + preview size
  const picker = h('select', { 'aria-label': 'Page', style: { width: 'auto', minWidth: '200px', fontWeight: 'var(--sw)' }, onchange: (e) => (location.hash = '#/pages/' + e.target.value) }, list.pages.map((p) => h('option', { value: p.key, selected: p.key === pg }, p.label + (p.dirty ? ` · ${p.dirty} unpublished` : ''))));
  let size = 'desk';
  try {
    size = localStorage.getItem('studio.pv') || 'desk';
  } catch {}
  const frameBox = h('div.ed-frame-box', frame);
  const segD = h('button.seg', { type: 'button' }, svg(ICON.desk, 15), 'Desktop');
  const segP = h('button.seg', { type: 'button' }, svg(ICON.phone, 15), 'Phone');
  const fit = () => {
    const W = frameBox.clientWidth - 40;
    const H = frameBox.clientHeight - 100;
    const w = size === 'desk' ? 1280 : 390;
    const s = Math.min(1, W / w);
    frame.style.width = w + 'px';
    frame.style.height = Math.max(400, H / s) + 'px';
    frame.style.transform = `scale(${s})`;
    segD.setAttribute('aria-pressed', String(size === 'desk'));
    segP.setAttribute('aria-pressed', String(size === 'phone'));
  };
  segD.onclick = () => { size = 'desk'; localStorage.setItem('studio.pv', size); fit(); };
  segP.onclick = () => { size = 'phone'; localStorage.setItem('studio.pv', size); fit(); };
  const ro = new ResizeObserver(fit);
  ro.observe(frameBox);

  v.replaceChildren(h('div.editor',
    h('div.ed-l.scroll', h('div.row', { style: { justifyContent: 'space-between' } }, picker, status), h('p.mute.small', { style: { margin: '-10px 0 0' } }, 'Edits save as a draft as you type. Visitors see them only when you publish.'), secBox, ...sets, faqBox, ...listBoxes,
      h('fieldset', h('legend', 'Version history'), verBox),
      h('a.btn.ghost', { href: data.page.path, target: '_blank', rel: 'noopener', style: { alignSelf: 'flex-start' } }, svg('M14 4h6v6M20 4l-9 9M18 14v6H4V6h6', 15), 'Open the live page')),
    h('div.ed-r', h('div.ed-bar', h('span.mute.bold', 'Live preview'), h('div.segs', { role: 'group', 'aria-label': 'Preview size' }, segD, segP)), frameBox)));
  fit();
  showBar();
}

// ================================================================ photos & music
export async function mediaView(v, _a, params) {
  const tab = params.get('tab') === 'music' ? 'music' : 'photos';
  const tabs = h('div.tabs-u', { role: 'tablist', 'aria-label': 'Media type' },
    h('a.tabb', { href: '#/media', role: 'tab', 'aria-selected': String(tab === 'photos') }, 'Photos'),
    h('a.tabb', { href: '#/media?tab=music', role: 'tab', 'aria-selected': String(tab === 'music') }, 'Music'));
  const upInput = h('input', { type: 'file', accept: tab === 'music' ? 'audio/mpeg,audio/mp4,.mp3,.m4a' : 'image/jpeg,image/png,image/webp,image/gif', multiple: tab === 'photos', hidden: true });
  const upBtn = h('button.btn.pri', { type: 'button', onclick: () => upInput.click() }, svg(ICON.upload, 15, 2.2), tab === 'music' ? 'Upload track' : 'Upload photos');
  const body = h('div.col', { style: { gap: '16px' } });
  v.replaceChildren(h('div.page', h('div.page-hd', h('h1', 'Photos & music'), h('div.acts', upBtn, upInput)), tabs, body));
  if (tab === 'photos') {
    upInput.onchange = () => act(upBtn, async () => { for (const f of upInput.files) await uploadPhoto(f); }, 'Uploaded to the library. Pick it for a slot below.');
    return photos(body);
  }
  upInput.onchange = async () => {
    const f = upInput.files[0];
    if (!f) return;
    if (f.size > 8 * 1024 * 1024) return toast('That track is over 8 MB. Export a smaller MP3 (128 kbps is plenty).', { err: true });
    if (f.size > 5 * 1024 * 1024 && !(await confirmDlg('This track is over 5 MB', 'Phones on slow data will wait for it. Keep going anyway?', { ok: 'Upload anyway' }))) return;
    const dur = await new Promise((res) => { const a = new Audio(); a.preload = 'metadata'; a.onloadedmetadata = () => res(a.duration); a.onerror = () => res(0); a.src = URL.createObjectURL(f); });
    await act(upBtn, async () => {
      const r = await fetch('/api/studio/music', { method: 'POST', body: f, headers: { 'Content-Type': f.type || (f.name.endsWith('.m4a') ? 'audio/mp4' : 'audio/mpeg'), 'X-Name': encodeURIComponent(f.name), 'X-Duration': String(Math.round(dur || 0)) } });
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'upload failed');
    }, 'Track uploaded');
    reroute();
  };
  return music(body);
}

async function photos(body) {
  S.boot = await api('/api/studio/bootstrap');
  const { slots } = S.boot.registry;
  const cfg = S.boot.config;
  const PAGE = { ay: 'Home', home: 'Dwell in the Light', everywhere: 'Everywhere' };
  const entries = Object.entries(slots);
  const noAlt = entries.filter(([k]) => cfg.slots[k] && !String(cfg.slots[k].alt || '').trim()).length;
  const empty = entries.filter(([k]) => !cfg.slots[k]);
  const listMissing = Object.values(cfg.lists).flat().filter((x) => x.media && !String(x.alt || '').trim()).length;
  body.append(h('div.row', noAlt ? h('span.chip.warn', `${noAlt} photo${noAlt > 1 ? 's need' : ' needs'} a description`) : null, empty.length ? h('span.chip.warn', `${empty.length} slot${empty.length > 1 ? 's are' : ' is'} empty`) : null, listMissing ? h('a.chip.warn', { href: '#/pages/home' }, `${listMissing} team or lookbook photo${listMissing > 1 ? 's' : ''} need a description · edit in Pages`) : null, !noAlt && !empty.length && !listMissing ? h('span.chip.okc', 'Every slot has a photo and a description') : null));
  const grid = h('div.ph-grid');
  for (const [k, s] of entries) {
    const cur = cfg.slots[k];
    const card = h('figure.ph.panel');
    const draw = () => {
      const c = cfg.slots[k];
      card.replaceChildren(
        h('div.ph-img', c ? h('img', { src: img(c.media), alt: c.alt || '' }) : h('button.btn', { type: 'button', onclick: () => edit() }, 'Add photo', h('span.mute.xs', k === 'logo' ? 'PNG or SVG' : 'JPG, PNG or WebP'))),
        h('figcaption', h('span.bold', s.label), h('span.mute.xs', PAGE[s.page] || s.page), c && !String(c.alt || '').trim() ? h('span.chip.warn', { style: { alignSelf: 'flex-start' } }, 'Add description') : c ? h('span.mute.xs.ell', c.alt) : null,
          h('div.ph-acts', h('button.btn.sm', { type: 'button', onclick: () => edit() }, c ? 'Edit' : 'Choose'))));
    };
    const edit = () => {
      const c = cfg.slots[k];
      const alt = h('input', { type: 'text', maxlength: 140, value: c?.alt || '', placeholder: 'What’s in the photo, in a few words' });
      let media = c?.media || null;
      const pic = h('div', { style: { aspectRatio: '4/3', background: 'var(--soft)', borderRadius: '10px', overflow: 'hidden' } });
      const drawPic = () => pic.replaceChildren(media ? h('img', { src: img(media, 960), alt: '', style: { width: '100%', height: '100%', objectFit: 'cover' } }) : h('div.empty', 'No photo'));
      drawPic();
      const save = h('button.btn.pri', { type: 'button' }, 'Save, goes live now');
      const d = h('dialog', h('h2', s.label), pic,
        h('div.row', h('button.btn', { type: 'button', onclick: async () => { const id = await pickMedia(`Photo for ${s.label}`); if (id) { media = id; drawPic(); } } }, 'Replace photo'), c ? h('button.btn.danger', { type: 'button', onclick: async () => { if (await confirmDlg('Remove this photo?', `“${s.label}” will show no photo until you pick a new one.`, { danger: true, ok: 'Remove' })) { await act(null, () => api('/api/studio/slot', { method: 'PUT', body: { slot: k, media: null } }), 'Photo removed'); delete cfg.slots[k]; d.close(); draw(); } } }, 'Remove') : null),
        field('Description (for screen readers)', alt, 'Shows if the photo can’t load, too.'), h('div.row', save, h('button.btn', { type: 'button', onclick: () => d.close() }, 'Cancel')));
      save.onclick = () => act(save, async () => {
        if (!media) throw new Error('Pick a photo first');
        await api('/api/studio/slot', { method: 'PUT', body: { slot: k, media, alt: alt.value } });
        cfg.slots[k] = { media, alt: alt.value };
        d.close();
        draw();
      }, 'Photo is live');
      d.addEventListener('close', () => d.remove());
      document.body.append(d);
      d.showModal();
    };
    draw();
    void cur;
    grid.append(card);
  }
  body.append(grid, h('p.mute.small', 'Photos for serving teams and the lookbook live in Pages › Home. Shop drop photos live in each drop.'));
}

async function music(body) {
  const r = await api('/api/studio/music');
  const canEdit = S.boot.caps.site;
  let playing = null;
  const lib = h('section.panel', { 'aria-labelledby': 'lib', style: { overflow: 'hidden' } },
    h('div.row', { style: { justifyContent: 'space-between', padding: '16px 18px' } }, h('h2#lib', 'Track library'), h('span.mute.small', 'Keep each track under 5 MB so phones load fast')),
    r.tracks.length ? r.tracks.map((t) => {
      const play = h('button.ico', { type: 'button', 'aria-label': `Play ${t.name}`, style: { background: 'var(--soft)', color: 'var(--ink)' } }, svg(ICON.play, 14));
      play.onclick = () => {
        if (playing?.t === t) {
          playing.a.pause();
          playing = null;
          play.replaceChildren(svg(ICON.play, 14));
          return;
        }
        playing?.a.pause();
        playing?.btn.replaceChildren(svg(ICON.play, 14));
        const a = new Audio('/music/' + t.id);
        a.play().catch(() => {});
        playing = { t, a, btn: play };
        play.replaceChildren(svg(ICON.pause, 14));
      };
      const mb = (t.bytes / 1048576).toFixed(1);
      const dur = t.duration_s ? `${Math.floor(t.duration_s / 60)}:${String(t.duration_s % 60).padStart(2, '0')} · ` : '';
      return h('div.todo-row', { style: { padding: '12px 18px' } }, play, h('div', { style: { flex: 1, minWidth: 0 } }, h('div.bold.ell', t.name), h('div.mute.small.num', `${dur}${mb} MB`)), t.bytes > 5 * 1048576 ? h('span.chip.warn', 'Over 5 MB') : null,
        canEdit ? h('button.ico', { type: 'button', 'aria-label': `Delete ${t.name}`, onclick: async () => { if (await confirmDlg(`Delete “${t.name}”?`, 'Pages using it go quiet.', { danger: true, ok: 'Delete' })) { await act(null, () => api('/api/studio/music/' + t.id, { method: 'DELETE' }), 'Track deleted'); reroute(); } } }, svg(ICON.trash, 16)) : null);
    }) : h('div.empty', 'No tracks yet. Upload an MP3 or M4A you own or have a licence for.'));
  const on = h('button.sw', { type: 'button', role: 'switch', 'aria-checked': String(r.on), 'aria-label': 'Music on the site' }, h('span'));
  on.onclick = () => act(on, async () => {
    const to = on.getAttribute('aria-checked') !== 'true';
    await api('/api/studio/music/on', { method: 'PUT', body: { on: to } });
    on.setAttribute('aria-checked', String(to));
  }, 'Saved');
  const first = r.pages.find((p) => p.track_id) || r.pages[0];
  const vol = h('input', { type: 'range', min: 0, max: 100, value: first.volume });
  const volL = h('span', `Volume · ${first.volume}%`);
  const loop = h('input', { type: 'checkbox', checked: !!first.loop });
  const selects = r.pages.map((p) => {
    const s = h('select', { 'aria-label': `Track for ${p.label}` }, h('option', { value: '' }, 'No music'), r.tracks.map((t) => h('option', { value: t.id, selected: t.id === p.track_id }, t.name)));
    s.onchange = () => savePage(p, s.value);
    return h('label.lbl', { style: { flexDirection: 'row', alignItems: 'center', gap: '12px' } }, h('span', { style: { width: '120px', fontSize: '14px' } }, p.label), s);
  });
  const savePage = (p, track) => act(null, async () => {
    p.track_id = track || null;
    await api('/api/studio/music/page', { method: 'PUT', body: { page: p.page, track_id: p.track_id, volume: +vol.value, loop: loop.checked } });
  }, 'Saved');
  const saveAll = () => act(null, () => Promise.all(r.pages.map((p) => api('/api/studio/music/page', { method: 'PUT', body: { page: p.page, track_id: p.track_id, volume: +vol.value, loop: loop.checked } }))), 'Saved');
  vol.oninput = () => (volL.textContent = `Volume · ${vol.value}%`);
  vol.onchange = saveAll;
  loop.onchange = saveAll;
  const settings = h('section.panel', { 'aria-labelledby': 'pm', style: { padding: '18px', display: 'flex', flexDirection: 'column', gap: '16px' } },
    h('div.row', { style: { justifyContent: 'space-between' } }, h('h2#pm', 'Music on the site'), on),
    h('p.mute.small', { style: { margin: 0 } }, 'Visitors always start muted and tap the sound button to listen. Browsers block music that plays by itself.'),
    selects, h('label.lbl', volL, vol), h('label.check', loop, 'Loop the track'));
  if (!canEdit) for (const el of settings.querySelectorAll('select,input,button')) el.disabled = true;
  body.append(h('div.grid2', { style: { display: 'grid', gridTemplateColumns: 'minmax(0,1.2fr) minmax(0,1fr)', gap: '20px', alignItems: 'start' } }, lib, settings));
}

// ================================================================ QR codes
export async function qrView(v, [sel]) {
  const r = await api('/api/studio/qr');
  const host = r.origin.replace(/^https?:\/\//, '');
  const COLS = 'minmax(0,1.2fr) 150px minmax(0,1fr) 70px 110px';
  const cur = sel === 'new' ? null : r.qrs.find((x) => String(x.id) === sel) || r.qrs[0];
  const PRESETS = [['/', 'Home'], ['/ditl', 'Dwell in the Light'], ['/register', 'Register'], ['/aboveall', 'aboveall'], ['/serve', 'Serve sign-up']];
  const rows = r.qrs.map((q) => h('a.trow', { href: '#/qr/' + q.id, 'aria-current': String(cur?.id === q.id) }, h('div.tbl', { style: { gridTemplateColumns: COLS, opacity: q.archived_at ? 0.55 : 1 } },
    h('span.bold', q.label, q.archived_at ? h('span.chip.neu', { style: { marginLeft: '6px' } }, 'Archived') : null), h('span.num.mute', '/q/' + q.slug), h('span.ell', q.target), h('span.num.bold', String(q.scans)), h('span.mute', q.last_scan ? fmtTime(q.last_scan).slice(5) : 'Never'))));
  const label = h('input', { type: 'text', maxlength: 80, value: cur?.label || '', placeholder: 'Poster 02 · school gate' });
  const slug = h('input', { type: 'text', maxlength: 32, value: cur?.slug || '', disabled: !!cur, placeholder: 'leave empty for a random one' });
  const isPreset = !cur || PRESETS.some(([p]) => p === cur.target);
  const dest = h('select', PRESETS.map(([p, l]) => h('option', { value: p, selected: cur?.target === p }, `${l} (${p})`)), h('option', { value: 'other', selected: !isPreset }, 'Other link…'));
  const other = h('input', { type: 'url', placeholder: 'https://… or /aboveall/drop-name', value: isPreset ? '' : cur.target, hidden: isPreset });
  dest.onchange = () => (other.hidden = dest.value !== 'other');
  const target = () => (dest.value === 'other' ? other.value : dest.value);
  const save = h('button.btn.pri', { type: 'button' }, cur ? 'Save' : 'Create QR code');
  save.onclick = () => act(save, async () => {
    if (cur) await api('/api/studio/qr/' + cur.id, { method: 'PUT', body: { label: label.value, target: target() } });
    else {
      const x = await api('/api/studio/qr', { method: 'POST', body: { label: label.value, slug: slug.value, target: target() } });
      location.hash = '#/qr/' + x.id;
      return;
    }
    reroute();
  }, cur ? 'Saved. The printed code now goes to the new place' : 'QR code created');
  let side;
  if (cur) {
    const src = `/api/studio/qr/${cur.id}.svg?v=${encodeURIComponent(cur.target)}`;
    const png = h('button.btn', { type: 'button', style: { flex: 1 } }, 'Download PNG');
    png.onclick = () => act(png, async () => {
      const svgText = await fetch(src).then((x) => x.text());
      const im = new Image();
      im.src = URL.createObjectURL(new Blob([svgText], { type: 'image/svg+xml' }));
      await im.decode();
      const c = document.createElement('canvas');
      c.width = 1600;
      c.height = Math.round((1600 * im.naturalHeight) / im.naturalWidth) || 1700;
      const g = c.getContext('2d');
      g.imageSmoothingEnabled = false;
      g.drawImage(im, 0, 0, c.width, c.height);
      const a = h('a', { href: c.toDataURL('image/png'), download: `qr-${cur.slug}.png` });
      document.body.append(a);
      a.click();
      a.remove();
    });
    const arch = h('button.btn.ghost.sm', { type: 'button', onclick: (e) => act(e.currentTarget, async () => { await api('/api/studio/qr/' + cur.id, { method: 'PUT', body: { archived: !cur.archived_at } }); reroute(); }, cur.archived_at ? 'Restored' : 'Archived. Scans now go to the home page') }, cur.archived_at ? 'Restore' : 'Archive');
    side = [h('div.qr-prev', h('img', { src, alt: `QR code for ${cur.label}` })), h('div.mute.small.num', { style: { textAlign: 'center' } }, `${host}/q/${cur.slug} · ${cur.scans} scan${cur.scans === 1 ? '' : 's'}`),
      field('Label (only the team sees this)', label), field('Goes to', dest), other, h('div.row', save, arch), h('div.row', h('a.btn', { href: src, download: `qr-${cur.slug}.svg`, style: { flex: 1 } }, 'Download SVG'), png)];
  } else side = [h('h2', 'New QR code'), field('Label (only the team sees this)', label), field('Short link', slug, `${host}/q/…`), field('Goes to', dest), other, save];
  v.replaceChildren(h('div.page',
    h('div.page-hd', h('h1', 'QR codes'), h('span.mute', 'Print once, change where it points any time.'), h('div.acts', h('a.btn.pri', { href: '#/qr/new' }, svg(ICON.plus, 14, 2.4), 'New QR code'))),
    h('div.grid2', { style: { display: 'grid', gridTemplateColumns: 'minmax(0,1fr) 340px', gap: '20px', alignItems: 'start' } },
      h('div.panel.cards', { style: { overflow: 'hidden' } }, h('div.tbl.th', { style: { gridTemplateColumns: COLS } }, h('span', 'Label'), h('span', 'Short link'), h('span', 'Goes to'), h('span', 'Scans'), h('span', 'Last scan')), rows.length ? rows : h('div.empty', 'No QR codes yet.')),
      h('aside.panel', { style: { padding: '18px', display: 'flex', flexDirection: 'column', gap: '12px' } }, side, h('p.mute.xs', { style: { margin: 0 } }, 'Each printed code has its own short link, so scans count per poster. Changing “Goes to” doesn’t need a reprint. Scans store no personal data.')))));
}

// ================================================================ look (colours, effects, sections)
export async function lookView(v) {
  S.boot = await api('/api/studio/bootstrap');
  const reg = S.boot.registry.theme;
  const cur = S.boot.config.theme;
  const inputs = {};
  const sw = Object.entries(reg.colors).map(([k, [label]]) => {
    const t = h('span.mute.num.xs', cur.colors[k]);
    const c = h('input', { type: 'color', value: cur.colors[k], 'aria-label': label });
    c.oninput = () => (t.textContent = c.value.toUpperCase());
    inputs[k] = c;
    return h('label', { style: { display: 'flex', alignItems: 'center', gap: '10px' } }, c, h('span', { style: { display: 'flex', flexDirection: 'column', lineHeight: 1.25 } }, h('span.bold', label.charAt(0).toUpperCase() + label.slice(1)), t));
  });
  const fx = {};
  const fxRows = Object.entries(reg.effects).map(([k, [label]]) => {
    const s = h('button.sw', { type: 'button', role: 'switch', 'aria-checked': String(cur.effects[k]), 'aria-label': label, onclick: () => s.setAttribute('aria-checked', String(s.getAttribute('aria-checked') !== 'true')) }, h('span'));
    fx[k] = s;
    return h('div.row', { style: { justifyContent: 'space-between' } }, h('span', label.charAt(0).toUpperCase() + label.slice(1)), s);
  });
  const save = h('button.btn.pri', { type: 'button' }, 'Save look');
  save.onclick = () => act(save, () => api('/api/studio/theme', { method: 'PUT', body: { colors: Object.fromEntries(Object.entries(inputs).map(([k, i]) => [k, i.value.toUpperCase()])), effects: Object.fromEntries(Object.entries(fx).map(([k, s]) => [k, s.getAttribute('aria-checked') === 'true'])) } }), 'Saved. Open the event page to see it');
  const reset = h('button.btn.ghost', { type: 'button' }, 'Reset to DITL defaults');
  reset.onclick = async () => {
    if (!(await confirmDlg('Reset colours and effects?', 'Everything goes back to the original Dwell in the Light look.'))) return;
    await act(reset, () => api('/api/studio/theme', { method: 'DELETE' }), 'Reset');
    reroute();
  };
  // sections: show / hide / reorder
  const SEC_NAME = { ay: 'Home sections', home: 'Dwell in the Light slides', shop: 'Shop home' };
  const secs = Object.entries(S.boot.registry.sections).filter(([pg]) => (pg === 'shop' ? S.boot.caps.shop : S.boot.caps.site) && pg !== 'ay').map(([pg, list]) => {
    const st = S.boot.config.sections[pg];
    const order = [...st.order];
    const hidden = new Set(st.hidden);
    const label = Object.fromEntries(list);
    const box = h('div.q-list');
    const draw = () => box.replaceChildren(...order.map((id, k) => h('div.q-item', { style: { gridTemplateColumns: '1fr auto', cursor: 'default' } },
      h('label.check', h('input', { type: 'checkbox', checked: !hidden.has(id), onchange: (e) => (e.target.checked ? hidden.delete(id) : hidden.add(id)) }), label[id]),
      h('div.row', { style: { gap: '2px' } }, h('button.ico', { type: 'button', disabled: k === 0, 'aria-label': `Move ${label[id]} up`, onclick: () => { [order[k - 1], order[k]] = [order[k], order[k - 1]]; draw(); } }, svg(ICON.up, 16)), h('button.ico', { type: 'button', disabled: k === order.length - 1, 'aria-label': `Move ${label[id]} down`, onclick: () => { [order[k + 1], order[k]] = [order[k], order[k + 1]]; draw(); } }, svg(ICON.down, 16))))));
    draw();
    const b = h('button.btn', { type: 'button' }, 'Save');
    b.onclick = () => act(b, () => api(`/api/studio/sections/${pg}`, { method: 'PUT', body: { order, hidden: [...hidden] } }), 'Saved');
    return h('section.panel', { style: { padding: '18px', display: 'flex', flexDirection: 'column', gap: '12px' } }, h('h2', SEC_NAME[pg] || pg), box, h('div.row', b));
  });
  v.replaceChildren(h('div.page', { style: { maxWidth: '1100px' } },
    h('div.page-hd', h('h1', 'Look of the event pages'), h('div.acts', reset, save)),
    h('p.lead', 'Colours and effects for Dwell in the Light, the register form, passes and the shop. The community home keeps its own fixed look.'),
    h('div.grid2', { style: { display: 'grid', gridTemplateColumns: 'minmax(0,1fr) 380px', gap: '20px', alignItems: 'start' } },
      h('section.panel', { style: { padding: '18px', display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(200px,1fr))', gap: '14px' } }, sw),
      h('section.panel', { style: { padding: '18px', display: 'flex', flexDirection: 'column', gap: '14px' } }, h('h2', 'Effects'), fxRows)),
    secs.length ? h('div.grid', { style: { gridTemplateColumns: 'repeat(auto-fill,minmax(320px,1fr))' } }, secs) : null));
}
