// Admin Preorder Desk: Desktop split-pane + Phone 3-step checkout with live stock & receipts.
import { h, api, act, toast, idr, fmtTime } from './ui.js';
import { svg, ICON } from './app.js';
import { normalizeEmail } from '../shared/form.js';
import { checkPhone, formatPhone, waLink } from '../shared/phone.js';

const EMAIL_RE = /^[^\s@<>"',;]+@[^\s@<>"',;]+\.[^\s@<>"',;]{2,}$/;

function safeTime(v) {
  if (v == null || v === '') return '';
  if (typeof v === 'number') return fmtTime(v < 1e12 ? v * 1000 : v);
  const s = String(v).trim();
  if (/^\d+$/.test(s)) {
    const n = Number(s);
    return fmtTime(n < 1e12 ? n * 1000 : n);
  }
  const norm = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}/.test(s) ? s.replace(' ', 'T') + 'Z' : s;
  const ms = Date.parse(norm);
  return Number.isFinite(ms) ? fmtTime(ms) : s;
}

export async function preorderView(v, _parts, _params, alive) {
  const boot = await api('/api/admin/preorder/boot');
  if (alive && !alive()) return;

  let drops = Array.isArray(boot.drops) ? boot.drops : [];
  let attendees = Array.isArray(boot.attendees) ? boot.attendees : [];
  let recent = Array.isArray(boot.recent) ? boot.recent : [];

  const variantIndex = new Map();
  const rebuildIndex = () => {
    variantIndex.clear();
    for (const d of drops) {
      for (const p of d.products || []) {
        for (const vr of p.variants || []) {
          variantIndex.set(String(vr.id), { drop: d, product: p, variant: vr });
        }
      }
    }
  };
  rebuildIndex();

  let buyerMode = 'pick'; // 'pick' | 'new'
  let selectedReg = null;
  let buyerQuery = '';
  let buyer = { name: '', whatsapp: '', email: '', update_reg: false, create_reg: false };
  const cart = new Map(); // String(variant_id) -> qty
  let payMode = 'paid'; // 'paid' | 'hold'
  let payMethod = 'qris'; // 'qris' | 'cash'
  let phoneStep = 1; // 1 Buyer | 2 Merch | 3 Confirm
  let receipt = null;
  let submitting = false;

  const ac = new AbortController();
  const isMounted = () => (!alive || alive()) && root.isConnected;
  const isPhone = () => matchMedia('(max-width: 959px)').matches;

  const cartLines = () => {
    const out = [];
    for (const [vid, qty] of cart.entries()) {
      if (qty <= 0) continue;
      const entry = variantIndex.get(vid);
      if (!entry) continue;
      out.push({
        variantId: entry.variant.id,
        drop: entry.drop,
        product: entry.product,
        variant: entry.variant,
        qty,
        lineTotal: Number(entry.product.price || 0) * qty,
      });
    }
    return out;
  };
  const cartSubtotal = () => cartLines().reduce((s, l) => s + l.lineTotal, 0);
  const cartQty = () => cartLines().reduce((s, l) => s + l.qty, 0);

  // Containers
  const stepBar = h('div.preorder-steps', { role: 'tablist', 'aria-label': 'Checkout steps' });
  const buyerPane = h('section.preorder-sec.panel');
  const catalogPane = h('section.preorder-sec.panel');
  const cartPane = h('aside.preorder-cart.panel');
  const receiptPane = h('section.preorder-receipt.panel', { hidden: true });
  const recentPane = h('details.preorder-recent.panel');
  const phoneFoot = h('div.preorder-phone-foot');

  const layout = h(
    'div.preorder-grid',
    h('div.preorder-left', buyerPane, catalogPane),
    cartPane,
  );

  const root = h(
    'div.page.preorder-page',
    h(
      'div.page-hd',
      h('h1', 'Preorder Desk'),
      h('span.chip.neu', 'Desk checkout · live stock'),
      h('div.acts', h('a.btn.pri', { href: location.pathname.startsWith('/_ops/') ? '/_ops/desk#merch' : '/desk#merch' }, 'Open Full-Screen /desk →')),
    ),
    stepBar,
    receiptPane,
    layout,
    recentPane,
    phoneFoot,
  );
  v.replaceChildren(root);

  function validateBuyer() {
    const name = buyer.name.trim();
    if (name.length < 2) return { ok: false, error: 'Enter buyer name (at least 2 characters).' };
    const email = normalizeEmail(buyer.email);
    if (!EMAIL_RE.test(email)) return { ok: false, error: 'Enter a valid buyer email.' };
    const ph = checkPhone(buyer.whatsapp);
    if (ph.error) return { ok: false, error: `WhatsApp: ${ph.error}` };
    return { ok: true, name, email, whatsapp: ph.e164 };
  }

  function validateCart() {
    const lines = cartLines();
    if (!lines.length) return { ok: false, error: 'Add at least one merch item first.' };
    for (const l of lines) {
      if (l.qty > Number(l.variant.available || 0)) {
        return { ok: false, error: `${l.product.name} (${l.variant.label}) only has ${l.variant.available} left.` };
      }
    }
    return { ok: true, lines };
  }

  function setQty(vid, nextQty) {
    const key = String(vid);
    const entry = variantIndex.get(key);
    if (!entry) return;
    const max = Math.max(0, Number(entry.variant.available || 0));
    const clamped = Math.max(0, Math.min(max, nextQty));
    if (clamped === 0) cart.delete(key);
    else cart.set(key, clamped);
    drawCatalog();
    drawCart();
    drawPhoneChrome();
  }

  function selectAttendee(att) {
    buyerMode = 'pick';
    selectedReg = att;
    buyer = {
      name: att.name || '',
      whatsapp: att.whatsapp || '',
      email: att.email || '',
      update_reg: false,
      create_reg: false,
    };
    drawBuyer();
    drawCart();
    drawPhoneChrome();
  }

  function switchNewBuyer(prefill = '') {
    buyerMode = 'new';
    selectedReg = null;
    const q = prefill.trim();
    const looksEmail = q.includes('@');
    const looksPhone = q && /^[+\d\s-]{6,}$/.test(q);
    buyer = {
      name: !looksEmail && !looksPhone ? q : '',
      email: looksEmail ? q : '',
      whatsapp: looksPhone ? q : '',
      update_reg: false,
      create_reg: false,
    };
    drawBuyer({ focusName: true });
    drawCart();
    drawPhoneChrome();
  }

  function filterAttendees(q) {
    const s = q.trim().toLowerCase();
    const digits = s.replace(/\D/g, '');
    if (!s) return attendees.slice(0, 24);
    const out = [];
    for (const a of attendees) {
      const hay = `${a.name || ''} ${a.email || ''} ${a.whatsapp || ''} ${a.code || ''}`.toLowerCase();
      const waDigits = String(a.whatsapp || '').replace(/\D/g, '');
      if (hay.includes(s) || (digits.length >= 3 && waDigits.includes(digits))) {
        out.push(a);
        if (out.length >= 25) break;
      }
    }
    return out;
  }

  // ------------------------------------------------------------------ Buyer Picker
  let searchInputRef = null;
  function drawBuyer({ focusName = false } = {}) {
    const newBtn = h(
      'button.btn.sm' + (buyerMode === 'new' ? '.pri' : ''),
      {
        type: 'button',
        onclick: () => {
          if (buyerMode === 'new') {
            buyerMode = 'pick';
            drawBuyer();
            drawCart();
          } else {
            switchNewBuyer(buyerQuery);
          }
        },
      },
      buyerMode === 'new' ? '← Pick Registered' : '+ New Buyer',
    );

    const head = h(
      'div.preorder-sec-hd',
      h('div', h('h2', '1. Buyer'), h('span.mute.xs', buyerMode === 'new' ? 'Enter buyer details directly' : 'Search registered guest or create a new buyer')),
      newBtn,
    );

    const kids = [head];

    if (buyerMode === 'pick' && !selectedReg) {
      const searchIn = h('input.preorder-search', {
        type: 'search',
        value: buyerQuery,
        placeholder: 'Search name, WhatsApp, email, or 5-digit code… (/)',
        'aria-label': 'Search registered buyers',
        'data-local-search': 'true',
        autocomplete: 'off',
      });
      searchInputRef = searchIn;

      const listEl = h('div.preorder-att-list', { role: 'list' });
      const drawMatches = () => {
        const matches = filterAttendees(buyerQuery);
        if (!matches.length) {
          listEl.replaceChildren(
            h(
              'div.preorder-nomatch',
              h('span.mute.small', buyerQuery ? `No registered guest matches “${buyerQuery}”.` : 'No registered guests yet.'),
              h(
                'button.btn.pri.sm',
                { type: 'button', onclick: () => switchNewBuyer(buyerQuery) },
                buyerQuery ? `+ New Buyer “${buyerQuery.slice(0, 24)}”` : '+ New Buyer',
              ),
            ),
          );
          return;
        }
        listEl.replaceChildren(
          ...matches.map((a) =>
            h(
              'button.preorder-att',
              { type: 'button', role: 'listitem', onclick: () => selectAttendee(a) },
              h(
                'div.preorder-att-main',
                h('b', a.name || 'Unnamed'),
                a.code ? h('span.chip.neu.num', a.code) : null,
              ),
              h(
                'div.preorder-att-sub.mute.xs',
                h('span', a.whatsapp ? formatPhone(a.whatsapp) : 'No WhatsApp'),
                h('span', '·'),
                h('span.ell', a.email || 'No email'),
              ),
            ),
          ),
        );
      };

      searchIn.addEventListener('input', () => {
        buyerQuery = searchIn.value;
        drawMatches();
      });
      drawMatches();
      kids.push(h('div.preorder-search-wrap', searchIn), listEl);
    } else {
      searchInputRef = null;
      const isPick = buyerMode === 'pick' && !!selectedReg;
      const missingName = isPick && !String(selectedReg.name || '').trim();
      const missingWa = isPick && !String(selectedReg.whatsapp || '').trim();
      const missingEmail = isPick && !String(selectedReg.email || '').trim();

      if (isPick) {
        kids.push(
          h(
            'div.preorder-picked',
            h(
              'div.row',
              { style: { gap: '8px' } },
              h('span.chip.okc', 'Registered Guest'),
              selectedReg.code ? h('span.chip.neu.num', selectedReg.code) : null,
              missingName || missingWa || missingEmail ? h('span.chip.warn', 'Missing contact info') : null,
            ),
            h(
              'button.btn.sm',
              {
                type: 'button',
                onclick: () => {
                  selectedReg = null;
                  buyer = { name: '', whatsapp: '', email: '', update_reg: false, create_reg: false };
                  drawBuyer();
                  drawCart();
                  drawPhoneChrome();
                },
              },
              'Change',
            ),
          ),
        );
      }

      const nameIn = h('input', {
        type: 'text',
        maxlength: 120,
        placeholder: 'Full name',
        value: buyer.name,
        class: missingName && !buyer.name.trim() ? 'is-missing' : '',
      });
      const waIn = h('input', {
        type: 'tel',
        maxlength: 24,
        placeholder: '0812 3456 7890',
        inputmode: 'tel',
        value: buyer.whatsapp,
        class: missingWa && !buyer.whatsapp.trim() ? 'is-missing' : '',
      });
      const emailIn = h('input', {
        type: 'email',
        maxlength: 160,
        placeholder: 'name@email.com',
        inputmode: 'email',
        value: buyer.email,
        class: missingEmail && !buyer.email.trim() ? 'is-missing' : '',
      });

      const updateCheck = isPick
        ? h('input', {
            type: 'checkbox',
            checked: buyer.update_reg,
            onchange: () => {
              buyer.update_reg = updateCheck.checked;
            },
          })
        : null;

      const createCheck = !isPick
        ? h('input', {
            type: 'checkbox',
            checked: buyer.create_reg,
            onchange: () => {
              buyer.create_reg = createCheck.checked;
            },
          })
        : null;

      const markEdited = () => {
        if (isPick && updateCheck) {
          const changed =
            buyer.name.trim() !== String(selectedReg.name || '').trim() ||
            buyer.whatsapp.trim() !== String(selectedReg.whatsapp || '').trim() ||
            buyer.email.trim().toLowerCase() !== String(selectedReg.email || '').trim().toLowerCase();
          if (changed && (missingName || missingWa || missingEmail)) {
            buyer.update_reg = true;
            updateCheck.checked = true;
          }
        }
        nameIn.classList.toggle('is-missing', missingName && !buyer.name.trim());
        waIn.classList.toggle('is-missing', missingWa && !buyer.whatsapp.trim());
        emailIn.classList.toggle('is-missing', missingEmail && !buyer.email.trim());
        drawCart();
        drawPhoneChrome();
      };

      nameIn.addEventListener('input', () => {
        buyer.name = nameIn.value;
        markEdited();
      });
      waIn.addEventListener('input', () => {
        buyer.whatsapp = waIn.value;
        markEdited();
      });
      emailIn.addEventListener('input', () => {
        buyer.email = emailIn.value;
        markEdited();
      });

      kids.push(
        h(
          'div.preorder-buyer-fields',
          h('label.f', h('span', 'Full name' + (missingName ? ' (missing)' : '')), nameIn),
          h('label.f', h('span', 'WhatsApp' + (missingWa ? ' (missing)' : '')), waIn),
          h('label.f', h('span', 'Email' + (missingEmail ? ' (missing)' : '')), emailIn),
        ),
      );

      if (isPick) {
        kids.push(
          h(
            'label.check.preorder-opt-check',
            updateCheck,
            h('span', 'Save fix to registration'),
          ),
        );
      } else {
        kids.push(
          h(
            'label.check.preorder-opt-check',
            createCheck,
            h('span', 'Also register for event (generates door QR pass)'),
          ),
        );
      }

      if (focusName) setTimeout(() => nameIn.focus(), 20);
    }

    buyerPane.replaceChildren(...kids);
  }

  // ------------------------------------------------------------------ Merch Catalog
  function drawCatalog() {
    const head = h(
      'div.preorder-sec-hd',
      h('div', h('h2', '2. Merch Catalog'), h('span.mute.xs', 'Tap variants to add · stock updates live')),
      cartQty() > 0 ? h('span.chip.acc.num', `${cartQty()} in cart`) : null,
    );

    if (!drops.length) {
      catalogPane.replaceChildren(head, h('div.empty', 'No active merch drops available right now.'));
      return;
    }

    const dropBlocks = drops.map((drop) => {
      const prodCards = (drop.products || []).map((prod) => {
        const varRows = (prod.variants || []).map((vr) => {
          const avail = Math.max(0, Number(vr.available || 0));
          const qty = cart.get(String(vr.id)) || 0;
          const soldOut = avail <= 0;

          const decBtn = h(
            'button.preorder-step-btn',
            {
              type: 'button',
              disabled: qty <= 0,
              'aria-label': `Decrease ${prod.name} ${vr.label}`,
              onclick: () => setQty(vr.id, qty - 1),
            },
            '−',
          );
          const incBtn = h(
            'button.preorder-step-btn',
            {
              type: 'button',
              disabled: soldOut || qty >= avail,
              'aria-label': `Increase ${prod.name} ${vr.label}`,
              onclick: () => setQty(vr.id, qty + 1),
            },
            '+',
          );

          return h(
            'div.preorder-var' + (soldOut ? '.is-out' : '') + (qty > 0 ? '.is-picked' : ''),
            h(
              'button.preorder-var-info',
              {
                type: 'button',
                disabled: soldOut || qty >= avail,
                onclick: () => setQty(vr.id, qty + 1),
              },
              h('b', vr.label),
              h('span.xs.num' + (soldOut ? '.bad-t' : '.mute'), soldOut ? 'Sold out' : `${avail} left`),
            ),
            h(
              'div.preorder-stepper',
              decBtn,
              h('span.preorder-qty.num', String(qty)),
              incBtn,
            ),
          );
        });

        return h(
          'div.preorder-prod',
          h(
            'div.preorder-prod-hd',
            h('b', prod.name),
            h('span.preorder-price.num', idr(prod.price)),
          ),
          h('div.preorder-vars', varRows),
        );
      });

      return h(
        'div.preorder-drop',
        h('div.preorder-drop-name', drop.name || drop.slug || 'Merch Drop'),
        prodCards.length ? h('div.preorder-prods', prodCards) : h('p.mute.xs', 'No active items in this drop.'),
      );
    });

    catalogPane.replaceChildren(head, ...dropBlocks);
  }

  // ------------------------------------------------------------------ Payment Mode UI
  function buildPayControls(onChange) {
    const modeSegs = h(
      'div.segs.preorder-pay-segs',
      { role: 'group', 'aria-label': 'Payment mode' },
      h(
        'button.seg',
        {
          type: 'button',
          'aria-pressed': String(payMode === 'paid'),
          onclick: () => {
            payMode = 'paid';
            onChange();
          },
        },
        'Paid Now',
      ),
      h(
        'button.seg',
        {
          type: 'button',
          'aria-pressed': String(payMode === 'hold'),
          onclick: () => {
            payMode = 'hold';
            onChange();
          },
        },
        'Hold / Pay Later',
      ),
    );

    const methodPills =
      payMode === 'paid'
        ? h(
            'div.preorder-methods',
            { role: 'group', 'aria-label': 'Payment method' },
            ...['qris', 'cash'].map((m) =>
              h(
                'button.chip',
                {
                  type: 'button',
                  'aria-pressed': String(payMethod === m),
                  onclick: () => {
                    payMethod = m;
                    onChange();
                  },
                },
                m === 'qris' ? 'QRIS' : 'Cash',
              ),
            ),
          )
        : h('p.mute.xs', 'Reserves stock for 24 hours. Customer can pay later using their order link.');

    return h('div.preorder-pay-box', h('span.xs.bold.mute', 'Payment'), modeSegs, methodPills);
  }

  // ------------------------------------------------------------------ Submit Order
  async function submitOrder(btn) {
    if (submitting) return false;
    const bv = validateBuyer();
    if (!bv.ok) {
      toast(bv.error, { err: true });
      return false;
    }
    const cv = validateCart();
    if (!cv.ok) {
      toast(cv.error, { err: true });
      return false;
    }

    submitting = true;
    const origText = btn?.textContent;
    if (btn) {
      btn.disabled = true;
      btn.textContent = 'Creating order…';
    }
    try {
      const payload = {
        buyer: {
          reg_id: buyerMode === 'pick' && selectedReg ? selectedReg.id : null,
          name: bv.name,
          email: bv.email,
          whatsapp: bv.whatsapp,
          update_reg: buyerMode === 'pick' && selectedReg ? !!buyer.update_reg : false,
          create_reg: buyerMode === 'new' ? !!buyer.create_reg : false,
        },
        items: cv.lines.map((l) => ({ variant_id: l.variantId, qty: l.qty })),
        mode: payMode,
        method: payMode === 'paid' ? payMethod : null,
      };

      const res = await api('/api/admin/preorder/create', {
        method: 'POST',
        body: payload,
      });

      // Immediately decrement local available stock
      for (const l of cv.lines) {
        l.variant.available = Math.max(0, Number(l.variant.available || 0) - l.qty);
      }

      const itemsSummary = cv.lines.map((l) => `${l.product.name} · ${l.variant.label} × ${l.qty}`).join(', ');
      recent.unshift({
        id: res.id,
        name: bv.name,
        status: res.status || (payMode === 'paid' ? 'paid' : 'hold'),
        subtotal: res.subtotal ?? cartSubtotal(),
        created_at: Date.now(),
        items_summary: itemsSummary,
      });

      receipt = {
        ...res,
        buyerName: bv.name,
        buyerWhatsapp: bv.whatsapp,
        buyerEmail: bv.email,
        lines: cv.lines,
        subtotal: res.subtotal ?? cartSubtotal(),
        payMode,
        payMethod: payMode === 'paid' ? payMethod : null,
      };

      // Quietly refresh boot in background to keep attendee list & stock synced
      api('/api/admin/preorder/boot')
        .then((fresh) => {
          if (!isMounted()) return;
          if (Array.isArray(fresh.drops)) {
            drops = fresh.drops;
            rebuildIndex();
          }
          if (Array.isArray(fresh.attendees)) attendees = fresh.attendees;
          if (Array.isArray(fresh.recent)) {
            recent = fresh.recent;
            drawRecent();
          }
        })
        .catch(() => {});

      toast(`Order ${res.id} created`);
      cart.clear();
      drawCatalog();
      drawRecent();
      showReceipt();
      return true;
    } catch (e) {
      toast(e.message || 'Could not create preorder', { err: true });
      return false;
    } finally {
      submitting = false;
      if (btn) {
        btn.disabled = false;
        btn.textContent = origText;
      }
    }
  }

  // ------------------------------------------------------------------ Desktop Confirm Modal
  function openConfirmDialog() {
    const bv = validateBuyer();
    if (!bv.ok) return toast(bv.error, { err: true });
    const cv = validateCart();
    if (!cv.ok) return toast(cv.error, { err: true });

    const dlg = h('dialog.preorder-dlg', { 'aria-label': 'Confirm Preorder' });
    const renderDlg = () => {
      const confirmBtn = h(
        'button.btn.pri',
        {
          type: 'button',
          onclick: async () => {
            const ok = await submitOrder(confirmBtn);
            if (ok) dlg.close();
          },
        },
        payMode === 'paid'
          ? `Confirm Paid (${payMethod.toUpperCase()}) · ${idr(cartSubtotal())}`
          : `Confirm Hold · ${idr(cartSubtotal())}`,
      );

      dlg.replaceChildren(
        h(
          'div.softrun-hd',
          h('div', h('h2', 'Confirm Preorder'), h('p.mute.small', 'Double-check buyer details, items, and payment mode.')),
          h('button.ico', { type: 'button', 'aria-label': 'Close', onclick: () => dlg.close() }, svg(ICON.x, 18)),
        ),
        h(
          'div.preorder-sum-box',
          h('div.bold', bv.name),
          h('div.mute.xs', `${formatPhone(bv.whatsapp)} · ${bv.email}`),
          buyerMode === 'new' && buyer.create_reg ? h('span.chip.okc', 'Will also register for event') : null,
          buyerMode === 'pick' && buyer.update_reg ? h('span.chip.okc', 'Will save contact fix to registration') : null,
        ),
        h(
          'div.preorder-lines',
          ...cv.lines.map((l) =>
            h(
              'div.preorder-line',
              h('span', `${l.product.name} · ${l.variant.label} × ${l.qty}`),
              h('b.num', idr(l.lineTotal)),
            ),
          ),
          h('div.preorder-line.total', h('b', 'Total'), h('b.num', idr(cartSubtotal()))),
        ),
        buildPayControls(renderDlg),
        h(
          'div.row',
          { style: { justifyContent: 'flex-end', marginTop: '12px' } },
          h('button.btn', { type: 'button', onclick: () => dlg.close() }, 'Edit'),
          confirmBtn,
        ),
      );
    };

    dlg.addEventListener('close', () => dlg.remove());
    document.body.append(dlg);
    renderDlg();
    dlg.showModal();
  }

  // ------------------------------------------------------------------ Sticky Cart / Step 3 Confirm
  function drawCart() {
    const lines = cartLines();
    const sub = cartSubtotal();
    const bv = validateBuyer();

    const buyerSummary = buyer.name.trim()
      ? h(
          'div.preorder-sum-box',
          h('div.row', { style: { justifyContent: 'space-between', gap: '8px' } }, h('b', buyer.name.trim()), buyerMode === 'pick' && selectedReg?.code ? h('span.chip.neu.num', selectedReg.code) : h('span.chip.neu', 'New buyer')),
          h('div.mute.xs', `${buyer.whatsapp ? formatPhone(buyer.whatsapp) : 'No WhatsApp'} · ${buyer.email || 'No email'}`),
        )
      : h('div.preorder-sum-box.mute.xs', 'No buyer selected yet.');

    const lineNodes = lines.length
      ? lines.map((l) =>
          h(
            'div.preorder-cart-line',
            h(
              'div.preorder-cart-info',
              h('b', l.product.name),
              h('span.mute.xs', `${l.variant.label} · ${idr(l.product.price)} × ${l.qty}`),
            ),
            h(
              'div.preorder-cart-r',
              h('b.num', idr(l.lineTotal)),
              h(
                'div.preorder-mini-step',
                h('button.preorder-step-btn.sm', { type: 'button', 'aria-label': 'Remove one', onclick: () => setQty(l.variantId, l.qty - 1) }, '−'),
                h('button.preorder-step-btn.sm', { type: 'button', disabled: l.qty >= Number(l.variant.available || 0), 'aria-label': 'Add one', onclick: () => setQty(l.variantId, l.qty + 1) }, '+'),
              ),
            ),
          ),
        )
      : [h('div.empty', 'Cart is empty. Pick items from the catalog.')];

    const payBox = buildPayControls(() => {
      drawCart();
      drawPhoneChrome();
    });

    const desktopBtn = h(
      'button.btn.pri.preorder-confirm-btn',
      {
        type: 'button',
        disabled: !lines.length || !bv.ok,
        onclick: () => openConfirmDialog(),
      },
      `Review & Confirm · ${idr(sub)}`,
    );

    cartPane.replaceChildren(
      h('div.preorder-sec-hd', h('h2', '3. Order Summary'), lines.length ? h('button.btn.ghost.sm', { type: 'button', onclick: () => { cart.clear(); drawCatalog(); drawCart(); drawPhoneChrome(); } }, 'Clear') : null),
      buyerSummary,
      h('div.preorder-cart-lines', lineNodes),
      h('div.preorder-total-row', h('span', 'Total'), h('b.num', idr(sub))),
      payBox,
      h('div.preorder-desk-only', desktopBtn),
    );
  }

  // ------------------------------------------------------------------ Receipt Card
  function showReceipt() {
    if (!receipt) {
      receiptPane.hidden = true;
      layout.hidden = false;
      stepBar.hidden = false;
      phoneFoot.hidden = false;
      drawPhoneChrome();
      return;
    }

    receiptPane.hidden = false;
    layout.hidden = true;
    stepBar.hidden = true;
    phoneFoot.hidden = true;

    const isPaid = receipt.status === 'paid' || receipt.payMode === 'paid';
    const orderAbs = receipt.order_url ? new URL(receipt.order_url, location.origin).href : '';
    const ticketAbs = receipt.ticket_url ? new URL(receipt.ticket_url, location.origin).href : '';

    const waMsg = [
      `Hi ${receipt.buyerName}!`,
      `Your AbbaYouth merch preorder ${receipt.id} is ${isPaid ? 'PAID' : 'RESERVED (24h hold)'}.`,
      `Total: ${idr(receipt.subtotal)}`,
      isPaid && ticketAbs ? `Pickup ticket: ${ticketAbs}` : '',
      orderAbs ? `Order details: ${orderAbs}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    const copyBtn = h(
      'button.btn',
      {
        type: 'button',
        onclick: async () => {
          if (!orderAbs) return;
          try {
            await navigator.clipboard.writeText(orderAbs);
            toast('Copied order link');
          } catch {
            prompt('Copy order link:', orderAbs);
          }
        },
      },
      svg(ICON.link, 16),
      'Copy Order Link',
    );

    const waBtn = receipt.buyerWhatsapp
      ? h(
          'a.btn',
          {
            href: `${waLink(receipt.buyerWhatsapp)}?text=${encodeURIComponent(waMsg)}`,
            target: '_blank',
            rel: 'noopener',
          },
          svg(ICON.wa, 16),
          'Share WhatsApp',
        )
      : null;

    const newBtn = h(
      'button.btn.pri.preorder-confirm-btn',
      {
        type: 'button',
        onclick: () => resetAll(),
      },
      'New Preorder',
    );

    receiptPane.replaceChildren(
      h(
        'div.preorder-rcpt-top',
        h('span.chip' + (isPaid ? '.okc' : '.warn'), isPaid ? 'PAID' : 'HOLD 24H'),
        receipt.payMethod ? h('span.chip.neu', receipt.payMethod.toUpperCase()) : null,
      ),
      h('div.preorder-rcpt-id.num', receipt.id || 'ORDER'),
      h('p.mute.small', `${receipt.buyerName} · ${idr(receipt.subtotal)}`),
      h(
        'div.preorder-lines',
        ...(receipt.lines || []).map((l) =>
          h(
            'div.preorder-line',
            h('span', `${l.product.name} · ${l.variant.label} × ${l.qty}`),
            h('b.num', idr(l.lineTotal)),
          ),
        ),
      ),
      h(
        'div.preorder-rcpt-acts',
        receipt.ticket_url ? h('a.btn.pri', { href: receipt.ticket_url, target: '_blank', rel: 'noopener' }, 'Pickup Ticket ↗') : null,
        copyBtn,
        waBtn,
        receipt.reg_pass_url ? h('a.btn', { href: receipt.reg_pass_url, target: '_blank', rel: 'noopener' }, 'Event QR Pass ↗') : null,
      ),
      h('div.preorder-rcpt-foot', newBtn),
    );
  }

  function resetAll() {
    receipt = null;
    buyerMode = 'pick';
    selectedReg = null;
    buyerQuery = '';
    buyer = { name: '', whatsapp: '', email: '', update_reg: false, create_reg: false };
    cart.clear();
    payMode = 'paid';
    payMethod = 'qris';
    phoneStep = 1;
    showReceipt();
    drawBuyer();
    drawCatalog();
    drawCart();
    drawPhoneChrome();
  }

  // ------------------------------------------------------------------ Recent Drawer
  function drawRecent() {
    const summary = h('summary.preorder-recent-sum', h('b', `Recent Desk Preorders (${recent.length})`), h('span.mute.xs', 'Tap to expand'));
    const body = recent.length
      ? h(
          'div.preorder-recent-list',
          ...recent.slice(0, 25).map((o) =>
            h(
              'div.preorder-recent-row',
              h(
                'div',
                h('div.row', { style: { gap: '8px' } }, h('b.num', o.id), h('span.st-pill.' + (o.status === 'paid' ? 'paid' : 'pending'), String(o.status || '').toUpperCase())),
                h('div.small', o.name || ''),
                o.items_summary ? h('div.mute.xs', o.items_summary) : null,
              ),
              h(
                'div.r',
                h('b.num', idr(o.subtotal)),
                h('div.mute.xs', safeTime(o.created_at)),
              ),
            ),
          ),
        )
      : h('div.empty', 'No desk preorders recorded yet.');
    recentPane.replaceChildren(summary, body);
  }

  // ------------------------------------------------------------------ Phone 3-Step Chrome
  function drawPhoneChrome() {
    layout.dataset.step = String(phoneStep);
    const steps = [
      [1, '1. Buyer'],
      [2, `2. Merch${cartQty() ? ` (${cartQty()})` : ''}`],
      [3, '3. Confirm'],
    ];
    stepBar.replaceChildren(
      ...steps.map(([n, lbl]) =>
        h(
          'button.preorder-step-tab',
          {
            type: 'button',
            role: 'tab',
            'aria-selected': String(phoneStep === n),
            onclick: () => {
              if (n === 3 && !validateBuyer().ok) return toast(validateBuyer().error, { err: true });
              if (n === 3 && !cartQty()) return toast('Add at least one item first.', { err: true });
              phoneStep = n;
              drawPhoneChrome();
            },
          },
          lbl,
        ),
      ),
    );

    if (receipt || !isPhone()) {
      phoneFoot.replaceChildren();
      return;
    }

    if (phoneStep === 1) {
      const bv = validateBuyer();
      phoneFoot.replaceChildren(
        h('div.preorder-foot-meta', h('b', buyer.name.trim() || 'Pick or create buyer'), h('span.mute.xs', bv.ok ? 'Ready' : 'Name, WhatsApp & email needed')),
        h(
          'button.btn.pri',
          {
            type: 'button',
            onclick: () => {
              const checkB = validateBuyer();
              if (!checkB.ok) return toast(checkB.error, { err: true });
              phoneStep = 2;
              drawPhoneChrome();
            },
          },
          'Next: Merch →',
        ),
      );
    } else if (phoneStep === 2) {
      phoneFoot.replaceChildren(
        h('button.btn', { type: 'button', onclick: () => { phoneStep = 1; drawPhoneChrome(); } }, '← Buyer'),
        h('div.preorder-foot-meta', h('b.num', idr(cartSubtotal())), h('span.mute.xs', `${cartQty()} item${cartQty() === 1 ? '' : 's'}`)),
        h(
          'button.btn.pri',
          {
            type: 'button',
            disabled: !cartQty(),
            onclick: () => {
              if (!cartQty()) return toast('Add at least one item first.', { err: true });
              phoneStep = 3;
              drawPhoneChrome();
            },
          },
          'Confirm →',
        ),
      );
    } else {
      const confirmBtn = h(
        'button.btn.pri',
        {
          type: 'button',
          onclick: () => submitOrder(confirmBtn),
        },
        payMode === 'paid' ? `Confirm Paid · ${idr(cartSubtotal())}` : `Confirm Hold · ${idr(cartSubtotal())}`,
      );
      phoneFoot.replaceChildren(
        h('button.btn', { type: 'button', onclick: () => { phoneStep = 2; drawPhoneChrome(); } }, '← Merch'),
        confirmBtn,
      );
    }
  }

  // "/" shortcut focuses buyer search
  window.addEventListener(
    'keydown',
    (e) => {
      if (!isMounted()) return ac.abort();
      if (e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const ae = document.activeElement;
        if (ae && (ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA' || ae.tagName === 'SELECT')) return;
        if (searchInputRef && searchInputRef.isConnected) {
          e.preventDefault();
          searchInputRef.focus();
          searchInputRef.select?.();
        }
      }
    },
    { signal: ac.signal },
  );

  window.addEventListener(
    'resize',
    () => {
      if (!isMounted()) return ac.abort();
      drawPhoneChrome();
    },
    { signal: ac.signal },
  );

  drawBuyer();
  drawCatalog();
  drawCart();
  drawRecent();
  drawPhoneChrome();
}
