// Rapid-Fire Walk-in Desk (desktop keyboard + phone touch) + Admin Field Dropper.
import { h, api, act, toast } from './ui.js';
import { svg, ICON } from './app.js';
import {
  live,
  visible,
  labelFor,
  check,
  prune,
  isChoice,
  optionsOf,
  answerText,
  normalizeEmail,
  OTHER,
  otherKey,
} from '../shared/form.js';
import { formatPhone } from '../shared/phone.js';

function smartPlaceholder(q) {
  if (q.core === 'name' || q.id === 'name') return 'Full name';
  if (q.core === 'whatsapp' || q.type === 'phone') return '0812 3456 7890';
  if (q.core === 'email' || q.type === 'email') return 'name@email.com';
  if (q.id === 'place') return 'School / Uni / Work';
  if (q.type === 'date') return 'YYYY-MM-DD';
  if (q.type === 'longtext') return 'Optional note…';
  return q.placeholder || 'Type answer…';
}

export async function walkinView(v, _parts, _params, alive) {
  const boot = await api('/api/admin/walkin/boot');
  if (alive && !alive()) return;

  const formDef = boot.form?.questions ? boot.form : boot.form?.definition || { questions: [] };
  let skipIds = new Set(Array.isArray(boot.skip_ids) ? boot.skip_ids : []);
  const canConfig = !!boot.can_config;
  let todayWalkins = Number(boot.today_walkins || 0);

  let mode = 'form'; // 'form' | 'confirm' | 'result' | 'duplicate'
  let answers = {};
  let checkInNow = true;
  let submitting = false;
  let readyForConfirmEnter = false;
  let confirmEnterTimer = 0;
  let readyForNextEnter = false;
  let nextEnterTimer = 0;
  let lastResult = null;
  let lastDuplicate = null;
  let activeQid = null;
  let cfgOpen = false;

  const ac = new AbortController();
  const isMounted = () => (!alive || alive()) && root.isConnected;

  const filteredDef = () => ({
    ...formDef,
    questions: (formDef.questions || []).filter((q) => !q.retired && (q.core || !skipIds.has(q.id))),
  });

  // Header
  const todayChip = h('span.chip.acc.num');
  const syncToday = () => {
    todayChip.textContent = `Today: ${todayWalkins} walk-in${todayWalkins === 1 ? '' : 's'}`;
  };
  syncToday();

  const cfgWrap = h('div.walkin-cfg.panel', { hidden: true });
  const cfgToggle = canConfig
    ? h(
        'button.btn',
        {
          type: 'button',
          'aria-expanded': 'false',
          onclick: () => {
            cfgOpen = !cfgOpen;
            cfgToggle.setAttribute('aria-expanded', String(cfgOpen));
            cfgWrap.hidden = !cfgOpen;
            if (cfgOpen) renderConfig();
          },
        },
        'Customize Fields',
      )
    : null;

  const stage = h('div.walkin-stage');
  const root = h(
    'div.page.walkin-page',
    h(
      'div.page-hd',
      h('h1', 'Walk-in Desk'),
      todayChip,
      h(
        'div.acts',
        h('a.btn.pri', { href: location.pathname.startsWith('/_ops/') ? '/_ops/desk' : '/desk' }, 'Open Full-Screen /desk →'),
        cfgToggle,
        h('a.btn', { href: location.pathname.startsWith('/_ops/') ? '/_ops/scan' : '/scan' }, svg(ICON.scan, 16), 'Door Scanner'),
      ),
    ),
    canConfig ? cfgWrap : null,
    stage,
  );
  v.replaceChildren(root);

  // ------------------------------------------------------------------ Admin Field Dropper
  function renderConfig() {
    const allQs = live(formDef);
    const draftSkip = new Set(skipIds);
    const rows = allQs.map((q) => {
      const isCore = !!q.core;
      const included = isCore || !draftSkip.has(q.id);
      const pill = isCore
        ? h('span.chip.neu', 'Required')
        : h('span.chip' + (included ? '.okc' : '.warn'), included ? 'Included' : 'Skip in Quick Reg');
      const cb = h('input', {
        type: 'checkbox',
        checked: included,
        disabled: isCore,
        onchange: () => {
          if (cb.checked) draftSkip.delete(q.id);
          else draftSkip.add(q.id);
          pill.className = 'chip ' + (cb.checked ? 'okc' : 'warn');
          pill.textContent = cb.checked ? 'Included' : 'Skip in Quick Reg';
        },
      });
      return h(
        'label.walkin-cfg-row',
        cb,
        h('span.walkin-cfg-lbl', h('b', q.label), h('span.mute.xs', q.type)),
        pill,
      );
    });

    const saveBtn = h('button.btn.pri', { type: 'button' }, 'Save Field Settings');
    saveBtn.onclick = () =>
      act(
        saveBtn,
        async () => {
          const nextSkip = [...draftSkip];
          const res = await api('/api/admin/walkin/config', {
            method: 'POST',
            body: { skip_ids: nextSkip },
          });
          skipIds = new Set(Array.isArray(res.skip_ids) ? res.skip_ids : nextSkip);
          cfgOpen = false;
          cfgWrap.hidden = true;
          cfgToggle?.setAttribute('aria-expanded', 'false');
          if (mode === 'form') buildForm({ focusFirst: true });
        },
        'Walk-in & Quick Reg fields updated',
      ).catch(() => {});

    cfgWrap.replaceChildren(
      h(
        'div.walkin-cfg-hd',
        h(
          'div',
          h('h2', 'Customize Walk-in & Quick-Register Fields'),
          h('p.mute.small', 'Core fields stay required. Unchecked fields are hidden on both Walk-in Desk and public /quick-register.'),
        ),
      ),
      h('div.walkin-cfg-list', rows),
      h(
        'div.row',
        { style: { justifyContent: 'flex-end' } },
        h(
          'button.btn',
          {
            type: 'button',
            onclick: () => {
              cfgOpen = false;
              cfgWrap.hidden = true;
              cfgToggle?.setAttribute('aria-expanded', 'false');
            },
          },
          'Cancel',
        ),
        saveBtn,
      ),
    );
  }

  // ------------------------------------------------------------------ Rapid-Fire Form
  let mounted = [];
  let byId = new Map();

  function setActiveCard(qid) {
    activeQid = qid;
    for (const item of mounted) {
      item.card.classList.toggle('is-active', item.q.id === qid);
    }
  }

  function clearError(item) {
    if (!item) return;
    item.errEl.textContent = '';
    item.errEl.hidden = true;
    item.card.classList.remove('has-err');
    item.input?.removeAttribute('aria-invalid');
    item.otherInput?.removeAttribute('aria-invalid');
  }

  function setError(item, msg) {
    if (!item) return;
    item.errEl.textContent = msg;
    item.errEl.hidden = false;
    item.card.classList.add('has-err');
    if (item.q.other && answers[item.q.id] === OTHER && item.otherInput) {
      item.otherInput.setAttribute('aria-invalid', 'true');
    } else {
      item.input?.setAttribute('aria-invalid', 'true');
    }
  }

  function syncDeck() {
    const def = filteredDef();
    const vis = visible(def, answers);
    const visIds = new Set(vis.map((q) => q.id));
    const lastVisId = vis.length ? vis[vis.length - 1].id : null;

    for (const item of mounted) {
      const show = visIds.has(item.q.id);
      item.card.hidden = !show;
      if (!show) {
        clearError(item);
        continue;
      }
      const nextLabel = labelFor(item.q, answers);
      if (item.labelEl.textContent !== nextLabel) item.labelEl.textContent = nextLabel;
      const hint = item.q.id === lastVisId ? 'done' : 'next';
      if (item.input) item.input.setAttribute('enterkeyhint', hint);
      if (item.otherInput) item.otherInput.setAttribute('enterkeyhint', hint);
    }
    return vis;
  }

  function focusItem(item) {
    if (!item) return;
    setActiveCard(item.q.id);
    item.card.scrollIntoView({ behavior: 'smooth', block: 'center' });
    if (item.input) {
      item.input.focus({ preventScroll: true });
    } else if (item.optsBox) {
      item.optsBox.focus({ preventScroll: true });
    }
  }

  function validateOne(item) {
    const q = item.q;
    if (item.input) {
      let raw = item.input.value;
      if (q.type === 'email') raw = normalizeEmail(raw);
      else if (q.type === 'phone' || q.type === 'text' || q.type === 'longtext') raw = raw.trim();
      answers[q.id] = raw;
      const r = check(q, raw, answers[otherKey(q.id)]);
      if (r.error) {
        setError(item, r.error);
        return false;
      }
      clearError(item);
      if (r.value !== '') {
        answers[q.id] = r.value;
        item.input.value = r.value;
      } else {
        delete answers[q.id];
        item.input.value = '';
      }
      return true;
    }

    if (item.otherInput && !item.otherWrap.hidden) {
      answers[otherKey(q.id)] = item.otherInput.value.trim();
      item.otherInput.value = answers[otherKey(q.id)];
    }
    const r = check(q, answers[q.id], answers[otherKey(q.id)]);
    if (r.error) {
      setError(item, r.error);
      return false;
    }
    clearError(item);
    if (r.value === '' || (Array.isArray(r.value) && !r.value.length)) delete answers[q.id];
    else answers[q.id] = r.value;
    return true;
  }

  function validateAllVisible() {
    const vis = syncDeck();
    let firstBad = null;
    for (const q of vis) {
      const item = byId.get(q.id);
      if (!validateOne(item) && !firstBad) firstBad = item;
    }
    if (firstBad) {
      focusItem(firstBad);
      return null;
    }
    return prune(filteredDef(), answers);
  }

  function advanceFrom(qid, { fromEnter = false } = {}) {
    const vis = syncDeck();
    const idx = vis.findIndex((q) => q.id === qid);
    if (idx >= 0 && idx < vis.length - 1) {
      const next = byId.get(vis[idx + 1].id);
      if (next) {
        focusItem(next);
        return;
      }
    }
    // Last visible question: validate all and enter confirm screen
    const clean = validateAllVisible();
    if (clean) {
      answers = clean;
      openConfirm({ fromEnter });
    }
  }

  function buildForm({ focusFirst = false } = {}) {
    mode = 'form';
    mounted = [];
    byId = new Map();
    const def = filteredDef();
    const qs = live(def);

    const deck = h('div.walkin-deck');

    for (const q of qs) {
      const labelEl = h('label.walkin-lbl', labelFor(q, answers));
      const reqBadge = q.required ? h('span.walkin-req', 'Required') : h('span.mute.xs', 'Optional');
      const errEl = h('div.walkin-err', { role: 'alert', hidden: true });
      const card = h('div.walkin-card.panel', { 'data-qid': q.id });

      const item = { q, card, labelEl, errEl, input: null, optsBox: null, pills: [], otherWrap: null, otherInput: null };

      if (isChoice(q)) {
        const opts = [...optionsOf(q), ...(q.other ? [{ value: OTHER, label: 'Other' }] : [])];
        const isMulti = q.type === 'multi';
        const optsBox = h('div.walkin-opts', {
          tabindex: 0,
          role: isMulti ? 'group' : 'radiogroup',
          'aria-label': labelFor(q, answers),
        });
        item.optsBox = optsBox;

        const otherInput = q.other
          ? h('input.walkin-in', {
              type: 'text',
              maxlength: 200,
              placeholder: 'Specify other…',
              value: answers[otherKey(q.id)] || '',
            })
          : null;
        const otherWrap = q.other ? h('div.walkin-other', { hidden: true }, otherInput) : null;
        item.otherInput = otherInput;
        item.otherWrap = otherWrap;

        const syncPills = () => {
          const cur = answers[q.id];
          const hasOther = isMulti ? Array.isArray(cur) && cur.includes(OTHER) : cur === OTHER;
          if (otherWrap) otherWrap.hidden = !hasOther;
          item.pills.forEach(({ opt, btn }) => {
            const on = isMulti ? Array.isArray(cur) && cur.includes(opt.value) : cur === opt.value;
            btn.setAttribute('aria-pressed', String(on));
          });
        };

        const pickOption = (opt, { fromKey = false } = {}) => {
          setActiveCard(q.id);
          if (isMulti) {
            const cur = new Set(Array.isArray(answers[q.id]) ? answers[q.id] : []);
            if (cur.has(opt.value)) cur.delete(opt.value);
            else cur.add(opt.value);
            answers[q.id] = [...cur];
            clearError(item);
            syncPills();
            syncDeck();
            if (opt.value === OTHER && cur.has(OTHER) && otherInput) otherInput.focus();
            return;
          }
          answers[q.id] = opt.value;
          clearError(item);
          syncPills();
          syncDeck();
          if (opt.value === OTHER && otherInput) {
            otherInput.focus();
            return;
          }
          advanceFrom(q.id, { fromEnter: fromKey });
        };

        opts.forEach((opt, i) => {
          const btn = h(
            'button.walkin-pill',
            {
              type: 'button',
              'aria-pressed': 'false',
              onclick: () => pickOption(opt, { fromKey: false }),
            },
            i < 9 ? h('kbd.walkin-key', String(i + 1)) : null,
            h('span', opt.label),
          );
          item.pills.push({ opt, btn });
          optsBox.append(btn);
        });

        item.pickByIndex = (idx) => {
          if (idx >= 0 && idx < opts.length) pickOption(opts[idx], { fromKey: true });
        };

        optsBox.addEventListener('focus', () => setActiveCard(q.id));
        optsBox.addEventListener('keydown', (e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            e.stopPropagation();
            if (validateOne(item)) advanceFrom(q.id, { fromEnter: true });
          }
        });

        if (otherInput) {
          otherInput.addEventListener('focus', () => setActiveCard(q.id));
          otherInput.addEventListener('input', () => {
            answers[otherKey(q.id)] = otherInput.value;
            clearError(item);
          });
          otherInput.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              e.stopPropagation();
              if (validateOne(item)) advanceFrom(q.id, { fromEnter: true });
            }
          });
        }

        syncPills();
        card.append(
          h('div.walkin-card-hd', labelEl, reqBadge),
          q.hint ? h('div.mute.xs', q.hint) : null,
          optsBox,
          otherWrap,
          errEl,
        );
      } else {
        const inputId = 'wi_' + q.id;
        labelEl.setAttribute('for', inputId);
        let input;
        if (q.type === 'longtext') {
          input = h('textarea.walkin-in', {
            id: inputId,
            rows: 2,
            maxlength: 2000,
            placeholder: smartPlaceholder(q),
          });
        } else {
          const typeMap = { email: 'email', phone: 'tel', date: 'date', text: 'text' };
          const attrs = {
            id: inputId,
            type: typeMap[q.type] || 'text',
            maxlength: 200,
            placeholder: smartPlaceholder(q),
            autocomplete: 'off',
            spellcheck: q.type === 'email' || q.type === 'phone' ? 'false' : undefined,
            inputmode: q.type === 'phone' ? 'tel' : q.type === 'email' ? 'email' : undefined,
          };
          input = h('input.walkin-in', attrs);
        }
        input.value = answers[q.id] ?? '';
        item.input = input;

        input.addEventListener('focus', () => setActiveCard(q.id));
        input.addEventListener('input', () => {
          answers[q.id] = input.value;
          clearError(item);
        });
        input.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' && !(q.type === 'longtext' && e.shiftKey)) {
            e.preventDefault();
            e.stopPropagation();
            if (validateOne(item)) advanceFrom(q.id, { fromEnter: true });
          }
        });

        card.append(
          h('div.walkin-card-hd', labelEl, reqBadge),
          q.hint ? h('div.mute.xs', q.hint) : null,
          input,
          errEl,
        );
      }

      card.addEventListener('pointerdown', () => setActiveCard(q.id));
      mounted.push(item);
      byId.set(q.id, item);
      deck.append(card);
    }

    const reviewBtn = h(
      'button.btn.pri.walkin-cta',
      {
        type: 'button',
        onclick: () => {
          const clean = validateAllVisible();
          if (clean) {
            answers = clean;
            openConfirm({ fromEnter: false });
          }
        },
      },
      'Review & Confirm',
    );
    const clearBtn = h(
      'button.btn',
      {
        type: 'button',
        onclick: () => resetForNext(),
      },
      'Clear',
    );

    stage.replaceChildren(
      h('p.mute.small.walkin-tip', 'Press Enter to advance fields · Press 1–9 on choice cards · Esc edits from confirm.'),
      deck,
      h('div.walkin-bar', clearBtn, reviewBtn),
    );

    const vis = syncDeck();
    if (focusFirst && vis.length) {
      const first = byId.get(vis[0].id);
      setTimeout(() => focusItem(first), 20);
    }
  }

  // ------------------------------------------------------------------ Confirm Screen
  function openConfirm({ fromEnter = false } = {}) {
    mode = 'confirm';
    clearTimeout(confirmEnterTimer);
    readyForConfirmEnter = !fromEnter;
    if (fromEnter) {
      confirmEnterTimer = setTimeout(() => {
        readyForConfirmEnter = true;
      }, 280);
    }

    const def = filteredDef();
    const vis = visible(def, answers);

    const rows = [];
    for (const q of vis) {
      const rawText = answerText(q, answers);
      if (!rawText && !q.core) continue;
      const val = q.type === 'phone' ? formatPhone(answers[q.id]) : rawText || '—';
      rows.push(
        h(
          'div.walkin-sum-row',
          h('dt', labelFor(q, answers)),
          h('dd', val),
        ),
      );
    }

    const checkToggle = h('input', {
      type: 'checkbox',
      checked: checkInNow,
      onchange: () => {
        checkInNow = checkToggle.checked;
      },
    });

    const editBtn = h(
      'button.btn',
      {
        type: 'button',
        onclick: () => buildForm({ focusFirst: false }),
      },
      'Edit (Esc)',
    );
    const confirmBtn = h('button.btn.pri.walkin-cta', { type: 'button' }, 'Confirm & Register (Enter)');

    const doSubmit = async () => {
      if (submitting) return;
      submitting = true;
      confirmBtn.disabled = true;
      editBtn.disabled = true;
      confirmBtn.textContent = 'Registering…';
      try {
        const res = await api('/api/admin/walkin/register', {
          method: 'POST',
          body: { answers, check_in_now: checkInNow },
        });
        if (res.already && res.existing) {
          lastDuplicate = res.existing;
          renderDuplicate(res.existing);
          return;
        }
        if (res.ok) {
          todayWalkins += 1;
          syncToday();
          lastResult = res;
          renderResult(res);
          return;
        }
        throw new Error(res.error || 'Could not register guest.');
      } catch (e) {
        toast(e.message || 'Could not register guest', { err: true });
        confirmBtn.disabled = false;
        editBtn.disabled = false;
        confirmBtn.textContent = 'Confirm & Register (Enter)';
      } finally {
        submitting = false;
      }
    };

    confirmBtn.onclick = doSubmit;
    confirmBtn._doSubmit = doSubmit;

    stage.replaceChildren(
      h(
        'div.walkin-confirm.panel',
        h('div.walkin-confirm-hd', h('h2', 'Confirm Walk-in'), h('span.chip.neu', 'Ready to register')),
        h('dl.walkin-summary', rows),
        h(
          'label.walkin-checkin-box',
          checkToggle,
          h('span', h('b', 'Check in immediately'), h('span.mute.xs', 'Marks the guest as checked in at the door right away.')),
        ),
        h('div.walkin-confirm-acts', editBtn, confirmBtn),
      ),
    );
    confirmBtn.focus();
  }

  // ------------------------------------------------------------------ Result Screen
  function renderResult(res) {
    mode = 'result';
    clearTimeout(nextEnterTimer);
    readyForNextEnter = false;
    nextEnterTimer = setTimeout(() => {
      readyForNextEnter = true;
    }, 280);

    const nextBtn = h('button.btn.pri.walkin-cta', { type: 'button', onclick: () => resetForNext() }, 'Next Walk-in (Enter)');
    stage.replaceChildren(
      h(
        'div.walkin-result.panel',
        h(
          'div.walkin-res-badges',
          res.checked_in_at
            ? h('span.chip.okc', 'Checked in')
            : h('span.chip.warn', 'Registered · Not checked in'),
          h('span.chip.neu.num', `Today: ${todayWalkins}`),
        ),
        h('h2.walkin-res-name', res.name || 'Guest'),
        h('div.walkin-code.num', res.code || '-----'),
        res.qr_png_url
          ? h('div.walkin-qr-box', h('img.walkin-qr', { src: res.qr_png_url, alt: `QR pass for ${res.name || 'guest'}` }))
          : null,
        res.email ? h('p.mute.small', `Pass emailed to ${res.email}`) : null,
        h(
          'div.walkin-res-acts',
          nextBtn,
          res.pass_url ? h('a.btn', { href: res.pass_url, target: '_blank', rel: 'noopener' }, 'Open Pass ↗') : null,
        ),
      ),
    );
    nextBtn.focus();
  }

  // ------------------------------------------------------------------ Duplicate Screen
  function renderDuplicate(ex) {
    mode = 'duplicate';
    const statusChip = h('span.chip' + (ex.checked_in_at ? '.okc' : '.warn'), ex.checked_in_at ? 'Already checked in' : 'Not checked in yet');

    const checkBtn = !ex.checked_in_at
      ? h('button.btn.pri', { type: 'button' }, 'Check In Now')
      : null;
    if (checkBtn) {
      checkBtn.onclick = () =>
        act(
          checkBtn,
          async () => {
            await api('/api/scan/door', {
              method: 'POST',
              body: { id: ex.id, method: 'card' },
            });
            ex.checked_in_at = Date.now();
            statusChip.className = 'chip okc';
            statusChip.textContent = 'Checked in';
            checkBtn.remove();
          },
          `Checked in ${ex.name}`,
        ).catch(() => {});
    }

    const resendBtn = h('button.btn', { type: 'button' }, 'Resend QR');
    resendBtn.onclick = () =>
      act(
        resendBtn,
        async () => {
          await api('/api/pass/resend', {
            method: 'POST',
            body: { email: ex.email },
          });
        },
        `Resent QR to ${ex.email}`,
      ).catch(() => {});

    const nextBtn = h('button.btn', { type: 'button', onclick: () => resetForNext() }, 'Next Walk-in');

    stage.replaceChildren(
      h(
        'div.walkin-dup.panel',
        h('div.walkin-res-badges', h('span.chip.warn', 'Duplicate email'), statusChip),
        h('h2', `Already registered (${ex.name} · ${ex.code})`),
        h('p.mute.small', ex.email ? `${ex.email} already has a pass for this event.` : 'This guest already has a pass for this event.'),
        h('div.walkin-res-acts', checkBtn, resendBtn, nextBtn),
      ),
    );
    (checkBtn || nextBtn).focus();
  }

  function resetForNext() {
    answers = {};
    checkInNow = true;
    lastResult = null;
    lastDuplicate = null;
    buildForm({ focusFirst: true });
  }

  // ------------------------------------------------------------------ Global Keyboard Engine
  window.addEventListener(
    'keyup',
    (e) => {
      if (!isMounted()) return ac.abort();
      if (e.key === 'Enter') {
        if (mode === 'confirm') readyForConfirmEnter = true;
        if (mode === 'result') readyForNextEnter = true;
      }
    },
    { signal: ac.signal },
  );

  window.addEventListener(
    'keydown',
    (e) => {
      if (!isMounted()) return ac.abort();
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (document.querySelector('dialog[open]')) return;

      if (mode === 'confirm') {
        if (e.key === 'Escape') {
          e.preventDefault();
          buildForm({ focusFirst: false });
          return;
        }
        if (e.key === 'Enter') {
          e.preventDefault();
          if (e.repeat || !readyForConfirmEnter || submitting) return;
          const btn = stage.querySelector('.walkin-confirm .walkin-cta');
          btn?._doSubmit?.();
        }
        return;
      }

      if (mode === 'result') {
        if (e.key === 'Enter') {
          e.preventDefault();
          if (e.repeat || !readyForNextEnter) return;
          resetForNext();
        }
        return;
      }

      if (mode === 'form' && /^[1-9]$/.test(e.key)) {
        const ae = document.activeElement;
        const isTyping =
          ae &&
          (ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA' || ae.tagName === 'SELECT') &&
          ae.type !== 'checkbox' &&
          ae.type !== 'radio';
        if (isTyping) return;
        const item = activeQid ? byId.get(activeQid) : null;
        if (item && isChoice(item.q) && !item.card.hidden) {
          e.preventDefault();
          item.pickByIndex?.(Number(e.key) - 1);
        }
      }
    },
    { signal: ac.signal },
  );

  buildForm({ focusFirst: true });
}
