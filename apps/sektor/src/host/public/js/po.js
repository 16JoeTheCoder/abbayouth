// Native aboveALL Purchase Order wizard (/aboveall/po).
// Zero external animation libraries; uses canonical TGBTG helpers from looks.js and phone.js.
import { src, colourOf, sizeOf, coloursOf, leadPhoto } from './tg/looks.js';
import { checkPhone, normalizePhone, formatPhone } from './shared/phone.js';

const DRAFT_KEY = 'aboveall_po_draft_v1';
const PICKUP_FALLBACK_ADDR = 'House of Miracles (HOM), 3rd Floor, Jl. Pluit Raya No. 40–43, North Jakarta';
const PICKUP_FALLBACK_MAPS = 'https://www.google.com/maps/search/?api=1&query=House+of+Miracles+Jl.+Pluit+Raya+40-43+Jakarta';

const stage = document.getElementById('po-stage');
const mainEl = document.getElementById('po-main');
const progressFill = document.getElementById('po-progress-fill');
const stepPill = document.getElementById('po-step-pill');
const sheetBackdrop = document.getElementById('po-sheet-backdrop');
const sheetEl = document.getElementById('po-sheet');
const trayEl = document.getElementById('po-tray');
const liveEl = document.getElementById('po-live');

const urlParams = new URLSearchParams(location.search);
const orderSource = (urlParams.get('src') || '').toLowerCase() === 'qr' ? 'qr' : 'web';

let catalog = {
  pickup_address: PICKUP_FALLBACK_ADDR,
  pickup_maps_url: PICKUP_FALLBACK_MAPS,
  track_stock_counts: false,
  products: [],
};
let catalogLoaded = false;
let catalogError = '';

const state = {
  step: 1, // 1..5, or 6 for confirmation
  name: '',
  whatsapp: '',
  items: [], // [{ variant_id, qty }]
  fulfillment_method: 'pickup', // 'pickup' | 'delivery'
  delivery_address: '',
  delivery_notes: '',
  submitting: false,
  submitError: '',
  confirmation: null,
};

// Active split-sheet state
let sheetState = null; // { product, colorKey, variantId, qty }
let lastFocusEl = null;

function idr(n) {
  return 'Rp ' + (Number(n) || 0).toLocaleString('id-ID');
}

function announce(msg) {
  if (!liveEl) return;
  liveEl.textContent = '';
  requestAnimationFrame(() => {
    liveEl.textContent = msg;
  });
}

function h(tag, attrs, ...kids) {
  const parts = tag.split('.');
  const el = document.createElement(parts[0] || 'div');
  if (parts.length > 1) el.className = parts.slice(1).join(' ');
  let start = 0;
  if (attrs && typeof attrs === 'object' && !(attrs instanceof Node) && !Array.isArray(attrs)) {
    for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
      else if (k.startsWith('on') && typeof v === 'function') el[k] = v;
      else if (k in el && k !== 'list' && k !== 'type' && k !== 'role' && !k.startsWith('aria-') && !k.startsWith('data-')) {
        el[k] = v;
      } else {
        el.setAttribute(k, v === true ? '' : String(v));
      }
    }
  } else if (attrs !== undefined) {
    kids.unshift(attrs);
  }
  const add = (x) => {
    if (x == null || x === false) return;
    if (Array.isArray(x)) x.forEach(add);
    else if (x instanceof Node) el.appendChild(x);
    else el.appendChild(document.createTextNode(String(x)));
  };
  kids.slice(start).forEach(add);
  return el;
}

function makeThumb(photo, alt) {
  if (!photo) return h('div.po-card-noph', 'aboveall');
  const norm = typeof photo === 'string' ? { n: photo } : photo;
  const img = document.createElement('img');
  img.src = src(norm, 640);
  img.alt = alt || '';
  img.loading = 'lazy';
  img.decoding = 'async';
  if (norm.pos) img.style.objectPosition = norm.pos;
  if (norm.z) {
    img.style.transformOrigin = norm.pos || '50% 50%';
    img.style.setProperty('--z', norm.z);
    img.classList.add('crop');
  }
  return img;
}

function saveDraft() {
  if (state.step === 6) return;
  try {
    sessionStorage.setItem(
      DRAFT_KEY,
      JSON.stringify({
        step: state.step,
        name: state.name,
        whatsapp: state.whatsapp,
        items: state.items,
        fulfillment_method: state.fulfillment_method,
        delivery_address: state.delivery_address,
        delivery_notes: state.delivery_notes,
      }),
    );
  } catch {
    // Ignore storage quota / private mode errors
  }
}

function loadDraft() {
  try {
    const raw = sessionStorage.getItem(DRAFT_KEY);
    if (!raw) return;
    const d = JSON.parse(raw);
    if (!d || typeof d !== 'object') return;
    if (typeof d.name === 'string') state.name = d.name;
    if (typeof d.whatsapp === 'string') state.whatsapp = d.whatsapp;
    if (Array.isArray(d.items)) {
      state.items = d.items
        .filter((x) => Number.isInteger(Number(x?.variant_id)) && Number.isInteger(Number(x?.qty)) && Number(x.qty) > 0)
        .map((x) => ({ variant_id: Number(x.variant_id), qty: Number(x.qty) }));
    }
    if (d.fulfillment_method === 'pickup' || d.fulfillment_method === 'delivery') {
      state.fulfillment_method = d.fulfillment_method;
    }
    if (typeof d.delivery_address === 'string') state.delivery_address = d.delivery_address;
    if (typeof d.delivery_notes === 'string') state.delivery_notes = d.delivery_notes;
    if (Number.isInteger(d.step) && d.step >= 1 && d.step <= 5) state.step = d.step;
  } catch {
    // Ignore corrupt draft
  }
}

function clearDraft() {
  try {
    sessionStorage.removeItem(DRAFT_KEY);
  } catch {
    // Ignore
  }
}

function findVariant(variantId) {
  for (const p of catalog.products) {
    const v = p.variants.find((x) => x.id === variantId);
    if (v) return { product: p, variant: v };
  }
  return null;
}

function photoForVariant(product, variantLabel) {
  const cKey = colourOf(variantLabel);
  const cols = coloursOf(product);
  const match = cols.find((c) => c.key === cKey) || cols[0];
  return match?.photos?.[0] || leadPhoto(product);
}

function productQtyInCart(productId) {
  let sum = 0;
  for (const it of state.items) {
    const found = findVariant(it.variant_id);
    if (found && found.product.id === productId) sum += it.qty;
  }
  return sum;
}

function cartSummary() {
  let count = 0;
  let subtotal = 0;
  const detailed = [];
  for (const it of state.items) {
    const found = findVariant(it.variant_id);
    if (!found) continue;
    const lineTotal = found.product.price * it.qty;
    count += it.qty;
    subtotal += lineTotal;
    detailed.push({
      ...it,
      product: found.product,
      variant: found.variant,
      lineTotal,
      photo: photoForVariant(found.product, found.variant.label),
    });
  }
  return { count, subtotal, detailed };
}

function pruneUnavailableItems() {
  if (!catalogLoaded) return;
  state.items = state.items.filter((it) => {
    const found = findVariant(it.variant_id);
    return found && found.variant.in_stock && found.variant.available > 0;
  });
}

function goStep(next) {
  state.step = next;
  state.submitError = '';
  saveDraft();
  render();
  window.scrollTo({ top: 0, behavior: 'auto' });
}

function updateHeader() {
  const step = state.step;
  if (step === 6) {
    stepPill.textContent = 'Confirmed';
    progressFill.style.transform = 'scaleX(1)';
  } else {
    stepPill.textContent = `Step ${step} of 5`;
    progressFill.style.transform = `scaleX(${step / 5})`;
  }
}

// ================================================================ Step 1: Name
function renderStep1() {
  const errEl = h('p.po-err', { role: 'alert', hidden: true });
  const inp = h('input.po-input', {
    id: 'po-name',
    type: 'text',
    autocomplete: 'name',
    enterkeyhint: 'next',
    maxlength: 120,
    placeholder: 'e.g. Budi Santoso',
    value: state.name,
  });

  const next = () => {
    const val = inp.value.trim();
    state.name = val;
    if (val.length < 2) {
      errEl.textContent = 'Please enter your full name (at least 2 characters).';
      errEl.hidden = false;
      inp.focus();
      return;
    }
    errEl.hidden = true;
    goStep(2);
  };

  inp.oninput = () => {
    state.name = inp.value;
    errEl.hidden = true;
    saveDraft();
  };
  inp.onkeydown = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      next();
    }
  };

  const view = h(
    'section.po-narrow.po-step-enter',
    h('p.po-kicker', '01 / 05 · your details'),
    h('h1.po-h1', 'what’s your name?'),
    h('p.po-lead', 'Enter your full name so our team can prepare and confirm your aboveall order.'),
    h('div.po-field', h('label.po-label', { for: 'po-name' }, 'Full name'), inp, errEl),
    h(
      'div.po-actions',
      h('button.po-btn.po-btn-primary', { type: 'button', onclick: next }, 'Next: WhatsApp →'),
    ),
  );
  requestAnimationFrame(() => inp.focus());
  return view;
}

// ================================================================ Step 2: WhatsApp
function renderStep2() {
  const errEl = h('p.po-err', { role: 'alert', hidden: true });
  const hintEl = h('p.po-hint', 'Example: 0812-3456-7890 or +62 812-3456-7890');
  const inp = h('input.po-input.num', {
    id: 'po-wa',
    type: 'tel',
    inputmode: 'tel',
    autocomplete: 'tel',
    enterkeyhint: 'next',
    maxlength: 28,
    placeholder: '0812-3456-7890',
    value: state.whatsapp,
  });

  const refreshHint = () => {
    const raw = inp.value.trim();
    if (!raw) {
      hintEl.className = 'po-hint';
      hintEl.textContent = 'Example: 0812-3456-7890 or +62 812-3456-7890';
      return;
    }
    const chk = checkPhone(raw, { country: 'ID', allowed: 'any' });
    if (!chk.error && chk.e164) {
      hintEl.className = 'po-hint ok num';
      hintEl.textContent = `Ready · ${formatPhone(chk.e164)}`;
    } else {
      const norm = normalizePhone(raw);
      const digits = norm.replace(/\D/g, '');
      if (digits.length >= 8) {
        hintEl.className = 'po-hint ok num';
        hintEl.textContent = `Saved as ${norm}`;
      } else {
        hintEl.className = 'po-hint';
        hintEl.textContent = chk.error || 'Keep typing your WhatsApp digits…';
      }
    }
  };

  const next = () => {
    const raw = inp.value.trim();
    state.whatsapp = raw;
    const norm = normalizePhone(raw);
    const digits = norm.replace(/\D/g, '');
    if (!norm || digits.length < 8 || digits.length > 17) {
      errEl.textContent = 'Please enter a valid WhatsApp number (at least 8 digits).';
      errEl.hidden = false;
      inp.focus();
      return;
    }
    state.whatsapp = norm;
    errEl.hidden = true;
    goStep(3);
  };

  inp.oninput = () => {
    state.whatsapp = inp.value;
    errEl.hidden = true;
    refreshHint();
    saveDraft();
  };
  inp.onkeydown = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      next();
    }
  };
  refreshHint();

  const view = h(
    'section.po-narrow.po-step-enter',
    h('p.po-kicker', '02 / 05 · whatsapp contact'),
    h('h1.po-h1', 'your whatsapp number?'),
    h('p.po-lead', 'No email needed. Our team will message you on WhatsApp to confirm your order and share any delivery fee.'),
    h('div.po-field', h('label.po-label', { for: 'po-wa' }, 'WhatsApp number'), inp, hintEl, errEl),
    h(
      'div.po-actions',
      h('button.po-btn.po-btn-secondary', { type: 'button', onclick: () => goStep(1) }, '← Back'),
      h('button.po-btn.po-btn-primary', { type: 'button', onclick: next }, 'Next: Pick Merch →'),
    ),
  );
  requestAnimationFrame(() => inp.focus());
  return view;
}

// ================================================================ Step 3: Merch Picker + 50/50 Sheet
function openSheet(product, triggerEl) {
  lastFocusEl = triggerEl || document.activeElement;
  const cols = coloursOf(product);
  const firstAvailColor =
    cols.find((c) => product.variants.some((v) => colourOf(v.label) === c.key && v.in_stock && v.available > 0)) || cols[0];
  const colorKey = firstAvailColor ? firstAvailColor.key : '';
  const matching = product.variants.filter((v) => colourOf(v.label) === colorKey);
  const firstVar = matching.find((v) => v.in_stock && v.available > 0) || matching[0] || product.variants[0];

  sheetState = {
    product,
    colorKey,
    variantId: firstVar ? firstVar.id : null,
    qty: 1,
  };
  renderSheet();
  sheetBackdrop.hidden = false;
  document.body.style.overflow = 'hidden';
  requestAnimationFrame(() => {
    sheetBackdrop.classList.add('open');
    sheetEl.querySelector('.po-sheet-close')?.focus();
  });
}

function closeSheet() {
  if (!sheetState) return;
  sheetBackdrop.classList.remove('open');
  document.body.style.overflow = '';
  const prev = lastFocusEl;
  sheetState = null;
  setTimeout(() => {
    if (!sheetState) {
      sheetBackdrop.hidden = true;
      sheetEl.replaceChildren();
    }
    prev?.focus?.();
  }, 190);
}

function maxAddableQty(product, variant) {
  if (!variant || !variant.in_stock || variant.available <= 0) return 0;
  const existingVarQty = state.items.find((x) => x.variant_id === variant.id)?.qty || 0;
  const availLeft = Math.max(0, variant.available - existingVarQty);
  if (!product.max_per_order) return Math.min(99, availLeft);
  const existingProdQty = productQtyInCart(product.id);
  const prodLeft = Math.max(0, product.max_per_order - existingProdQty);
  return Math.min(99, availLeft, prodLeft);
}

function renderSheet() {
  if (!sheetState) return;
  const { product, colorKey } = sheetState;
  const cols = coloursOf(product);
  const matching = product.variants.filter((v) => colourOf(v.label) === colorKey);
  let activeVar = matching.find((v) => v.id === sheetState.variantId);
  if (!activeVar || !activeVar.in_stock || activeVar.available <= 0) {
    activeVar = matching.find((v) => v.in_stock && v.available > 0) || matching[0] || null;
    sheetState.variantId = activeVar ? activeVar.id : null;
  }

  const maxQty = activeVar ? maxAddableQty(product, activeVar) : 0;
  if (maxQty > 0 && sheetState.qty > maxQty) sheetState.qty = maxQty;
  if (sheetState.qty < 1) sheetState.qty = 1;

  const isSingleColor = cols.length <= 1;

  const colorCards = cols.map((c) => {
    const selected = c.key === colorKey;
    const cVars = product.variants.filter((v) => colourOf(v.label) === c.key);
    const anyInStock = cVars.some((v) => v.in_stock && v.available > 0);
    return h(
      'button.po-color-card',
      {
        type: 'button',
        'aria-pressed': String(selected),
        onclick: () => {
          sheetState.colorKey = c.key;
          const nextVars = product.variants.filter((v) => colourOf(v.label) === c.key);
          const firstOk = nextVars.find((v) => v.in_stock && v.available > 0) || nextVars[0];
          sheetState.variantId = firstOk ? firstOk.id : null;
          sheetState.qty = 1;
          renderSheet();
        },
      },
      h(
        'div.po-color-photo',
        makeThumb(c.photos?.[0] || leadPhoto(product), `${product.name} ${c.name}`),
        !anyInStock ? h('span.po-color-tag.out', 'sold out') : selected ? h('span.po-color-tag', 'selected') : null,
      ),
      h(
        'div.po-color-meta',
        h('span.po-swatch', { style: { background: c.hex || '#2B2724', flex: 'none' } }),
        h('span.po-color-name', c.name || product.name),
      ),
    );
  });

  const sizeButtons = matching.map((v) => {
    const sizeLabel = sizeOf(v.label) || v.label;
    const oos = !v.in_stock || v.available <= 0;
    const selected = !oos && activeVar && v.id === activeVar.id;
    return h(
      'button.po-size-btn',
      {
        type: 'button',
        disabled: oos,
        'aria-pressed': String(selected),
        onclick: () => {
          sheetState.variantId = v.id;
          sheetState.qty = 1;
          renderSheet();
        },
      },
      h('span', sizeLabel),
      oos
        ? h('span.po-size-sub', 'sold out')
        : catalog.track_stock_counts
          ? h('span.po-size-sub.num', `${v.available} left`)
          : null,
    );
  });

  const canAdd = Boolean(activeVar && maxQty > 0);
  const addLabel = canAdd
    ? `Add to Order · ${idr(product.price * sheetState.qty)}`
    : activeVar && activeVar.in_stock && activeVar.available > 0
      ? 'Max limit already in order'
      : 'Sold Out';

  sheetEl.replaceChildren(
    h(
      'div.po-sheet-hd',
      h('div', h('h2.po-sheet-title', { id: 'po-sheet-title' }, product.name), h('div.po-sheet-price.num', idr(product.price))),
      h('button.po-sheet-close', { type: 'button', 'aria-label': 'Close item picker', onclick: closeSheet }, '×'),
    ),
    // TOP 50%: Colors / Prints
    h(
      'div.po-sheet-top',
      h('p.po-sheet-sec-label', isSingleColor ? '1 · design & colour' : '1 · choose colour / print'),
      h('div.po-color-grid' + (isSingleColor ? '.single' : ''), ...colorCards),
    ),
    // BOTTOM 50%: Sizes & Quantity
    h(
      'div.po-sheet-bottom',
      h('p.po-sheet-sec-label', '2 · choose size & quantity'),
      h('div.po-size-row', { role: 'group', 'aria-label': 'Available sizes' }, ...sizeButtons),
      h(
        'div.po-sheet-foot',
        h(
          'div.po-qty-bar',
          h('span.po-qty-label', 'Quantity'),
          h(
            'div.po-qty-ctrl',
            h(
              'button.po-qty-btn',
              {
                type: 'button',
                'aria-label': 'Decrease quantity',
                disabled: !canAdd || sheetState.qty <= 1,
                onclick: () => {
                  sheetState.qty = Math.max(1, sheetState.qty - 1);
                  renderSheet();
                },
              },
              '−',
            ),
            h('span.po-qty-val.num', String(sheetState.qty)),
            h(
              'button.po-qty-btn',
              {
                type: 'button',
                'aria-label': 'Increase quantity',
                disabled: !canAdd || sheetState.qty >= maxQty,
                onclick: () => {
                  sheetState.qty = Math.min(maxQty, sheetState.qty + 1);
                  renderSheet();
                },
              },
              '+',
            ),
          ),
        ),
        h(
          'button.po-btn.po-btn-primary.num',
          {
            type: 'button',
            disabled: !canAdd,
            onclick: () => {
              if (!canAdd || !activeVar) return;
              const existing = state.items.find((x) => x.variant_id === activeVar.id);
              if (existing) existing.qty += sheetState.qty;
              else state.items.push({ variant_id: activeVar.id, qty: sheetState.qty });
              saveDraft();
              announce(`Added ${sheetState.qty} ${product.name} (${activeVar.label}) to your order.`);
              closeSheet();
              render();
            },
          },
          addLabel,
        ),
      ),
    ),
  );
}

function renderTray() {
  if (state.step !== 3) {
    trayEl.hidden = true;
    mainEl.classList.remove('has-tray');
    return;
  }
  const sum = cartSummary();
  trayEl.hidden = false;
  mainEl.classList.add('has-tray');

  const chips = sum.detailed.map((it) =>
    h(
      'span.po-tray-chip.num',
      `${it.product.name} · ${it.variant.label} ×${it.qty}`,
      h(
        'button.po-tray-rm',
        {
          type: 'button',
          'aria-label': `Remove ${it.product.name} ${it.variant.label}`,
          onclick: () => {
            state.items = state.items.filter((x) => x.variant_id !== it.variant_id);
            saveDraft();
            render();
          },
        },
        '×',
      ),
    ),
  );

  trayEl.replaceChildren(
    h(
      'div.po-tray-in',
      chips.length ? h('div.po-tray-chips', ...chips) : null,
      h(
        'div.po-tray-bar',
        h('button.po-btn.po-btn-secondary', { type: 'button', onclick: () => goStep(2) }, '← Back'),
        h(
          'div.po-tray-sum',
          h('span.po-tray-cnt.num', sum.count === 1 ? '1 item' : `${sum.count} items`),
          h('span.po-tray-tot.num', idr(sum.subtotal)),
        ),
        h(
          'button.po-btn.po-btn-primary',
          {
            type: 'button',
            disabled: sum.count === 0,
            onclick: () => goStep(4),
          },
          'Next: Pick-up / Delivery →',
        ),
      ),
    ),
  );
}

function renderStep3() {
  if (!catalogLoaded && !catalogError) {
    return h('div.po-loading', { role: 'status' }, 'Loading aboveall merch…');
  }
  if (catalogError) {
    return h(
      'section.po-narrow.po-step-enter',
      h('h1.po-h1', 'couldn’t load merch'),
      h('p.po-lead', catalogError),
      h('div.po-actions', h('button.po-btn.po-btn-primary', { type: 'button', onclick: loadCatalog }, 'Try again')),
    );
  }

  const cards = catalog.products.map((p) => {
    const cols = coloursOf(p);
    const inStockVars = p.variants.filter((v) => v.in_stock && v.available > 0);
    const soldOut = inStockVars.length === 0;
    const totalLeft = inStockVars.reduce((s, v) => s + v.available, 0);
    const qtyInCart = productQtyInCart(p.id);
    const photo = leadPhoto(p);

    const stockText = soldOut
      ? 'Sold out'
      : catalog.track_stock_counts
        ? `${totalLeft} left`
        : 'In stock';

    return h(
      'button.po-card' + (qtyInCart ? '.in-cart' : ''),
      {
        type: 'button',
        disabled: soldOut,
        'data-product-slug': p.slug,
        onclick: (e) => openSheet(p, e.currentTarget),
      },
      h(
        'div.po-card-media',
        makeThumb(photo, p.name),
        qtyInCart
          ? h('span.po-badge.cart.num', `${qtyInCart} in order`)
          : h('span.po-badge' + (soldOut ? '.out' : ''), stockText),
      ),
      h(
        'div.po-card-body',
        h('span.po-card-name', p.name),
        p.subtitle ? h('span.po-card-sub', p.subtitle) : null,
        h(
          'div.po-card-foot',
          h('span.po-card-price.num', idr(p.price)),
          cols.length
            ? h(
                'span.po-swatches',
                { 'aria-hidden': 'true' },
                ...cols.slice(0, 4).map((c) => h('span.po-swatch', { style: { background: c.hex || '#2B2724' } })),
              )
            : null,
        ),
      ),
    );
  });

  return h(
    'section.po-step-enter',
    h(
      'div.po-catalog-hd',
      h(
        'div',
        h('p.po-kicker', '03 / 05 · pick your merch'),
        h('h1.po-h1', 'choose your pieces'),
        h('p.po-lead', 'Tap any piece to choose its colour, size, and quantity without leaving this page.'),
      ),
    ),
    cards.length ? h('div.po-grid', ...cards) : h('div.po-box', h('p', 'No merch items are open for purchase order right now.')),
  );
}

// ================================================================ Step 4: Pick-up or Delivery
function renderStep4() {
  const errEl = h('p.po-err', { role: 'alert', hidden: true });
  const isDelivery = state.fulfillment_method === 'delivery';

  const addrInput = h('textarea.po-textarea', {
    id: 'po-addr',
    rows: 3,
    maxlength: 500,
    required: true,
    placeholder: 'Street name, house/unit number, district, city, postal code',
  });
  addrInput.value = state.delivery_address;
  addrInput.oninput = () => {
    state.delivery_address = addrInput.value;
    errEl.hidden = true;
    saveDraft();
  };

  const notesInput = h('textarea.po-textarea', {
    id: 'po-notes',
    rows: 2,
    maxlength: 300,
    placeholder: 'Optional — e.g. leave with security, call when arriving',
  });
  notesInput.value = state.delivery_notes;
  notesInput.oninput = () => {
    state.delivery_notes = notesInput.value;
    saveDraft();
  };

  const next = () => {
    if (state.fulfillment_method === 'delivery') {
      const addr = addrInput.value.trim();
      state.delivery_address = addr;
      state.delivery_notes = notesInput.value.trim();
      if (addr.length < 6) {
        errEl.textContent = 'Please enter your complete delivery address (including postal code).';
        errEl.hidden = false;
        addrInput.focus();
        return;
      }
    }
    errEl.hidden = true;
    goStep(5);
  };

  const setMethod = (m) => {
    state.fulfillment_method = m;
    saveDraft();
    render();
  };

  return h(
    'section.po-narrow.po-step-enter',
    h('p.po-kicker', '04 / 05 · pick-up or delivery'),
    h('h1.po-h1', 'how do you want to get it?'),
    h('p.po-lead', 'Pick up for free at church or have it delivered to your address.'),
    h(
      'div.po-choices',
      { role: 'radiogroup', 'aria-label': 'Fulfillment method' },
      h(
        'button.po-choice',
        {
          type: 'button',
          role: 'radio',
          'aria-checked': String(!isDelivery),
          'data-method': 'pickup',
          onclick: () => setMethod('pickup'),
        },
        h('span.po-choice-title', 'self pick-up'),
        h('span.po-choice-desc', 'Free · Collect at House of Miracles (HOM), Pluit'),
      ),
      h(
        'button.po-choice',
        {
          type: 'button',
          role: 'radio',
          'aria-checked': String(isDelivery),
          'data-method': 'delivery',
          onclick: () => setMethod('delivery'),
        },
        h('span.po-choice-title', 'delivery service'),
        h('span.po-choice-desc', 'Sent to your address · Fee confirmed via WhatsApp'),
      ),
    ),
    !isDelivery
      ? h(
          'div.po-box',
          h('h2', 'pick-up location'),
          h('p', catalog.pickup_address),
          h(
            'a.po-btn.po-btn-ghost',
            { href: catalog.pickup_maps_url, target: '_blank', rel: 'noopener' },
            'Open in Maps ↗',
          ),
        )
      : h(
          'div.po-box',
          h(
            'div.po-field',
            h('label.po-label', { for: 'po-addr' }, 'Complete Delivery Address (required)'),
            addrInput,
          ),
          h(
            'div.po-field',
            { style: { marginBottom: '0' } },
            h('label.po-label', { for: 'po-notes' }, 'Delivery Notes (optional)'),
            notesInput,
          ),
          h(
            'div.po-fee-note',
            'Delivery fees will be calculated separately based on your delivery location and will be communicated via WhatsApp before order confirmation.',
          ),
        ),
    errEl,
    h(
      'div.po-actions',
      h('button.po-btn.po-btn-secondary', { type: 'button', onclick: () => goStep(3) }, '← Back'),
      h('button.po-btn.po-btn-primary', { type: 'button', onclick: next }, 'Next: Review Order →'),
    ),
  );
}

// ================================================================ Step 5: Review & Confirm
async function submitOrder() {
  if (state.submitting) return;
  const sum = cartSummary();
  if (!sum.count) return goStep(3);
  state.submitting = true;
  state.submitError = '';
  render();

  try {
    const res = await fetch('/api/po/submit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: state.name.trim(),
        whatsapp: normalizePhone(state.whatsapp),
        items: state.items.map((x) => ({ variant_id: x.variant_id, qty: x.qty })),
        fulfillment_method: state.fulfillment_method,
        delivery_address: state.fulfillment_method === 'delivery' ? state.delivery_address.trim() : undefined,
        delivery_notes: state.fulfillment_method === 'delivery' ? state.delivery_notes.trim() : undefined,
        source: orderSource,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || 'Could not submit your purchase order. Please check your details and try again.');
    }
    state.confirmation = data;
    state.submitting = false;
    clearDraft();
    state.step = 6;
    render();
    window.scrollTo({ top: 0, behavior: 'auto' });
    announce(`Order ${data.order_id} confirmed.`);
  } catch (err) {
    state.submitting = false;
    state.submitError = err.message || 'Something went wrong. Please try again.';
    render();
  }
}

function renderStep5() {
  const sum = cartSummary();
  if (!sum.count) {
    goStep(3);
    return h('div');
  }
  const isDelivery = state.fulfillment_method === 'delivery';
  const formattedWa = formatPhone(normalizePhone(state.whatsapp));

  return h(
    'section.po-narrow.po-step-enter',
    h('p.po-kicker', '05 / 05 · review & confirm'),
    h('h1.po-h1', 'check your order'),
    h('p.po-lead', 'Make sure everything looks right before sending your purchase order.'),

    h(
      'div.po-rev-sec',
      h(
        'div.po-rev-hd',
        h('h2', 'Contact'),
        h('button.po-btn.po-btn-ghost', { type: 'button', onclick: () => goStep(1) }, 'Edit'),
      ),
      h('div', { style: { fontWeight: 700, fontSize: '19px' } }, state.name),
      h('div.num', { style: { color: 'var(--mute)', marginTop: '4px' } }, formattedWa),
    ),

    h(
      'div.po-rev-sec',
      h(
        'div.po-rev-hd',
        h('h2', `Items (${sum.count})`),
        h('button.po-btn.po-btn-ghost', { type: 'button', onclick: () => goStep(3) }, 'Edit'),
      ),
      ...sum.detailed.map((it) =>
        h(
          'div.po-rev-item',
          h('div.po-rev-thumb', makeThumb(it.photo, it.product.name)),
          h(
            'div.po-rev-info',
            h('div.po-rev-name', it.product.name),
            h('div.po-rev-meta.num', `${it.variant.label} · Qty ${it.qty}`),
          ),
          h('span.po-rev-price.num', idr(it.lineTotal)),
        ),
      ),
      h('div.po-rev-total.num', h('span', 'Subtotal'), h('strong', idr(sum.subtotal))),
    ),

    h(
      'div.po-rev-sec',
      h(
        'div.po-rev-hd',
        h('h2', isDelivery ? 'Delivery Service' : 'Self Pick-up'),
        h('button.po-btn.po-btn-ghost', { type: 'button', onclick: () => goStep(4) }, 'Edit'),
      ),
      isDelivery
        ? h(
            'div',
            h('p', { style: { margin: '0 0 8px' } }, state.delivery_address),
            state.delivery_notes ? h('p', { style: { margin: '0 0 8px', color: 'var(--mute)' } }, `Notes: ${state.delivery_notes}`) : null,
            h(
              'div.po-fee-note',
              'Delivery fees will be calculated separately based on your delivery location and will be communicated via WhatsApp before order confirmation.',
            ),
          )
        : h(
            'div',
            h('p', { style: { margin: '0 0 12px' } }, catalog.pickup_address),
            h('a.po-btn.po-btn-ghost', { href: catalog.pickup_maps_url, target: '_blank', rel: 'noopener' }, 'Open in Maps ↗'),
          ),
    ),

    state.submitError ? h('p.po-err', { role: 'alert' }, state.submitError) : null,

    h(
      'div.po-actions',
      h('button.po-btn.po-btn-secondary', { type: 'button', disabled: state.submitting, onclick: () => goStep(4) }, '← Back'),
      h(
        'button.po-btn.po-btn-primary',
        { type: 'button', disabled: state.submitting, onclick: submitOrder },
        state.submitting ? 'Submitting…' : 'Submit Purchase Order',
      ),
    ),
  );
}

// ================================================================ Step 6: Confirmation
function renderConfirmation() {
  const c = state.confirmation;
  if (!c) {
    goStep(1);
    return h('div');
  }
  const formattedWa = formatPhone(c.whatsapp);
  const isDelivery = c.fulfillment_method === 'delivery';

  const copyBtn = h(
    'button.po-btn.po-btn-secondary',
    {
      type: 'button',
      onclick: async () => {
        try {
          await navigator.clipboard.writeText(c.order_id);
          copyBtn.textContent = 'Copied!';
          announce(`Copied order ID ${c.order_id}`);
          setTimeout(() => (copyBtn.textContent = 'Copy Order ID'), 2200);
        } catch {
          copyBtn.textContent = c.order_id;
        }
      },
    },
    'Copy Order ID',
  );

  return h(
    'section.po-narrow.po-step-enter',
    h(
      'div.po-done-hero',
      h('span.po-done-tag', 'Purchase Order Received'),
      h('h1.po-order-id.num', { id: 'po-confirmed-id' }, c.order_id),
      copyBtn,
      h(
        'p.po-done-notice',
        `We’ve received your order. Our team will message you on WhatsApp at `,
        h('strong.num', formattedWa),
        ' to confirm your order and share the delivery fee (if delivery was selected).',
      ),
    ),

    h(
      'div.po-rev-sec',
      h('div.po-rev-hd', h('h2', 'Order Summary')),
      h('div', { style: { marginBottom: '12px' } }, h('strong', c.name), h('span.num', { style: { color: 'var(--mute)' } }, ` · ${formattedWa}`)),
      ...(c.items || []).map((it) =>
        h(
          'div.po-rev-item',
          h(
            'div.po-rev-info',
            h('div.po-rev-name', it.product_name),
            h('div.po-rev-meta.num', `${it.variant_label} · Qty ${it.qty}`),
          ),
          h('span.po-rev-price.num', idr(it.price * it.qty)),
        ),
      ),
      h('div.po-rev-total.num', h('span', 'Subtotal'), h('strong', idr(c.subtotal))),
    ),

    h(
      'div.po-rev-sec',
      h('div.po-rev-hd', h('h2', isDelivery ? 'Delivery Details' : 'Self Pick-up Location')),
      isDelivery
        ? h(
            'div',
            h('p', { style: { margin: '0 0 8px' } }, c.delivery_address),
            c.delivery_notes ? h('p', { style: { margin: 0, color: 'var(--mute)' } }, `Notes: ${c.delivery_notes}`) : null,
          )
        : h(
            'div',
            h('p', { style: { margin: '0 0 12px' } }, c.pickup_location || catalog.pickup_address),
            h('a.po-btn.po-btn-ghost', { href: catalog.pickup_maps_url, target: '_blank', rel: 'noopener' }, 'Open in Maps ↗'),
          ),
    ),

    h(
      'div.po-actions',
      h(
        'button.po-btn.po-btn-secondary',
        {
          type: 'button',
          onclick: () => {
            state.items = [];
            state.confirmation = null;
            state.step = 1;
            clearDraft();
            render();
            window.scrollTo({ top: 0, behavior: 'auto' });
          },
        },
        'Place Another Order',
      ),
      h('a.po-btn.po-btn-primary', { href: '/aboveall' }, 'Back to aboveall'),
    ),
  );
}

function render() {
  updateHeader();
  let node;
  if (state.step === 1) node = renderStep1();
  else if (state.step === 2) node = renderStep2();
  else if (state.step === 3) node = renderStep3();
  else if (state.step === 4) node = renderStep4();
  else if (state.step === 5) node = renderStep5();
  else node = renderConfirmation();
  stage.replaceChildren(node);
  renderTray();
}

async function loadCatalog() {
  catalogError = '';
  try {
    const res = await fetch('/api/po/catalog', { cache: 'no-store' });
    if (!res.ok) throw new Error('Could not load merch catalog.');
    const data = await res.json();
    catalog = {
      pickup_address: data.pickup_address || PICKUP_FALLBACK_ADDR,
      pickup_maps_url: data.pickup_maps_url || PICKUP_FALLBACK_MAPS,
      track_stock_counts: Boolean(data.track_stock_counts),
      products: Array.isArray(data.products) ? data.products : [],
    };
    catalogLoaded = true;
    pruneUnavailableItems();
  } catch (err) {
    catalogError = err.message || 'Network error while loading merch catalog.';
  }
  render();
}

// Backdrop click & Escape key close split sheet
sheetBackdrop.addEventListener('click', (e) => {
  if (e.target === sheetBackdrop) closeSheet();
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && sheetState) closeSheet();
});

// Boot
loadDraft();
render();
loadCatalog();
