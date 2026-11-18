// XYZ Scanner App. Door: event passes, valid / not valid only. Collect: order tickets.
// BarcodeDetector with a jsQR fallback, torch, manual entry, offline queue for door scans.
import { $, h, api, beep, store, pageData } from './lib.js';

const D = pageData();
const video = $('#video');
const cam = $('.cam');
let mode = null;
let modes = [];
let stream = null;
let detector = null;
let busy = false;
let lastText = '';
let lastAt = 0;
const QKEY = 'ditl.scanq';

const show = (id) => {
  for (const s of ['ready', 'valid', 'invalid', 'queued', 'order']) $('#' + s).hidden = s !== id;
};
const setTally = (t) => t && ($('#tally').textContent = `${t.in} / ${t.total}`);

async function init() {
  try {
    const me = await api('/api/scan/me');
    modes = me.modes;
    setTally(me.tally);
  } catch (e) {
    $('#title').textContent = 'sign in again';
    $('#aim').textContent = e.message;
    return;
  }
  if (!D.roles?.some((r) => ['creator', 'admin', 'shop_manager'].includes(r))) $('#toStudio').hidden = true;
  if (modes.length > 1) {
    const m = $('#modes');
    m.hidden = false;
    for (const k of modes) m.append(h('button', { type: 'button', 'data-m': k, 'aria-pressed': 'false', onclick: () => setMode(k) }, k === 'door' ? 'door' : 'collect'));
  }
  setMode(store.get('ditl.scanmode') && modes.includes(store.get('ditl.scanmode')) ? store.get('ditl.scanmode') : modes[0]);
  flush();
}

function setMode(k) {
  mode = k;
  store.set('ditl.scanmode', k);
  for (const b of document.querySelectorAll('#modes button')) b.setAttribute('aria-pressed', String(b.dataset.m === k));
  const door = k === 'door';
  $('#title').textContent = door ? 'door scanner' : 'collect orders';
  $('#tallyBox').hidden = !door;
  $('#aim').textContent = door ? 'point at the guest’s qr' : 'point at the order ticket';
  $('#manualLabel').textContent = door ? 'camera not working? type the code' : 'no ticket? type the order id';
  const mi = $('#manual');
  mi.value = '';
  mi.placeholder = door ? '5-digit code' : 'XYZ-…';
  mi.inputMode = door ? 'numeric' : 'text';
  mi.maxLength = door ? 5 : 9;
  mi.style.textTransform = door ? 'none' : 'uppercase';
  show('ready');
}

// ---- camera
$('#start').addEventListener('click', startCam);
async function startCam() {
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 } }, audio: false });
  } catch {
    $('#aim').textContent = 'camera blocked. allow it in the browser settings, or type the code below';
    return;
  }
  video.srcObject = stream;
  await video.play();
  cam.classList.add('on');
  $('#start').hidden = true;
  const track = stream.getVideoTracks()[0];
  const caps = track.getCapabilities?.() || {};
  if (caps.torch) {
    const t = $('#torch');
    t.hidden = false;
    t.onclick = async () => {
      const on = t.getAttribute('aria-pressed') !== 'true';
      await track.applyConstraints({ advanced: [{ torch: on }] }).catch(() => {});
      t.setAttribute('aria-pressed', String(on));
    };
  }
  if ('BarcodeDetector' in window) {
    try {
      detector = new window.BarcodeDetector({ formats: ['qr_code'] });
    } catch {}
  }
  if (!detector) await loadJsQR();
  loop();
}

function loadJsQR() {
  return new Promise((res) => {
    if (window.jsQR) return res();
    const s = document.createElement('script');
    s.src = '/vendor/jsqr.js';
    s.onload = res;
    s.onerror = res;
    document.head.append(s);
  });
}

const canvas = document.createElement('canvas');
const ctx = canvas.getContext('2d', { willReadFrequently: true });
async function decode() {
  if (detector) {
    const codes = await detector.detect(video).catch(() => []);
    return codes[0]?.rawValue || null;
  }
  if (!window.jsQR || !video.videoWidth) return null;
  const w = 480;
  const hgt = Math.round((video.videoHeight / video.videoWidth) * w);
  canvas.width = w;
  canvas.height = hgt;
  ctx.drawImage(video, 0, 0, w, hgt);
  const img = ctx.getImageData(0, 0, w, hgt);
  return window.jsQR(img.data, w, hgt, { inversionAttempts: 'dontInvert' })?.data || null;
}

async function loop() {
  if (!stream) return;
  if (!busy && $('#ready').hidden === false) {
    const text = await decode();
    if (text && !(text === lastText && Date.now() - lastAt < 4000)) {
      lastText = text;
      lastAt = Date.now();
      await handle({ text });
    }
  }
  setTimeout(() => requestAnimationFrame(loop), detector ? 120 : 220);
}

// ---- results
document.addEventListener('click', (e) => {
  if (e.target.closest('[data-next]')) {
    show('ready');
    lastText = '';
  }
});
$('#manualForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const v = $('#manual').value.trim();
  if (mode === 'door') {
    if (!/^\d{5}$/.test(v)) {
      $('#manualLabel').textContent = 'the code is 5 digits, try again';
      $('#manual').select();
      return beep(false);
    }
    $('#manualLabel').textContent = 'camera not working? type the code';
    handle({ code: v });
  } else if (v.length >= 5) handle({ order_id: v });
  $('#manual').value = '';
});

async function handle(input) {
  busy = true;
  try {
    if (mode === 'door') await door(input);
    else await collect(input);
  } finally {
    busy = false;
  }
}

async function door(input) {
  try {
    const r = await api('/api/scan/door', { method: 'POST', body: input });
    setTally(r.tally);
    $('#first').textContent = r.first_scanned ? `first scanned ${r.first_scanned}` : '';
    $('#invalid .big').textContent = 'This code isn’t on the list.';
    $('#invalid .small').textContent = 'Send them to the registration team so we can fix it.';
    show(r.valid ? 'valid' : 'invalid');
    beep(r.valid);
  } catch (e) {
    if (e.offline) {
      // Only queue things that look like a real pass link or code; the server verifies later.
      const ok = input.code ? /^\d{5}$/.test(input.code) : /\/p\/[A-Za-z0-9-]{4,40}\.[A-Za-z0-9_-]{22}/.test(input.text || '');
      if (!ok) {
        show('invalid');
        return beep(false);
      }
      const q = store.get(QKEY, []);
      q.push({ ...input, at: Date.now() });
      store.set(QKEY, q.slice(-500));
      netBanner();
      show('queued');
      beep(true);
    } else {
      $('#aim').textContent = e.message;
      beep(false);
    }
  }
}

async function flush() {
  const q = store.get(QKEY, []);
  if (!q.length || !navigator.onLine) return netBanner();
  const left = [];
  for (const item of q) {
    try {
      const r = await api('/api/scan/door', { method: 'POST', body: item });
      setTally(r.tally);
    } catch (e) {
      if (e.offline) left.push(item);
    }
  }
  store.set(QKEY, left);
  netBanner();
}
function netBanner() {
  const n = store.get(QKEY, []).length;
  const el = $('#net');
  el.hidden = navigator.onLine && !n;
  el.textContent = !navigator.onLine ? `offline · ${n} scan${n === 1 ? '' : 's'} saved, will sync` : n ? `syncing ${n} saved scan${n === 1 ? '' : 's'}…` : '';
}
addEventListener('online', flush);
addEventListener('offline', netBanner);
setInterval(flush, 30000);

async function collect(input) {
  const body = $('#orderBody');
  try {
    const r = await api('/api/scan/collect/lookup', { method: 'POST', body: input });
    if (!r.found) {
      show('invalid');
      $('#invalid .big').textContent = 'No order found.';
      $('#invalid .small').textContent = 'Check the order id, or ask the shop manager.';
      return beep(false);
    }
    beep(r.status === 'paid');
    const items = r.items.map((i) => `${i.product_name} · ${i.variant_label} × ${i.qty}`);
    const nodes = [h('div.ord-st', h('i', { style: { background: r.status === 'paid' ? 'var(--lime)' : r.status === 'collected' ? '#8C8C8C' : '#FF8A4D' } }), r.status === 'paid' ? 'paid · ready to collect' : r.status === 'collected' ? 'already collected' : `not paid (${r.status})`), h('div.ord-name', r.name), h('div.ord-items', items.map((t) => h('div', t))), h('div.ord-note', `order ${r.id}`)];
    if (r.status === 'paid') {
      const b = h('button.ord-btn', { type: 'button' }, 'hand over · mark collected');
      b.onclick = async () => {
        b.disabled = true;
        try {
          await api('/api/scan/collect/mark', { method: 'POST', body: { order_id: r.id } });
          beep(true);
          body.replaceChildren(h('div.ord-st', h('i'), 'collected'), h('div.ord-name', r.name),
            h('button.ord-btn.alt', { type: 'button', onclick: async () => { await api('/api/scan/collect/mark', { method: 'POST', body: { order_id: r.id, undo: true } }).catch(() => {}); collect({ order_id: r.id }); } }, 'undo'),
            h('button.nx', { type: 'button', 'data-next': '' }, 'scan next order'));
        } catch (e) {
          b.disabled = false;
          body.append(h('div.ord-note', e.message));
        }
      };
      nodes.push(b, h('div.ord-note', 'Name on the ticket must match.'));
    } else if (r.status === 'collected') {
      nodes.push(h('button.ord-btn.alt', { type: 'button', onclick: async () => { await api('/api/scan/collect/mark', { method: 'POST', body: { order_id: r.id, undo: true } }).catch(() => {}); collect({ order_id: r.id }); } }, 'undo collected'));
    } else nodes.push(h('div.ord-note', 'Not paid yet: send them to the approval team.'));
    nodes.push(h('button.nx', { type: 'button', 'data-next': '' }, 'scan next order'));
    body.replaceChildren(...nodes);
    show('order');
  } catch (e) {
    $('#aim').textContent = e.message;
    beep(false);
  }
}

init();
