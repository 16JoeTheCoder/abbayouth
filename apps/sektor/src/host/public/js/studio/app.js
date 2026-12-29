// Studio shell: sidebar (collapsible groups, icon rail), phone drawer, theme switch, all-in-one
// search (Ctrl/Cmd+K, server filters by role), scroll-progress line, router, publish bar.
import { S, h, api, toast } from './ui.js';

const $ = (s) => document.querySelector(s);
const view = $('#view');
const app = $('#app');
export const ICON = {
  dash: 'M3 3h7v9H3zM14 3h7v5h-7zM14 12h7v9h-7zM3 16h7v5H3z',
  event: 'M4 6h16v14H4zM4 10h16M9 3v4M15 3v4',
  website: 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18M3 12h18M12 3c3 3.5 3 14.5 0 18M12 3c-3 3.5-3 14.5 0 18',
  shop: 'M5 8h14l-1 12H6L5 8zM9 8V6a3 3 0 0 1 6 0v2',
  team: 'M9 11a4 4 0 1 0 0-8a4 4 0 0 0 0 8M3 21v-1a6 6 0 0 1 12 0v1M16 3.5a4 4 0 0 1 0 7M21 21v-1a6 6 0 0 0-4-5.6',
  chev: 'M9 6l6 6-6 6',
  out: 'M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10',
  plus: 'M12 5v14M5 12h14',
  trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13',
  up: 'M6 15l6-6 6 6',
  down: 'M6 9l6 6 6-6',
  eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 9a3 3 0 1 0 0 6a3 3 0 0 0 0-6',
  eyeOff: 'M3 3l18 18M10.6 5.1A10 10 0 0 1 12 5c6 0 10 7 10 7a17 17 0 0 1-3.2 3.9M6.6 6.6C3.9 8.3 2 12 2 12s4 7 10 7a9.8 9.8 0 0 0 5.4-1.6',
  x: 'M6 6l12 12M18 6L6 18',
  upload: 'M12 16V4M7 9l5-5 5 5M4 20h16',
  link: 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7L12 6.3M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1',
  play: 'M7 4v16l13-8z',
  pause: 'M6 4h4v16H6zM14 4h4v16h-4z',
  desk: 'M3 4h18v12H3zM8 20h8M12 16v4',
  phone: 'M7 3h10v18H7zM11 18h2',
  alert: 'M12 3l10 18H2zM12 10v5M12 18v.5',
  photo: 'M3 5h18v14H3zM3 16l5-5 4 4 3-3 6 6M15 9.5a1.5 1.5 0 1 0 0-.01',
  music: 'M9 18V5l12-2v13M9 18a3 3 0 1 1-6 0a3 3 0 0 1 6 0M21 16a3 3 0 1 1-6 0a3 3 0 0 1 6 0',
  doc: 'M6 3h9l5 5v13H6zM14 3v6h6',
  form: 'M4 4h16v16H4zM8 9h8M8 13h8M8 17h5',
  wa: 'M4 20l1.3-3.9A8 8 0 1 1 8 19z',
  grip: 'M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01',
  scan: 'M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4M7 12h10',
  undo: 'M9 14L4 9l5-5M4 9h11a5 5 0 0 1 0 10h-3',
};
export const svg = (d, size = 16, sw = 2) => {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  for (const [k, v] of Object.entries({ width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': sw, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' })) s.setAttribute(k, v);
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  p.setAttribute('d', d);
  s.append(p);
  return s;
};

// ------------------------------------------------------------------ navigation
// [label, route, capability]; the server applies the same rules to every API call and to search.
const GROUPS = [
  { k: 'shop', name: 'Merch', items: [['Merch', 'drops', 'shop'], ['Preorder Desk', 'preorder', 'shop'], ['Orders', 'orders', 'shop', 'more'], ['Sales', 'sales', 'shop', 'more'], ['Import / export', 'import', 'shop', 'more']] },
  { k: 'event', name: 'Event', items: [['Registrations', 'reg', 'attendees'], ['Walk-in Desk', 'walkin', 'door'], ['Form', 'form', 'form'], ['Door scanner', 'door', 'door']] },
  { k: 'website', name: 'Website', items: [['Pages', 'pages', 'site'], ['Photos & music', 'media', 'site'], ['QR codes', 'qr', 'site'], ['Look', 'look', 'site']] },
  { k: 'team', name: 'Team', items: [['People & roles', 'people', 'roles'], ['Activity', 'activity', 'audit'], ['MCP', 'mcp', 'settings'], ['Settings', 'settings', 'shopSettings']] },
];
const HIDDEN = [['Merch table', 'merch', 'shop', 'shop']]; // reachable from Sales, not in the sidebar
function pageData() {
  try {
    const el = document.getElementById('page-data');
    return el && el.textContent ? JSON.parse(el.textContent) : {};
  } catch {
    return {};
  }
}
const hasStudio = () =>
  S.boot?.caps?.studio !== false &&
  (S.boot?.caps?.studio === true || (S.boot?.roles || []).some((r) => ['creator', 'admin', 'shop_manager'].includes(r)));
const isDoorOnly = () => !hasStudio() && !!S.boot?.caps?.door;
export const allowed = (cap) =>
  !cap ||
  (cap === 'studio' ? hasStudio() : Boolean(S.boot?.caps?.[cap] || (cap === 'shopSettings' && S.boot?.caps?.settings)));
const LOAD = {
  '': () => import('./v-dash.js').then((m) => m.dashView),
  reg: () => import('./v-event.js').then((m) => m.regView),
  walkin: () => import('./v-walkin.js').then((m) => m.walkinView),
  door: () => import('./v-event.js').then((m) => m.doorView),
  form: () => import('./v-event.js').then((m) => m.formWrap),
  pages: () => import('./v-site.js').then((m) => m.pagesView),
  media: () => import('./v-site.js').then((m) => m.mediaView),
  qr: () => import('./v-site.js').then((m) => m.qrView),
  look: () => import('./v-site.js').then((m) => m.lookView),
  orders: () => import('./v-shop.js').then((m) => m.ordersView),
  drops: () => import('./v-shop.js').then((m) => m.dropsList),
  preorder: () => import('./v-preorder.js').then((m) => m.preorderView),
  sales: () => import('./v-shop.js').then((m) => m.salesView),
  merch: () => import('./shop.js').then((m) => legacy(m.merchView)),
  import: () => import('./shop.js').then((m) => legacy(m.importView)),
  people: () => import('./v-team.js').then((m) => m.peopleView),
  activity: () => import('./v-team.js').then((m) => m.activityView),
  mcp: () => import('./v-mcp.js').then((m) => m.mcpView),
  settings: () => import('./v-team.js').then((m) => m.settingsView),
};
// v1 views render straight into the element they get; give them the page padding.
export const legacy = (fn) => (v, ...a) => {
  const box = h('div.page');
  v.replaceChildren(box);
  return fn(box, ...a);
};
const capOf = (r) => (r === '' ? 'studio' : [...GROUPS.flatMap((g) => g.items), ...HIDDEN].find((i) => i[1] === r)?.[2]);

let open = {};
try {
  open = JSON.parse(localStorage.getItem('studio.groups') || '{}');
} catch {}

function drawNav(route) {
  const nav = $('#nav');
  const cur = route.split('/')[0];
  if (isDoorOnly()) {
    nav.replaceChildren(
      h('a.grp', { href: '#/walkin', 'aria-current': cur === 'walkin' ? 'page' : 'false', title: 'Walk-in Desk' }, svg(ICON.form, 18), h('span.nav-t', 'Walk-in Desk')),
      h('a.grp', { href: location.pathname.startsWith('/_ops/') ? '/_ops/scan' : '/scan', title: 'Door Scanner' }, svg(ICON.scan, 18), h('span.nav-t', 'Door Scanner')),
    );
    return;
  }
  const dash = h('a.grp', { href: '#/', 'aria-current': cur === '' ? 'page' : 'false', title: 'Dashboard' }, svg(ICON.dash, 18), h('span.nav-t', 'Dashboard'));
  const groups = GROUPS.map((g) => {
    // Orders, Sales and Import / export show only when Settings › Shop › "Show orders and sales in the menu" is on (or you're on one).
    const more = !!S.boot.config?.settings?.show_orders_menu;
    const items = g.items.filter((i) => allowed(i[2]) && (i[3] !== 'more' || more || i[1] === cur));
    if (!items.length) return null;
    const has = items.some((i) => i[1] === cur) || (cur === 'merch' && g.k === 'shop');
    const exp = open[g.k] ?? (has || g.k === 'shop' || g.k === 'event' || g.k === 'website');
    const btn = h('button.grp', { type: 'button', 'aria-expanded': String(exp), title: g.name }, svg(ICON[g.k], 18), h('span.nav-t', g.name), h('span.nav-chev', svg(ICON.chev, 14, 2.4)));
    const list = h('div.nav-items', { hidden: !exp }, items.map(([t, r]) => h('a.nav', { href: '#/' + r, 'aria-current': r === cur || (cur === 'merch' && r === 'sales') ? 'page' : 'false' }, t, r === 'orders' && S.counts?.proof ? h('span.chip.warn.badge', String(S.counts.proof)) : null)));
    btn.onclick = () => {
      if (document.documentElement.classList.contains('rail') && matchMedia('(min-width: 900px)').matches) {
        location.hash = '#/' + items[0][1];
        return;
      }
      const on = btn.getAttribute('aria-expanded') !== 'true';
      btn.setAttribute('aria-expanded', String(on));
      list.hidden = !on;
      open[g.k] = on;
      try {
        localStorage.setItem('studio.groups', JSON.stringify(open));
      } catch {}
    };
    return h('div.nav-g', btn, list);
  });
  nav.replaceChildren(dash, ...groups);
}

function crumb(route) {
  const cur = route.split('/')[0];
  const g = GROUPS.find((x) => x.items.some((i) => i[1] === cur));
  const it = g?.items.find((i) => i[1] === cur) || HIDDEN.find((i) => i[1] === cur);
  const box = $('#crumb');
  if (isDoorOnly()) {
    const label = it ? it[0] : 'Walk-in Desk';
    box.replaceChildren(h('b', label));
    document.title = label + ' · Studio';
    return;
  }
  if (!cur) return box.replaceChildren(h('b', 'Dashboard'));
  box.replaceChildren(h('span.c1', g ? g.name : 'Shop'), h('span.sep', { 'aria-hidden': 'true' }, '/'), h('b', it ? it[0] : ''));
  document.title = (it ? it[0] : 'Studio') + ' · Studio';
}

// ------------------------------------------------------------------ router
let token = 0;
async function route() {
  const raw = location.hash.replace(/^#\/?/, '');
  const [path, qs] = raw.split('?');
  const parts = path.split('/').filter(Boolean);
  const r = parts[0] || '';
  const params = new URLSearchParams(qs || '');
  closeDrawer();
  drawNav(r);
  crumb(r);
  pubbar(null);
  const my = ++token;
  view.scrollTop = 0;
  setProg(0);
  const cap = capOf(r);
  if (!LOAD[r] || !allowed(cap)) {
    const fallbackHref = isDoorOnly() ? '#/walkin' : '#/';
    const fallbackLabel = isDoorOnly() ? 'Go to Walk-in Desk' : 'Go to the dashboard';
    view.replaceChildren(h('div.page', h('h1', 'Not here'), h('p.mute', 'This page isn’t available on your account.'), h('a.btn', { href: fallbackHref }, fallbackLabel)));
    return;
  }
  view.replaceChildren(h('div.page', h('p.mute', 'Loading…')));
  try {
    const fn = await LOAD[r]();
    if (my !== token) return;
    await fn(view, parts.slice(1), params, () => my === token);
  } catch (e) {
    if (my !== token) return;
    view.replaceChildren(h('div.page', h('h1', 'That didn’t load'), h('p.mute', e.message || 'Please try again.'), h('button.btn', { type: 'button', onclick: route }, 'Try again')));
  }
  if (my === token) view.focus({ preventScroll: true });
}
export const reroute = route;

// ------------------------------------------------------------------ scroll progress (3px line)
const progEl = $('#prog');
function setProg(p) {
  progEl.style.width = (Math.max(0, Math.min(1, p)) * 100).toFixed(1) + '%';
}
document.addEventListener('scroll', (e) => {
  const t = e.target;
  if (!(t instanceof Element) || !t.closest('.col-main')) return;
  const max = t.scrollHeight - t.clientHeight;
  setProg(max > 0 ? t.scrollTop / max : 0);
}, true);

// ------------------------------------------------------------------ theme + rail
const sw = $('#themeSw');
const isDark = () => document.documentElement.getAttribute('data-theme') === 'dark';
const syncTheme = () => {
  sw.setAttribute('aria-checked', String(isDark()));
  document.querySelector('meta[name="theme-color"]').setAttribute('content', isDark() ? '#0E0E10' : '#F5F4F1');
};
sw.onclick = () => {
  const t = isDark() ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', t);
  try {
    localStorage.setItem('studio.theme', t);
  } catch {}
  syncTheme();
};
syncTheme();
const col = $('#sideCol');
const syncRail = () => {
  const r = document.documentElement.classList.contains('rail');
  col.setAttribute('aria-pressed', String(r));
  col.setAttribute('aria-label', r ? 'Expand sidebar' : 'Collapse sidebar');
};
col.onclick = () => {
  const r = document.documentElement.classList.toggle('rail');
  try {
    localStorage.setItem('studio.side', r ? 'rail' : 'full');
  } catch {}
  syncRail();
};
syncRail();

// ------------------------------------------------------------------ phone drawer
const menuBtn = $('#menuBtn');
const scrim = $('#scrimD');
function openDrawer() {
  app.classList.add('drawer');
  scrim.hidden = false;
  menuBtn.setAttribute('aria-expanded', 'true');
  setTimeout(() => $('#drawerClose').focus(), 30);
}
function closeDrawer() {
  if (!app.classList.contains('drawer')) return;
  app.classList.remove('drawer');
  scrim.hidden = true;
  menuBtn.setAttribute('aria-expanded', 'false');
}
menuBtn.onclick = openDrawer;
scrim.onclick = closeDrawer;
$('#drawerClose').onclick = () => {
  closeDrawer();
  menuBtn.focus();
};

// ------------------------------------------------------------------ search
const q = $('#q');
const res = $('#qres');
const top = $('#top');
let items = [];
let sel = 0;
let ctl = null;
let timer = 0;
if (/Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent)) $('#kbd').textContent = '⌘ K';
let lastQuery = '';
function drawResults(groups, query) {
  items = [];
  lastQuery = query;
  const kids = [];
  // two or more places with these words: offer to replace them all at once
  const words = groups.find((g) => g.t === 'Words on the site');
  const hits = words ? words.items.filter((x) => x.edit && x.edit.value.toLowerCase().includes(query.toLowerCase())) : [];
  if (hits.length >= 2) words.items = [{ l: `Replace “${query}” in ${hits.length} places…`, sub: 'Change every match at once', replaceAll: hits }, ...words.items];
  for (const g of groups) {
    kids.push(h('div.qg', { role: 'presentation' }, g.t));
    for (const it of g.items) {
      const i = items.length;
      const b = h('button.qi', { type: 'button', role: 'option', id: 'qo' + i, 'aria-selected': String(i === sel), tabindex: -1, onmousedown: (e) => e.preventDefault(), onclick: () => go(i) }, h('span.qi-l', it.l), h('span.qi-s', it.sub || ''), it.edit ? h('span.qi-e', 'edit') : null);
      items.push({ ...it, el: b });
      kids.push(b);
    }
  }
  if (!items.length) kids.push(h('div.qnone', `Nothing you can open matches “${query}”.`));
  kids.push(h('div.qfoot', h('span', '↑ ↓ to move · Enter to open or edit · Esc to close'), h('span', 'Searches pages, words, people, orders and merch')));
  res.replaceChildren(...kids);
  res.hidden = false;
  q.setAttribute('aria-expanded', 'true');
  q.setAttribute('aria-activedescendant', items.length ? 'qo' + sel : '');
}
function mark() {
  items.forEach((it, i) => it.el.setAttribute('aria-selected', String(i === sel)));
  q.setAttribute('aria-activedescendant', items.length ? 'qo' + sel : '');
  items[sel]?.el.scrollIntoView({ block: 'nearest' });
}
function closeSearch() {
  res.hidden = true;
  q.setAttribute('aria-expanded', 'false');
  top.classList.remove('searching');
}
function go(i) {
  const it = items[i];
  if (!it) return;
  q.value = '';
  closeSearch();
  q.blur();
  if (it.edit) return import('./words.js').then((m) => m.wordEditor(it.edit, lastQuery));
  if (it.replaceAll) return import('./words.js').then((m) => m.replaceAll(it.replaceAll, lastQuery));
  if (location.hash === it.href) route();
  else location.hash = it.href;
}
q.addEventListener('input', () => {
  clearTimeout(timer);
  const v = q.value.trim();
  if (!v) return closeSearch();
  timer = setTimeout(async () => {
    ctl?.abort();
    ctl = new AbortController();
    try {
      const r = await fetch('/api/studio/search?q=' + encodeURIComponent(v), { signal: ctl.signal }).then((x) => x.json());
      if (q.value.trim() !== v) return;
      sel = 0;
      drawResults(r.groups || [], v);
    } catch (e) {
      if (e.name !== 'AbortError') toast('Search didn’t work. Check your connection.', { err: true });
    }
  }, 120);
});
q.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowDown' && items.length) {
    e.preventDefault();
    sel = (sel + 1) % items.length;
    mark();
  } else if (e.key === 'ArrowUp' && items.length) {
    e.preventDefault();
    sel = (sel - 1 + items.length) % items.length;
    mark();
  } else if (e.key === 'Enter') {
    e.preventDefault();
    go(sel);
  } else if (e.key === 'Escape') {
    q.value = '';
    closeSearch();
    q.blur();
  }
});
q.addEventListener('blur', () => setTimeout(() => !res.matches(':hover') && closeSearch(), 150));
$('#searchBtn').onclick = () => {
  top.classList.add('searching');
  q.focus();
};
addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
    if (isDoorOnly()) return;
    const localSearch = view.querySelector('[data-local-search]');
    if (localSearch) {
      e.preventDefault();
      localSearch.focus();
      localSearch.select?.();
      return;
    }
    e.preventDefault();
    if (matchMedia('(max-width: 899px)').matches) top.classList.add('searching');
    q.focus();
    q.select();
  }
  if (e.key === 'Escape' && app.classList.contains('drawer')) {
    closeDrawer();
    menuBtn.focus();
  }
});

// ------------------------------------------------------------------ publish bar
// state: null (hidden) | { n, onDiscard, onPublish, busy } | { done: true, onUndo }
const bar = $('#pubbar');
let barT = 0;
export function pubbar(st) {
  clearTimeout(barT);
  if (isDoorOnly() || !st || (!st.done && !st.n)) {
    bar.hidden = true;
    return;
  }
  bar.hidden = false;
  if (st.done) {
    const undo = h('button.btn.ghost', { type: 'button', onclick: st.onUndo }, svg(ICON.undo, 15), 'Undo');
    bar.replaceChildren(h('div.pubbar-in', h('b', 'Published'), undo));
    barT = setTimeout(() => (bar.hidden = true), 8000);
    return;
  }
  const pub = h('button.btn.pri', { type: 'button', disabled: !!st.busy, onclick: st.onPublish }, st.busy ? 'Publishing…' : 'Publish');
  bar.replaceChildren(h('div.pubbar-in', h('b', `${st.n} unpublished change${st.n > 1 ? 's' : ''}`), h('button.btn.ghost', { type: 'button', onclick: st.onDiscard }, 'Discard'), pub));
}

// ------------------------------------------------------------------ boot
async function boot() {
  try {
    S.boot = await api('/api/studio/bootstrap');
  } catch (e) {
    view.replaceChildren(h('div.page', h('h1', 'Can’t open the studio'), h('p.mute', e.message), h('a.btn.pri', { href: '/cdn-cgi/access/logout' }, 'Sign in again')));
    return;
  }
  const b = S.boot;
  const initials = b.email.split('@')[0].split(/[._-]/).map((x) => x[0]).join('').slice(0, 2).toUpperCase();
  const roleName = { creator: 'Creator', admin: 'Admin', shop_manager: 'Shop manager', registration: 'Door scanner' };
  $('#me').replaceChildren(h('span.avatar', { 'aria-hidden': 'true' }, initials), h('div.me-t', h('b', b.email), h('span.mute.xs', b.roles.map((r) => roleName[r] || r).join(', '))), h('a.ico', { href: '/cdn-cgi/access/logout', 'aria-label': 'Sign out', title: 'Sign out' }, svg(ICON.out, 18)));
  if (isDoorOnly()) {
    const searchWrap = $('#search') || q?.closest('.search');
    if (searchWrap) searchWrap.hidden = true;
    const searchBtn = $('#searchBtn');
    if (searchBtn) searchBtn.hidden = true;
    if (bar) bar.hidden = true;
    const brand = $('.brand');
    if (brand) brand.setAttribute('href', '#/walkin');
  }
  if (hasStudio() && b.caps.shop && b.config?.settings?.show_orders_menu) api('/api/studio/orders?status=proof').then((r) => {
    S.counts = r.counts;
    drawNav(location.hash.replace(/^#\/?/, '').split(/[/?]/)[0]);
  }).catch(() => {});
  addEventListener('hashchange', route);
  const pd = pageData();
  const curHash = location.hash.replace(/^#\/?/, '');
  if (!curHash) {
    if (pd.initialRoute) history.replaceState(null, '', '#/' + String(pd.initialRoute).replace(/^\/+/, ''));
    else if (isDoorOnly()) history.replaceState(null, '', '#/walkin');
    else if (b.caps.shop) history.replaceState(null, '', '#/drops');
  }
  route();
}
addEventListener('unhandledrejection', (e) => e.preventDefault());
boot();
