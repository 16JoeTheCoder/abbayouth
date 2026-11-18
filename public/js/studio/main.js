// Studio shell: routes, nav by role, and the site views (media, content, theme, sections,
// attendees, settings, roles, audit). Form builder and shop live in their own modules.
import { S, h, api, act, toast, confirmDlg, field, textField, slotRow, download, fmtTime, pickMedia, img } from './ui.js';
import { attendeeCsv, attendeeFilename } from '../shared/export.js';
import { answerText, live as liveQs } from '../shared/form.js';

const view = document.getElementById('view');

const NAV = [
  ['', 'overview', null, 'home'],
  ['attendees', 'attendees', 'attendees', 'event'],
  ['form', 'form builder', 'form', 'event'],
  ['media', 'photos', 'site', 'site'],
  ['content', 'text', 'studio', 'site'],
  ['theme', 'colours + effects', 'site', 'site'],
  ['sections', 'sections', 'studio', 'site'],
  ['drops', 'drops', 'shop', 'shop'],
  ['orders', 'orders', 'shop', 'shop'],
  ['merch', 'merch table', 'shop', 'shop'],
  ['sales', 'on-site sales', 'shop', 'shop'],
  ['import', 'import / export', 'shop', 'shop'],
  ['settings', 'settings', 'shopSettings', 'team'],
  ['roles', 'roles', 'roles', 'team'],
  ['audit', 'activity log', 'audit', 'team'],
];
const allowed = (cap) => !cap || cap === 'studio' || S.boot.caps[cap] || (cap === 'shopSettings' && S.boot.caps.settings);

// act() already showed the error as a toast; don't also surface it as an uncaught rejection.
addEventListener('unhandledrejection', (e) => e.preventDefault());

async function boot() {
  try {
    S.boot = await api('/api/studio/bootstrap');
  } catch (e) {
    view.replaceChildren(h('h1', 'can’t open the studio'), h('p.lead', e.message), h('a.btn', { href: '/cdn-cgi/access/logout' }, 'sign in again'));
    return;
  }
  document.getElementById('who').textContent = `${S.boot.email} · ${S.boot.roles.join(', ')}`;
  const nav = document.getElementById('nav');
  let grp = null;
  for (const [path, label, cap, g] of NAV) {
    if (!allowed(cap)) continue;
    if (g !== grp && g !== 'home') nav.append(h('div.grp', g));
    grp = g;
    nav.append(h('a', { href: '#/' + path, 'data-p': path }, label));
  }
  addEventListener('hashchange', route);
  route();
}

const VIEWS = {
  '': overview,
  attendees,
  media,
  content,
  theme,
  sections,
  settings,
  roles,
  audit,
  form: async (v, a) => (await import('./form.js')).formView(v, a),
  drops: async (v, a) => (await import('./shop.js')).dropsView(v, a),
  orders: async (v, a) => (await import('./shop.js')).ordersView(v, a),
  merch: async (v, a) => (await import('./shop.js')).merchView(v, a),
  sales: async (v, a) => (await import('./shop.js')).salesView(v, a),
  import: async (v, a) => (await import('./shop.js')).importView(v, a),
};

async function route() {
  const [p, ...args] = location.hash.replace(/^#\/?/, '').split('/');
  const item = NAV.find((n) => n[0] === p);
  for (const a of document.querySelectorAll('#nav a')) a.setAttribute('aria-current', a.dataset.p === p ? 'page' : 'false');
  view.replaceChildren(h('p.muted', 'loading…'));
  if (!item || !allowed(item[2]) || !VIEWS[p]) {
    view.replaceChildren(h('h1', 'not here'), h('p.lead', 'This page isn’t available on your account.'));
    return;
  }
  try {
    await VIEWS[p](view, args);
  } catch (e) {
    view.replaceChildren(h('h1', 'that didn’t load'), h('p.lead', e.message || 'please try again'), h('button.btn', { type: 'button', onclick: route }, 'try again'));
  }
  view.focus({ preventScroll: true });
}

// ------------------------------------------------------------------ overview
async function overview(v) {
  const c = S.boot.caps;
  const tiles = h('div.tiles');
  const links = h('div.grid');
  v.replaceChildren(h('h1', 'hi, team'), h('p.lead', 'Everything on the site you can change lives here. Nothing you do here can break a page.'), tiles, links);
  if (c.attendees) {
    const r = await api('/api/studio/attendees');
    tiles.append(h('div.tile', h('span', 'registered'), h('b', String(r.regs.length))), h('div.tile', h('span', 'checked in'), h('b', String(r.regs.filter((x) => x.checked_in_at).length))));
  }
  if (c.shop) {
    const r = await api('/api/studio/orders?status=proof');
    tiles.append(h('div.tile', h('span', 'proofs to check'), h('b', String(r.counts.proof || 0))), h('div.tile', h('span', 'paid orders'), h('b', String((r.counts.paid || 0) + (r.counts.collected || 0)))));
  }
  const L = [['attendees', 'see who’s registered, check people in, export'], ['media', 'swap a photo'], ['content', 'edit the words on the site'], ['drops', 'create or edit a shop drop'], ['orders', 'approve payments'], ['merch', 'sell at the merch table']];
  for (const [p, t] of L) {
    const item = NAV.find((n) => n[0] === p);
    if (allowed(item[2])) links.append(h('a.box', { href: '#/' + p, style: { textDecoration: 'none', color: 'inherit' } }, h('b', item[1]), h('span.muted', t)));
  }
}

// ------------------------------------------------------------------ attendees
async function attendees(v) {
  const r = await api('/api/studio/attendees');
  const regs = r.regs;
  const cur = r.current;
  const choiceQs = cur ? liveQs(cur).filter((q) => (q.type === 'single' || q.type === 'yesno') && !q.core) : [];
  let filter = 'not';
  let q = '';
  const tiles = h('div.tiles');
  const chips = h('div.row.chips-scroll', { role: 'group', 'aria-label': 'filter' });
  const tbody = h('tbody');
  const shown = h('span.muted');
  const search = h('input', { type: 'search', placeholder: 'name, email, whatsapp, any answer', 'aria-label': 'search' });
  const FILTERS = [['all', 'all', () => true], ['in', 'checked in', (x) => x.checked_in_at], ['not', 'not yet', (x) => !x.checked_in_at]];
  for (const cq of choiceQs) for (const o of (cq.type === 'yesno' ? [{ value: 'yes', label: 'yes' }, { value: 'no', label: 'no' }] : cq.options).concat(cq.other ? [{ value: 'other', label: 'other' }] : []))
    FILTERS.push([`${cq.id}=${o.value}`, `${cq.label.replace(/\?$/, '')}: ${o.label}`, (x) => x.answers[cq.id] === o.value]);
  const match = (x) => {
    if (!q) return true;
    const hay = [x.name, x.email, x.whatsapp, x.code, ...Object.values(x.answers).flat()].join(' ').toLowerCase();
    return hay.includes(q);
  };
  const visibleRows = () => regs.filter((x) => FILTERS.find((f) => f[0] === filter)[2](x) && match(x));

  const draw = () => {
    tiles.replaceChildren(h('div.tile', h('span', 'registered'), h('b', String(regs.length))), h('div.tile', h('span', 'checked in'), h('b', String(regs.filter((x) => x.checked_in_at).length))), h('div.tile', h('span', 'not yet'), h('b', String(regs.filter((x) => !x.checked_in_at).length))));
    chips.replaceChildren(...FILTERS.map(([k, label, fn]) => h('button.chip', { type: 'button', 'aria-pressed': String(filter === k), onclick: () => { filter = k; draw(); } }, label, h('i', String(regs.filter(fn).length)))));
    const rows = visibleRows();
    shown.textContent = `showing ${rows.length} of ${regs.length}`;
    tbody.replaceChildren(...rows.slice(0, 500).map((x) => {
      const tog = h('button.btn.sm' + (x.checked_in_at ? '.line' : ''), { type: 'button' }, x.checked_in_at ? 'undo check-in' : 'check in');
      tog.onclick = () => toggle(x, tog);
      return h('tr',
        h('td', h('div.data', x.name), h('div.muted.data', x.email)),
        h('td.data', x.whatsapp),
        h('td.data', cur ? liveQs(cur).filter((qq) => !qq.core).slice(0, 3).map((qq) => answerText(qq, x.answers)).filter(Boolean).join(' · ') : ''),
        h('td', h('span.st-pill' + (x.checked_in_at ? '.in' : ''), x.checked_in_at ? `in ${fmtTime(x.checked_in_at).slice(11)}` : 'not yet')),
        h('td', h('div.row', tog, h('button.btn.line.sm', { type: 'button', onclick: () => edit(x) }, 'edit'))));
    }));
    if (!rows.length) tbody.append(h('tr', h('td', { colspan: 5, class: 'muted' }, 'no one matches that')));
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
  const edit = (x) => {
    const name = h('input', { type: 'text', maxlength: 120 });
    name.value = x.name;
    const email = h('input', { type: 'email', maxlength: 120 });
    email.value = x.email;
    const wa = h('input', { type: 'tel', maxlength: 24 });
    wa.value = x.whatsapp;
    const ans = {};
    const allQs = [];
    const seen = new Set();
    for (const def of [cur, ...r.versions.slice().reverse()]) for (const qq of def?.questions || []) if (!qq.core && !seen.has(qq.id)) { seen.add(qq.id); allQs.push(qq); }
    const extra = allQs.filter((qq) => x.answers[qq.id] != null || !qq.retired).map((qq) => {
      const i = h('input', { type: 'text', maxlength: 200 });
      const val = x.answers[qq.id];
      i.value = Array.isArray(val) ? val.join(', ') : val ?? '';
      ans[qq.id] = [i, Array.isArray(val)];
      const o = x.answers[qq.id + '.other'];
      const out = [field(qq.label + (qq.retired ? ' (removed question)' : ''), i, qq.type === 'single' || qq.type === 'multi' ? 'stored value: ' + (qq.options || []).map((z) => z.value).join(' / ') + (qq.other ? ' / other' : '') : null)];
      if (o != null) {
        const oi = h('input', { type: 'text', maxlength: 200 });
        oi.value = o;
        ans[qq.id + '.other'] = [oi, false];
        out.push(field(qq.label + ' (other)', oi));
      }
      return out;
    });
    const save = h('button.btn', { type: 'submit' }, 'save');
    const d = h('dialog', h('form', { method: 'dialog', class: 'col' }, h('h2', `edit ${x.name}`), field('name', name), field('email (the pass goes here)', email), field('whatsapp', wa), extra, h('div.row', save, h('button.btn.line', { type: 'button', onclick: () => d.close() }, 'cancel'))));
    d.querySelector('form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const answers = { ...x.answers };
      for (const [k, [i, arr]] of Object.entries(ans)) {
        const v2 = i.value.trim();
        if (!v2) delete answers[k];
        else answers[k] = arr ? v2.split(',').map((s) => s.trim()).filter(Boolean) : v2;
      }
      await act(save, () => api(`/api/studio/attendees/${x.id}`, { method: 'PUT', body: { name: name.value, email: email.value, whatsapp: wa.value, answers } }), 'saved');
      Object.assign(x, { name: name.value.trim(), email: email.value.trim().toLowerCase(), whatsapp: wa.value, answers });
      d.close();
      draw();
    });
    d.addEventListener('close', () => d.remove());
    document.body.append(d);
    d.showModal();
  };
  search.addEventListener('input', () => { q = search.value.trim().toLowerCase(); draw(); });

  const exp = h('button.btn', { type: 'button' }, 'export csv');
  exp.onclick = () => {
    const rows = visibleRows();
    const csv = attendeeCsv(cur, r.versions, rows);
    const label = FILTERS.find((f) => f[0] === filter)[1] + (q ? ` + “${q}”` : '');
    const ta = h('textarea', { readonly: true, rows: 9, wrap: 'off', 'aria-label': 'csv preview', style: { fontFamily: 'ui-monospace, Menlo, Consolas, monospace', fontSize: '13px' } });
    ta.value = csv.slice(1, 4000);
    const d = h('dialog', h('h2', 'export csv'), h('p.muted', `${rows.length} rows · filter: ${label}`), ta,
      h('div.row', { style: { marginTop: '12px' } },
        h('button.btn', { type: 'button', onclick: () => { download(attendeeFilename(), csv); quietLog(rows.length, label); } }, 'download .csv'),
        h('button.btn.line', { type: 'button', onclick: async (e) => { await navigator.clipboard.writeText(csv.slice(1)); e.currentTarget.textContent = 'copied'; quietLog(rows.length, label); } }, 'copy csv'),
        h('button.btn.line', { type: 'button', onclick: () => d.close() }, 'close')),
      h('p.muted', 'UTF-8 with BOM so Excel reads names correctly. Times are 24-hour, Jakarta time. Exports exactly what the current filter and search show.'));
    d.addEventListener('close', () => d.remove());
    document.body.append(d);
    d.showModal();
  };
  const quietLog = (rows, filterLabel) => api('/api/studio/attendees/export-log', { method: 'POST', body: { rows, filter: filterLabel } }).catch(() => {});

  const head = h('div.row', { style: { justifyContent: 'space-between' } }, h('div', h('h1', 'attendees'), h('p.muted', 'dwell in the light · default filter is “not yet” for door use')), h('div.row', h('a.btn.line', { href: '/scan' }, 'open door scanner'), exp));
  const nodes = [head, tiles, h('div.row', { style: { margin: '8px 0 12px' } }, h('div', { style: { flex: '1 1 260px' } }, search)), chips, h('div.tablewrap', { style: { marginTop: '12px' } }, h('table', h('thead', h('tr', h('th', 'name'), h('th', 'whatsapp'), h('th', 'answers'), h('th', 'status'), h('th', ''))), tbody)), shown];
  if (S.boot.caps.purge) nodes.push(purgeBox(regs.length));
  v.replaceChildren(...nodes);
  draw();
}

function purgeBox(n) {
  const dl = h('a.btn.line', { href: '/api/studio/attendees/export.csv' }, '1. download full export');
  const del = h('button.btn.danger', { type: 'button' }, '2. delete all registrations');
  del.onclick = async () => {
    if (!(await confirmDlg('delete all registrations?', `This permanently deletes all ${n} registrations. Do this only after the full export is saved on the church drive. It can’t be undone.`, { danger: true, ok: 'delete everything', typed: 'DELETE ALL' }))) return;
    const r = await act(del, () => api('/api/studio/purge', { method: 'POST', body: { confirm: 'DELETE ALL' } }));
    toast(`deleted ${r.deleted} registrations`);
    location.reload();
  };
  return h('div.box', { style: { marginTop: '32px', borderColor: '#5A2A1A' } }, h('h2', { style: { margin: 0 } }, 'purge (creator only)'), h('p.muted', 'The 6-month rule: export everything, keep it offline on the church drive, then delete it here. Delete only works within 15 minutes of a full export.'), h('div.row', dl, del));
}

// ------------------------------------------------------------------ media
function media(v) {
  const { slots } = S.boot.registry;
  const cfg = S.boot.config;
  const groups = {};
  for (const [k, s] of Object.entries(slots)) (groups[s.page] ||= []).push([k, s]);
  const nodes = [h('h1', 'photos'), h('p.lead', 'Every photo spot on the event pages. Replace uploads a new photo or picks one from the library; it goes live in a few seconds. Shop drop photos are in each drop.')];
  for (const [page, list] of Object.entries(groups)) {
    nodes.push(h('h2', page));
    for (const [k, s] of list) nodes.push(slotRow(k, s.label, cfg.slots[k], { onChange: (c) => (c ? (cfg.slots[k] = c) : delete cfg.slots[k]) }));
  }
  const up = h('input', { type: 'file', accept: 'image/*', multiple: true });
  const go = h('button.btn', { type: 'button' }, 'upload to library');
  go.onclick = () => act(go, async () => { for (const f of up.files) await (await import('./ui.js')).uploadPhoto(f); drawLib(); }, 'uploaded');
  const lib = h('div.lib');
  const drawLib = () => lib.replaceChildren(...S.boot.media.map((m) => h('div', h('img', { src: img(m.id), alt: '', loading: 'lazy', style: { width: '100%', aspectRatio: '1', objectFit: 'cover' } }), h('span.muted', m.name))));
  drawLib();
  nodes.push(h('h2', 'library'), h('div.row', up, go), lib);
  v.replaceChildren(...nodes);
}

// ------------------------------------------------------------------ content
function content(v) {
  const reg = S.boot.registry.content;
  const cfg = S.boot.config;
  const canSite = S.boot.caps.site;
  const groups = {};
  for (const [k, d] of Object.entries(reg)) {
    if (d.group === 'shop' ? !S.boot.caps.shop : !canSite) continue;
    (groups[d.group] ||= []).push([k, d]);
  }
  const nodes = [h('h1', 'text'), h('p.lead', 'All the words on the site. Plain text only. Layouts hold up with short and long text; the counter shows the limit.')];
  for (const [g, list] of Object.entries(groups)) {
    nodes.push(h('h2', g));
    const grid = h('div.grid', { style: { gridTemplateColumns: 'repeat(auto-fill,minmax(320px,1fr))' } });
    for (const [k, d] of list) {
      const { el, wrap } = textField(d.label, cfg.content[k], d.max, { multiline: d.multiline });
      const save = h('button.btn.sm', { type: 'button' }, 'save');
      const reset = h('button.btn.line.sm', { type: 'button' }, 'reset');
      save.onclick = () => act(save, async () => { const r = await api('/api/studio/content', { method: 'PUT', body: { key: k, value: el.value } }); cfg.content[k] = r.value; el.value = r.value; }, 'saved, live in a few seconds');
      reset.onclick = async () => {
        if (!(await confirmDlg('reset to the original text?', d.def || '(empty)'))) return;
        await act(reset, async () => { await api('/api/studio/content', { method: 'PUT', body: { key: k, reset: true } }); el.value = d.def; el.dispatchEvent(new Event('input')); }, 'reset');
      };
      grid.append(h('div.box', wrap, h('div.row', save, reset)));
    }
    nodes.push(grid);
  }
  v.replaceChildren(...nodes);
}

// ------------------------------------------------------------------ theme
function theme(v) {
  const reg = S.boot.registry.theme;
  const cur = S.boot.config.theme;
  const inputs = {};
  const grid = h('div.grid');
  for (const [k, [label]] of Object.entries(reg.colors)) {
    const c = h('input', { type: 'color', value: cur.colors[k] });
    const t = h('input', { type: 'text', maxlength: 7, style: { width: '110px' } });
    t.value = cur.colors[k];
    c.oninput = () => (t.value = c.value.toUpperCase());
    t.oninput = () => /^#[0-9a-f]{6}$/i.test(t.value) && (c.value = t.value);
    inputs[k] = t;
    grid.append(h('div.box', h('b', label), h('div.row', c, t)));
  }
  const fx = {};
  const fxBox = h('div.col');
  for (const [k, [label]] of Object.entries(reg.effects)) {
    const cb = h('input', { type: 'checkbox', checked: cur.effects[k] });
    fx[k] = cb;
    fxBox.append(h('label.check', cb, label));
  }
  const save = h('button.btn', { type: 'button' }, 'save colours + effects');
  save.onclick = () => act(save, () => api('/api/studio/theme', { method: 'PUT', body: { colors: Object.fromEntries(Object.entries(inputs).map(([k, i]) => [k, i.value])), effects: Object.fromEntries(Object.entries(fx).map(([k, c]) => [k, c.checked])) } }), 'saved. open the site to see it');
  const reset = h('button.btn.line', { type: 'button' }, 'reset to default');
  reset.onclick = async () => {
    if (!(await confirmDlg('reset colours and effects?', 'Everything goes back to the original Dwell in the Light look.'))) return;
    await act(reset, () => api('/api/studio/theme', { method: 'DELETE' }), 'reset to default');
    S.boot = await api('/api/studio/bootstrap');
    theme(v);
  };
  v.replaceChildren(h('h1', 'colours + effects'), h('p.lead', 'These feed every page. Keep text readable: lemon on black is the safe pair.'), grid, h('h2', 'effects'), fxBox, h('div.row', { style: { marginTop: '20px' } }, save, reset, h('a.btn.line', { href: '/', target: '_blank', rel: 'noopener' }, 'open site')));
}

// ------------------------------------------------------------------ sections
function sections(v) {
  const reg = S.boot.registry.sections;
  const nodes = [h('h1', 'sections'), h('p.lead', 'Show, hide and reorder the home slides and the shop home sections.')];
  for (const [page, list] of Object.entries(reg)) {
    if (page === 'shop' ? !S.boot.caps.shop : !S.boot.caps.site) continue;
    const st = S.boot.config.sections[page];
    let order = [...st.order];
    const hidden = new Set(st.hidden);
    const label = Object.fromEntries(list);
    const ul = h('div.q-list');
    const draw = () => ul.replaceChildren(...order.map((id, k) => h('div.q-item', { style: { cursor: 'default', gridTemplateColumns: '1fr auto' } },
      h('label.check', h('input', { type: 'checkbox', checked: !hidden.has(id), onchange: (e) => (e.target.checked ? hidden.delete(id) : hidden.add(id)) }), label[id]),
      h('div.row', h('button.btn.line.sm', { type: 'button', disabled: k === 0, 'aria-label': `move ${label[id]} up`, onclick: () => { [order[k - 1], order[k]] = [order[k], order[k - 1]]; draw(); } }, '↑'), h('button.btn.line.sm', { type: 'button', disabled: k === order.length - 1, 'aria-label': `move ${label[id]} down`, onclick: () => { [order[k + 1], order[k]] = [order[k], order[k + 1]]; draw(); } }, '↓')))));
    draw();
    const save = h('button.btn', { type: 'button' }, 'save');
    save.onclick = () => act(save, async () => { await api(`/api/studio/sections/${page}`, { method: 'PUT', body: { order, hidden: [...hidden] } }); S.boot.config.sections[page] = { order, hidden: [...hidden] }; }, 'saved');
    nodes.push(h('h2', page === 'home' ? 'home slides' : 'shop home'), ul, h('div.row', { style: { marginTop: '10px' } }, save));
  }
  v.replaceChildren(...nodes);
}

// ------------------------------------------------------------------ settings
async function settings(v) {
  const { settings: s } = await api('/api/studio/settings');
  const full = S.boot.caps.settings;
  const alert = h('input', { type: 'text', maxlength: 400, placeholder: 'name@example.com, other@example.com' });
  alert.value = s.alert_email || '';
  const wa = h('input', { type: 'tel', maxlength: 24, placeholder: '+62 812…' });
  wa.value = s.manager_whatsapp || '';
  const bank = h('textarea', { maxlength: 400, rows: 4, placeholder: 'Bank BCA · 1234567890 · a/n AbbaYouth' });
  bank.value = s.bank_details || '';
  let qris = s.qris_media || '';
  const qprev = h('div');
  const drawQ = () => qprev.replaceChildren(qris ? h('img', { src: img(qris), alt: 'QRIS', style: { width: '160px', background: '#fff' } }) : h('span.muted', 'no QRIS image yet'));
  drawQ();
  const qbtn = h('button.btn.line.sm', { type: 'button', onclick: async () => { const id = await pickMedia('QRIS image'); if (id) { qris = id; drawQ(); } } }, 'choose QRIS image');
  const close = h('input', { type: 'datetime-local' });
  close.value = (await import('./ui.js')).toLocalInput(s.reg_close);
  const save = h('button.btn', { type: 'button' }, 'save settings');
  save.onclick = () => act(save, async () => {
    const body = { alert_email: alert.value, manager_whatsapp: wa.value, bank_details: bank.value, qris_media: qris };
    if (full) body.reg_close = (await import('./ui.js')).fromLocalInput(close.value);
    await api('/api/studio/settings', { method: 'PUT', body });
  }, 'settings saved');
  v.replaceChildren(h('h1', 'settings'),
    h('div.col', { style: { maxWidth: '560px' } },
      field('alert email (new payment proofs)', alert, 'Separate several with commas.'),
      field('shop manager whatsapp', wa, 'Used by “message manager” and “problem with checkout?” buttons.'),
      field('bank transfer details', bank, 'Shown on the order page. Plain text.'),
      h('div.f', h('span.muted', 'QRIS image'), qprev, qbtn),
      full ? field('registration closes (Jakarta time)', close, 'After this, the form shows the closed message.') : null,
      h('div.row', save)));
}

// ------------------------------------------------------------------ roles
async function roles(v) {
  const r = await api('/api/studio/roles');
  const byEmail = {};
  for (const x of r.roles) (byEmail[x.email] ||= new Set()).add(x.role);
  const ROLES = [['creator', 'creator (everything + admins)'], ['admin', 'admin (everything)'], ['shop_manager', 'shop manager'], ['registration', 'door scanner only']];
  const table = h('tbody');
  const setRole = async (email, role, on, cb) => {
    try {
      await act(null, () => api('/api/studio/roles', { method: 'POST', body: { email, role, on } }), on ? `${email} is now ${role}` : `${role} removed from ${email}`);
      on ? (byEmail[email] ||= new Set()).add(role) : byEmail[email]?.delete(role);
    } catch {
      cb.checked = !on;
    }
  };
  for (const [email, set] of Object.entries(byEmail)) {
    table.append(h('tr', h('td.data', email), ...ROLES.map(([role]) => {
      const cb = h('input', { type: 'checkbox', checked: set.has(role), disabled: !r.canManage.includes(role), 'aria-label': `${role} for ${email}` });
      cb.onchange = async () => {
        if (!cb.checked && !(await confirmDlg(`remove ${role}?`, `${email} will lose this access straight away.`, { danger: true, ok: 'remove' }))) return (cb.checked = true);
        setRole(email, role, cb.checked, cb);
      };
      return h('td', cb);
    })));
  }
  const email = h('input', { type: 'email', placeholder: 'name@gmail.com', maxlength: 120 });
  const role = h('select', ...ROLES.filter(([k]) => r.canManage.includes(k)).map(([k, l]) => h('option', { value: k }, l)));
  const add = h('button.btn', { type: 'button' }, 'add');
  add.onclick = () => act(add, async () => { await api('/api/studio/roles', { method: 'POST', body: { email: email.value, role: role.value, on: true } }); roles(v); }, 'added. they can sign in with that email now');
  v.replaceChildren(h('h1', 'roles'), h('p.lead', 'People sign in with a one-time code sent to their email. Add their email here and tick what they can do. Admins can add shop managers and door scanners; only the creator can add admins.'),
    h('div.row', { style: { marginBottom: '16px' } }, h('div', { style: { flex: '1 1 240px' } }, email), role, add),
    h('div.tablewrap', h('table', h('thead', h('tr', h('th', 'email'), ...ROLES.map(([, l]) => h('th', l)))), table)));
}

// ------------------------------------------------------------------ audit
async function audit(v) {
  const r = await api('/api/studio/audit');
  v.replaceChildren(h('h1', 'activity log'), h('p.lead', 'Who changed what: roles, check-ins, stock, approvals, purges and edits. Newest first.'),
    h('div.tablewrap', h('table', h('thead', h('tr', h('th', 'when'), h('th', 'who'), h('th', 'what'), h('th', 'target'), h('th', 'detail'))),
      h('tbody', r.audit.map((a) => h('tr', h('td', fmtTime(a.at)), h('td.data', a.actor), h('td', a.action), h('td.data', a.target || ''), h('td.data.muted', a.detail || '')))))));
}

boot();
