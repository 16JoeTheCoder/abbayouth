import { $, pageData, api, turnstile } from './lib.js';
const D = pageData();
const ts = turnstile($('#ts'), D.sitekey);
$('#f').addEventListener('submit', async (e) => {
  e.preventDefault();
  const v = $('#ident').value.trim();
  const err = $('#err');
  if (v.length < 5) return (err.textContent = 'type your email or whatsapp number');
  if (!ts.token()) return (err.textContent = 'one moment, the check is still loading');
  $('#go').disabled = true;
  err.textContent = '';
  try {
    await api('/api/lost', { method: 'POST', body: { identifier: v, turnstile: ts.token() } });
    $('#f').hidden = true;
    $('#done').hidden = false;
  } catch (x) {
    err.textContent = x.message;
    ts.reset();
  } finally {
    $('#go').disabled = false;
  }
});
