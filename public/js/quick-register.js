// /quick-register: fast single-page mobile registration using the live form engine.
// Mounts all live() questions once and toggles visibility / dynamic labels in place.
import { $, h, pageData, api, turnstile } from './lib.js';
import { visible, live, labelFor, check, prune, isChoice, otherKey, OTHER } from './shared/form.js';
import { renderQuestion, collect } from './form-ui.js';

const D = pageData();
const closedCard = $('#closedCard');
const formCard = $('#formCard');
const alreadyCard = $('#alreadyCard');
const footNote = $('#footNote');
const quickForm = $('#quickForm');
const fieldsEl = $('#fields');
const consentBox = $('#consentBox');
const consentText = $('#consentText');
const formErr = $('#formErr');
const submitBtn = $('#submitBtn');

const skipSet = new Set(Array.isArray(D.skip_ids) ? D.skip_ids : []);
const filteredForm =
  D.form && Array.isArray(D.form.questions)
    ? { ...D.form, questions: D.form.questions.filter((q) => q.core || !skipSet.has(q.id)) }
    : D.form;

if (!D.open || !filteredForm || !Array.isArray(filteredForm.questions) || !live(filteredForm).length) {
  showClosed();
} else {
  mountForm(filteredForm);
}

function showClosed() {
  formCard.hidden = true;
  alreadyCard.hidden = true;
  closedCard.hidden = false;
  if (footNote) footNote.hidden = true;
}

function mountForm(def) {
  formCard.hidden = false;
  consentText.textContent =
    def.consent ||
    'Your data is used only for this event by AbbaYouth XYZ. If you’re under 18, a parent or guardian knows you’re registering.';

  const ts = turnstile($('#ts'), D.sitekey);
  const questions = live(def);
  const mounted = [];
  const byId = new Map();
  let busy = false;

  // Mount every live question ONCE so inputs, focus, and phone AsYouType formatting stay intact.
  for (const q of questions) {
    const ui = renderQuestion(q, {
      label: labelFor(q, {}),
      answers: {},
      err: '',
      onEnter: () => {},
      onPick: () => syncBranches(),
    });
    const fieldEl = h('div.qf-field', { 'data-qid': q.id }, ui.el);
    const titleEl = ui.el.querySelector('h1.q');
    const errEl = ui.el.querySelector('.err');
    const item = { q, fieldEl, wrap: ui.el, titleEl, errEl, focus: ui.focus };
    mounted.push(item);
    byId.set(q.id, item);
    fieldsEl.append(fieldEl);
  }

  function readRawAnswers() {
    const raw = {};
    for (const item of mounted) {
      const { value, other } = collect(item.q, item.wrap);
      if (value !== '' && !(Array.isArray(value) && !value.length)) {
        raw[item.q.id] = value;
      }
      if (item.q.other && other != null && String(other).trim() !== '') {
        raw[otherKey(item.q.id)] = other;
      }
    }
    return prune(def, raw);
  }

  function clearFieldError(item) {
    if (!item) return;
    if (item.errEl && item.errEl.textContent) item.errEl.textContent = '';
    for (const el of item.wrap.querySelectorAll('[aria-invalid="true"]')) {
      el.removeAttribute('aria-invalid');
    }
  }

  function setFieldError(item, msg) {
    if (!item) return;
    if (item.errEl) item.errEl.textContent = msg;
    const inp = item.wrap.querySelector('input,textarea,select');
    if (inp && !isChoice(item.q)) inp.setAttribute('aria-invalid', 'true');
  }

  function syncBranches() {
    const answers = readRawAnswers();
    const vis = visible(def, answers);
    const visIds = new Set(vis.map((q) => q.id));
    for (const item of mounted) {
      const show = visIds.has(item.q.id);
      item.fieldEl.hidden = !show;
      item.wrap.hidden = !show;
      if (show) {
        const nextLabel = labelFor(item.q, answers);
        if (item.titleEl && item.titleEl.textContent !== nextLabel) {
          item.titleEl.textContent = nextLabel;
        }
      } else {
        clearFieldError(item);
      }
    }
    return { answers, vis };
  }

  // Initial branch sync
  syncBranches();

  const onFieldInteraction = (e) => {
    const fieldEl = e.target.closest?.('.qf-field');
    if (fieldEl) {
      const item = byId.get(fieldEl.dataset.qid);
      clearFieldError(item);
    }
    if (formErr.textContent) formErr.textContent = '';
    syncBranches();
  };

  fieldsEl.addEventListener('click', (e) => {
    if (e.target.closest('.opt')) onFieldInteraction(e);
  });
  fieldsEl.addEventListener('input', onFieldInteraction);
  fieldsEl.addEventListener('change', onFieldInteraction);
  consentBox.addEventListener('change', () => {
    if (formErr.textContent) formErr.textContent = '';
  });

  quickForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (busy) return;
    formErr.textContent = '';

    const { answers, vis } = syncBranches();
    const clean = {};
    let firstBad = null;

    for (const q of vis) {
      const item = byId.get(q.id);
      const r = check(q, answers[q.id], answers[otherKey(q.id)]);
      if (r.error) {
        setFieldError(item, r.error);
        if (!firstBad) firstBad = item;
      } else {
        clearFieldError(item);
        if (r.value !== '' && !(Array.isArray(r.value) && !r.value.length)) {
          clean[q.id] = r.value;
        }
        if (q.other) {
          const hasOther = r.value === OTHER || (Array.isArray(r.value) && r.value.includes(OTHER));
          if (hasOther && answers[otherKey(q.id)] != null) {
            clean[otherKey(q.id)] = String(answers[otherKey(q.id)]).trim();
          }
        }
      }
    }

    if (firstBad) {
      firstBad.fieldEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
      firstBad.focus?.();
      formErr.textContent = 'Please check the highlighted field above.';
      return;
    }

    if (!consentBox.checked) {
      formErr.textContent = 'Please tick the consent box above first.';
      consentBox.focus();
      return;
    }

    const token = ts.token();
    if (!token) {
      formErr.textContent = 'One moment, verification is still loading…';
      return;
    }

    const finalAnswers = prune(def, clean);
    busy = true;
    submitBtn.disabled = true;
    submitBtn.textContent = 'Creating your QR…';

    try {
      const r = await api('/api/register', {
        method: 'POST',
        body: { answers: finalAnswers, consent: true, turnstile: token, quick: true },
      });
      if (r.already) {
        const emailQ = questions.find((q) => q.core === 'email');
        const email = emailQ ? finalAnswers[emailQ.id] || '' : '';
        showAlready(email);
        return;
      }
      if (r.ok && r.pass) {
        location.href = r.pass;
        return;
      }
      throw new Error('Could not complete registration. Please try again.');
    } catch (err) {
      ts.reset();
      if (err.closed) return showClosed();
      if (err.errors && typeof err.errors === 'object') {
        let firstErrItem = null;
        for (const q of vis) {
          if (err.errors[q.id]) {
            const item = byId.get(q.id);
            setFieldError(item, err.errors[q.id]);
            if (!firstErrItem) firstErrItem = item;
          }
        }
        if (firstErrItem) {
          firstErrItem.fieldEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
          firstErrItem.focus?.();
        }
      }
      formErr.textContent = err.message || 'Something went wrong. Please try again.';
    } finally {
      busy = false;
      submitBtn.disabled = false;
      submitBtn.textContent = 'Get my QR';
    }
  });

  function showAlready(email) {
    formCard.hidden = true;
    alreadyCard.classList.remove('ok-card');
    alreadyCard.hidden = false;
    if (footNote) footNote.hidden = true;

    const alreadyTsEl = h('div.ts');
    const errMsg = h('span.err', { role: 'alert' });
    const okMsg = h('p.qf-status-ok', { role: 'status', hidden: true });
    const sendBtn = h(
      'button.qf-btn.qf-btn-pri',
      { type: 'button' },
      email ? `Send my QR to ${email}` : 'Send my QR',
    );
    const backBtn = h(
      'button.qf-link-btn',
      {
        type: 'button',
        onclick: () => {
          alreadyCard.hidden = true;
          formCard.hidden = false;
          if (footNote) footNote.hidden = false;
          ts.reset();
          const emailQ = questions.find((q) => q.core === 'email');
          const emailItem = emailQ ? byId.get(emailQ.id) : null;
          emailItem?.focus?.();
        },
      },
      'Use a different email',
    );

    alreadyCard.replaceChildren(
      h('h1.qf-title', { id: 'alreadyHeading', tabindex: '-1' }, 'You’re already registered'),
      h('p.qf-sub', 'This email already has a pass for Dwell in the Light. Tap below and we’ll resend your QR right away.'),
      email ? h('div.qf-email-pill', email) : null,
      alreadyTsEl,
      errMsg,
      okMsg,
      sendBtn,
      backBtn,
    );

    // Fresh Turnstile widget — never reuse the spent registration token.
    const t2 = turnstile(alreadyTsEl, D.sitekey);
    $('#alreadyHeading')?.focus();

    sendBtn.addEventListener('click', async () => {
      errMsg.textContent = '';
      if (!email) {
        location.href = '/qr';
        return;
      }
      const token2 = t2.token();
      if (!token2) {
        errMsg.textContent = 'One moment, verification is still loading…';
        return;
      }
      sendBtn.disabled = true;
      sendBtn.textContent = 'Sending…';
      try {
        await api('/api/lost', { method: 'POST', body: { identifier: email, turnstile: token2 } });
        alreadyCard.classList.add('ok-card');
        okMsg.textContent = 'Sent! Check your inbox (and spam folder) for your QR pass.';
        okMsg.hidden = false;
        sendBtn.hidden = true;
      } catch (e) {
        errMsg.textContent = e.message || 'Could not resend your pass. Please try again.';
        sendBtn.disabled = false;
        sendBtn.textContent = `Send my QR to ${email}`;
        t2.reset();
      }
    });
  }
}
