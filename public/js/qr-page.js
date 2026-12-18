// /qr recovery hub: resend an existing QR pass via /api/lost or route to /quick-register.
import { $, pageData, api, turnstile } from './lib.js';

const D = pageData();
const form = $('#lostForm');
const lostCard = $('#lostCard');
const doneCard = $('#doneCard');
const identEl = $('#ident');
const sendBtn = $('#sendBtn');
const errEl = $('#err');
const sentIdentEl = $('#sentIdent');
const tryAgainBtn = $('#tryAgain');

const ts = turnstile($('#ts'), D.sitekey);

identEl.addEventListener('input', () => {
  if (errEl.textContent) errEl.textContent = '';
});

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const v = identEl.value.trim();
  if (v.length < 5) {
    errEl.textContent = 'Enter your email or WhatsApp number.';
    identEl.focus();
    return;
  }
  const token = ts.token();
  if (!token) {
    errEl.textContent = 'One moment, verification is still loading…';
    return;
  }
  sendBtn.disabled = true;
  sendBtn.textContent = 'Sending…';
  errEl.textContent = '';
  try {
    await api('/api/lost', { method: 'POST', body: { identifier: v, turnstile: token } });
    sentIdentEl.textContent = v;
    lostCard.hidden = true;
    doneCard.hidden = false;
  } catch (x) {
    errEl.textContent = x.message || 'Could not send your pass. Please try again.';
    ts.reset();
  } finally {
    sendBtn.disabled = false;
    sendBtn.textContent = 'Send my QR';
  }
});

tryAgainBtn.addEventListener('click', () => {
  doneCard.hidden = true;
  lostCard.hidden = false;
  identEl.value = '';
  errEl.textContent = '';
  ts.reset();
  identEl.focus();
});
