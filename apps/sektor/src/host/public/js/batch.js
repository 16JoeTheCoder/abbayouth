// Phone-first QR Batch Portal (/b/<token>):
// - Instant search by name / code / community
// - 1-tap high-res branded <canvas> QR card save (or native Web Share on mobile)
// - Auto-enabled Admin Mode (Cloudflare Access header/cookie): add/rename/delete members, revoke, pure-JS .zip export
import { bootMotion } from './motion-boot.js';

const $ = (s) => document.querySelector(s);
const D = JSON.parse($('#page-data')?.textContent || '{}');

let members = Array.isArray(D.members) ? D.members : [];
let revoked = !!D.revoked;
const admin = D.admin || null;
const comm = D.community || null;
const token = D.token || '';
const ev = D.event || { name: 'dwell in the light', when: '', venue: '' };

let toastTimer;
function toast(msg) {
  const el = $('#toast');
  if (!el) return;
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, 3200);
}

async function reqJson(url, opts = {}) {
  const res = await fetch(url, {
    method: opts.method || 'GET',
    credentials: 'same-origin',
    headers: opts.body !== undefined ? { 'Content-Type': 'application/json' } : {},
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

// ---------------- Branded <canvas> QR Pass Card Renderer (1080x1440 PNG)
let logoPromise = null;
function loadImage(src) {
  return new Promise((resolve, reject) => {
    const im = new Image();
    im.crossOrigin = 'anonymous';
    im.onload = () => resolve(im);
    im.onerror = () => reject(new Error('Could not load image: ' + src));
    im.src = src;
  });
}

async function renderCardBlob(member) {
  await document.fonts.ready;
  if (!logoPromise) logoPromise = loadImage('/assets/brand/ay-logo-256.webp').catch(() => null);
  const [logoImg, qrImg] = await Promise.all([logoPromise, loadImage(member.qr)]);

  const W = 1080;
  const H = 1440;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const x = c.getContext('2d');

  // Obsidian ground + subtle frame
  x.fillStyle = '#0E0C0B';
  x.fillRect(0, 0, W, H);
  x.strokeStyle = '#2B2724';
  x.lineWidth = 4;
  x.strokeRect(48, 48, W - 96, H - 96);

  // Top fire accent bar
  x.fillStyle = '#FF4D00';
  x.fillRect(48, 48, W - 96, 10);

  // AbbaYouth mark + header
  if (logoImg) x.drawImage(logoImg, 92, 102, 104, 104);
  x.fillStyle = '#A39888';
  x.font = '700 28px "Helvetica World", Helvetica, Arial, sans-serif';
  x.fillText('ABBAYOUTH XYZ · ADMIT ONE', 224, 144);
  x.fillStyle = '#F4EDE1';
  x.font = '900 54px "ArchivoV", "Helvetica World", sans-serif';
  x.fillText(String(ev.name || 'dwell in the light').toLowerCase(), 224, 202);

  // Crisp yellow-framed QR matching the generated /qr/p/*.png palette seamlessly
  const qrBox = 660;
  const qrX = (W - qrBox) / 2;
  const qrY = 264;
  x.fillStyle = '#FFFC00';
  x.fillRect(qrX, qrY, qrBox, qrBox);
  x.imageSmoothingEnabled = false;
  x.drawImage(qrImg, qrX + 24, qrY + 24, qrBox - 48, qrBox - 48);
  x.imageSmoothingEnabled = true;

  // Member name (auto-fit width)
  x.fillStyle = '#FFFC00';
  let fontSize = 68;
  x.textAlign = 'center';
  while (fontSize > 34) {
    x.font = `900 ${fontSize}px "ArchivoV", "Helvetica World", sans-serif`;
    if (x.measureText(member.name).width <= W - 160) break;
    fontSize -= 4;
  }
  x.fillText(member.name, W / 2, 1028);

  // Manual 5-digit code
  x.fillStyle = '#F4EDE1';
  x.font = '700 52px "Helvetica World", Helvetica, Arial, sans-serif';
  x.fillText(member.code.split('').join(' '), W / 2, 1112);

  // Community / Batch subline
  const sub = [member.communityLabel, D.batch?.label].filter(Boolean).join(' · ');
  if (sub) {
    x.fillStyle = '#A39888';
    x.font = '700 28px "Helvetica World", Helvetica, Arial, sans-serif';
    x.fillText(sub.slice(0, 56), W / 2, 1172);
  }

  // Divider + event footer
  x.strokeStyle = '#2B2724';
  x.lineWidth = 2;
  x.beginPath();
  x.moveTo(92, 1234);
  x.lineTo(W - 92, 1234);
  x.stroke();

  x.fillStyle = '#A39888';
  x.font = '700 26px "Helvetica World", Helvetica, Arial, sans-serif';
  const meta = [ev.when, ev.venue].filter(Boolean).join(' · ');
  if (meta) x.fillText(meta.slice(0, 62), W / 2, 1296);
  x.fillStyle = '#FF4D00';
  x.font = '700 24px "Helvetica World", Helvetica, Arial, sans-serif';
  x.fillText('SHOW THIS QR AT THE DOOR · ABBAYOUTHPLUIT.COM', W / 2, 1348);

  return new Promise((resolve, reject) => {
    c.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('PNG export failed'))), 'image/png');
  });
}

const safeSlug = (s) => String(s || 'pass').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 36) || 'pass';

async function saveCard(member, btn) {
  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Preparing QR…';
  }
  try {
    const blob = await renderCardBlob(member);
    const filename = `abbayouth-${safeSlug(member.name)}-${member.code}.png`;
    const file = new File([blob], filename, { type: 'image/png' });
    if (navigator.canShare && navigator.canShare({ files: [file] }) && matchMedia('(pointer: coarse)').matches) {
      try {
        await navigator.share({ files: [file], title: `${member.name} · QR Pass` });
        toast('Shared / saved QR pass');
        return;
      } catch (e) {
        if (e?.name === 'AbortError') return;
      }
    }
    const u = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = u;
    a.download = filename;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(u), 5000);
    toast(`Saved ${member.name}’s QR pass`);
  } catch (e) {
    toast(e.message || 'Could not save QR image');
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = 'Save QR Image';
    }
  }
}

// ---------------- Lightweight Pure-JS Uncompressed ZIP Store (zero dependencies)
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function buildZip(entries) {
  const enc = new TextEncoder();
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = enc.encode(entry.name);
    const data = entry.data;
    const crc = crc32(data);

    const lh = new ArrayBuffer(30);
    const lv = new DataView(lh);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true); // UTF-8 filename flag
    lv.setUint16(8, 0, true);      // store (no compression; PNGs are already compressed)
    lv.setUint16(10, 0, true);
    lv.setUint16(12, 0, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, data.length, true);
    lv.setUint32(22, data.length, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);

    const ch = new ArrayBuffer(46);
    const cv = new DataView(ch);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, 0, true);
    cv.setUint16(14, 0, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, data.length, true);
    cv.setUint32(24, data.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);

    localParts.push(new Uint8Array(lh), nameBytes, data);
    centralParts.push(new Uint8Array(ch), nameBytes);
    offset += 30 + nameBytes.length + data.length;
  }

  let centralSize = 0;
  for (const p of centralParts) centralSize += p.length;

  const eocd = new ArrayBuffer(22);
  const evView = new DataView(eocd);
  evView.setUint32(0, 0x06054b50, true);
  evView.setUint16(4, 0, true);
  evView.setUint16(6, 0, true);
  evView.setUint16(8, entries.length, true);
  evView.setUint16(10, entries.length, true);
  evView.setUint32(12, centralSize, true);
  evView.setUint32(16, offset, true);
  evView.setUint16(20, 0, true);

  return new Blob([...localParts, ...centralParts, new Uint8Array(eocd)], { type: 'application/zip' });
}

// ---------------- Rendering & Search
function el(tag, props = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k === 'className') n.className = v;
    else if (k.startsWith('on')) n[k] = v;
    else n.setAttribute(k, v === true ? '' : String(v));
  }
  for (const kid of kids.flat()) if (kid != null && kid !== false) n.append(typeof kid === 'string' ? document.createTextNode(kid) : kid);
  return n;
}

const qInput = $('#q');
const qClear = $('#q-clear');
const qMeta = $('#q-meta');
const grid = $('#grid');
const emptyEl = $('#empty');

function sortMembers() {
  members.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
}

function drawHeader() {
  const meta = [ev.name, ev.when].filter(Boolean).join(' · ');
  $('#ev-meta').textContent = meta || 'abbayouth xyz';
  $('#batch-title').textContent = D.batch?.label || 'QR Pass Portal';
  $('#batch-count').textContent = `${members.length} pass${members.length === 1 ? '' : 'es'}`;

  const isRevokedPublic = revoked && !admin;
  $('#revoked-box').hidden = !isRevokedPublic;
  $('#search-wrap').hidden = isRevokedPublic;
  grid.hidden = isRevokedPublic;

  if (admin) {
    $('#adm-bar').hidden = false;
    $('#adm-email').textContent = admin.email;
    $('#adm-rev-pill').hidden = !revoked;
    $('#btn-revoke').textContent = revoked ? 'Restore Link' : 'Revoke Link';
    if (!admin.canEdit) {
      $('#btn-add-member').hidden = true;
      $('#btn-revoke').hidden = true;
    }
  }
}

function drawList() {
  if (revoked && !admin) return;
  sortMembers();
  const term = (qInput.value || '').trim().toLowerCase();
  qClear.hidden = !term;
  const shown = term
    ? members.filter((m) => m.name.toLowerCase().includes(term) || m.code.includes(term) || (m.communityLabel || '').toLowerCase().includes(term))
    : members;

  qMeta.textContent = term ? `Showing ${shown.length} of ${members.length} passes` : `${members.length} pass${members.length === 1 ? '' : 'es'} · alphabetical`;
  emptyEl.hidden = shown.length > 0;
  $('#batch-count').textContent = `${members.length} pass${members.length === 1 ? '' : 'es'}`;

  grid.replaceChildren(...shown.map((m) => {
    const saveBtn = el('button', { type: 'button', className: 'btn-save' }, 'Save QR Image');
    saveBtn.onclick = () => saveCard(m, saveBtn);

    const tags = el('div', { className: 'card-tags' },
      m.communityLabel ? el('span', { className: 'tag' }, m.communityLabel) : null,
      m.checkedIn ? el('span', { className: 'tag in' }, 'Checked in') : null);

    const admRow = admin?.canEdit
      ? el('div', { className: 'card-adm' },
          el('button', { type: 'button', className: 'abtn', onclick: () => openMemberDialog(m) }, 'Edit'),
          el('button', { type: 'button', className: 'abtn warn', onclick: () => removeMember(m) }, 'Remove'))
      : null;

    return el('article', { className: 'card', 'data-id': m.id },
      el('div', { className: 'card-top' },
        el('div', {}, el('h2', { className: 'card-name' }, m.name), tags.childNodes.length ? tags : null),
        el('span', { className: 'card-code num', 'aria-label': `Manual code ${m.code}` }, m.code)),
      el('div', { className: 'qr-box' },
        el('img', { src: m.qr, alt: `QR pass for ${m.name}`, width: '240', height: '240', loading: 'lazy', decoding: 'async' })),
      el('div', { className: 'card-foot' }, saveBtn, admRow));
  }));
}

// ---------------- Admin Dialog (Add / Edit Member)
const dlg = $('#member-dlg');
const form = $('#member-form');
const nameInput = $('#f-name');
const commWrap = $('#f-comm-wrap');
const commSlot = $('#f-comm-slot');
const dlgErr = $('#dlg-err');
const dlgSubmit = $('#dlg-submit');
let editingMember = null;
let getCommVal = () => undefined;

function buildCommControl(currentVal) {
  commSlot.replaceChildren();
  if (!comm || !comm.options?.length) {
    commWrap.hidden = true;
    getCommVal = () => undefined;
    return;
  }
  commWrap.hidden = false;
  $('#f-comm-label').textContent = comm.label || 'Community';
  if (comm.type === 'multi') {
    const picked = new Set(Array.isArray(currentVal) ? currentVal : currentVal ? [currentVal] : []);
    const box = el('div', { className: 'chk-list' }, comm.options.map((o) => {
      const cb = el('input', { type: 'checkbox', value: o.value, checked: picked.has(o.value) });
      cb.onchange = () => { if (cb.checked) picked.add(o.value); else picked.delete(o.value); };
      return el('label', {}, cb, o.label);
    }));
    commSlot.append(box);
    getCommVal = () => [...picked];
  } else {
    const sel = el('select', {},
      el('option', { value: '' }, 'None / optional'),
      ...comm.options.map((o) => el('option', { value: o.value, selected: o.value === currentVal }, o.label)));
    commSlot.append(sel);
    getCommVal = () => sel.value;
  }
}

function openMemberDialog(member = null) {
  editingMember = member;
  $('#dlg-title').textContent = member ? `Edit ${member.name}` : 'Add Member';
  nameInput.value = member ? member.name : '';
  dlgErr.hidden = true;
  buildCommControl(member ? member.community : '');
  dlg.showModal();
  nameInput.focus();
}

$('#dlg-cancel')?.addEventListener('click', () => dlg.close());
form?.addEventListener('submit', async (e) => {
  e.preventDefault();
  dlgErr.hidden = true;
  const name = nameInput.value.trim();
  if (name.length < 2) {
    dlgErr.textContent = 'Enter at least 2 characters for the name.';
    dlgErr.hidden = false;
    return;
  }
  dlgSubmit.disabled = true;
  try {
    const payload = { name };
    const cv = getCommVal();
    if (cv !== undefined) payload.community = cv;
    if (editingMember) {
      const res = await reqJson(`/api/batch/${token}/members/${editingMember.id}`, { method: 'PUT', body: payload });
      const idx = members.findIndex((x) => x.id === editingMember.id);
      if (idx >= 0) members[idx] = res.member;
      toast(`Updated ${res.member.name}`);
    } else {
      const res = await reqJson(`/api/batch/${token}/members`, { method: 'POST', body: payload });
      members.push(res.member);
      toast(`Added ${res.member.name}`);
    }
    dlg.close();
    drawList();
  } catch (err) {
    dlgErr.textContent = err.message;
    dlgErr.hidden = false;
  } finally {
    dlgSubmit.disabled = false;
  }
});

async function removeMember(member) {
  if (!confirm(`Remove ${member.name} (code ${member.code}) from this QR portal?`)) return;
  try {
    await reqJson(`/api/batch/${token}/members/${member.id}`, { method: 'DELETE' });
    members = members.filter((x) => x.id !== member.id);
    drawList();
    toast(`Removed ${member.name}`);
  } catch (err) {
    toast(err.message);
  }
}

// ---------------- Admin Bar Actions
$('#btn-copy-link')?.addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(location.href);
    toast('Copied portal link');
  } catch {
    prompt('Copy portal link:', location.href);
  }
});

$('#btn-add-member')?.addEventListener('click', () => openMemberDialog(null));

$('#btn-revoke')?.addEventListener('click', async (e) => {
  const btn = e.currentTarget;
  const next = !revoked;
  if (next && !confirm('Revoke public access to this QR portal link? Admins can still view and restore it.')) return;
  btn.disabled = true;
  try {
    const r = await reqJson(`/api/batch/${token}/revoke`, { method: 'POST', body: { revoked: next } });
    revoked = !!r.revoked;
    drawHeader();
    toast(revoked ? 'Portal link revoked for public visitors' : 'Portal link restored');
  } catch (err) {
    toast(err.message);
  } finally {
    btn.disabled = false;
  }
});

$('#btn-zip')?.addEventListener('click', async (e) => {
  const btn = e.currentTarget;
  if (!members.length) return toast('No members in this batch yet');
  btn.disabled = true;
  const orig = btn.textContent;
  try {
    const entries = [];
    for (let i = 0; i < members.length; i++) {
      btn.textContent = `Packing ${i + 1}/${members.length}…`;
      const m = members[i];
      const blob = await renderCardBlob(m);
      const data = new Uint8Array(await blob.arrayBuffer());
      entries.push({ name: `${safeSlug(m.name)}-${m.code}.png`, data });
    }
    const zipBlob = buildZip(entries);
    const u = URL.createObjectURL(zipBlob);
    const a = document.createElement('a');
    a.href = u;
    a.download = `${safeSlug(D.batch?.label || 'abbayouth-qr-batch')}.zip`;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(u), 5000);
    toast(`Downloaded ${entries.length} QR passes (.zip)`);
  } catch (err) {
    toast(err.message || 'Could not build ZIP');
  } finally {
    btn.disabled = false;
    btn.textContent = orig;
  }
});

// ---------------- Boot
qInput?.addEventListener('input', drawList);
qClear?.addEventListener('click', () => {
  qInput.value = '';
  drawList();
  qInput.focus();
});

drawHeader();
drawList();

// Universal GSAP + Lenis smooth scrolling on QR Portal
bootMotion().then(({ gsap, rm }) => {
  if (!gsap || rm) return;
  const cards = [...document.querySelectorAll('.card')];
  if (cards.length) {
    gsap.fromTo(cards, { y: 20, opacity: 0 }, { y: 0, opacity: 1, duration: 0.55, ease: 'expo.out', stagger: { each: 0.04, max: 0.4 } });
  }
});
