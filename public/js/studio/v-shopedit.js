// Shop editor for one drop: three panes. Left, every piece (photo, price, left to sell, visible switch).
// Middle, the selected piece: name, subtitle, price, description, colour × size stock grid. Right, the
// piece's real page in a live preview; unsaved edits are pushed into it by postMessage as you type.
// Top bar: published / draft, and online orders (off = people order in person; bag and checkout hidden).
import { S, h, api, act, toast, idr } from './ui.js';
import { svg, ICON } from './app.js';
import { available } from '../shared/stock.js';
import { leadPhoto, src as tgSrc, colourOf, sizeOf } from '../tg/looks.js';

const slugify = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'item';
const OPEN = 'M14 4h6v6M20 4l-9 9M18 14v6H4V6h6';
const STATE = { live: ['Live', 'okc'], upcoming: ['Scheduled', 'warn'], soldout: ['Sold out', 'bad'], draft: ['Draft', 'neu'], archived: ['Archived', 'neu'] };
const left = (p) => p.variants.reduce((s, x) => s + available(x), 0);
const thumb = (d, p) => {
  const ph = leadPhoto({ ...p, slug: p.slug || slugify(p.name) });
  if (ph) return tgSrc(ph, 640);
  const s = S.boot?.config?.slots || {};
  const k = Object.keys(s).find((x) => x.startsWith(`drop:${d.slug}:`));
  return k ? `/img/${s[k].media}/480.webp` : '';
};
const sw = (on, label, onchange) => {
  const b = h('button.sw', { type: 'button', role: 'switch', 'aria-checked': String(!!on), 'aria-label': label }, h('span'));
  b.onclick = async () => {
    const next = b.getAttribute('aria-checked') !== 'true';
    b.setAttribute('aria-checked', String(next));
    try {
      await onchange(next);
    } catch (e) {
      b.setAttribute('aria-checked', String(!next));
      toast(e.message, { err: true });
    }
  };
  return b;
};

export async function shopEditor(v, [id, pick]) {
  const r = await api('/api/studio/shop');
  const d = r.drops.find((x) => String(x.id) === String(id));
  if (!d) {
    v.replaceChildren(h('div.page', h('h1', 'Drop not found'), h('a.btn', { href: '#/drops' }, 'Back to drops')));
    return;
  }
  const prods = d.products.slice().sort((a, b) => (b.active ? 1 : 0) - (a.active ? 1 : 0) || (a.sort ?? 0) - (b.sort ?? 0) || a.id - b.id);
  let cur = prods.find((p) => String(p.id) === String(pick)) || prods.find((p) => p.active) || prods[0];
  let dirty = false;

  // ---------------------------------------------------------------- top bar
  const stateChip = h('span.chip');
  const drawState = () => {
    const [t, c] = STATE[d.state] || [d.state, 'neu'];
    stateChip.className = 'chip ' + c;
    stateChip.textContent = t;
  };
  drawState();
  const onlineNote = h('span.hint');
  const drawOnline = () => (onlineNote.textContent = d.online ? 'People can add to bag and check out online.' : 'Off: people order in person or at the booth. The bag and checkout are hidden.');
  drawOnline();
  const pubSw = sw(d.status === 'published', 'Published', async (on) => {
    const x = await api(`/api/studio/drops/${d.id}/switch`, { method: 'POST', body: { published: on } });
    d.status = x.status;
    d.state = on ? 'live' : 'draft';
    drawState();
    toast(on ? 'Drop published. Everyone can see it.' : 'Drop is a draft now. Only the studio can see it.');
  });
  const onSw = sw(d.online, 'Online orders', async (on) => {
    const x = await api(`/api/studio/drops/${d.id}/switch`, { method: 'POST', body: { online: on } });
    d.online = x.online;
    drawOnline();
    reload();
    toast(on ? 'Online orders are on' : 'Online orders are off. In-person only.');
  });
  const top = h('div.se-top',
    h('a.btn.ghost.sm', { href: '#/drops', 'aria-label': 'Back to drops' }, '←'),
    h('div.se-t', h('h1', d.name), stateChip),
    h('label.se-sw', pubSw, h('span', h('b', 'Published'), h('span.hint', 'Visible on the shop')) ),
    h('label.se-sw', onSw, h('span', h('b', 'Online orders'), onlineNote)),
    h('div.acts',
      h('a.btn.sm', { href: `/shop`, target: '_blank', rel: 'noopener' }, svg(OPEN, 14), 'Open shop'),
      h('a.btn.ghost.sm', { href: `#/drops/${d.id}/advanced` }, 'Advanced')));

  // ---------------------------------------------------------------- left: pieces
  const list = h('ol.se-list');
  const drawList = () => {
    list.replaceChildren(...prods.map((p) => {
      const t = thumb(d, p);
      const n = left(p);
      const row = h('li.se-i' + (p === cur ? '.on' : '') + (p.active ? '' : '.off'),
        h('button.se-pick', { type: 'button', 'aria-current': p === cur ? 'true' : 'false', onclick: () => choose(p) },
          t ? h('img', { src: t, alt: '', loading: 'lazy' }) : h('span.noimg'),
          h('span.se-n', h('b.ell', p.name), h('span.mute.small', idr(p.price), ' · ', h('span' + (n === 0 ? '.out' : n <= 3 ? '.low' : ''), `${n} left`)))),
        sw(p.active, `${p.name} visible on the shop`, async (on) => {
          await api(`/api/studio/products/${p.id}`, { method: 'PUT', body: { active: on } });
          p.active = on ? 1 : 0;
          row.classList.toggle('off', !on);
          toast(on ? `${p.name} is visible` : `${p.name} is hidden from the shop`);
        }));
      return row;
    }));
  };

  // ---------------------------------------------------------------- right: live preview
  const frame = h('iframe.ed-frame', { title: 'Live preview of the piece page' });
  const box = h('div.ed-frame-box', frame);
  let size = 'phone';
  try {
    size = localStorage.getItem('studio.spv') || 'phone';
  } catch {}
  const segD = h('button.seg', { type: 'button' }, svg(ICON.desk, 15), 'Desktop');
  const segP = h('button.seg', { type: 'button' }, svg(ICON.phone, 15), 'Phone');
  const fit = () => {
    const W = box.clientWidth - 40;
    const H = box.clientHeight - 24;
    const w = size === 'desk' ? 1366 : 390;
    const s = Math.min(1, W / w);
    frame.style.width = w + 'px';
    frame.style.height = Math.max(400, (size === 'desk' ? Math.min(H, (W / 1366) * 820) : H) / s) + 'px';
    frame.style.transform = `scale(${s})`;
    segD.setAttribute('aria-pressed', String(size === 'desk'));
    segP.setAttribute('aria-pressed', String(size === 'phone'));
  };
  segD.onclick = () => { size = 'desk'; localStorage.setItem('studio.spv', size); fit(); };
  segP.onclick = () => { size = 'phone'; localStorage.setItem('studio.spv', size); fit(); };
  new ResizeObserver(fit).observe(box);
  const reload = () => (frame.src = `/studio/preview/item/${d.slug}/${cur.slug || slugify(cur.name)}?t=${Date.now()}`);
  const push = (p) => frame.contentWindow?.postMessage({ type: 'tg-preview', product: p }, location.origin);
  let ready = false;
  const onMsg = (e) => {
    if (!frame.isConnected) return removeEventListener('message', onMsg);
    if (e.origin !== location.origin || e.source !== frame.contentWindow) return;
    if (e.data?.type === 'tg-preview-ready') {
      ready = true;
      if (dirty) push(read());
    }
  };
  addEventListener('message', onMsg);

  // ---------------------------------------------------------------- middle: the piece
  const form = h('div.se-form');
  let read = () => ({});
  const draw = () => {
    const p = cur;
    if (!p) {
      form.replaceChildren(h('div.empty', 'This drop has no pieces yet. Add them in the advanced editor.'));
      return;
    }
    const name = h('input', { type: 'text', maxlength: 60, value: p.name });
    const sub = h('input', { type: 'text', maxlength: 80, value: p.subtitle || '', placeholder: 'e.g. horse print · blue or yellow sleeves' });
    const price = h('input', { type: 'number', min: 0, step: 1000, inputmode: 'numeric', value: p.price });
    const desc = h('textarea', { rows: 5, maxlength: 600, placeholder: 'What it is, the print, the fit.' }, p.description || '');
    const count = h('span.hint');
    const maxp = h('input', { type: 'number', min: 1, max: 99, inputmode: 'numeric', value: p.max_per_order ?? '', placeholder: 'No limit' });
    read = () => ({ name: name.value.trim() || p.name, subtitle: sub.value.trim(), description: desc.value.trim(), price: Math.max(0, Math.round(Number(price.value) || 0)) });
    const save = h('button.btn.pri', { type: 'button', disabled: true }, 'Save changes');
    const undo = h('button.btn.ghost', { type: 'button', disabled: true }, 'Discard');
    const state = h('span.hint', 'Saved');
    const touch = () => {
      dirty = true;
      save.disabled = undo.disabled = false;
      state.textContent = 'Unsaved changes. The preview shows them already.';
      count.textContent = `${desc.value.length} / 600`;
      if (ready) push(read());
    };
    for (const el of [name, sub, price, desc, maxp]) el.addEventListener('input', touch);
    count.textContent = `${desc.value.length} / 600`;
    save.onclick = () => act(save, async () => {
      const body = { ...read(), max_per_order: maxp.value === '' ? '' : Number(maxp.value) };
      await api(`/api/studio/products/${p.id}`, { method: 'PUT', body });
      Object.assign(p, body, { max_per_order: body.max_per_order === '' ? null : body.max_per_order });
      dirty = false;
      save.disabled = undo.disabled = true;
      state.textContent = 'Saved';
      drawList();
    }, 'Saved. The shop shows it now.');
    undo.onclick = () => { dirty = false; draw(); reload(); };

    // colour × size stock grid ("left to sell"; sold and held items are never touched)
    const cols = [...new Set(p.variants.map((x) => colourOf(x.label)))];
    const sizes = [...new Set(p.variants.map((x) => sizeOf(x.label)))];
    const cell = (x) => {
      if (!x) return h('span.mute', '–');
      const n = available(x);
      const inp = h('input.stock' + (n === 0 ? '.out' : n <= 3 ? '.low' : ''), { type: 'number', min: 0, max: 100000, inputmode: 'numeric', value: n, 'aria-label': `${p.name} ${x.label} left to sell` });
      inp.onchange = async () => {
        const val = Math.max(0, Math.floor(Number(inp.value) || 0));
        try {
          const res = await api(`/api/studio/variants/${x.id}/stock`, { method: 'POST', body: { op: 'set', n: val } });
          Object.assign(x, res.variant);
          inp.value = res.variant.available;
          inp.className = 'stock' + (res.variant.available === 0 ? ' out' : res.variant.available <= 3 ? ' low' : '');
          tot.textContent = `${left(p)} left to sell`;
          drawList();
          toast(`${p.name} ${x.label}: ${res.variant.available} left`);
        } catch (e) {
          inp.value = available(x);
          toast(e.message, { err: true });
        }
      };
      return inp;
    };
    const tot = h('span.mute.small', `${left(p)} left to sell`);
    const grid = h('div.se-grid', { style: { gridTemplateColumns: `minmax(90px,1fr) repeat(${sizes.length}, 64px)` } },
      h('span'), ...sizes.map((z) => h('span.se-h', z.toUpperCase())),
      ...cols.flatMap((c) => [h('span.se-c', c || 'one colour'), ...sizes.map((z) => cell(p.variants.find((x) => colourOf(x.label) === c && sizeOf(x.label) === z)))]));

    form.replaceChildren(
      h('div.se-head', h('h2', p.name), h('a.btn.ghost.sm', { href: `/shop/${d.slug}/${p.slug || slugify(p.name)}`, target: '_blank', rel: 'noopener' }, svg(OPEN, 14), 'Open page')),
      h('label.f', h('span', 'Name'), name),
      h('label.f', h('span', 'Short line under the name'), sub),
      h('div.se-two', h('label.f', h('span', 'Price (Rp)'), price), h('label.f', h('span', 'Max per order'), maxp)),
      h('label.f', h('span', 'Description'), desc, count),
      h('div.se-save', save, undo, state),
      ...(p.active ? [] : [h('p.hint', 'This piece is hidden, so the preview cannot show it. Switch it on in the list to see it.')]),
      h('fieldset', h('legend', 'Stock by colour and size'), sizes.length ? grid : h('p.mute.small', 'No sizes yet. Add them in the advanced editor.'), h('div.row', tot),
        h('p.hint', d.online ? 'Type how many are left to sell. Sold and held items are never touched.' : 'Online orders are off, so stock is for your own count at the booth. It does not hide anything on the shop.')));
  };

  const choose = (p) => {
    if (dirty && !confirm('Leave this piece without saving?')) return;
    dirty = false;
    cur = p;
    history.replaceState(null, '', `#/drops/${d.id}/${p.id}`);
    drawList();
    draw();
    ready = false;
    reload();
  };

  drawList();
  draw();
  v.replaceChildren(h('div.se',
    top,
    h('div.se-body',
      h('nav.se-l.scroll', { 'aria-label': 'Pieces' }, h('p.se-cap', `${prods.filter((p) => p.active).length} visible · ${prods.filter((p) => !p.active).length} hidden`), list),
      h('div.se-m.scroll', form),
      h('div.ed-r', h('div.ed-bar', h('span.mute.bold', 'Live preview'), h('div.segs', { role: 'group', 'aria-label': 'Preview size' }, segD, segP)), box))));
  if (cur) reload();
  fit();
}
