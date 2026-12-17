// Event group: Registrations (+ serve sign-ups), Form (registration + serve), Door scanner.
import { S, h, api, act, toast, confirmDlg, field, download, fmtTime } from './ui.js';
import { svg, ICON } from './app.js';
import { attendeeCsv, attendeeFilename } from '../shared/export.js';
import { answerText, live as liveQs, communityQuestion, optionsOf, optionLabel } from '../shared/form.js';
import { formatPhone, waLink } from '../shared/phone.js';

const ago = (ms) => {
  if (!ms) return '';
  const m = Math.round((Date.now() - ms) / 60000);
  if (m < 1) return 'Just now';
  if (m < 60) return `${m} min ago`;
  const hr = Math.round(m / 60);
  if (hr < 24) return `${hr} h ago`;
  const d = Math.round(hr / 24);
  return d === 1 ? 'Yesterday' : d < 7 ? `${d} days ago` : fmtTime(ms).slice(0, 10);
};

// ================================================================ registrations
export async function regView(v, [id]) {
  if (id === 'serve') return serveView(v);
  const r = await api('/api/studio/attendees');
  const regs = r.regs;
  const cur = r.current;
  const choiceQs = cur ? liveQs(cur).filter((q) => (q.type === 'single' || q.type === 'yesno') && !q.core) : [];
  const placeQ = cur ? liveQs(cur).find((q) => q.id === 'place') || liveQs(cur).find((q) => q.type === 'text' && !q.core) : null;
  let filter = 'all';
  let q = '';
  const FILTERS = [['all', 'All', () => true], ['not', 'Not checked in', (x) => !x.checked_in_at], ['in', 'Checked in', (x) => x.checked_in_at]];
  for (const cq of choiceQs) for (const o of (cq.type === 'yesno' ? [{ value: 'yes', label: 'yes' }, { value: 'no', label: 'no' }] : cq.options).concat(cq.other ? [{ value: 'other', label: 'other' }] : []))
    FILTERS.push([`${cq.id}=${o.value}`, `${cq.label.replace(/\?$/, '')}: ${o.label}`, (x) => x.answers[cq.id] === o.value]);
  const visibleRows = () => {
    const f = FILTERS.find((x) => x[0] === filter)[2];
    return regs.filter((x) => f(x) && (!q || [x.name, x.email, x.whatsapp, x.code, ...Object.values(x.answers).flat()].join(' ').toLowerCase().includes(q)));
  };
  const chip = h('span.chip.neu.num');
  const chips = h('div.row.chips-x', { role: 'group', 'aria-label': 'Filter' });
  const list = h('div');
  const pager = h('div.pager');
  const COLS = 'minmax(0,1.3fr) 190px minmax(0,1fr) 120px 150px';
  let page = 0;
  const PER = 50;
  const draw = () => {
    chip.textContent = `${regs.length} registered · ${regs.filter((x) => x.checked_in_at).length} checked in`;
    chips.replaceChildren(...FILTERS.map(([k, label, fn]) => h('button.chip', { type: 'button', 'aria-pressed': String(filter === k), onclick: () => { filter = k; page = 0; draw(); } }, label, h('i', String(regs.filter(fn).length)))));
    const rows = visibleRows();
    const slice = rows.slice(page * PER, page * PER + PER);
    list.replaceChildren(...slice.map((x) => {
      const tog = h('button.btn.sm' + (x.checked_in_at ? '' : ''), { type: 'button', 'aria-pressed': String(!!x.checked_in_at), style: x.checked_in_at ? { background: 'var(--okBg)', color: 'var(--ok)', borderColor: 'transparent' } : {} }, x.checked_in_at ? `In · ${fmtTime(x.checked_in_at).slice(11)}` : 'Check in');
      tog.onclick = () => toggle(x, tog);
      return h('div.tbl', { style: { gridTemplateColumns: COLS } },
        h('span', h('button.trow.bold', { type: 'button', onclick: () => edit(x), style: { display: 'inline', width: 'auto' } }, x.name), h('div.mute.xs.ell', x.email)),
        h('span', x.whatsapp ? h('a.num', { href: waLink(x.whatsapp), target: '_blank', rel: 'noopener', style: { textDecoration: 'underline', textUnderlineOffset: '3px' } }, formatPhone(x.whatsapp)) : h('span.mute', '—')),
        h('span.mute.ell', placeQ ? answerText(placeQ, x.answers) : ''),
        h('span.mute', ago(x.registered_at)),
        h('span', tog));
    }));
    if (!rows.length) list.append(h('div.empty', regs.length ? 'No one matches that.' : 'No registrations yet. They show up here the moment someone registers.'));
    const pages = Math.max(1, Math.ceil(rows.length / PER));
    pager.replaceChildren(h('span', `Showing ${slice.length} of ${rows.length}`), h('div.row', h('button.btn', { type: 'button', disabled: page === 0, onclick: () => { page--; draw(); } }, 'Previous'), h('button.btn', { type: 'button', disabled: page >= pages - 1, onclick: () => { page++; draw(); } }, 'Next')));
  };
  const toggle = async (x, btn) => {
    const to = !x.checked_in_at;
    const res = await act(btn, () => api(`/api/studio/attendees/${x.id}/checkin`, { method: 'POST', body: { in: to } }));
    x.checked_in_at = res.checked_in_at;
    draw();
    toast(`${x.name} ${to ? 'checked in' : 'check-in undone'}`, {
      undo: async () => {
        const back = await act(null, () => api(`/api/studio/attendees/${x.id}/checkin`, { method: 'POST', body: { in: !to } }));
        x.checked_in_at = back.checked_in_at;
        draw();
      },
    });
  };
  const edit = (x) => editDialog(x, cur, r.versions, draw);
  const search = h('input', { type: 'search', placeholder: 'Name, school, email or number', 'aria-label': 'Search registrations' });
  search.addEventListener('input', () => { q = search.value.trim().toLowerCase(); page = 0; draw(); });
  const bulkBtn = S.boot.caps.bulk ? h('button.btn.pri', { type: 'button', onclick: () => bulkDialog(cur, () => regView(v, [])) }, 'Bulk Add') : null;
  const portalsBtn = (S.boot.caps.bulk || S.boot.caps.attendees) ? h('button.btn', { type: 'button', onclick: () => portalsDialog() }, 'QR Portals') : null;
  const exp = h('button.btn', { type: 'button' }, 'Export CSV');
  exp.onclick = () => {
    const rows = visibleRows();
    download(attendeeFilename(), attendeeCsv(cur, r.versions, rows));
    api('/api/studio/attendees/export-log', { method: 'POST', body: { rows: rows.length, filter: FILTERS.find((f) => f[0] === filter)[1] + (q ? ` + “${q}”` : '') } }).catch(() => {});
    toast(`Downloaded ${rows.length} rows`);
  };
  v.replaceChildren(h('div.page',
    h('div.page-hd', h('h1', 'Registrations'), chip, h('div.acts', bulkBtn, portalsBtn, exp, S.boot.caps.door ? h('a.btn', { href: '#/door' }, svg(ICON.scan, 16), 'Door scanner') : null)),
    tabsEvent('reg'),
    h('div.panel.cards', { style: { overflow: 'hidden' } },
      h('div.row', { style: { padding: '10px 12px' } }, h('div', { style: { flex: '1 1 260px' } }, search)),
      h('div', { style: { padding: '0 12px 10px', overflow: 'hidden' } }, chips),
      h('div.tbl.th', { style: { gridTemplateColumns: COLS } }, h('span', 'Name'), h('span', 'WhatsApp'), h('span', placeQ ? 'School / work' : ''), h('span', 'Registered'), h('span', 'Door')),
      list, pager),
    h('p.mute.small', 'Deleting everyone’s data lives in Team › Settings › Data.')));
  draw();
}

const tabsEvent = (cur) => h('div.segs', { role: 'group', 'aria-label': 'Who' },
  h('a.seg', { href: '#/reg', 'aria-pressed': String(cur === 'reg') }, 'Dwell in the Light'),
  h('a.seg', { href: '#/reg/serve', 'aria-pressed': String(cur === 'serve') }, 'Serve sign-ups'));

function editDialog(x, cur, versions, after) {
  const name = h('input', { type: 'text', maxlength: 120, value: x.name });
  const email = h('input', { type: 'email', maxlength: 120, value: x.email });
  const wa = h('input', { type: 'tel', maxlength: 24, value: x.whatsapp || '' });
  const ans = {};
  const allQs = [];
  const seen = new Set();
  for (const def of [cur, ...versions.slice().reverse()]) for (const qq of def?.questions || []) if (!qq.core && !seen.has(qq.id)) { seen.add(qq.id); allQs.push(qq); }
  const extra = allQs.filter((qq) => x.answers[qq.id] != null || !qq.retired).map((qq) => {
    const val = x.answers[qq.id];
    const i = h('input', { type: 'text', maxlength: 200, value: Array.isArray(val) ? val.join(', ') : val ?? '' });
    ans[qq.id] = [i, Array.isArray(val)];
    return field(qq.label + (qq.retired ? ' (removed question)' : ''), i, qq.type === 'single' || qq.type === 'multi' ? 'Stored value: ' + (qq.options || []).map((z) => z.value).join(' / ') + (qq.other ? ' / other' : '') : null);
  });
  const save = h('button.btn.pri', { type: 'submit' }, 'Save');
  const d = h('dialog', h('form', { method: 'dialog', class: 'col' }, h('h2', `Edit ${x.name}`), h('p.mute.small', `Pass code ${x.code} · registered ${fmtTime(x.registered_at)}`), field('Name', name), field('Email (the pass goes here)', email), field('WhatsApp', wa), extra, h('div.row', save, h('button.btn', { type: 'button', onclick: () => d.close() }, 'Cancel'))));
  d.querySelector('form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const answers = { ...x.answers };
    for (const [k, [i, arr]] of Object.entries(ans)) {
      const v2 = i.value.trim();
      if (!v2) delete answers[k];
      else answers[k] = arr ? v2.split(',').map((s) => s.trim()).filter(Boolean) : v2;
    }
    await act(save, () => api(`/api/studio/attendees/${x.id}`, { method: 'PUT', body: { name: name.value, email: email.value, whatsapp: wa.value, answers } }), 'Saved');
    Object.assign(x, { name: name.value.trim(), email: email.value.trim().toLowerCase(), whatsapp: wa.value.trim() || null, answers });
    d.close();
    after();
  });
  d.addEventListener('close', () => d.remove());
  document.body.append(d);
  d.showModal();
}

function bulkDialog(cur, after) {
  const q8 = communityQuestion(cur);
  if (!q8) {
    toast('The registration form has no community question yet. Add it in Form first.', { err: true, ms: 6000 });
    return;
  }
  const opts = optionsOf(q8);
  const multi = q8.type === 'multi';
  const emptyChoice = () => (multi ? [] : '');
  const state = {
    label: '',
    email: S.boot?.email || '',
    rows: [{ name: '', value: emptyChoice() }],
    step: 1,
  };
  const body = h('div.col');
  const dialog = h('dialog', { 'aria-label': 'Bulk add attendees', style: { maxWidth: '860px', width: 'calc(100vw - 32px)' } }, body);
  dialog.addEventListener('close', () => dialog.remove());

  const choiceText = (v) => (Array.isArray(v) ? v.map((x) => optionLabel(q8, x)).join('; ') : optionLabel(q8, v));
  const validChoice = (v) => (Array.isArray(v) ? v.length > 0 : !!v);

  function makeChoice(current, onChange, ariaLabel) {
    if (!multi) {
      const sel = h('select', { 'aria-label': ariaLabel }, h('option', { value: '' }, 'Choose…'), opts.map((o) => h('option', { value: o.value }, o.label)));
      sel.value = current || '';
      sel.onchange = () => onChange(sel.value);
      return { el: sel, get: () => sel.value };
    }
    const selected = new Set(Array.isArray(current) ? current : []);
    const boxes = opts.map((o) => {
      const cb = h('input', { type: 'checkbox', value: o.value, checked: selected.has(o.value) });
      cb.onchange = () => {
        if (cb.checked) selected.add(o.value);
        else selected.delete(o.value);
        onChange([...selected]);
      };
      return h('label', { style: { display: 'inline-flex', alignItems: 'center', gap: '4px', marginRight: '10px' } }, cb, o.label);
    });
    const el = h('div', { 'aria-label': ariaLabel }, boxes);
    return { el, get: () => [...selected] };
  }

  function drawStep1(message = '') {
    const labelInput = h('input', { type: 'text', maxlength: 120, value: state.label, placeholder: 'e.g. Pluit Cell Group / SMA 12 Youth' });
    labelInput.addEventListener('input', () => { state.label = labelInput.value; });
    const emailInput = h('input', { type: 'email', maxlength: 160, value: state.email, placeholder: 'name@email.com', required: true });
    emailInput.addEventListener('input', () => { state.email = emailInput.value; });
    const pasteArea = h('textarea', { rows: 3, placeholder: 'Paste names, one per line…', 'aria-label': 'Paste attendee names' });
    let allValue = emptyChoice();
    const applyControl = makeChoice(emptyChoice(), (v) => { allValue = v; }, `Apply ${q8.label} to all rows`);
    const rowsBox = h('div', { style: { maxHeight: '42vh', overflow: 'auto', display: 'flex', flexDirection: 'column', gap: '8px' } });

    const drawRows = () => {
      rowsBox.replaceChildren(...state.rows.map((row, i) => {
        const nameInput = h('input', { type: 'text', maxlength: 120, value: row.name, placeholder: 'Full name', 'aria-label': `Attendee ${i + 1} name`, required: true });
        nameInput.addEventListener('input', () => { row.name = nameInput.value; });
        const control = makeChoice(row.value, (v) => { row.value = v; }, `${q8.label} for attendee ${i + 1}`);
        return h('div.row', { style: { alignItems: 'flex-end', gap: '8px', padding: '8px', border: '1px solid var(--line, #ddd)', borderRadius: '8px' } },
          h('label.f', { style: { flex: '1 1 190px', margin: 0 } }, h('span', `Name ${i + 1}`), nameInput),
          h('div', { style: { flex: '1 1 240px' } }, h('span.mute.xs', { style: { display: 'block', marginBottom: '4px' } }, q8.label), control.el),
          h('button.btn.line.sm', { type: 'button', 'aria-label': `Remove attendee ${i + 1}`, onclick: () => { if (state.rows.length > 1) state.rows.splice(i, 1); else state.rows[0] = { name: '', value: emptyChoice() }; drawRows(); } }, 'Remove'));
      }));
    };
    const addRow = () => {
      if (state.rows.length >= 500) return toast('Keep a batch to 500 attendees or fewer', { err: true });
      state.rows.push({ name: '', value: emptyChoice() });
      drawRows();
    };
    const addPasted = () => {
      const names = pasteArea.value.split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
      if (!names.length) return toast('Paste at least one name first', { err: true });
      const room = 500 - state.rows.length;
      if (room <= 0) return toast('Keep a batch to 500 attendees or fewer', { err: true });
      const use = names.slice(0, room);
      if (state.rows.length === 1 && !state.rows[0].name && !validChoice(state.rows[0].value)) state.rows = use.map((name) => ({ name, value: emptyChoice() }));
      else state.rows.push(...use.map((name) => ({ name, value: emptyChoice() })));
      pasteArea.value = '';
      drawRows();
    };
    const applyAll = () => {
      if (!validChoice(allValue)) return toast(`Choose a ${q8.label} answer first`, { err: true });
      for (const row of state.rows) row.value = Array.isArray(allValue) ? [...allValue] : allValue;
      drawRows();
      toast(`Applied to all ${state.rows.length} rows`);
    };
    const next = h('button.btn.pri', { type: 'button' }, 'Next: Review');
    next.onclick = () => {
      state.email = state.email.trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(state.email)) return toast('Enter a valid shared delivery email', { err: true });
      if (!state.rows.length) return toast('Add at least one attendee', { err: true });
      for (let i = 0; i < state.rows.length; i++) {
        if (!state.rows[i].name.trim()) return toast(`Attendee ${i + 1}: enter a name`, { err: true });
        if (!validChoice(state.rows[i].value)) return toast(`Attendee ${i + 1}: choose ${q8.label}`, { err: true });
      }
      state.step = 2;
      drawStep2();
    };
    drawRows();
    body.replaceChildren(
      h('h2', 'Bulk Add Attendees'),
      h('p.mute.small', 'Register people without email or smartphone. Generates one phone-first QR Portal link (/b/...) and emails it to the shared delivery email.'),
      field('Batch label (optional)', labelInput, 'Shown at the top of the shareable QR Portal.'),
      field('Shared delivery email (required)', emailInput, 'One clean email with the QR Portal link and attendee list will be sent here.'),
      h('div.panel', { style: { padding: '12px', display: 'flex', flexDirection: 'column', gap: '10px' } },
        h('div.row', { style: { alignItems: 'flex-end', gap: '8px', flexWrap: 'wrap' } },
          h('label.f', { style: { flex: '1 1 260px', margin: 0 } }, h('span', 'Quick add: paste names, one per line'), pasteArea),
          h('button.btn', { type: 'button', onclick: addPasted }, 'Add names')),
        h('div.row', { style: { alignItems: 'flex-end', gap: '8px', flexWrap: 'wrap' } },
          h('div', { style: { flex: '1 1 280px' } }, h('span.mute.xs', { style: { display: 'block', marginBottom: '4px' } }, `Apply to all rows: ${q8.label}`), applyControl.el),
          h('button.btn.line', { type: 'button', onclick: applyAll }, 'Apply to all rows'))),
      h('div.row', { style: { justifyContent: 'space-between', alignItems: 'center' } }, h('b', `Attendees (${state.rows.length})`), h('button.btn.sm', { type: 'button', onclick: addRow }, '+ Add Row')),
      rowsBox,
      message ? h('p', { role: 'alert', style: { color: 'var(--err, #b42318)' } }, message) : null,
      h('div.row', { style: { justifyContent: 'flex-end', gap: '8px', marginTop: '12px' } },
        h('button.btn', { type: 'button', onclick: () => dialog.close() }, 'Cancel'),
        next));
  }

  function drawStep2() {
    const n = state.rows.length;
    const rows = state.rows.map((r, i) => h('tr',
      h('td', { style: { padding: '8px 6px', borderTop: '1px solid var(--line, #ddd)' } }, String(i + 1)),
      h('td', { style: { padding: '8px 6px', borderTop: '1px solid var(--line, #ddd)' } }, r.name.trim()),
      h('td', { style: { padding: '8px 6px', borderTop: '1px solid var(--line, #ddd)' } }, choiceText(r.value))));
    const back = h('button.btn', { type: 'button', onclick: () => { state.step = 1; drawStep1(); } }, 'Back / Edit');
    const confirm = h('button.btn.pri', { type: 'button' }, `Confirm & Register ${n} Attendees`);
    confirm.onclick = () => act(confirm, async () => {
      const res = await api('/api/studio/attendees/bulk', {
        method: 'POST',
        body: { label: state.label.trim() || undefined, sharedEmail: state.email.trim(), attendees: state.rows.map((r) => ({ name: r.name.trim(), community: r.value })) },
      });
      drawStep3(res);
      return res;
    }, `Registered ${n} attendees`).catch(() => {});
    body.replaceChildren(
      h('h2', 'Confirm Bulk Registration'),
      h('p.mute.small', 'Nothing has been saved or emailed yet. Check the details below before confirming.'),
      h('div.panel', { style: { padding: '12px', display: 'flex', flexDirection: 'column', gap: '4px' } },
        state.label.trim() ? h('div', h('b', 'Batch label: '), state.label.trim()) : null,
        h('div', h('b', 'Total attendees: '), String(n)),
        h('div', h('b', 'Shared delivery email: '), state.email.trim())),
      h('table', { style: { width: '100%', borderCollapse: 'collapse' } },
        h('thead', h('tr', h('th', { style: { textAlign: 'left', padding: '8px 6px' } }, '#'), h('th', { style: { textAlign: 'left', padding: '8px 6px' } }, 'Name'), h('th', { style: { textAlign: 'left', padding: '8px 6px' } }, q8.label))),
        h('tbody', rows)),
      h('div.row', { style: { justifyContent: 'flex-end', gap: '8px', marginTop: '12px' } }, back, confirm));
  }

  function drawStep3(res) {
    const urlInput = h('input', { type: 'text', readonly: true, value: res.portalUrl || '', onclick: (e) => e.currentTarget.select() });
    const copyBtn = h('button.btn.pri', {
      type: 'button',
      onclick: async () => {
        try {
          await navigator.clipboard.writeText(res.portalUrl);
          toast('Copied QR Portal link');
        } catch {
          urlInput.select();
        }
      },
    }, 'Copy Portal Link');
    const doneBtn = h('button.btn', {
      type: 'button',
      onclick: async () => {
        dialog.close();
        await after();
      },
    }, 'Done');
    body.replaceChildren(
      h('h2', `QR Portal Ready (${res.count} passes)`),
      h('p.mute.small', 'Share this link in WhatsApp or open it now. Because you are signed into Admin, you will see Admin Mode edit & .zip download tools automatically.'),
      field('Shareable QR Portal Link', urlInput),
      h('div.row', { style: { justifyContent: 'flex-end', gap: '8px', marginTop: '12px', flexWrap: 'wrap' } },
        h('a.btn', { href: res.portalUrl, target: '_blank', rel: 'noopener' }, 'Open QR Portal ↗'),
        copyBtn,
        doneBtn));
  }

  document.body.append(dialog);
  dialog.showModal();
  drawStep1();
}

async function portalsDialog() {
  const body = h('div.col', h('h2', 'QR Portals'), h('p.mute.small', 'Loading past bulk QR portals…'));
  const dialog = h('dialog', { 'aria-label': 'QR Portals', style: { maxWidth: '680px', width: 'calc(100vw - 32px)' } }, body);
  dialog.addEventListener('close', () => dialog.remove());
  document.body.append(dialog);
  dialog.showModal();
  try {
    const r = await api('/api/studio/attendees/batches');
    const list = r.batches || [];
    const rows = list.length
      ? list.map((b) => h('div.row', { style: { justifyContent: 'space-between', alignItems: 'center', gap: '10px', padding: '10px 12px', border: '1px solid var(--line, #ddd)', borderRadius: '8px', flexWrap: 'wrap' } },
          h('div', { style: { minWidth: 0, flex: '1 1 220px' } },
            h('div.bold', b.label || `Batch ${b.id}`, b.revoked ? h('span.chip.warn', { style: { marginLeft: '8px' } }, 'Revoked') : null),
            h('div.mute.xs', `${b.count} pass${b.count === 1 ? '' : 'es'} · ${fmtTime(b.created_at)}${b.created_by ? ' · ' + b.created_by : ''}`)),
          h('div.row', { style: { gap: '6px' } },
            h('button.btn.sm', {
              type: 'button',
              onclick: async () => {
                try {
                  await navigator.clipboard.writeText(b.portalUrl);
                  toast('Copied portal link');
                } catch {
                  prompt('Copy portal link:', b.portalUrl);
                }
              },
            }, 'Copy link'),
            h('a.btn.sm.pri', { href: b.portalUrl, target: '_blank', rel: 'noopener' }, 'Open ↗'))))
      : [h('div.empty', 'No bulk QR portals yet. Use Bulk Add to generate one.')];
    body.replaceChildren(
      h('div.row', { style: { justifyContent: 'space-between', alignItems: 'center' } }, h('h2', 'QR Portals'), h('button.btn.sm', { type: 'button', onclick: () => dialog.close() }, 'Close')),
      h('p.mute.small', 'Reopen or copy any past bulk registration QR portal link. Opening while signed in unlocks Admin Mode automatically.'),
      h('div.col', { style: { gap: '8px', maxHeight: '55vh', overflow: 'auto' } }, rows));
  } catch (err) {
    body.replaceChildren(h('h2', 'QR Portals'), h('p', err.message), h('button.btn', { type: 'button', onclick: () => dialog.close() }, 'Close'));
  }
}

async function serveView(v) {
  const r = await api('/api/studio/serve-signups');
  const f = await api('/api/studio/form?form=serve');
  const def = (f.published || f.draft)?.definition;
  const teamQ = def?.questions.find((q) => q.id === 'team');
  const COLS = 'minmax(0,1.2fr) 190px minmax(0,1fr) 120px 150px';
  const list = h('div');
  const draw = () => list.replaceChildren(...(r.signups.length ? r.signups.map((x) => {
    const btn = h('button.btn.sm', { type: 'button', style: x.contacted_at ? { background: 'var(--okBg)', color: 'var(--ok)', borderColor: 'transparent' } : {} }, x.contacted_at ? 'Contacted' : 'Mark contacted');
    btn.onclick = () => act(btn, async () => {
      await api(`/api/studio/serve-signups/${x.id}/contacted`, { method: 'POST', body: { on: !x.contacted_at } });
      x.contacted_at = x.contacted_at ? null : Date.now();
      draw();
    });
    return h('div.tbl', { style: { gridTemplateColumns: COLS } }, h('span', h('b', x.name), h('div.mute.xs.ell', x.email)), h('span', h('a.num', { href: waLink(x.whatsapp), target: '_blank', rel: 'noopener', style: { textDecoration: 'underline', textUnderlineOffset: '3px' } }, formatPhone(x.whatsapp))), h('span.ell', teamQ ? answerText(teamQ, x.answers) : x.answers.team || ''), h('span.mute', ago(x.created_at)), h('span', btn));
  }) : [h('div.empty', 'No serve sign-ups yet. They come from “sign up to serve” on the home page.')]));
  draw();
  v.replaceChildren(h('div.page', h('div.page-hd', h('h1', 'Registrations'), h('span.chip.neu', `${r.signups.length} serve sign-ups`)), tabsEvent('serve'),
    h('div.panel.cards', { style: { overflow: 'hidden' } }, h('div.tbl.th', { style: { gridTemplateColumns: COLS } }, h('span', 'Name'), h('span', 'WhatsApp'), h('span', 'Team'), h('span', 'Signed up'), h('span', '')), list)));
}

// ================================================================ form (registration + serve)
export async function formWrap(v, [which]) {
  const form = which === 'serve' ? 'serve' : 'register';
  const { formView } = await import('./form.js');
  const head = [h('div.page-hd', h('h1', 'Form'), h('div.segs', { role: 'group', 'aria-label': 'Which form', style: { marginLeft: '8px' } },
    h('a.seg', { href: '#/form', 'aria-pressed': String(form === 'register') }, 'Registration'),
    h('a.seg', { href: '#/form/serve', 'aria-pressed': String(form === 'serve') }, 'Serve sign-up')))];
  await formView(v, form, head);
}

// ================================================================ door scanner
export async function doorView(v) {
  const r = S.boot.caps.attendees ? await api('/api/studio/attendees') : null;
  const scanned = r ? r.regs.filter((x) => x.checked_in_at).sort((a, b) => b.checked_in_at - a.checked_in_at) : [];
  const today = scanned.filter((x) => Date.now() - x.checked_in_at < 864e5).length;
  const { qrSvgString } = await import('./qr-local.js');
  const box = h('div', { style: { background: '#fff', borderRadius: '10px', padding: '12px' } });
  box.innerHTML = qrSvgString(location.origin + '/scan'); // generated locally from a fixed URL, no user text
  v.replaceChildren(h('div.page', { style: { maxWidth: '1000px' } },
    h('h1', 'Door scanner'),
    h('div.grid2', { style: { display: 'grid', gridTemplateColumns: '360px minmax(0,1fr)', gap: '20px', alignItems: 'start' } },
      h('section.panel', { style: { padding: '20px', display: 'flex', flexDirection: 'column', gap: '12px', alignItems: 'center', textAlign: 'center' } }, h('div', { style: { width: '220px' } }, box), h('b', 'Scan with a team phone to open the scanner'), h('span.mute.small', 'Only people with the door role can use it.'), h('a.btn.pri', { href: '/scan', target: '_blank', rel: 'noopener' }, svg(ICON.scan, 16), 'Open scanner on this device')),
      h('section.panel', { style: { overflow: 'hidden' } }, h('div.row', { style: { padding: '14px 16px', justifyContent: 'space-between' } }, h('h2', 'Recent scans'), h('span.mute', `Today: ${today}`)),
        scanned.length ? scanned.slice(0, 30).map((x) => h('div.todo-row', { style: { padding: '12px 16px' } }, h('span.bold', { style: { flex: 1 } }, x.name), h('span.mute.num', fmtTime(x.checked_in_at)))) : h('div.empty', r ? 'No one scanned in yet. Scans show here live on the 19th.' : 'Your role can scan at the door, but not see names.')))));
}
