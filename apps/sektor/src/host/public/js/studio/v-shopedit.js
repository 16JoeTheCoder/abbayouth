// Merch editor for one drop.
//   #/drops/<id>          the drop's pieces as cards (photo, price, how many colours and sizes are in stock, visible switch)
//   #/drops/<id>/<piece>  one piece: pieces list | name, short line, price, description, colours × sizes | live preview
// Colours × sizes: each cell is an in-stock switch (plus a count when Settings › Shop › Count stock is on).
// Rename a colour or a size once and every variant follows; add or remove a colour or a size in one click.
// Text edits show in the preview as you type and save with one bar that appears only when something changed.
import { S, h, api, act, toast, confirmDlg, idr } from './ui.js';
import { svg, ICON } from './app.js';
import { available } from '../shared/stock.js';
import { leadPhoto, src as tgSrc, colourOf, sizeOf } from '../tg/looks.js';

const slugify = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'item';
const OPEN = 'M14 4h6v6M20 4l-9 9M18 14v6H4V6h6';
const SIDE = 'M3 4h18v16H3zM15 4v16';
const STATE = { live: ['Live', 'okc'], upcoming: ['Scheduled', 'warn'], soldout: ['Sold out', 'bad'], draft: ['Draft', 'neu'], archived: ['Archived', 'neu'] };
const sets = () => S.boot?.config?.settings || {};
const inStock = (x) => x.in_stock !== 0 && x.in_stock !== false;
const stockLine = (p) => {
  const n = p.variants.filter(inStock).length;
  if (sets().count_stock) return `${p.variants.filter(inStock).reduce((s, x) => s + available(x), 0)} left to sell`;
  return p.variants.length ? `${n} of ${p.variants.length} in stock` : 'no colours or sizes yet';
};
const label = (c, z) => (c ? `${c} · ${z}` : z);
const thumb = (d, p) => {
  const ph = leadPhoto({ ...p, slug: p.slug || slugify(p.name) });
  if (ph) return tgSrc(ph, 640);
  const s = S.boot?.config?.slots || {};
  const k = Object.keys(s).find((x) => x.startsWith(`drop:${d.slug}:`));
  return k ? `/img/${s[k].media}/480.webp` : '';
};
const sw = (on, lbl, onchange) => {
  const b = h('button.sw', { type: 'button', role: 'switch', 'aria-checked': String(!!on), 'aria-label': lbl }, h('span'));
  b.onclick = async (e) => {
    e.preventDefault();
    const next = b.getAttribute('aria-checked') !== 'true';
    b.setAttribute('aria-checked', String(next));
    try {
      await onchange(next);
    } catch (err) {
      b.setAttribute('aria-checked', String(!next));
      toast(err.message, { err: true });
    }
  };
  return b;
};

function topBar(d, back, extra) {
  const chip = h('span.chip');
  const draw = () => {
    const [t, c] = STATE[d.state] || [d.state, 'neu'];
    chip.className = 'chip ' + c;
    chip.textContent = t;
  };
  draw();
  const pub = sw(d.status === 'published', 'Published', async (on) => {
    const x = await api(`/api/studio/drops/${d.id}/switch`, { method: 'POST', body: { published: on } });
    d.status = x.status;
    d.state = on ? 'live' : 'draft';
    draw();
    toast(on ? 'Drop published. Everyone can see it.' : 'Drop is a draft now. Only the studio can see it.');
  });
  const s = sets();
  return h('div.se-top',
    h('a.btn.ghost.sm', { href: back.href, 'aria-label': back.label }, '←'),
    h('div.se-t', h('div', h('p.se-kick', 'aboveall · ' + (d.number || 'drop')), h('h1', d.name)), chip),
    h('label.se-sw', pub, h('span', h('b', 'Published'), h('span.hint', 'Visible on the shop'))),
    h('span.hint.se-mode', s.online_orders ? 'Online orders are on.' : 'People order in person.', ' ', h('a', { href: '#/settings' }, 'Shop settings')),
    h('div.acts', ...(extra || []), h('a.btn.sm', { href: `/aboveall`, target: '_blank', rel: 'noopener' }, svg(OPEN, 14), 'Open aboveall')));
}

// ------------------------------------------------------------------ the drop's pieces as cards
function pieceCards(v, d, fulfillment = { default: 'preorder', products: {} }) {
  const prods = d.products.slice().sort((a, b) => (b.active ? 1 : 0) - (a.active ? 1 : 0) || (a.sort ?? 0) - (b.sort ?? 0) || a.id - b.id);
  const fState = { default: fulfillment?.default || 'preorder', products: { ...(fulfillment?.products || {}) } };
  const modeOf = (p) => fState.products[String(p.id)] || fState.default || 'preorder';
  const pillRefs = new Map();

  const syncPills = () => {
    for (const [pid, btn] of pillRefs.entries()) {
      const m = fState.products[String(pid)] || fState.default || 'preorder';
      const isIn = m === 'in_stock';
      btn.className = 'btn sm ' + (isIn ? 'okc' : '');
      btn.style.background = isIn ? 'rgba(25,224,200,.16)' : 'rgba(255,77,0,.14)';
      btn.style.borderColor = isIn ? '#19E0C8' : '#FF4D00';
      btn.style.color = isIn ? '#19E0C8' : '#FF8547';
      btn.textContent = isIn ? 'In Stock · POS' : 'Preorder';
      btn.setAttribute('aria-pressed', String(isIn));
    }
  };

  const setAll = async (mode, btn) => {
    await act(
      btn,
      async () => {
        const res = await api('/api/admin/preorder/fulfillment', { method: 'POST', body: { default: mode, products: {} } });
        fState.default = res.fulfillment.default;
        fState.products = { ...(res.fulfillment.products || {}) };
        syncPills();
      },
      mode === 'in_stock' ? 'All products set to In Stock · POS' : 'All products set to Preorder',
    );
  };

  const allInStockBtn = h('button.btn.sm', { type: 'button', onclick: (e) => setAll('in_stock', e.currentTarget) }, 'Set All: In Stock');
  const allPreorderBtn = h('button.btn.sm', { type: 'button', onclick: (e) => setAll('preorder', e.currentTarget) }, 'Set All: Preorder');

  const add = h('button.btn.pri.sm', { type: 'button' }, svg(ICON.plus, 14, 2.4), 'Add a piece');
  add.onclick = () => act(add, async () => {
    const x = await api('/api/studio/products', { method: 'POST', body: { drop_id: d.id, name: 'new piece', price: 0, active: false } });
    for (const [i, z] of ['s', 'm', 'l', 'xl'].entries()) await api('/api/studio/variants', { method: 'POST', body: { product_id: x.id, label: z, total: 0, sort: i } });
    location.hash = `#/drops/${d.id}/${x.id}`;
  }, 'Piece added. It stays hidden until you switch it on.');
  const card = (p) => {
    const t = thumb(d, p);
    const boothPill = h('button.btn.sm', {
      type: 'button',
      title: 'Click to toggle booth status between In Stock · POS and Preorder',
      onclick: async (e) => {
        e.preventDefault();
        e.stopPropagation();
        const nextMode = modeOf(p) === 'in_stock' ? 'preorder' : 'in_stock';
        await act(
          boothPill,
          async () => {
            const res = await api('/api/admin/preorder/fulfillment', { method: 'POST', body: { product_id: p.id, mode: nextMode } });
            fState.default = res.fulfillment.default;
            fState.products = { ...(res.fulfillment.products || {}) };
            syncPills();
          },
          `${p.name}: ${nextMode === 'in_stock' ? 'In Stock · POS' : 'Preorder'}`,
        );
      },
    });
    pillRefs.set(p.id, boothPill);
    const el = h('li.mc' + (p.active ? '' : '.off'),
      h('a.mc-a', { href: `#/drops/${d.id}/${p.id}` },
        h('span.mc-ph', t ? h('img', { src: t, alt: '', loading: 'lazy', decoding: 'async' }) : h('span.noimg', p.name)),
        h('span.mc-t', h('b', p.name), h('span', idr(p.price)), h('span.mute.small', stockLine(p)))),
      h('div.mc-sw', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' } },
        h('label', { style: { display: 'inline-flex', alignItems: 'center', gap: '8px' } }, sw(p.active, `${p.name} visible on the shop`, async (on) => {
          await api(`/api/studio/products/${p.id}`, { method: 'PUT', body: { active: on } });
          p.active = on ? 1 : 0;
          el.classList.toggle('off', !on);
          toast(on ? `${p.name} is visible` : `${p.name} is hidden from the shop`);
        }), h('span.small', 'Visible')),
        boothPill));
    return el;
  };
  const delDrop = h(
    'button.btn.danger.sm',
    {
      type: 'button',
      onclick: async () => {
        if (!(await confirmDlg(`Delete drop “${d.name}”?`, 'This permanently removes the drop, its pieces, and its sizes. Drops with orders cannot be deleted — archive them instead.', { danger: true, ok: 'Delete drop' }))) return;
        try {
          await act(delDrop, () => api(`/api/studio/drops/${d.id}`, { method: 'DELETE' }), 'Drop deleted');
          location.hash = '#/drops';
        } catch (err) {
          toast(err.message || 'Could not delete drop', { err: true, ms: 6000 });
        }
      },
    },
    svg(ICON.trash, 14),
    'Delete drop',
  );
  v.replaceChildren(h('div.se',
    topBar(d, { href: '#/drops', label: 'Back to merch' }, [h('a.btn.ghost.sm', { href: `#/drops/${d.id}/advanced` }, 'Drop details'), delDrop]),
    h('div.page.mc-page',
      h('div.page-hd', h('h2', `${prods.length} piece${prods.length === 1 ? '' : 's'}`), h('div.acts', allInStockBtn, allPreorderBtn, h('a.btn.sm', { href: location.pathname.startsWith('/_ops/') ? '/_ops/desk#merch' : '/desk#merch' }, 'Open /desk →'), add)),
      prods.length ? h('ul.mc-grid', prods.map(card)) : h('div.panel.empty', 'No pieces yet. Add the first one.'),
      h('p.mute.small', 'Click a piece to edit its name, price, description, colours and sizes. Use the Booth Status pill to switch any product between In Stock · POS and Preorder.'))));
  syncPills();
}

export async function shopEditor(v, [id, pick]) {
  const [r, preBoot] = await Promise.all([
    api('/api/studio/shop'),
    api('/api/admin/preorder/boot').catch(() => ({ fulfillment: { default: 'preorder', products: {} } })),
  ]);
  const d = r.drops.find((x) => String(x.id) === String(id));
  if (!d) {
    v.replaceChildren(h('div.page', h('h1', 'Drop not found'), h('a.btn', { href: '#/drops' }, 'Back to merch')));
    return;
  }
  if (!pick) return pieceCards(v, d, preBoot?.fulfillment);
  const prods = d.products.slice().sort((a, b) => (b.active ? 1 : 0) - (a.active ? 1 : 0) || (a.sort ?? 0) - (b.sort ?? 0) || a.id - b.id);
  let cur = prods.find((p) => String(p.id) === String(pick)) || prods[0];
  let dirty = false;
  const counting = !!sets().count_stock;

  // ---------------------------------------------------------------- left: pieces
  const list = h('ol.se-list');
  const drawList = () => {
    list.replaceChildren(...prods.map((p) => {
      const t = thumb(d, p);
      return h('li.se-i' + (p === cur ? '.on' : '') + (p.active ? '' : '.off'),
        h('button.se-pick', { type: 'button', 'aria-current': p === cur ? 'true' : 'false', onclick: () => choose(p) },
          t ? h('img', { src: t, alt: '', loading: 'lazy' }) : h('span.noimg'),
          h('span.se-n', h('b.ell', p.name), h('span.mute.small', idr(p.price), ' · ', stockLine(p)))));
    }));
  };

  // ---------------------------------------------------------------- right: live preview (collapsible, opens on the buy block)
  const frame = h('iframe.ed-frame', { title: 'Live preview of the piece page' });
  const box = h('div.ed-frame-box', frame);
  let size = 'phone';
  let shut = false;
  try {
    size = localStorage.getItem('studio.spv') || 'phone';
    shut = localStorage.getItem('studio.spshut') === '1';
  } catch {}
  const segD = h('button.seg', { type: 'button' }, svg(ICON.desk, 15), 'Desktop');
  const segP = h('button.seg', { type: 'button' }, svg(ICON.phone, 15), 'Phone');
  const fit = () => {
    if (shut) return;
    const W = box.clientWidth - 40;
    const H = box.clientHeight - 24;
    if (W <= 0) return;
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
  const reload = () => { if (!shut && cur) frame.src = `/_ops/preview/item/${d.slug}/${cur.slug || slugify(cur.name)}?t=${Date.now()}#buy`; };
  let ready = false;
  let read = () => ({});
  const push = () => ready && frame.contentWindow?.postMessage({ type: 'tg-preview', product: { ...read(), variants: cur.variants.map((x) => ({ id: x.id, label: x.label, in_stock: inStock(x), available: inStock(x) ? (counting ? available(x) : 1) : 0 })) } }, location.origin);
  const onMsg = (e) => {
    if (!frame.isConnected) return removeEventListener('message', onMsg);
    if (e.origin !== location.origin || e.source !== frame.contentWindow) return;
    if (e.data?.type === 'tg-preview-ready') {
      ready = true;
      if (dirty) push();
    }
  };
  addEventListener('message', onMsg);
  const right = h('div.ed-r');
  const hide = h('button.btn.ghost.sm', { type: 'button', 'aria-label': 'Hide the preview' }, svg(SIDE, 15), 'Hide');
  const showBtn = h('button.btn.sm.se-show', { type: 'button' }, svg(ICON.eye, 15), 'Show preview');
  const body = h('div.se-body');
  const setShut = (on) => {
    shut = on;
    try { localStorage.setItem('studio.spshut', on ? '1' : '0'); } catch {}
    body.classList.toggle('noprev', on);
    right.hidden = on;
    showBtn.hidden = !on;
    if (!on) { ready = false; reload(); requestAnimationFrame(fit); }
  };
  hide.onclick = () => setShut(true);
  showBtn.onclick = () => setShut(false);
  right.append(h('div.ed-bar', h('span.mute.bold', 'Live preview'), h('div.segs', { role: 'group', 'aria-label': 'Preview size' }, segD, segP), hide), box);

  // ---------------------------------------------------------------- save bar: only while something changed
  const bar = h('div.se-bar', { hidden: true });
  let saveFn = null;
  let undoFn = null;
  const barSave = h('button.btn.pri', { type: 'button' }, 'Save changes');
  const barUndo = h('button.btn.ghost', { type: 'button' }, 'Discard');
  bar.append(h('span', h('b', 'Unsaved changes'), h('span.hint', ' The preview shows them already.')), barUndo, barSave);
  barSave.onclick = () => saveFn && act(barSave, saveFn, 'Saved. The shop shows it now.');
  barUndo.onclick = () => undoFn && undoFn();
  const setDirty = (on) => {
    dirty = on;
    bar.hidden = !on;
  };

  // colours (rows) × sizes (columns); every change saves at once and shows in the preview
  const variantsBox = (p) => {
    const box = h('fieldset.vt');
    const run = async (fn, ok) => {
      try {
        await fn();
        if (ok) toast(ok);
      } catch (e) {
        toast(e.message, { err: true, ms: 6000 });
      }
      drawList();
      push();
      paint();
    };
    const paint = () => {
      const cols = [...new Set(p.variants.map((x) => colourOf(x.label)))];
      const sizes = [...new Set(p.variants.map((x) => sizeOf(x.label)))];
      const find = (c, z) => p.variants.find((x) => colourOf(x.label) === c && sizeOf(x.label) === z);
      const rename = (kind, from, to) => run(async () => {
        to = to.trim().toLowerCase();
        if (!to || to === from) return;
        for (const x of p.variants.filter((y) => (kind === 'c' ? colourOf(y.label) : sizeOf(y.label)) === from)) {
          const nl = kind === 'c' ? label(to, sizeOf(x.label)) : label(colourOf(x.label), to);
          await api(`/api/studio/variants/${x.id}`, { method: 'PUT', body: { label: nl } });
          x.label = nl;
        }
      }, 'Renamed everywhere');
      const remove = (kind, key) => run(async () => {
        const gone = p.variants.filter((y) => (kind === 'c' ? colourOf(y.label) : sizeOf(y.label)) === key);
        for (const x of gone) {
          await api(`/api/studio/variants/${x.id}`, { method: 'DELETE' });
          p.variants = p.variants.filter((y) => y !== x);
        }
      }, kind === 'c' ? `Removed ${key || 'the colour'}` : `Removed size ${key}`);
      const addRow = (kind) => run(async () => {
        const name = (prompt(kind === 'c' ? 'New colour (e.g. navy)' : 'New size (e.g. xxl)') || '').trim().toLowerCase();
        if (!name) return;
        const pairs = kind === 'c' ? (sizes.length ? sizes : ['one size']).map((z) => label(name, z)) : (cols.length ? cols : ['']).map((c) => label(c, name));
        let sort = Math.max(0, ...p.variants.map((x) => x.sort ?? 0)) + 1;
        for (const lbl of pairs) {
          if (p.variants.some((x) => x.label === lbl)) continue;
          const x = await api('/api/studio/variants', { method: 'POST', body: { product_id: p.id, label: lbl, total: 0, sort } });
          p.variants.push({ id: x.id, label: lbl, total: 0, sold_paid: 0, held: 0, sold_onsite: 0, in_stock: 1, sort: sort++ });
        }
      }, kind === 'c' ? 'Colour added, in stock in every size' : 'Size added, in stock in every colour');
      const nameIn = (kind, val) => {
        const i = h('input.vt-name', { type: 'text', maxlength: kind === 'c' ? 40 : 16, value: val, 'aria-label': kind === 'c' ? `Colour name ${val}` : `Size ${val}` });
        i.onkeydown = (e) => e.key === 'Enter' && i.blur();
        i.onchange = () => rename(kind, val, i.value);
        return i;
      };
      const x_ = (kind, key, n) =>
        h(
          'button.ico.vt-x',
          {
            type: 'button',
            'aria-label': `Delete ${kind === 'c' ? 'colour' : 'size'} ${key}`,
            title: 'Delete',
            onclick: async () => {
              const title = `Delete ${kind === 'c' ? `colour “${key || 'one colour'}”` : `size “${key}”`}?`;
              const desc = `This removes ${n} variant${n === 1 ? '' : 's'}. Variants with existing sales cannot be deleted — set stock to 0 instead.`;
              if (!(await confirmDlg(title, desc, { danger: true, ok: 'Delete' }))) return;
              await remove(kind, key);
            },
          },
          svg(ICON.trash, 13),
        );
      const cell = (c, z) => {
        const x = find(c, z);
        if (!x) {
          return h('button.btn.ghost.sm.vt-add', { type: 'button', title: 'Add this one', 'aria-label': `Add ${label(c, z)}`, onclick: () => run(async () => {
            const lbl = label(c, z);
            const r2 = await api('/api/studio/variants', { method: 'POST', body: { product_id: p.id, label: lbl, total: 0, sort: p.variants.length } });
            p.variants.push({ id: r2.id, label: lbl, total: 0, sold_paid: 0, held: 0, sold_onsite: 0, in_stock: 1 });
          }) }, '+');
        }
        const t = sw(inStock(x), `${label(c || p.name, z)} in stock`, async (on) => {
          await api(`/api/studio/variants/${x.id}`, { method: 'PUT', body: { in_stock: on } });
          x.in_stock = on ? 1 : 0;
          drawList();
          push();
          note.textContent = stockLine(p);
        });
        const delV = h(
          'button.ico',
          {
            type: 'button',
            title: `Delete ${x.label}`,
            'aria-label': `Delete variant ${x.label}`,
            style: { width: '24px', height: '24px', minWidth: '24px', minHeight: '24px', opacity: 0.7 },
            onclick: async () => {
              if (!(await confirmDlg(`Delete size “${x.label}”?`, 'Sizes with existing sales cannot be deleted — set stock to 0 instead.', { danger: true, ok: 'Delete size' }))) return;
              await run(async () => {
                await api(`/api/studio/variants/${x.id}`, { method: 'DELETE' });
                p.variants = p.variants.filter((y) => y !== x);
              }, `Deleted ${x.label}`);
            },
          },
          svg(ICON.x, 12),
        );
        if (!counting) return h('span.vt-c', t, delV);
        const n = available(x);
        const inp = h('input.stock' + (n === 0 ? '.out' : n <= 3 ? '.low' : ''), { type: 'number', min: 0, max: 100000, inputmode: 'numeric', value: n, 'aria-label': `${label(c || p.name, z)} left to sell` });
        inp.onchange = () => run(async () => {
          const res = await api(`/api/studio/variants/${x.id}/stock`, { method: 'POST', body: { op: 'set', n: Math.max(0, Math.floor(Number(inp.value) || 0)) } });
          Object.assign(x, res.variant);
        });
        return h('span.vt-c', t, inp, delV);
      };
      const note = h('span.mute.small', stockLine(p));
      const grid = h('div.vt-grid', { style: { gridTemplateColumns: `minmax(130px,2.6fr) repeat(${sizes.length}, minmax(${counting ? 64 : 50}px,1fr))` } },
        h('span.vt-h.vt-l', 'colour'), ...sizes.map((z) => h('span.vt-h', nameIn('z', z), x_('z', z, p.variants.filter((y) => sizeOf(y.label) === z).length))),
        ...cols.flatMap((c) => [h('span.vt-r', c ? nameIn('c', c) : h('span.mute.small', 'one colour'), x_('c', c, p.variants.filter((y) => colourOf(y.label) === c).length)), ...sizes.map((z) => cell(c, z))]));
      box.replaceChildren(
        h('legend', 'Colours and sizes'),
        h('p.hint', counting ? 'Switch a size off when it’s out. The number is how many are left to sell; sold and held items are never touched.' : 'Switch a size off when it’s out of stock. Type over a colour or a size to rename it everywhere.'),
        sizes.length ? h('div.vt-wrap', grid) : h('p.mute.small', 'No sizes yet.'),
        h('div.row', h('button.btn.sm', { type: 'button', onclick: () => addRow('c') }, svg(ICON.plus, 13, 2.4), 'Add colour'), h('button.btn.sm', { type: 'button', onclick: () => addRow('z') }, svg(ICON.plus, 13, 2.4), 'Add size'), note));
    };
    paint();
    return box;
  };

  // ---------------------------------------------------------------- middle: the piece
  const form = h('div.se-form');
  const draw = () => {
    const p = cur;
    if (!p) {
      form.replaceChildren(h('div.empty', 'This drop has no pieces yet.'));
      return;
    }
    const name = h('input', { type: 'text', maxlength: 60, value: p.name });
    const sub = h('input', { type: 'text', maxlength: 80, value: p.subtitle || '', placeholder: 'e.g. horse print · blue or yellow sleeves' });
    const price = h('input', { type: 'number', min: 0, step: 1000, inputmode: 'numeric', value: p.price });
    const desc = h('textarea', { rows: 5, maxlength: 600, placeholder: 'What it is, the print, the fit.' }, p.description || '');
    const count = h('span.hint');
    read = () => ({ name: name.value.trim() || p.name, subtitle: sub.value.trim(), description: desc.value.trim(), price: Math.max(0, Math.round(Number(price.value) || 0)) });
    const touch = () => {
      setDirty(true);
      count.textContent = `${desc.value.length} / 600`;
      push();
    };
    for (const el of [name, sub, price, desc]) el.addEventListener('input', touch);
    count.textContent = `${desc.value.length} / 600`;
    const title = h('h2', p.name);
    saveFn = async () => {
      const b = read();
      await api(`/api/studio/products/${p.id}`, { method: 'PUT', body: b });
      Object.assign(p, b);
      setDirty(false);
      drawList();
      title.textContent = p.name;
    };
    undoFn = () => { setDirty(false); draw(); ready = false; reload(); };
    const visHint = h('span.hint', p.active ? 'People can see this piece.' : 'Hidden. The preview can’t show it until it’s on.');
    const vis = h('label.se-sw', sw(p.active, 'Visible on the shop', async (on) => {
      await api(`/api/studio/products/${p.id}`, { method: 'PUT', body: { active: on } });
      p.active = on ? 1 : 0;
      visHint.textContent = on ? 'People can see this piece.' : 'Hidden. The preview can’t show it until it’s on.';
      drawList();
      toast(on ? `${p.name} is visible` : `${p.name} is hidden from the shop`);
      ready = false;
      reload();
    }), h('span', h('b', 'Visible on the shop'), visHint));
    form.replaceChildren(
      h('div.se-head', title, h('a.btn.ghost.sm', { href: `/aboveall/${d.slug}/${p.slug || slugify(p.name)}`, target: '_blank', rel: 'noopener' }, svg(OPEN, 14), 'Open page')),
      vis,
      h('label.f', h('span', 'Name'), name),
      h('label.f', h('span', 'Short line under the name'), sub),
      h('label.f', h('span', 'Price (Rp)'), price),
      h('label.f', h('span', 'Description'), desc, count),
      variantsBox(p));
  };

  const choose = (p) => {
    if (dirty && !confirm('Leave this piece without saving?')) return;
    setDirty(false);
    cur = p;
    history.replaceState(null, '', `#/drops/${d.id}/${p.id}`);
    drawList();
    draw();
    ready = false;
    reload();
  };

  drawList();
  draw();
  const delPiece = h(
    'button.btn.danger.sm',
    {
      type: 'button',
      onclick: async () => {
        if (!cur) return;
        if (!(await confirmDlg(`Delete piece “${cur.name}”?`, 'This permanently removes the piece and all its colours and sizes. Pieces with orders or on-site sales cannot be deleted — hide it instead.', { danger: true, ok: 'Delete piece' }))) return;
        try {
          await act(delPiece, () => api(`/api/studio/products/${cur.id}`, { method: 'DELETE' }), 'Piece deleted');
          prods.splice(prods.indexOf(cur), 1);
          location.hash = `#/drops/${d.id}`;
        } catch (err) {
          toast(err.message || 'Could not delete piece', { err: true, ms: 6000 });
        }
      },
    },
    svg(ICON.trash, 14),
    'Delete piece',
  );
  body.append(
    h('nav.se-l.scroll', { 'aria-label': 'Pieces' }, h('p.se-cap', h('a', { href: `#/drops/${d.id}` }, 'All pieces'), ` · ${prods.filter((p) => p.active).length} visible`), list),
    h('div.se-m.scroll', form, bar),
    right);
  v.replaceChildren(h('div.se', topBar(d, { href: `#/drops/${d.id}`, label: 'Back to the pieces' }, [showBtn, delPiece]), body));
  setShut(shut);
  fit();
}
