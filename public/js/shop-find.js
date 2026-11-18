import { $, api, turnstile, pageData } from './lib.js';
const D = pageData();
const ts = turnstile($('#ts'), D.sitekey);
$('#f').addEventListener('submit', async (e) => {
  e.preventDefault();
  const msg = $('#msg');
  msg.className = 'msg';
  if ($('#n').value.trim().length < 2 || $('#w').value.replace(/\D/g, '').length < 8) return (msg.textContent = 'type the name and whatsapp you ordered with');
  if (!ts.token()) return (msg.textContent = 'one moment, the check is still loading');
  $('#go').disabled = true;
  try {
    await api('/api/shop/find', { method: 'POST', body: { name: $('#n').value, whatsapp: $('#w').value, turnstile: ts.token() } });
    msg.className = 'msg ok';
    msg.textContent = 'If that matches an order, we’ve emailed it to the address on the order. Check spam too.';
    $('#f').querySelector('button').hidden = true;
  } catch (x) {
    msg.textContent = x.message;
    ts.reset();
    $('#go').disabled = false;
  }
});
