// Team group: People & roles (Google email + one role; creator locked), Activity (with Restore),
// Settings (alerts, payments, dates, and the Data purge behind a typed DELETE).
import { S, h, api, act, toast, confirmDlg, field, img, pickMedia, fmtTime, toLocalInput, fromLocalInput } from './ui.js';
import { reroute } from './app.js';

const ROLE = { creator: 'Creator', admin: 'Admin', shop_manager: 'Shop manager', registration: 'Door scanner' };
const ago = (ms) => {
  if (!ms) return 'Never';
  const m = Math.round((Date.now() - ms) / 60000);
  if (m < 2) return 'Just now';
  if (m < 60) return `${m} min ago`;
  const hr = Math.round(m / 60);
  if (hr < 24) return `${hr} h ago`;
  const d = Math.round(hr / 24);
  return d === 1 ? 'Yesterday' : `${d} days ago`;
};

// ================================================================ people & roles
export async function peopleView(v) {
  const r = await api('/api/studio/roles');
  const people = new Map();
  for (const x of r.roles) {
    const p = people.get(x.email) || people.set(x.email, { email: x.email, roles: [], seen: x.last_seen }).get(x.email);
    p.roles.push(x.role);
  }
  const rank = (p) => ['creator', 'admin', 'shop_manager', 'registration'].findIndex((k) => p.roles.includes(k));
  const list = [...people.values()].sort((a, b) => rank(a) - rank(b) || a.email.localeCompare(b.email));
  const manage = r.canManage.filter((k) => k !== 'creator');
  const opts = (sel) => manage.map((k) => h('option', { value: k, selected: k === sel }, ROLE[k]));
  const COLS = 'minmax(0,1fr) 190px 140px 100px';
  const rows = list.map((p) => {
    const main = ['creator', 'admin', 'shop_manager', 'registration'].find((k) => p.roles.includes(k));
    const locked = p.roles.includes('creator') || p.email === S.boot.email || !manage.includes(main);
    let roleCell;
    if (locked) roleCell = h('span.chip.neu', p.roles.map((k) => ROLE[k]).join(' + ') + (p.email === S.boot.email && !p.roles.includes('creator') ? ' (you)' : ''));
    else {
      const sel = h('select', { 'aria-label': `Role for ${p.email}`, style: { minHeight: '34px' } }, opts(main));
      sel.onchange = () => act(sel, () => api('/api/studio/roles', { method: 'POST', body: { email: p.email, role: sel.value, set: true } }), `${p.email} is now ${ROLE[sel.value]}`).catch(() => (sel.value = main));
      roleCell = sel;
    }
    const rm = locked ? h('span') : h('button.btn.ghost.danger', { type: 'button', onclick: async (e) => {
      if (!(await confirmDlg(`Remove ${p.email}?`, 'They lose access on their very next click. You can add them again any time.', { danger: true, ok: 'Remove access' }))) return;
      await act(e.currentTarget, () => api('/api/studio/roles', { method: 'POST', body: { email: p.email, role: main, remove_all: true } }), 'Access removed');
      reroute();
    } }, 'Remove');
    return h('div.tbl', { style: { gridTemplateColumns: COLS } }, h('span.bold.ell', p.email), h('span', roleCell), h('span.mute', ago(p.seen)), h('span', rm));
  });
  const email = h('input', { type: 'email', placeholder: 'name@gmail.com', maxlength: 120, autocomplete: 'off' });
  const role = h('select', opts(manage.includes('shop_manager') ? 'shop_manager' : manage[0]));
  const add = h('button.btn.pri', { type: 'submit', style: { height: '40px' } }, 'Give access');
  const form = h('form.panel', { style: { padding: '14px', display: 'flex', gap: '8px', alignItems: 'end', flexWrap: 'wrap' } }, h('label.lbl', { style: { flex: '1 1 240px' } }, h('span', 'Google account email'), email), h('label.lbl', { style: { width: '180px' } }, h('span', 'Role'), role), add);
  form.onsubmit = (e) => {
    e.preventDefault();
    act(add, async () => { await api('/api/studio/roles', { method: 'POST', body: { email: email.value, role: role.value, set: true } }); reroute(); }, 'Added. They can sign in with Google now');
  };
  v.replaceChildren(h('div.page', { style: { maxWidth: '1000px' } },
    h('h1', 'People & roles'),
    h('p.lead', 'People sign in with their Google account (or a one-time email code). Only emails listed here get past the sign-in. Removing someone takes effect on their next click.'),
    form,
    h('div.panel.cards', { style: { overflow: 'hidden' } }, h('div.tbl.th', { style: { gridTemplateColumns: COLS } }, h('span', 'Person'), h('span', 'Role'), h('span', 'Last signed in'), h('span', '')), rows),
    h('div.panel', { style: { padding: '14px 16px', display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(200px,1fr))', gap: '16px', fontSize: '13px' } },
      h('div', h('b', 'Admin'), h('div.mute', 'Everything except admins, the creator and deleting data.')), h('div', h('b', 'Shop manager'), h('div.mute', 'Drops, stock, orders, sales, the merch table.')), h('div', h('b', 'Door scanner'), h('div.mute', 'Only the door scanner app. No names, no studio.')))));
}

// ================================================================ activity
const WHAT = {
  'page.publish': (d, t) => `published ${d?.n || ''} change${d?.n === 1 ? '' : 's'} on ${t}`,
  'page.undo': (d, t) => `undid a publish on ${t}`,
  'page.restore': (d, t) => `restored an older version of ${t}`,
  'page.discard': (d, t) => `discarded drafts on ${t}`,
  'order.approve': (d, t) => `approved order ${t}`,
  'order.reject': (d, t) => `rejected order ${t}`,
  'order.collect': (d, t) => `marked order ${t} collected`,
  'checkin.manual': () => 'checked someone in by hand',
  'checkin.undo': () => 'undid a check-in',
  'role.set': (d, t) => `gave ${t} the ${ROLE[d?.role] || d?.role} role`,
  'role.add': (d, t) => `gave ${t} the ${ROLE[d?.role] || d?.role} role`,
  'role.remove': (d, t) => `removed ${ROLE[d?.role] || d?.role} from ${t}`,
  'role.remove_all': (d, t) => `removed ${t}’s access`,
  'qr.create': (d, t) => `made QR code /q/${t}`,
  'qr.edit': (d, t) => `${d?.archived ? 'archived' : 'changed'} QR code /q/${t}`,
  'slot.set': (d, t) => `${d?.media ? 'changed' : 'removed'} the photo for ${t}`,
  'theme.edit': () => 'changed the look',
  'theme.reset': () => 'reset the look',
  'form.publish': () => 'published the form',
  'music.upload': (d) => `uploaded the track “${d?.name}”`,
  'music.page': (d, t) => `set the music for ${t}`,
  'music.switch': (d, t) => `switched music ${t}`,
  'sale.create': (d) => `sold Rp ${Number(d?.total || 0).toLocaleString('id-ID')} at the merch table`,
  'sale.void': (d, t) => `voided sale ${t}`,
  'attendees.export_full': () => 'downloaded the full registration export',
  'attendees.purge': (d) => `deleted ${d?.rows} registrations`,
  'serve.signup': () => 'a new serve sign-up came in',
};
export async function activityView(v) {
  const r = await api('/api/studio/audit');
  let who = '';
  const people = [...new Set(r.audit.map((a) => a.actor))];
  const list = h('div');
  const draw = () => list.replaceChildren(...r.audit.filter((a) => !who || a.actor === who).slice(0, 200).map((a) => {
    let d = null;
    try {
      d = a.detail ? JSON.parse(a.detail) : null;
    } catch {}
    const what = WHAT[a.action] ? WHAT[a.action](d, a.target || '') : `${a.action.replace(/[._]/g, ' ')}${a.target ? ' · ' + a.target : ''}`;
    let restore = null;
    if (a.action === 'page.publish' && d?.batch) restore = h('button.btn.ghost.sm', { type: 'button', onclick: async (e) => { if (await confirmDlg('Restore what was there before?', `Undoes this publish on ${a.target}. The undo is saved as a new version.`, { ok: 'Restore' })) await act(e.currentTarget, () => api(`/api/studio/versions/${d.batch}/undo`, { method: 'POST' }), 'Restored'); } }, 'Restore');
    if (a.action === 'qr.edit' && d?.archived) restore = h('button.btn.ghost.sm', { type: 'button', onclick: (e) => act(e.currentTarget, async () => { const q = (await api('/api/studio/qr')).qrs.find((x) => x.slug === a.target); if (!q) throw new Error('That QR code is gone'); await api('/api/studio/qr/' + q.id, { method: 'PUT', body: { archived: false } }); }, 'QR code restored') }, 'Restore');
    const ini = a.actor === 'public' ? '·' : a.actor.split('@')[0].slice(0, 2).toUpperCase();
    return h('div.todo-row', { style: { padding: '12px 16px' } }, h('span.avatar', { 'aria-hidden': 'true', style: { background: 'var(--soft)', color: 'var(--ink)', width: '28px', height: '28px', fontSize: '11px' } }, ini), h('span', { style: { flex: 1, minWidth: 0 } }, h('b', a.actor === 'public' ? 'Website' : a.actor.split('@')[0]), ' ', what), restore, h('span.mute.small.num', { style: { width: '110px', textAlign: 'right' } }, fmtTime(a.at).slice(5)));
  }));
  const sel = h('select', { 'aria-label': 'Whose activity', style: { width: 'auto' } }, h('option', { value: '' }, 'Everyone'), people.map((p) => h('option', { value: p }, p)));
  sel.onchange = () => { who = sel.value; draw(); };
  draw();
  v.replaceChildren(h('div.page', { style: { maxWidth: '900px' } }, h('div.page-hd', h('h1', 'Activity'), h('div.acts', sel)), h('div.panel', { style: { overflow: 'hidden' } }, list.childNodes.length ? list : h('div.empty', 'Nothing yet.'))));
}

// ================================================================ settings
export async function settingsView(v) {
  const { settings: s } = await api('/api/studio/settings');
  const full = S.boot.caps.settings;
  const alert = h('input', { type: 'text', maxlength: 400, value: s.alert_email || '', placeholder: 'name@example.com, other@example.com' });
  const wa = h('input', { type: 'tel', maxlength: 24, value: s.manager_whatsapp || '', placeholder: '+62 812…' });
  const bank = h('textarea', { maxlength: 400, rows: 2, placeholder: 'Bank BCA · AbbaYouth · 1234567890' });
  bank.value = s.bank_details || '';
  let qris = s.qris_media || '';
  const qprev = h('span');
  const drawQ = () => qprev.replaceChildren(qris ? h('img', { src: img(qris), alt: 'QRIS code', style: { width: '64px', height: '64px', objectFit: 'cover', borderRadius: '8px', background: '#fff' } }) : h('span.thumb', { style: { width: '64px', height: '64px', display: 'grid', placeItems: 'center', fontSize: '11px' } }, 'QRIS'));
  drawQ();
  const close = h('input', { type: 'datetime-local', value: toLocalInput(s.reg_close) });
  const ev = h('input', { type: 'datetime-local', value: toLocalInput(s.event_at) });
  const saveBtn = (fn) => h('button.btn.pri', { type: 'button', style: { alignSelf: 'flex-start' }, onclick: (e) => act(e.currentTarget, fn, 'Saved') }, 'Save');
  // Shop switches: each saves the moment it flips. Off by default; the code behind each stays and comes back when switched on.
  const shopSw = (key, title, onText, offText, after) => {
    const hint = h('span.hint');
    const b = h('button.sw', { type: 'button', role: 'switch', 'aria-checked': String(!!s[key]), 'aria-label': title }, h('span'));
    const draw = () => (hint.textContent = s[key] ? onText : offText);
    draw();
    b.onclick = async () => {
      const next = !s[key];
      b.setAttribute('aria-checked', String(next));
      try {
        await api('/api/studio/settings', { method: 'PUT', body: { [key]: next } });
        s[key] = next;
        if (S.boot.config?.settings) S.boot.config.settings[key] = next;
        draw();
        toast(`${title}: ${next ? 'on' : 'off'}`);
        after?.();
      } catch (e) {
        b.setAttribute('aria-checked', String(!next));
        toast(e.message, { err: true });
      }
    };
    return h('label.se-sw.set-sw', b, h('span', h('b', title), hint));
  };
  const sections = [
    h('section.panel', { style: { padding: '18px', display: 'flex', flexDirection: 'column', gap: '16px' } }, h('h2', 'Shop'),
      shopSw('count_stock', 'Count stock', 'On: each colour and size has a number left to sell, and sold-out sizes close by themselves.', 'Off: each colour and size is just in stock or out of stock. You flip it in Merch.'),
      shopSw('online_orders', 'Online orders', 'On: people can add to bag and pay online (bank transfer or QRIS), and orders come to Orders.', 'Off: people order in person or at the booth. The bag and checkout are hidden on the whole site.'),
      shopSw('show_orders_menu', 'Show orders and sales in the menu', 'On: Orders, Sales and Import / export show under Merch in the menu.', 'Off: the menu shows only Merch.', () => reroute())),
    h('section.panel', { style: { padding: '18px', display: 'flex', flexDirection: 'column', gap: '14px' } }, h('h2', 'Alerts and contact'), field('Send new payment proofs to', alert, 'Separate several emails with commas.'), field('Shop manager WhatsApp', wa, 'Used by the “message the manager” buttons.'), saveBtn(() => api('/api/studio/settings', { method: 'PUT', body: { alert_email: alert.value, manager_whatsapp: wa.value } }))),
    h('section.panel', { style: { padding: '18px', display: 'flex', flexDirection: 'column', gap: '14px' } }, h('h2', 'Payments'), field('Bank transfer details', bank, 'Shown on the order page, exactly as typed.'), h('div.row', qprev, h('button.btn', { type: 'button', onclick: async () => { const id = await pickMedia('QRIS image'); if (id) { qris = id; drawQ(); } } }, 'Replace QRIS image')), saveBtn(() => api('/api/studio/settings', { method: 'PUT', body: { bank_details: bank.value, qris_media: qris } }))),
  ];
  if (full) sections.push(h('section.panel', { style: { padding: '18px', display: 'flex', flexDirection: 'column', gap: '14px' } }, h('h2', 'Dwell in the Light'), field('Event starts (Jakarta time)', ev, 'Drives the home countdown and the “register · Nd” button.'), field('Registration closes (Jakarta time)', close, 'After this, the form shows the closed message.'), saveBtn(() => api('/api/studio/settings', { method: 'PUT', body: { reg_close: fromLocalInput(close.value), event_at: fromLocalInput(ev.value) } }))));
  if (S.boot.caps.purge) {
    const txt = h('input', { type: 'text', autocomplete: 'off', style: { maxWidth: '240px' }, 'aria-describedby': 'purge-help' });
    const del = h('button.btn.danger', { type: 'button', 'aria-disabled': 'true', style: { alignSelf: 'flex-start' } }, 'Delete all registrations');
    txt.oninput = () => del.setAttribute('aria-disabled', String(txt.value.trim() !== 'DELETE'));
    del.onclick = async () => {
      if (txt.value.trim() !== 'DELETE') return txt.focus();
      const r = await act(del, () => api('/api/studio/purge', { method: 'POST', body: { confirm: 'DELETE' } }));
      toast(`Deleted ${r.deleted} registrations`);
      reroute();
    };
    sections.push(h('section.danger-box', h('h2', { style: { color: 'var(--bad)' } }, 'Data'),
      h('p', { style: { margin: 0 } }, 'The 6-month rule: download the full export, keep it on the church drive, then delete every registration here. This can’t be undone.'),
      h('p#purge-help.mute.small', { style: { margin: 0 } }, 'Delete only works within 15 minutes of downloading the full export.'),
      h('a.btn', { href: '/api/studio/attendees/export.csv', style: { alignSelf: 'flex-start' } }, '1. Download the full export'),
      h('label.lbl', h('span', '2. Type DELETE to confirm'), txt), del));
  }
  v.replaceChildren(h('div.page', { style: { maxWidth: '760px' } }, h('h1', 'Settings'), ...sections));
}
