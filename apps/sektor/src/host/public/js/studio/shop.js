// Studio shop: drops (template, slots, schedule, products, sizes, stock), orders (proof viewer,
// approve / reject), merch table (sell + collect), on-site sales, CSV import + exports.
import { S, h, api, act, toast, confirmDlg, field, textField, slotRow, fmtTime, toLocalInput, fromLocalInput, idr, download } from './ui.js';

const avail = (v) => Math.max(0, v.total - v.sold_paid - v.held - v.sold_onsite);
const pill = (state) => h('span.st-pill.' + state, state === 'soldout' ? 'sold out' : state);

// =============================================================== drops
export async function dropsView(v, [id]) {
  const r = await api('/api/studio/shop');
  if (id) return dropEditor(v, r, Number(id));
  const name = h('input', { type: 'text', maxlength: 60, placeholder: 'e.g. light tee' });
  const slug = h('input', { type: 'text', maxlength: 40, placeholder: 'light-tee' });
  name.oninput = () => (slug.value = name.value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40));
  const tpl = h('select', ...Object.entries(r.templates).map(([k, t]) => h('option', { value: k }, t.label)));
  const create = h('button.btn', { type: 'button' }, 'create drop');
  create.onclick = () => act(create, async () => { const x = await api('/api/studio/drops', { method: 'POST', body: { name: name.value, slug: slug.value, template: tpl.value } }); location.hash = `#/drops/${x.id}`; }, 'drop created as a draft');
  const live = r.drops.filter((d) => ['live', 'upcoming', 'soldout'].includes(d.state)).length;
  v.replaceChildren(h('h1', 'drops'), h('p.lead', `A drop is a template plus your photos, words, products and stock. ${live} of ${r.maxLive} live or scheduled.`),
    h('div.tablewrap', h('table', h('thead', h('tr', h('th', 'drop'), h('th', 'template'), h('th', 'state'), h('th', 'left'), h('th', 'opens'), h('th', ''))),
      h('tbody', r.drops.map((d) => {
        const del = h('button.btn.danger.sm', { type: 'button' }, 'delete');
        del.onclick = async () => {
          if (!(await confirmDlg(`Delete drop “${d.name}”?`, 'This permanently deletes the drop, its products, and all sizes. Drops with orders cannot be deleted — archive them instead.', { danger: true, ok: 'Delete drop' }))) return;
          try {
            await act(del, () => api(`/api/studio/drops/${d.id}`, { method: 'DELETE' }), 'drop deleted');
            dropsView(v, []);
          } catch (err) {
            toast(err.message || 'Could not delete drop', { err: true, ms: 6000 });
          }
        };
        return h('tr', h('td', h('div', d.name), h('div.muted', '/aboveall/' + d.slug + (d.is_sample ? ' · sample' : ''))), h('td', d.template), h('td', pill(d.state)), h('td', `${d.available} / ${d.total}`), h('td', fmtTime(d.opens_at) || 'now'), h('td', h('div.row', { style: { gap: '6px' } }, h('a.btn.sm', { href: `#/drops/${d.id}` }, 'edit'), del)));
      })))),
    h('h2', 'new drop'), h('div.box', { style: { maxWidth: '640px' } }, field('name', name), field('link name', slug, 'abbayouthpluit.com/aboveall/…'), field('template', tpl), h('div.row', create)));
}

async function dropEditor(v, r, id) {
  const d = r.drops.find((x) => x.id === id);
  if (!d) return v.replaceChildren(h('h1', 'drop not found'), h('a', { href: '#/drops' }, 'back to drops'));
  const tpl = r.templates[d.template];
  const name = textField('name', d.name, 60);
  const num = textField('number label (e.g. drop 02)', d.number || '', 20);
  const tag = textField('tagline (shop home)', d.copy.tagline || '', 160);
  const bodyF = textField('description', d.copy.body || '', 600, { multiline: true });
  const tplSel = h('select', ...Object.entries(r.templates).map(([k, t]) => h('option', { value: k, selected: k === d.template }, t.label)));
  const opens = h('input', { type: 'datetime-local', value: toLocalInput(d.opens_at) });
  const days = h('input', { type: 'number', min: 0, max: 365, value: d.archive_after_days });
  const sort = h('input', { type: 'number', min: -999, max: 999, value: d.sort });
  const pub = h('input', { type: 'checkbox', checked: d.status === 'published' });
  const caps = (d.copy.captions || []).slice();
  while (caps.length < tpl.captions) caps.push({ title: '', body: '' });
  const capFields = caps.slice(0, tpl.captions).map((c, k) => [textField(`step ${k + 1} title`, c.title, 40), textField(`step ${k + 1} text`, c.body, 160)]);
  const facts = (d.copy.facts || []).concat([{ k: '', v: '' }, { k: '', v: '' }]).slice(0, 6);
  const factFields = facts.map((f) => [h('input', { type: 'text', maxlength: 30, value: f.k, placeholder: 'e.g. made', 'aria-label': 'fact label' }), h('input', { type: 'text', maxlength: 80, value: f.v, placeholder: 'e.g. 25 pieces, numbered', 'aria-label': 'fact text' })]);
  const save = h('button.btn', { type: 'button' }, 'save drop');
  save.onclick = () => act(save, async () => {
    await api(`/api/studio/drops/${d.id}`, { method: 'PUT', body: {
      name: name.el.value, number: num.el.value, template: tplSel.value, status: pub.checked ? 'published' : 'draft', opens_at: fromLocalInput(opens.value), archive_after_days: days.value, sort: sort.value, scene: d.scene || '',
      copy: { tagline: tag.el.value, body: bodyF.el.value, captions: capFields.map(([a, b]) => ({ title: a.el.value, body: b.el.value })), facts: factFields.map(([a, b]) => ({ k: a.value, v: b.value })) },
    } });
    if (tplSel.value !== d.template) dropsView(v, [String(id)]);
  }, 'drop saved');
  const arch = h('button.btn.line', { type: 'button' }, d.archived_at ? 'un-archive' : 'archive now');
  arch.onclick = async () => {
    if (!d.archived_at && !(await confirmDlg('archive this drop?', 'It moves to the archive with a sold-out stamp and can’t be bought.'))) return;
    await act(arch, () => api(`/api/studio/drops/${d.id}/archive`, { method: 'POST', body: { archived: !d.archived_at } }), d.archived_at ? 'back in the shop' : 'archived');
    dropsView(v, [String(id)]);
  };

  const delDrop = h('button.btn.danger', { type: 'button' }, 'delete drop');
  delDrop.onclick = async () => {
    if (!(await confirmDlg(`Delete drop “${d.name}”?`, 'This permanently removes the drop, all its products, and all its sizes. Drops with existing orders cannot be deleted — archive them instead.', { danger: true, ok: 'Delete drop' }))) return;
    try {
      await act(delDrop, () => api(`/api/studio/drops/${d.id}`, { method: 'DELETE' }), 'drop deleted');
      location.hash = '#/drops';
    } catch (err) {
      toast(err.message || 'Could not delete drop', { err: true, ms: 6000 });
    }
  };

  const slots = Object.entries(tpl.slots).map(([k, label]) => slotRow(`drop:${d.slug}:${k}`, label, S.boot.config.slots[`drop:${d.slug}:${k}`], { onChange: (c) => (c ? (S.boot.config.slots[`drop:${d.slug}:${k}`] = c) : delete S.boot.config.slots[`drop:${d.slug}:${k}`]) }));

  v.replaceChildren(
    h('a', { href: '#/drops' }, '← all drops'),
    h('div.row', { style: { justifyContent: 'space-between', marginTop: '8px' } }, h('h1', d.name), h('div.row', pill(d.state), h('a.btn.line.sm', { href: `/aboveall/${d.slug}`, target: '_blank', rel: 'noopener' }, 'open page'))),
    d.is_sample ? h('p.lead', { style: { color: 'var(--lime)' } }, 'This is the sample drop. Rename it and change everything, or leave it as a draft.') : null,
    h('div.split',
      h('div.col', name.wrap, num.wrap, tag.wrap, bodyF.wrap, field('template', tplSel, 'Changing the template changes which photo spots the drop has.'),
        h('label.check', pub, 'published (visible in the shop)'), field('opens at (Jakarta time, empty = now)', opens, 'Before this, the drop shows as upcoming with a countdown.'), field('archive this many days after selling out', days), field('order on shop home (lower first)', sort),
        capFields.length ? h('h3', 'motion captions') : null, ...capFields.flat().map((f) => f.wrap),
        h('h3', 'facts list (product page)'), ...factFields.map(([a, b]) => h('div.row', a, b)),
        h('div.row', save, arch, delDrop)),
      h('div.col', h('h3', 'photos'), ...slots)),
    h('h2', 'products + stock'), productsBlock(d, () => dropsView(v, [String(id)])),
  );
}

function productsBlock(d, reload) {
  const wrap = h('div.col');
  for (const p of d.products) {
    const nm = h('input', { type: 'text', maxlength: 60, value: p.name, 'aria-label': 'product name' });
    const sub = h('input', { type: 'text', maxlength: 80, value: p.subtitle || '', placeholder: 'subtitle', 'aria-label': 'subtitle' });
    const price = h('input', { type: 'number', min: 0, value: p.price, 'aria-label': 'price IDR' });
    const maxp = h('input', { type: 'number', min: 1, max: 99, value: p.max_per_order ?? '', placeholder: 'no limit', 'aria-label': 'max per order' });
    const desc = h('textarea', { maxlength: 600, rows: 2, placeholder: 'description' });
    desc.value = p.description || '';
    const sg = h('textarea', { maxlength: 600, rows: 2, placeholder: 'size guide (optional)' });
    sg.value = p.size_guide || '';
    const active = h('input', { type: 'checkbox', checked: !!p.active });
    const save = h('button.btn.sm', { type: 'button' }, 'save product');
    save.onclick = () => act(save, () => api(`/api/studio/products/${p.id}`, { method: 'PUT', body: { name: nm.value, subtitle: sub.value, price: price.value, max_per_order: maxp.value, description: desc.value, size_guide: sg.value, active: active.checked, sort: p.sort } }), 'product saved');
    const rows = p.variants.map((x) => {
      const n = h('input', { type: 'number', min: 0, max: 100000, value: '', placeholder: 'n', 'aria-label': `amount for ${x.label}`, style: { width: '90px' } });
      const op = (kind, label, verb) => {
        const b = h('button.btn.line.sm', { type: 'button' }, label);
        b.onclick = async () => {
          if (n.value === '') return n.focus();
          if (!(await confirmDlg(`${verb} ${n.value} · ${p.name} ${x.label}?`, kind === 'sold' ? 'These count as sold on site and come off the live stock.' : kind === 'set' ? 'This sets how many are left to sell right now.' : 'This adds to the total stock.'))) return;
          await act(b, () => api(`/api/studio/variants/${x.id}/stock`, { method: 'POST', body: { op: kind, n: n.value } }), 'stock updated');
          reload();
        };
        return b;
      };
      const delV = h('button.btn.danger.sm', { type: 'button', 'aria-label': `Delete size ${x.label}` }, 'delete');
      delV.onclick = async () => {
        if (!(await confirmDlg(`Delete size “${x.label}” from ${p.name}?`, 'Sizes with existing sales cannot be deleted — set stock to 0 instead.', { danger: true, ok: 'Delete size' }))) return;
        try {
          await act(delV, () => api(`/api/studio/variants/${x.id}`, { method: 'DELETE' }), 'size deleted');
          reload();
        } catch (err) {
          toast(err.message || 'Could not delete size', { err: true, ms: 6000 });
        }
      };
      return h('tr', h('td', x.label), h('td', String(x.total)), h('td', String(x.sold_paid)), h('td', String(x.held)), h('td', String(x.sold_onsite)), h('td', h('b', { style: { color: 'var(--lemon)' } }, String(avail(x)))),
        h('td', h('div.row', n, op('add', 'add', 'add'), op('set', 'set left', 'set left to'), op('sold', 'mark sold', 'mark sold'), delV)));
    });
    const lab = h('input', { type: 'text', maxlength: 20, placeholder: 'size, e.g. xl', 'aria-label': 'new size label', style: { width: '140px' } });
    const tot = h('input', { type: 'number', min: 0, placeholder: 'stock', 'aria-label': 'new size stock', style: { width: '100px' } });
    const addV = h('button.btn.sm', { type: 'button' }, 'add size');
    addV.onclick = () => act(addV, async () => { await api('/api/studio/variants', { method: 'POST', body: { product_id: p.id, label: lab.value, total: tot.value || 0, sort: p.variants.length } }); reload(); }, 'size added');
    wrap.append(h('div.box',
      h('div.grid', { style: { gridTemplateColumns: 'repeat(auto-fill,minmax(200px,1fr))' } }, field('name', nm), field('subtitle', sub), field('price (IDR)', price), field('max per order', maxp, 'empty = no limit')),
      h('div.grid', { style: { gridTemplateColumns: 'repeat(auto-fill,minmax(280px,1fr))' } }, field('description', desc), field('size guide', sg)),
      h('div.row', h('label.check', active, 'on sale'), save),
      h('div.tablewrap', h('table', h('thead', h('tr', h('th', 'size'), h('th', 'total'), h('th', 'paid'), h('th', 'held'), h('th', 'on site'), h('th', 'left'), h('th', 'change stock'))), h('tbody', rows))),
      h('div.row', lab, tot, addV)));
  }
  const pn = h('input', { type: 'text', maxlength: 60, placeholder: 'product name' });
  const pp = h('input', { type: 'number', min: 0, placeholder: 'price IDR' });
  const add = h('button.btn', { type: 'button' }, 'add product');
  add.onclick = () => act(add, async () => { await api('/api/studio/products', { method: 'POST', body: { drop_id: d.id, name: pn.value, price: pp.value, sort: d.products.length } }); reload(); }, 'product added. now add its sizes');
  wrap.append(h('div.box', h('h3', { style: { margin: 0 } }, 'new product'), h('div.row', pn, pp, add)));
  return wrap;
}

// =============================================================== orders
export async function ordersView(v) {
  let status = 'proof';
  const list = h('div.col');
  const chips = h('div.row', { role: 'group', 'aria-label': 'status' });
  let counts = {};
  const load = async () => {
    const r = await api(`/api/studio/orders?status=${status}`);
    counts = r.counts;
    chips.replaceChildren(...['proof', 'pending', 'paid', 'collected', 'rejected', 'expired', 'all'].map((k) => h('button.chip', { type: 'button', 'aria-pressed': String(status === k), onclick: () => { status = k; load(); } }, k === 'proof' ? 'proof to check' : k, h('i', String(k === 'all' ? Object.values(counts).reduce((a, b) => a + b, 0) : counts[k] || 0)))));
    list.replaceChildren(...(r.orders.length ? r.orders.map(orderCard) : [h('p.muted', 'nothing here')]));
  };
  const orderCard = (o) => {
    const parts = [
      h('div.row', { style: { justifyContent: 'space-between' } }, h('b', o.id), pill(o.status)),
      h('div.data', `${o.name} · ${o.whatsapp} · ${o.email}`),
      h('div', o.items.map((i) => h('div.muted', `${i.product_name} · ${i.variant_label} × ${i.qty} · ${idr(i.price * i.qty)}`))),
      h('div', h('b', idr(o.subtotal)), h('span.muted', `  · ordered ${fmtTime(o.created_at)}${o.proof_at ? ' · proof ' + fmtTime(o.proof_at) : ''}${o.decided_by ? ' · by ' + o.decided_by : ''}`)),
    ];
    if (o.reject_reason) parts.push(h('div.muted', 'reason: ' + o.reject_reason));
    const btns = h('div.row');
    if (o.proof_url) btns.append(h('button.btn.line.sm', { type: 'button', onclick: () => viewProof(o) }, 'view proof'));
    if (o.status === 'proof' || o.status === 'pending') {
      const ap = h('button.btn.sm', { type: 'button' }, 'approve · mark paid');
      ap.onclick = async () => {
        if (!(await confirmDlg(`approve ${o.id}?`, `Check ${idr(o.subtotal)} arrived. The buyer gets their ticket by email.`, { ok: 'approve' }))) return;
        await act(ap, () => api(`/api/studio/orders/${o.id}/approve`, { method: 'POST' }), 'approved. ticket emailed');
        load();
      };
      const rj = h('button.btn.danger.sm', { type: 'button' }, 'reject');
      rj.onclick = async () => {
        const reason = prompt('Reason for the buyer (optional), e.g. amount didn’t match:') ;
        if (reason === null) return;
        if (!(await confirmDlg(`reject ${o.id}?`, 'The items go back on sale and the buyer gets an email.', { danger: true, ok: 'reject' }))) return;
        await act(rj, () => api(`/api/studio/orders/${o.id}/reject`, { method: 'POST', body: { reason } }), 'rejected. stock released');
        load();
      };
      btns.append(ap, rj);
    }
    if (o.status === 'paid' || o.status === 'collected') btns.append(h('button.btn.line.sm', { type: 'button', onclick: (e) => act(e.currentTarget, () => api(`/api/studio/orders/${o.id}/resend`, { method: 'POST' }), 'ticket re-sent') }, 'resend ticket'));
    if (o.status === 'paid') btns.append(h('button.btn.line.sm', { type: 'button', onclick: async (e) => { await act(e.currentTarget, () => api(`/api/studio/orders/${o.id}/collect`, { method: 'POST', body: {} }), 'marked collected', ); load(); } }, 'mark collected'));
    if (o.status === 'collected') btns.append(h('button.btn.line.sm', { type: 'button', onclick: async (e) => { await act(e.currentTarget, () => api(`/api/studio/orders/${o.id}/collect`, { method: 'POST', body: { undo: true } }), 'undone'); load(); } }, 'undo collected'));
    parts.push(btns);
    return h('div.box', parts);
  };
  const viewProof = (o) => {
    const isPdf = (o.proof_type || '').includes('pdf');
    const d = h('dialog', h('h2', `proof · ${o.id}`), h('p.muted', `${o.name} · should be ${idr(o.subtotal)}`),
      isPdf ? h('a.btn', { href: o.proof_url, target: '_blank', rel: 'noopener' }, 'open the pdf') : h('img', { src: o.proof_url, alt: 'payment proof', style: { maxWidth: '100%', maxHeight: '70vh', display: 'block' } }),
      h('p.muted', 'This link works for 10 minutes.'), h('button.btn.line', { type: 'button', onclick: () => d.close() }, 'close'));
    d.addEventListener('close', () => d.remove());
    document.body.append(d);
    d.showModal();
  };
  v.replaceChildren(h('h1', 'orders'), h('p.lead', 'Pending → proof uploaded → paid → collected. Uploading proof freezes the 60-minute hold until you approve or reject.'), chips, h('div', { style: { marginTop: '16px' } }, list));
  await load();
}

// =============================================================== merch table
export async function merchView(v) {
  let tab = 'sell';
  let lines = [];
  let drops = [];
  const body = h('div');
  const tabs = h('div.row', { role: 'group', 'aria-label': 'mode' });
  const load = async () => (drops = (await api('/api/studio/shop')).drops.filter((d) => ['live', 'soldout', 'upcoming'].includes(d.state)));
  const draw = () => {
    tabs.replaceChildren(h('button.chip', { type: 'button', 'aria-pressed': String(tab === 'sell'), onclick: () => { tab = 'sell'; draw(); } }, 'sell'), h('button.chip', { type: 'button', 'aria-pressed': String(tab === 'collect'), onclick: () => { tab = 'collect'; draw(); } }, 'collect preorder'));
    if (tab === 'collect') {
      body.replaceChildren(h('p.lead', 'Collecting uses the scanner: scan the order ticket, check the name, mark collected (with undo).'), h('a.btn', { href: location.pathname.startsWith('/_ops/') ? '/_ops/scan' : '/scan' }, 'open scanner · collect mode'));
      return;
    }
    const used = new Map();
    for (const l of lines) used.set(l.variant_id, (used.get(l.variant_id) || 0) + 1);
    const prods = drops.flatMap((d) => d.products.filter((p) => p.active)).map((p) => h('div', { style: { marginTop: '16px' } },
      h('div.row', { style: { justifyContent: 'space-between' } }, h('b', p.name), h('span.muted', `${idr(p.price)} · ${p.variants.reduce((s, x) => s + avail(x) - (used.get(x.id) || 0), 0)} left`)),
      h('div.grid.sell', { style: { gridTemplateColumns: 'repeat(2,minmax(0,1fr))', marginTop: '8px', gap: '8px' } }, p.variants.map((x) => {
        const n = avail(x) - (used.get(x.id) || 0);
        return h('button.sz' + (n > 0 && n <= 2 ? '.low' : ''), { type: 'button', disabled: n <= 0, onclick: () => { lines.push({ variant_id: x.id, name: p.name, label: x.label, price: p.price }); draw(); } }, `${x.label} · ${n} left`);
      }))));
    const sum = lines.reduce((s, l) => s + l.price, 0);
    const buyer = h('input', { type: 'text', maxlength: 80, placeholder: 'buyer name (optional)', 'aria-label': 'buyer name' });
    const pay = (method) => {
      const b = h('button.btn' + (method === 'cash' ? '.line' : ''), { type: 'button', disabled: !lines.length, style: { flex: 1 } }, `paid ${method}`);
      b.onclick = () => act(b, async () => {
        const merged = {};
        for (const l of lines) merged[l.variant_id] = (merged[l.variant_id] || 0) + 1;
        await api('/api/studio/sales', { method: 'POST', body: { method, buyer_name: buyer.value, lines: Object.entries(merged).map(([variant_id, qty]) => ({ variant_id: +variant_id, qty })) } });
        lines = [];
        await load();
        draw();
      }, `sale saved · ${idr(sum)} ${method}`);
      return b;
    };
    body.replaceChildren(h('div.sell', prods.length ? prods : h('p.muted', 'No live drops with products.')),
      h('div.till', h('div.row', { style: { justifyContent: 'space-between' } }, h('span', `${lines.length} items`), h('b.sum', idr(sum))),
        lines.length ? h('div.muted', lines.slice(-4).map((l) => `${l.name} · ${l.label}`).join(' · '), ' ', h('button', { type: 'button', style: { background: 'none', border: 0, color: 'var(--text)', textDecoration: 'underline', minHeight: '44px', cursor: 'pointer' }, onclick: () => { lines.pop(); draw(); } }, 'undo last')) : null,
        h('div', { style: { marginTop: '8px' } }, buyer), h('div.row', { style: { marginTop: '8px' } }, pay('cash'), pay('qris'))));
  };
  await load();
  v.replaceChildren(h('h1', 'merch table'), h('p.muted', 'Tap a size to add it. Stock is live and shared with the online shop.'), tabs, body);
  draw();
}

// =============================================================== on-site sales
export async function salesView(v) {
  const r = await api('/api/studio/sales');
  const active = r.sales.filter((s) => !s.voided_at);
  const sum = (m) => active.filter((s) => !m || s.method === m).reduce((a, s) => a + s.total, 0);
  v.replaceChildren(h('h1', 'on-site sales'), h('div.tiles', h('div.tile', h('span', 'total'), h('b', idr(sum()).replace('idr ', ''))), h('div.tile', h('span', 'cash'), h('b', idr(sum('cash')).replace('idr ', ''))), h('div.tile', h('span', 'qris'), h('b', idr(sum('qris')).replace('idr ', '')))),
    h('div.row', h('a.btn.line', { href: '/api/studio/export/sales.csv' }, 'export csv')),
    h('div.tablewrap', { style: { marginTop: '12px' } }, h('table', h('thead', h('tr', h('th', 'when'), h('th', 'buyer'), h('th', 'items'), h('th', 'total'), h('th', 'paid'), h('th', 'by'), h('th', ''))),
      h('tbody', r.sales.map((s) => {
        const b = h('button.btn.danger.sm', { type: 'button', disabled: !!s.voided_at }, s.voided_at ? 'voided' : 'void');
        b.onclick = async () => {
          if (!(await confirmDlg('void this sale?', 'The items go back into stock. Use this for a mistake, not a refund you didn’t give.', { danger: true, ok: 'void' }))) return;
          await act(b, () => api(`/api/studio/sales/${s.id}/void`, { method: 'POST' }), 'sale voided, stock returned');
          salesView(v);
        };
        return h('tr', h('td', fmtTime(s.at)), h('td.data', s.buyer_name || '—'), h('td', s.items.map((i) => `${i.product_name} ${i.variant_label} ×${i.qty}`).join(', ')), h('td', idr(s.total)), h('td', s.method), h('td.data.muted', s.by), h('td', b));
      })))));
}

// =============================================================== import / export
export function importView(v) {
  const file = h('input', { type: 'file', accept: '.csv,text/csv' });
  const out = h('div');
  let csv = '';
  const prev = h('button.btn', { type: 'button' }, 'check file');
  prev.onclick = () => act(prev, async () => {
    if (!file.files[0]) throw new Error('choose a csv file first');
    csv = await file.files[0].text();
    const r = await api('/api/studio/import/preview', { method: 'POST', body: { csv } });
    const commit = h('button.btn', { type: 'button', disabled: !!r.problems.length || !r.plan.length }, `import ${r.plan.length} rows`);
    commit.onclick = async () => {
      if (!(await confirmDlg('import these rows?', 'Products, prices and stock totals update as shown in the preview.'))) return;
      await act(commit, () => api('/api/studio/import/commit', { method: 'POST', body: { csv } }), 'imported');
      out.replaceChildren(h('p.ok-text', 'done. check the drops page.'));
    };
    out.replaceChildren(
      r.problems.length ? h('div', h('h3', 'fix these first'), h('ul.err-list', r.problems.map((p) => h('li', p)))) : h('p.ok-text', 'no problems found'),
      h('div.tablewrap', h('table', h('thead', h('tr', h('th', 'row'), h('th', 'drop'), h('th', 'product'), h('th', 'size'), h('th', 'price'), h('th', 'stock'), h('th', 'in stock'), h('th', 'what happens'))),
        h('tbody', r.plan.map((x) => h('tr', h('td', String(x.line)), h('td', x.drop), h('td', x.product), h('td', x.size), h('td', x.price == null ? 'unchanged' : idr(x.price)), h('td', x.total == null ? 'unchanged' : String(x.total)), h('td', x.in_stock == null ? 'unchanged' : x.in_stock ? 'yes (1)' : 'no (0)'), h('td', x.action)))))),
      h('div.row', { style: { marginTop: '12px' } }, commit));
  });
  v.replaceChildren(h('h1', 'import / export'), h('p.lead', 'Edit products and stock in a spreadsheet, then import. Nothing changes until you check the preview and press import.'),
    h('div.box', h('h3', { style: { margin: 0 } }, 'import products + stock'), h('p.muted', 'Columns: drop_slug, product, price_idr, max_per_order, size, total_stock, in_stock (optional: 1/0, true/false, yes/no). Tip: download the stock template CSV first and edit it.'), h('div.row', file, prev), out),
    h('h2', 'exports'), h('div.row', h('a.btn.line', { href: '/api/admin/export/stock-template.csv' }, 'download stock template.csv'), h('a.btn.line', { href: '/api/admin/export/stock.csv' }, 'stock.csv'), h('a.btn.line', { href: '/api/admin/export/orders.csv' }, 'orders.csv'), h('a.btn.line', { href: '/api/admin/export/orders.json' }, 'orders.json'), h('a.btn.line', { href: '/api/admin/export/sales.csv' }, 'on-site sales.csv')));
  void download;
  void toast;
}
