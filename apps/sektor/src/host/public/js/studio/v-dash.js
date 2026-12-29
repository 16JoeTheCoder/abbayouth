// Dashboard: a "needs attention" list plus live event and shop numbers. No shortcut cards.
import { S, h, api, idr } from './ui.js';
import { svg, ICON } from './app.js';

const ICONS = { proof: ICON.doc, draft: ICON.doc, slot: ICON.photo, alt: ICON.photo, music: ICON.music, form: ICON.form, desc: ICON.shop, serve: ICON.team };
const hello = () => {
  const hr = new Date(Date.now() + 7 * 3600e3).getUTCHours();
  return hr < 11 ? 'Good morning' : hr < 15 ? 'Good afternoon' : hr < 19 ? 'Good evening' : 'Good evening';
};
const wib = (ms) => new Date(ms).toLocaleString('en-GB', { timeZone: 'Asia/Jakarta', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

export async function dashView(v) {
  const d = await api('/api/studio/dashboard');
  const name = S.boot.email.split('@')[0].split(/[._-]/)[0];
  const first = name.charAt(0).toUpperCase() + name.slice(1);
  const n = d.todo.length;
  const todo = h('section.panel', { 'aria-labelledby': 'att', style: { overflow: 'hidden' } },
    h('div.row', { style: { justifyContent: 'space-between', padding: '16px 18px' } }, h('h2#att', 'Needs attention'), n ? h('span.chip.warn', String(n)) : h('span.chip.okc', 'All clear')),
    n
      ? d.todo.map((t) => h('div.todo-row', h('span.todo-ic', svg(ICONS[t.kind] || ICON.alert, 16)), h('div', { style: { flex: 1, minWidth: 0 } }, h('div.bold', t.t), h('div.mute.small', t.d)), h('a.btn', { href: t.href }, t.cta)))
      : h('div.todo-row', h('span.mute', 'Nothing needs you right now. Everything is running.')));
  const side = h('div.col', { style: { gap: '20px' } });
  if (d.event) {
    const days = Math.max(0, Math.ceil((d.event.at - Date.now()) / 864e5));
    side.append(h('section.panel', { 'aria-labelledby': 'ev', style: { padding: '18px' } },
      h('div.row', { style: { justifyContent: 'space-between' } }, h('h2#ev', 'Dwell in the Light'), Date.now() < d.event.closes ? h('span.chip.okc', h('span.dt'), 'Registration open') : h('span.chip.neu', 'Registration closed')),
      h('div.row', { style: { alignItems: 'baseline', gap: '8px', margin: '14px 0 2px' } }, h('span.big', String(days)), h('span.mute', `days to ${wib(d.event.at)}`)),
      h('dl.facts', h('dt', 'Registered'), h('dd', String(d.event.registered)), h('dt', 'Checked in'), h('dd', String(d.event.checkedIn)), h('dt', 'Registration closes'), h('dd', wib(d.event.closes)))));
  }
  if (d.shop) {
    side.append(h('section.panel', { 'aria-labelledby': 'sh', style: { padding: '18px' } }, h('h2#sh', 'Shop'),
      h('dl.facts', h('dt', 'Payment proofs to check'), h('dd', String(d.shop.proofs)), h('dt', 'Paid, ready for pickup'), h('dd', String(d.shop.ready)), h('dt', 'Sales, all channels'), h('dd', idr(d.shop.sales)), h('dt', 'Drops live or scheduled'), h('dd', `${d.shop.live} of 5`))));
  }
  const cta = S.boot.caps.site ? h('a.btn.pri', { href: '#/pages/home' }, 'Edit home page') : S.boot.caps.shop ? h('a.btn.pri', { href: '#/orders' }, 'Open orders') : null;
  v.replaceChildren(h('div.page', { style: { maxWidth: '1180px' } },
    h('div.page-hd', h('div', h('h1', { style: { fontSize: '26px' } }, `${hello()}, ${first}`), h('p.mute', { style: { margin: '4px 0 0' } }, n ? `${n} thing${n > 1 ? 's' : ''} need${n > 1 ? '' : 's'} you. Everything else is running.` : 'Nothing needs you. Everything is running.')), h('div.acts', cta)),
    h('div.dash', todo, side)));
}
