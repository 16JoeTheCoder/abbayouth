// Event group: Registrations (+ serve sign-ups), Form (registration + serve), Door scanner.
import { S, h, api, act, toast, confirmDlg, field, download, fmtTime } from './ui.js';
import { svg, ICON } from './app.js';
import { attendeeCsv, attendeeFilename } from '../shared/export.js';
import { answerText, live as liveQs } from '../shared/form.js';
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
        h('span', h('a.num', { href: waLink(x.whatsapp), target: '_blank', rel: 'noopener', style: { textDecoration: 'underline', textUnderlineOffset: '3px' } }, formatPhone(x.whatsapp))),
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
  const exp = h('button.btn', { type: 'button' }, 'Export CSV');
  exp.onclick = () => {
    const rows = visibleRows();
    download(attendeeFilename(), attendeeCsv(cur, r.versions, rows));
    api('/api/studio/attendees/export-log', { method: 'POST', body: { rows: rows.length, filter: FILTERS.find((f) => f[0] === filter)[1] + (q ? ` + “${q}”` : '') } }).catch(() => {});
    toast(`Downloaded ${rows.length} rows`);
  };
  v.replaceChildren(h('div.page',
    h('div.page-hd', h('h1', 'Registrations'), chip, h('div.acts', exp, S.boot.caps.door ? h('a.btn.pri', { href: '#/door' }, svg(ICON.scan, 16), 'Door scanner') : null)),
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
  const wa = h('input', { type: 'tel', maxlength: 24, value: x.whatsapp });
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
    Object.assign(x, { name: name.value.trim(), email: email.value.trim().toLowerCase(), answers });
    d.close();
    after();
  });
  d.addEventListener('close', () => d.remove());
  document.body.append(d);
  d.showModal();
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
