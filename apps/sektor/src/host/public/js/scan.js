// Door Scanner PWA & Standby Laptop Split Command Deck.
// BarcodeDetector + jsQR fallback, guest search, two-tap / Quick 1-Tap check-in,
// history + undo, persistent PWA state, battery/CPU guards, and hardened offline queue.
import { $, h, api, beep, store, pageData } from './lib.js';

const D = pageData();

// Persistent storage keys
const K_TAB = 'ditl.scan.tab';
const K_FILTER = 'ditl.scan.filter';
const K_ONETAP = 'ditl.scan.onetap';
const K_CAM_WANTED = 'ditl.scan.cam_wanted';
const K_INSTALL_DISMISSED = 'ditl.scan.install_dismissed';
const K_CACHE = 'ditl.guests.cache';
const K_HISTORY = 'ditl.scan.history';
const K_QUEUE = 'ditl.scanq';

// Register scoped service worker for installable /scan PWA
if (!location.pathname.startsWith('/_ops/')) navigator.serviceWorker?.register('/scan-sw.js', { scope: '/scan' }).catch(() => {});

const PASS_RE = /\/p\/[A-Za-z0-9-]{4,40}\.[A-Za-z0-9_-]{22}/;
const CODE_RE = /^\d{5}$/;

// Plain string localStorage helpers (compatible with raw '0'/'1' strings and JSON-encoded values)
function prefGet(k, fallback) {
  try {
    const raw = localStorage.getItem(k);
    if (raw == null || raw === '') return fallback;
    if (raw.startsWith('"') && raw.endsWith('"')) {
      try {
        return JSON.parse(raw);
      } catch {
        return raw;
      }
    }
    return raw;
  } catch {
    return fallback;
  }
}
function prefSet(k, v) {
  try {
    localStorage.setItem(k, String(v));
  } catch {}
}

// DOM refs
const appEl = $('#scanApp');
const video = $('#video');
const cam = $('#cam');
const manualIn = $('#manual');
const guestSearch = $('#guestSearch');
const searchClear = $('#searchClear');
const searchBox = guestSearch.closest('.g-search-box');
const oneTapBtn = $('#oneTapBtn');
const guestListEl = $('#guestList');
const historyListEl = $('#historyList');
const refreshBtn = $('#refreshBtn');
const torchBtn = $('#torch');
const walkinLink = $('#walkinLink');
const installBtn = $('#installBtn');
const installSheet = $('#installSheet');
const installSub = $('#installSub');
const installSteps = $('#installSteps');
const installClose = $('#installClose');
const installDone = $('#installDone');
const installDismiss = $('#installDismiss');
const authBanner = $('#authBanner');
const netEl = $('#net');
const confirmSheet = $('#confirmSheet');
const confirmTitle = $('#confirmTitle');
const confirmSub = $('#confirmSub');
const confirmCancel = $('#confirmCancel');
const confirmOk = $('#confirmOk');
const actionToast = $('#actionToast');
const actionToastMsg = $('#actionToastMsg');
const actionToastBtn = $('#actionToastBtn');
const edgeGlow = $('#edgeGlow');
const scanPill = $('#scanPill');
const scanPillIc = $('#scanPillIc');
const scanPillName = $('#scanPillName');
const scanPillCode = $('#scanPillCode');
const scanPillSub = $('#scanPillSub');
const clearLogBtn = $('#clearLogBtn');

// App state
let me = { email: '', modes: ['door'], can_clear_log: false };
let modes = ['door'];
let mode = 'door'; // 'door' | 'collect'
let activeTab = 'scan'; // 'scan' | 'guests' | 'history' | 'collect'
let deskSub = 'guests'; // 'guests' | 'history'
let activeFilter = 'not'; // 'not' | 'in' | 'mine' | 'all'
let oneTap = false;
let camWanted = false;
let canClearLog = Boolean(D.can_clear_log) || Boolean(D.roles?.some((r) => ['creator', 'admin', 'shop_manager'].includes(r)));
let activityClearedAt = 0;

let guests = [];
let guestMap = new Map();
let tally = { in: 0, total: 0 };
let myToday = 0;
let localHistory = [];
let guestLimit = 80;

// Camera & loop state
let stream = null;
let startingCam = false;
let detector = null;
let loopTimer = null;
let loopRunning = false;
let hideTimer = null;
let busy = false;
const scanCooldown = new Map(); // text -> last scanned ms (3s per-code cooldown)
let pillDismissTimer = null;
let glowDismissTimer = null;
let flushing = false;
let confirmAction = null;
let confirmReturnFocus = null;
let toastTimer = null;
let toastUndoFn = null;
let deferredPrompt = null;

const isDesktop = () => window.innerWidth >= 900;
const hasDoorMode = () => modes.includes('door');
const mayHaveDoorRole = () => !Array.isArray(D.roles) || D.roles.some((r) => ['creator', 'admin', 'registration'].includes(r));

// ---------- Installable App (iPhone Safari, iPhone Chrome, Android Chrome) ----------
function isStandalone() {
  return Boolean(
    window.matchMedia?.('(display-mode: standalone)').matches ||
    window.navigator.standalone === true
  );
}

function getInstallPlatform() {
  const ua = navigator.userAgent || '';
  const isIOS = /iPhone|iPad|iPod/.test(ua);
  if (isIOS && /CriOS/.test(ua)) return 'ios-chrome';
  if (isIOS && !/CriOS|FxiOS/.test(ua)) return 'ios-safari';
  return 'generic';
}

function syncInstallBtn() {
  if (!installBtn) return;
  const dismissed = prefGet(K_INSTALL_DISMISSED, '0') === '1';
  installBtn.hidden = isStandalone() || dismissed;
}

function openInstallSheet() {
  const platform = getInstallPlatform();
  let steps;
  if (platform === 'ios-safari') {
    installSub.textContent = 'Install Door Scanner in Safari for full-screen camera scanning.';
    steps = [
      'Tap the Share button (□↑) at the bottom of Safari',
      'Scroll down and tap “Add to Home Screen”',
    ];
  } else if (platform === 'ios-chrome') {
    installSub.textContent = 'Install Door Scanner from Chrome on iPhone for quick Home Screen access.';
    steps = [
      'Tap the Share icon (□↑) in the top-right address bar',
      'Tap “Add to Home Screen”',
    ];
  } else {
    installSub.textContent = 'Add Door Scanner to your Home Screen or apps list for instant reopen.';
    steps = [
      'Open your browser menu (⋮ or ⋯)',
      'Tap “Install app” or “Add to Home Screen”',
    ];
  }
  installSteps.replaceChildren(
    ...steps.map((text, idx) =>
      h(
        'li.install-step',
        h('span.install-step-num', String(idx + 1)),
        h('span', text),
      ),
    ),
  );
  installSheet.hidden = false;
  installDone.focus();
}

function closeInstallSheet() {
  if (installSheet) installSheet.hidden = true;
}

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredPrompt = e;
  syncInstallBtn();
});

window.addEventListener('appinstalled', () => {
  deferredPrompt = null;
  closeInstallSheet();
  syncInstallBtn();
  showToast('Door Scanner installed', { ms: 2600 });
});

window.matchMedia?.('(display-mode: standalone)').addEventListener?.('change', syncInstallBtn);

installBtn?.addEventListener('click', async () => {
  if (deferredPrompt) {
    const promptEv = deferredPrompt;
    deferredPrompt = null;
    try {
      await promptEv.prompt();
      const choice = await promptEv.userChoice;
      if (choice?.outcome === 'accepted') {
        installBtn.hidden = true;
      }
    } catch {
      openInstallSheet();
    }
    return;
  }
  openInstallSheet();
});

installClose?.addEventListener('click', closeInstallSheet);
installDone?.addEventListener('click', closeInstallSheet);
installSheet?.addEventListener('click', (e) => {
  if (e.target === installSheet) closeInstallSheet();
});
installDismiss?.addEventListener('click', () => {
  prefSet(K_INSTALL_DISMISSED, '1');
  closeInstallSheet();
  syncInstallBtn();
});

// ---------- Time helpers ----------
function toEpoch(v) {
  if (v == null || v === '') return 0;
  if (typeof v === 'number') return v;
  const s = String(v).trim();
  if (/^\d+$/.test(s)) return Number(s);
  // SQLite UTC format "YYYY-MM-DD HH:MM:SS"
  const norm = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}/.test(s) ? s.replace(' ', 'T') + 'Z' : s;
  const t = Date.parse(norm);
  return Number.isFinite(t) ? t : 0;
}

function fmtTime(v) {
  const ms = toEpoch(v);
  if (!ms) return '';
  const d = new Date(ms);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

// ---------- Auth & Network banners ----------
function showAuthExpired() {
  authBanner.hidden = false;
}

function isQueueableError(e) {
  return !!(e && (e.offline || (e.status >= 502 && e.status <= 504)));
}

function isQueueableDoorInput(input) {
  if (!input || typeof input !== 'object') return false;
  if (typeof input.id === 'string' && input.id.length > 0) return true;
  if (input.code && CODE_RE.test(String(input.code))) return true;
  if (input.text && PASS_RE.test(String(input.text))) return true;
  return false;
}

function getQueue() {
  const q = store.get(K_QUEUE, []);
  return Array.isArray(q) ? q : [];
}

function isGuestQueued(g) {
  if (!g) return false;
  const q = getQueue();
  return q.some((item) => (item.id && item.id === g.id) || (item.code && g.code && item.code === g.code));
}

function netBanner(syncing = false) {
  const n = getQueue().length;
  netEl.hidden = navigator.onLine && !n;
  if (!navigator.onLine) {
    netEl.textContent = n
      ? `Offline · ${n} scan${n === 1 ? '' : 's'} queued, will sync automatically`
      : 'Offline · Door scans will be queued on this device';
  } else if (n) {
    netEl.textContent = syncing
      ? `Syncing ${n} saved scan${n === 1 ? '' : 's'}…`
      : `${n} saved scan${n === 1 ? '' : 's'} waiting to sync`;
  } else {
    netEl.textContent = '';
  }
}

// ---------- Action Toast (with optional Undo button) ----------
function showToast(msg, { undoLabel, onUndo, ms = 3200 } = {}) {
  clearTimeout(toastTimer);
  actionToastMsg.textContent = msg;
  if (onUndo) {
    actionToastBtn.textContent = undoLabel || 'Undo';
    actionToastBtn.hidden = false;
    toastUndoFn = onUndo;
  } else {
    actionToastBtn.hidden = true;
    toastUndoFn = null;
  }
  actionToast.hidden = false;
  toastTimer = setTimeout(() => {
    actionToast.hidden = true;
    toastUndoFn = null;
  }, ms);
}

actionToastBtn.addEventListener('click', () => {
  const fn = toastUndoFn;
  clearTimeout(toastTimer);
  actionToast.hidden = true;
  toastUndoFn = null;
  if (fn) fn();
});

// ---------- Stats & Cache ----------
function setTally(t) {
  if (!t || typeof t.in !== 'number' || typeof t.total !== 'number') return;
  tally = { in: t.in, total: t.total };
  $('#tallyVal').textContent = `${tally.in} / ${tally.total}`;
  $('#tabGuestsCount').textContent = String(tally.total);
  $('#deskGuestsCount').textContent = String(tally.total);
}

function setMyToday(n) {
  if (typeof n !== 'number' || !Number.isFinite(n)) return;
  myToday = Math.max(0, n);
  $('#myTodayVal').textContent = String(myToday);
}

function saveGuestsCache() {
  store.set(K_CACHE, {
    guests,
    tally,
    my_today: myToday,
    cached_at: Date.now(),
  });
}

function rebuildGuestMap() {
  guestMap = new Map();
  for (const g of guests) {
    if (g && g.id) guestMap.set(g.id, g);
  }
}

function applyQueueOverlay() {
  const q = getQueue();
  if (!q.length) return;
  for (const item of q) {
    let g = item.id ? guestMap.get(item.id) : null;
    if (!g && item.code) g = guests.find((x) => x.code === item.code);
    if (g && !g.checked_in_at) {
      g.checked_in_at = new Date(item.at || Date.now()).toISOString();
      g.checked_in_by = me.email || 'you';
      g._queued = true;
    }
  }
}

function saveHistory() {
  localHistory = localHistory.slice(0, 100);
  store.set(K_HISTORY, localHistory);
}

function recordLocalCheckIn({ id, name, code, checked_in_at, checked_in_by, method, queued = false }) {
  if (!id) return;
  localHistory = localHistory.filter((x) => x.id !== id);
  localHistory.unshift({
    id,
    name: name || 'Guest',
    code: code || '',
    checked_in_at: checked_in_at || new Date().toISOString(),
    checked_in_by: checked_in_by || me.email || 'you',
    method: method || 'QR',
    queued: !!queued,
  });
  saveHistory();
}

function removeLocalHistory(id) {
  if (!id) return;
  localHistory = localHistory.filter((x) => x.id !== id);
  saveHistory();
}

// ---------- Non-Blocking 2.5s Scan Feedback (Edge Glow + Haptics + Slim Floating Pill) ----------
function dismissScanPill() {
  clearTimeout(pillDismissTimer);
  pillDismissTimer = null;
  if (scanPill) scanPill.hidden = true;
}

function triggerScanFeedback({ kind = 'ok', name = '', code = '', status = '' }) {
  // 1. Haptic vibration
  try {
    if (kind === 'ok' || kind === 'queued') navigator.vibrate?.([45]);
    else if (kind === 'dup') navigator.vibrate?.([50, 45, 50]);
    else navigator.vibrate?.([75, 40, 75, 40, 75]);
  } catch {}

  // 2. Screen-edge ambient glow (2.5s smooth pulse)
  if (edgeGlow) {
    clearTimeout(glowDismissTimer);
    edgeGlow.classList.remove('is-ok', 'is-dup', 'is-bad', 'is-queued');
    requestAnimationFrame(() => {
      edgeGlow.classList.add(`is-${kind}`);
    });
    glowDismissTimer = setTimeout(() => {
      edgeGlow.classList.remove('is-ok', 'is-dup', 'is-bad', 'is-queued');
    }, 2550);
  }

  // 3. Slim floating bottom status pill (2.5s auto-dismiss, tap-to-dismiss)
  if (scanPill) {
    clearTimeout(pillDismissTimer);
    scanPill.className = `scan-pill is-${kind}`;
    scanPillIc.textContent = kind === 'ok' ? '✓' : kind === 'bad' ? '✕' : '!';
    scanPillName.textContent = name || (kind === 'bad' ? 'Invalid QR' : 'Guest');
    scanPillCode.textContent = code ? `#${code}` : '';
    scanPillSub.textContent = status;
    scanPill.hidden = false;
    pillDismissTimer = setTimeout(() => {
      scanPill.hidden = true;
      pillDismissTimer = null;
    }, 2500);
  }
}

scanPill?.addEventListener('click', dismissScanPill);

// ---------- Sheet visibility (Collect mode order sheet only) ----------
function showSheet(id) {
  const orderEl = $('#order');
  if (orderEl) orderEl.hidden = id !== 'order';
}

function isResultSheetOpen() {
  const orderEl = $('#order');
  return Boolean(orderEl && !orderEl.hidden);
}

function dismissResultSheet() {
  showSheet('ready');
  dismissScanPill();
}

document.addEventListener('click', (e) => {
  if (e.target.closest('[data-next]')) {
    dismissResultSheet();
  }
});

// ---------- Layout, Tabs & Mode ----------
function isScanVisible() {
  if (document.hidden) return false;
  if (isDesktop()) return true;
  return activeTab === 'scan' || activeTab === 'collect';
}

function syncModeUI() {
  const doorMode = mode === 'door';
  $('#title').textContent = doorMode ? 'Door Scanner' : 'Collect Orders';
  $('#statsWrap').hidden = !doorMode;
  $('#aim').textContent = doorMode ? 'Point at the guest’s QR pass' : 'Point at the order ticket';
  $('#manualLabel').textContent = doorMode ? 'Camera not working? Type the 5-digit code' : 'No ticket? Type the order ID';
  manualIn.value = '';
  manualIn.placeholder = doorMode ? '5-digit code' : 'XYZ-…';
  manualIn.inputMode = doorMode ? 'numeric' : 'text';
  manualIn.maxLength = doorMode ? 5 : 9;
  manualIn.style.textTransform = doorMode ? 'none' : 'uppercase';
  for (const b of document.querySelectorAll('#deskModes button')) {
    b.setAttribute('aria-pressed', String(b.dataset.mode === mode));
  }
  dismissResultSheet();
}

function setMode(nextMode) {
  if (!modes.includes(nextMode)) nextMode = modes[0] || 'door';
  mode = nextMode;
  syncModeUI();
}

function setDeskSub(sub) {
  deskSub = sub === 'history' ? 'history' : 'guests';
  $('#viewGuests').hidden = deskSub !== 'guests';
  $('#viewHistory').hidden = deskSub !== 'history';
  for (const b of document.querySelectorAll('#deskSubtabs button')) {
    b.setAttribute('aria-selected', String(b.dataset.sub === deskSub));
  }
  if (deskSub === 'history') renderHistory();
  else renderGuests();
}

function setTab(tab, { persist = true } = {}) {
  const allowed = ['scan', 'guests', 'history', ...(modes.includes('collect') ? ['collect'] : [])];
  if (!allowed.includes(tab)) tab = 'scan';
  activeTab = tab;
  if (persist) prefSet(K_TAB, tab);

  appEl.dataset.tab = tab;
  for (const b of document.querySelectorAll('#phoneTabs .sc-tab')) {
    if (b.dataset.tab === tab) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  }

  if (tab === 'collect') {
    setMode('collect');
  } else if (tab === 'scan') {
    if (mode !== 'door' && modes.includes('door')) setMode('door');
  } else if (tab === 'guests') {
    setDeskSub('guests');
  } else if (tab === 'history') {
    setDeskSub('history');
  }

  // Battery & CPU guard: turn off torch & pause decode when leaving Scan/Collect on phone
  if (!isScanVisible()) {
    turnOffTorch();
    pauseLoop();
  } else {
    if (stream) resumeLoop();
    else if (camWanted) startCam({ auto: true });
  }
}

for (const b of document.querySelectorAll('#phoneTabs .sc-tab')) {
  b.addEventListener('click', () => setTab(b.dataset.tab));
}
for (const b of document.querySelectorAll('#deskModes button')) {
  b.addEventListener('click', () => {
    const m = b.dataset.mode;
    setMode(m);
    if (m === 'collect') prefSet(K_TAB, 'collect');
    else prefSet(K_TAB, deskSub === 'history' ? 'history' : 'scan');
  });
}
for (const b of document.querySelectorAll('#deskSubtabs button')) {
  b.addEventListener('click', () => {
    const sub = b.dataset.sub;
    setDeskSub(sub);
    prefSet(K_TAB, sub);
  });
}

// ---------- Camera, Torch & Battery Guard ----------
$('#start').addEventListener('click', () => {
  camWanted = true;
  prefSet(K_CAM_WANTED, '1');
  startCam({ auto: false });
});

async function turnOffTorch() {
  if (!stream) return;
  const track = stream.getVideoTracks()[0];
  if (!track) return;
  if (torchBtn.getAttribute('aria-pressed') === 'true') {
    await track.applyConstraints({ advanced: [{ torch: false }] }).catch(() => {});
    torchBtn.setAttribute('aria-pressed', 'false');
  }
}

function pauseLoop() {
  loopRunning = false;
  if (loopTimer) {
    clearTimeout(loopTimer);
    loopTimer = null;
  }
}

function resumeLoop() {
  if (!stream || loopRunning || !isScanVisible()) return;
  loopRunning = true;
  loop();
}

function stopCamTracks() {
  pauseLoop();
  turnOffTorch();
  if (stream) {
    for (const tr of stream.getTracks()) {
      try {
        tr.stop();
      } catch {}
    }
    stream = null;
  }
  video.srcObject = null;
  cam.classList.remove('on');
  $('#start').hidden = false;
  torchBtn.hidden = true;
  torchBtn.setAttribute('aria-pressed', 'false');
}

async function startCam({ auto = false } = {}) {
  if (stream) {
    resumeLoop();
    return;
  }
  if (startingCam) return;
  if (!navigator.mediaDevices?.getUserMedia) {
    if (!auto) $('#aim').textContent = 'Camera unavailable in this browser. Type the 5-digit code below.';
    return;
  }
  startingCam = true;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: 'environment', width: { ideal: 1280 } },
      audio: false,
    });
  } catch {
    startingCam = false;
    if (!auto) {
      $('#aim').textContent = 'Camera blocked. Allow access in browser settings, or type the code below.';
    }
    $('#start').hidden = false;
    return;
  }
  video.muted = true;
  video.playsInline = true;
  video.setAttribute('playsinline', '');
  video.srcObject = stream;
  try {
    await video.play();
  } catch {
    startingCam = false;
    if (auto) {
      stopCamTracks();
      return;
    }
  }
  startingCam = false;
  cam.classList.add('on');
  $('#start').hidden = true;
  $('#aim').textContent = mode === 'door' ? 'Point at the guest’s QR pass' : 'Point at the order ticket';

  const track = stream.getVideoTracks()[0];
  const caps = track?.getCapabilities?.() || {};
  if (caps.torch) {
    torchBtn.hidden = false;
    torchBtn.onclick = async () => {
      const on = torchBtn.getAttribute('aria-pressed') !== 'true';
      await track.applyConstraints({ advanced: [{ torch: on }] }).catch(() => {});
      torchBtn.setAttribute('aria-pressed', String(on));
    };
  } else {
    torchBtn.hidden = true;
  }

  if ('BarcodeDetector' in window && !detector) {
    try {
      detector = new window.BarcodeDetector({ formats: ['qr_code'] });
    } catch {}
  }
  if (!detector) await loadJsQR();
  if (isScanVisible()) resumeLoop();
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
  if (!video.videoWidth || video.readyState < 2) return null;
  if (detector) {
    const codes = await detector.detect(video).catch(() => []);
    return codes[0]?.rawValue || null;
  }
  if (!window.jsQR) return null;
  const w = 480;
  const hgt = Math.round((video.videoHeight / video.videoWidth) * w);
  if (!hgt) return null;
  canvas.width = w;
  canvas.height = hgt;
  ctx.drawImage(video, 0, 0, w, hgt);
  const img = ctx.getImageData(0, 0, w, hgt);
  return window.jsQR(img.data, w, hgt, { inversionAttempts: 'dontInvert' })?.data || null;
}

async function loop() {
  if (!loopRunning || !stream || !isScanVisible()) {
    loopRunning = false;
    return;
  }
  if (!busy && !isResultSheetOpen() && confirmSheet.hidden && (!installSheet || installSheet.hidden) && !manualFocused) {
    const text = await decode();
    if (text) {
      const now = Date.now();
      const prevAt = scanCooldown.get(text) || 0;
      if (now - prevAt >= 3000) {
        scanCooldown.set(text, now);
        if (scanCooldown.size > 80) {
          for (const [k, t] of scanCooldown.entries()) {
            if (now - t > 10000) scanCooldown.delete(k);
          }
        }
        await handleScan({ text });
        scanCooldown.set(text, Date.now());
      }
    }
  }
  if (!loopRunning || !stream || !isScanVisible()) {
    loopRunning = false;
    return;
  }
  loopTimer = setTimeout(() => {
    if (loopRunning && stream && isScanVisible()) requestAnimationFrame(loop);
    else loopRunning = false;
  }, detector ? 120 : 220);
}

// Visibility & resize guards
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    pauseLoop();
    turnOffTorch();
    clearTimeout(hideTimer);
    hideTimer = setTimeout(() => {
      if (document.hidden) stopCamTracks();
    }, 20000);
  } else {
    clearTimeout(hideTimer);
    hideTimer = null;
    if (isScanVisible()) {
      if (stream) resumeLoop();
      else if (camWanted) startCam({ auto: true });
    }
    if (navigator.onLine && hasDoorMode()) {
      flush();
      refreshGuests({ silent: true });
    }
  }
});

window.addEventListener('resize', () => {
  if (isScanVisible()) {
    if (stream) resumeLoop();
    else if (camWanted && !document.hidden) startCam({ auto: true });
  } else {
    pauseLoop();
    turnOffTorch();
  }
});

// Keyboard-aware camera collapse on phone
let manualFocused = false;
const vv = window.visualViewport;
function syncKeyboardLayout() {
  if (vv) {
    document.documentElement.style.setProperty('--vvh', vv.height + 'px');
  }
  const kbSmall = vv ? vv.height < window.innerHeight * 0.78 : false;
  const open = !isDesktop() && (manualFocused || (kbSmall && document.activeElement === manualIn));
  appEl.classList.toggle('kb-open', open);
}
manualIn.addEventListener('focus', () => {
  manualFocused = true;
  syncKeyboardLayout();
});
manualIn.addEventListener('blur', () => {
  manualFocused = false;
  syncKeyboardLayout();
});
if (vv) {
  vv.addEventListener('resize', syncKeyboardLayout);
}
syncKeyboardLayout();

// ---------- Manual Code Submit ----------
$('#manualForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const v = manualIn.value.trim();
  if (mode === 'door') {
    if (!CODE_RE.test(v)) {
      $('#manualLabel').textContent = 'Code must be 5 digits — try again';
      manualIn.select();
      return beep(false);
    }
    $('#manualLabel').textContent = 'Camera not working? Type the 5-digit code';
    manualIn.value = '';
    manualIn.blur();
    handleScan({ code: v });
  } else if (v.length >= 5) {
    manualIn.value = '';
    manualIn.blur();
    handleScan({ order_id: v });
  }
});

async function handleScan(input) {
  busy = true;
  try {
    if (mode === 'door') await door(input, { showResultSheet: true });
    else await collect(input);
  } finally {
    busy = false;
  }
}

// ---------- Door Check-In & Undo ----------
function updateLocalGuestFromServer(r, methodLabel) {
  if (!r || !r.id) return;
  let g = guestMap.get(r.id);
  if (!g) {
    g = {
      id: r.id,
      name: r.name || 'Guest',
      code: r.code || '',
      checked_in_at: r.checked_in_at || new Date().toISOString(),
      checked_in_by: r.checked_in_by || me.email || 'you',
    };
    guests.unshift(g);
    guestMap.set(g.id, g);
  } else {
    g.name = r.name || g.name;
    g.code = r.code || g.code;
    g.checked_in_at = r.checked_in_at || g.checked_in_at || new Date().toISOString();
    g.checked_in_by = r.checked_in_by || g.checked_in_by || me.email || 'you';
    delete g._queued;
  }
  recordLocalCheckIn({
    id: g.id,
    name: g.name,
    code: g.code,
    checked_in_at: g.checked_in_at,
    checked_in_by: g.checked_in_by,
    method: methodLabel,
    queued: false,
  });
  saveGuestsCache();
  renderGuests();
  renderHistory();
}

async function door(input, { showResultSheet = true, guest = null } = {}) {
  const methodLabel = input.method === 'card' ? 'Card' : input.code ? 'Code' : 'QR';
  try {
    const r = await api('/api/scan/door', { method: 'POST', body: input });
    if (r.tally) setTally(r.tally);
    if (typeof r.my_today === 'number') setMyToday(r.my_today);

    if (r.valid) {
      updateLocalGuestFromServer(r, methodLabel);
      const isDup = Boolean(r.first_scanned);
      beep(!isDup);
      if (showResultSheet) {
        triggerScanFeedback({
          kind: isDup ? 'dup' : 'ok',
          name: r.name || guest?.name || 'Registered Guest',
          code: r.code || '',
          status: isDup ? `Already in · ${r.first_scanned}` : 'Checked In',
        });
      }
      return { ok: true, valid: true, r };
    } else {
      beep(false);
      if (showResultSheet) {
        triggerScanFeedback({
          kind: 'bad',
          name: 'Invalid QR',
          code: input.code || '',
          status: 'Not on guest list',
        });
      } else {
        showToast('Guest code not valid');
      }
      return { ok: true, valid: false, r };
    }
  } catch (e) {
    if (e.status === 401 || e.signin) {
      showAuthExpired();
      beep(false);
      return { ok: false, auth: true };
    }
    if (isQueueableError(e)) {
      if (!isQueueableDoorInput(input)) {
        if (showResultSheet) {
          triggerScanFeedback({
            kind: 'bad',
            name: 'Unrecognized QR',
            code: '',
            status: 'Check pass and try again',
          });
        }
        beep(false);
        return { ok: false, invalid: true };
      }
      const q = getQueue();
      const at = Date.now();
      const entry = { ...input, at };
      q.push(entry);
      store.set(K_QUEUE, q.slice(-500));
      netBanner();

      // Update local guest & history if we know the guest
      const known = guest || (input.id ? guestMap.get(input.id) : input.code ? guests.find((x) => x.code === input.code) : null);
      if (known) {
        if (!known.checked_in_at) {
          known.checked_in_at = new Date(at).toISOString();
          known.checked_in_by = me.email || 'you';
          known._queued = true;
          setTally({ in: tally.in + 1, total: tally.total });
          setMyToday(myToday + 1);
        }
        recordLocalCheckIn({
          id: known.id,
          name: known.name,
          code: known.code,
          checked_in_at: known.checked_in_at,
          checked_in_by: known.checked_in_by,
          method: methodLabel,
          queued: true,
        });
        saveGuestsCache();
        renderGuests();
        renderHistory();
      }

      beep(true);
      if (showResultSheet) {
        triggerScanFeedback({
          kind: 'queued',
          name: known ? known.name : 'Saved Offline',
          code: known?.code || input.code || '',
          status: 'Queued · will sync automatically',
        });
      }
      return { ok: true, queued: true };
    }

    beep(false);
    if (showResultSheet) $('#aim').textContent = e.message || 'Check-in failed';
    else showToast(e.message || 'Check-in failed');
    return { ok: false, error: e };
  }
}

async function checkInGuestCard(guest, { optimisticToast = false } = {}) {
  if (!guest || !guest.id) return;
  const wasCheckedIn = Boolean(guest.checked_in_at);
  const prevState = { checked_in_at: guest.checked_in_at, checked_in_by: guest.checked_in_by, _queued: guest._queued };
  const prevTally = { ...tally };
  const prevMine = myToday;

  // Optimistic update for snappy feel
  const nowIso = new Date().toISOString();
  if (!wasCheckedIn) {
    guest.checked_in_at = nowIso;
    guest.checked_in_by = me.email || 'you';
    setTally({ in: tally.in + 1, total: tally.total });
    setMyToday(myToday + 1);
    recordLocalCheckIn({
      id: guest.id,
      name: guest.name,
      code: guest.code,
      checked_in_at: nowIso,
      checked_in_by: guest.checked_in_by,
      method: 'Card',
      queued: !navigator.onLine,
    });
    saveGuestsCache();
    renderGuests();
    renderHistory();
  }

  if (optimisticToast) {
    beep(true);
    showToast(`Checked in ${guest.name}`, {
      undoLabel: 'Undo',
      ms: 5000,
      onUndo: () => undoCheckIn(guest),
    });
  }

  const res = await door({ id: guest.id, method: 'card' }, { showResultSheet: false, guest });
  if (res.ok && res.valid) {
    if (!optimisticToast) showToast(`Checked in ${guest.name}`);
  } else if (res.queued) {
    guest._queued = true;
    saveGuestsCache();
    renderGuests();
    renderHistory();
    if (!optimisticToast) showToast(`Queued offline: ${guest.name}`);
  } else {
    // Rollback optimistic change on hard failure
    if (!wasCheckedIn) {
      guest.checked_in_at = prevState.checked_in_at;
      guest.checked_in_by = prevState.checked_in_by;
      guest._queued = prevState._queued;
      setTally(prevTally);
      setMyToday(prevMine);
      removeLocalHistory(guest.id);
      saveGuestsCache();
      renderGuests();
      renderHistory();
    }
  }
}

async function undoCheckIn(guest) {
  if (!guest || !guest.id) return;
  const g = guestMap.get(guest.id) || guest;
  const wasMine = Boolean(me.email && g.checked_in_by === me.email) || g.checked_in_by === 'you';

  // If pending in offline queue, splice it directly without hitting network
  const q = getQueue();
  const idx = q.findIndex((item) => item.id === g.id || (g.code && item.code === g.code));
  if (idx !== -1 && (g._queued || !navigator.onLine)) {
    q.splice(idx, 1);
    store.set(K_QUEUE, q);
    g.checked_in_at = null;
    g.checked_in_by = null;
    delete g._queued;
    setTally({ in: Math.max(0, tally.in - 1), total: tally.total });
    if (wasMine) setMyToday(Math.max(0, myToday - 1));
    removeLocalHistory(g.id);
    saveGuestsCache();
    netBanner();
    renderGuests();
    renderHistory();
    showToast(`Removed ${g.name} from offline queue`);
    return;
  }

  // Optimistic undo (adjust my_today ONLY when guest.checked_in_by === me.email)
  const prevAt = g.checked_in_at;
  const prevBy = g.checked_in_by;
  const prevTally = { ...tally };
  const prevMine = myToday;

  g.checked_in_at = null;
  g.checked_in_by = null;
  delete g._queued;
  if (prevAt) setTally({ in: Math.max(0, tally.in - 1), total: tally.total });
  if (wasMine) setMyToday(Math.max(0, myToday - 1));
  removeLocalHistory(g.id);
  saveGuestsCache();
  renderGuests();
  renderHistory();

  try {
    const r = await api('/api/scan/door', { method: 'POST', body: { id: g.id, undo: true } });
    if (r.tally) setTally(r.tally);
    if (typeof r.my_today === 'number') setMyToday(r.my_today);
    if (typeof r.activity_cleared_at === 'number') activityClearedAt = Math.max(activityClearedAt, r.activity_cleared_at);
    saveGuestsCache();
    renderGuests();
    renderHistory();
    showToast(`Undid check-in for ${g.name}`);
  } catch (e) {
    // Rollback on error
    g.checked_in_at = prevAt;
    g.checked_in_by = prevBy;
    setTally(prevTally);
    setMyToday(prevMine);
    if (prevAt) {
      recordLocalCheckIn({
        id: g.id,
        name: g.name,
        code: g.code,
        checked_in_at: prevAt,
        checked_in_by: prevBy,
        method: 'Card',
      });
    }
    saveGuestsCache();
    renderGuests();
    renderHistory();
    if (e.status === 401 || e.signin) showAuthExpired();
    showToast(e.message || 'Could not undo check-in');
  }
}

// ---------- Hardened Offline Queue Flush ----------
async function flush() {
  if (flushing) return;
  const q = getQueue();
  if (!q.length || !navigator.onLine) return netBanner();
  flushing = true;
  netBanner(true);

  const batchLen = q.length;
  let drained = 0;
  const remaining = [];

  try {
    for (let i = 0; i < q.length; i++) {
      const item = q[i];
      try {
        const r = await api('/api/scan/door', { method: 'POST', body: item });
        drained++;
        if (r.tally) setTally(r.tally);
        if (typeof r.my_today === 'number') setMyToday(r.my_today);
        if (r.valid && r.id) {
          updateLocalGuestFromServer(r, item.method === 'card' ? 'Card' : item.code ? 'Code' : 'QR');
        }
      } catch (e) {
        if (e.status === 401 || e.signin) {
          showAuthExpired();
          remaining.push(...q.slice(i));
          break;
        }
        if (e.offline || e.status === 429 || e.status >= 500) {
          remaining.push(...q.slice(i));
          break;
        }
        // Non-retryable 4xx (except 401/429): drop bad item and keep flushing
      }
    }

    // Preserve any scans queued while flush() was awaiting
    const latest = getQueue();
    const appended = latest.length > batchLen ? latest.slice(batchLen) : [];
    const nextQ = [...remaining, ...appended];
    store.set(K_QUEUE, nextQ);

    if (drained > 0) {
      await refreshGuests({ silent: true });
    }
  } finally {
    flushing = false;
    netBanner();
  }
}

window.addEventListener('online', () => {
  netBanner();
  if (hasDoorMode()) {
    flush();
    refreshGuests({ silent: true });
  }
});
window.addEventListener('offline', () => netBanner());

// ---------- Confirm Sheet (Two-Tap Check-In & Undo) ----------
let confirmReady = true;
let confirmUnlockTimer = null;

function openConfirm({ title, sub, okLabel, danger = false, onConfirm, returnFocus = null, waitForKeyUp = false }) {
  confirmTitle.textContent = title;
  confirmSub.textContent = sub;
  confirmOk.textContent = okLabel;
  confirmOk.classList.toggle('is-danger', danger);
  confirmAction = onConfirm;
  confirmReturnFocus = returnFocus;
  if (confirmUnlockTimer) {
    clearTimeout(confirmUnlockTimer);
    confirmUnlockTimer = null;
  }
  if (document.activeElement && typeof document.activeElement.blur === 'function') {
    document.activeElement.blur();
  }
  confirmSheet.hidden = false;

  if (waitForKeyUp) {
    confirmReady = false;
    const unlock = () => {
      if (confirmUnlockTimer) {
        clearTimeout(confirmUnlockTimer);
        confirmUnlockTimer = null;
      }
      window.removeEventListener('keyup', unlock, true);
      confirmReady = true;
      setTimeout(() => {
        if (!confirmSheet.hidden) confirmOk.focus();
      }, 0);
    };
    window.addEventListener('keyup', unlock, { capture: true, once: true });
    confirmUnlockTimer = setTimeout(unlock, 120);
  } else {
    confirmReady = true;
    requestAnimationFrame(() => {
      if (!confirmSheet.hidden) confirmOk.focus();
    });
  }
}

function closeConfirm({ restoreFocus = true } = {}) {
  confirmSheet.hidden = true;
  confirmAction = null;
  confirmReady = true;
  if (confirmUnlockTimer) {
    clearTimeout(confirmUnlockTimer);
    confirmUnlockTimer = null;
  }
  const rf = confirmReturnFocus;
  confirmReturnFocus = null;
  if (restoreFocus && rf && typeof rf.focus === 'function') rf.focus();
}

confirmCancel.addEventListener('click', () => closeConfirm());
confirmSheet.addEventListener('click', (e) => {
  if (e.target === confirmSheet) closeConfirm();
});
confirmOk.addEventListener('click', () => {
  if (!confirmReady) return;
  const fn = confirmAction;
  closeConfirm({ restoreFocus: false });
  if (fn) fn();
});

function promptGuestCheckIn(guest, { fromSearch = false } = {}) {
  openConfirm({
    title: `Check in ${guest.name}?`,
    sub: `Code ${guest.code || '—'}`,
    okLabel: 'Confirm Check-In',
    danger: false,
    returnFocus: fromSearch ? guestSearch : null,
    waitForKeyUp: fromSearch,
    onConfirm: async () => {
      await checkInGuestCard(guest, { optimisticToast: false });
      if (fromSearch) {
        guestSearch.value = '';
        updateSearchClear();
        renderGuests();
        guestSearch.focus();
      }
    },
  });
}

function promptGuestUndo(guest) {
  const timeStr = fmtTime(guest.checked_in_at);
  const byOther = guest.checked_in_by && me.email && guest.checked_in_by !== me.email && guest.checked_in_by !== 'you';
  const parts = [`Code ${guest.code || '—'}`];
  if (timeStr) parts.push(`Checked in ${timeStr}`);
  if (byOther) parts.push(`by ${guest.checked_in_by}`);
  openConfirm({
    title: `Undo check-in for ${guest.name}?`,
    sub: parts.join(' · '),
    okLabel: 'Undo Check-In',
    danger: true,
    onConfirm: () => undoCheckIn(guest),
  });
}

// ---------- Guests View Rendering & Filtering ----------
function setFilter(f, { persist = true } = {}) {
  if (!['not', 'in', 'mine', 'all'].includes(f)) f = 'not';
  activeFilter = f;
  guestLimit = 80;
  if (persist) prefSet(K_FILTER, f);
  for (const b of document.querySelectorAll('#guestFilters .f-pill')) {
    b.setAttribute('aria-pressed', String(b.dataset.filter === f));
  }
  renderGuests();
}

for (const b of document.querySelectorAll('#guestFilters .f-pill')) {
  b.addEventListener('click', () => setFilter(b.dataset.filter));
}

function setOneTap(on, { persist = true } = {}) {
  oneTap = Boolean(on);
  oneTapBtn.setAttribute('aria-checked', String(oneTap));
  if (persist) prefSet(K_ONETAP, oneTap ? '1' : '0');
}

oneTapBtn.addEventListener('click', () => {
  setOneTap(!oneTap);
  showToast(oneTap ? 'Quick 1-Tap ON (instant check-in + Undo)' : 'Quick 1-Tap OFF (confirm before check-in)', { ms: 2400 });
});

function updateSearchClear() {
  const hasVal = guestSearch.value.length > 0;
  searchClear.hidden = !hasVal;
  searchBox.classList.toggle('has-val', hasVal);
}

guestSearch.addEventListener('input', () => {
  guestLimit = 80;
  updateSearchClear();
  renderGuests();
});

// USB barcode scanner / pasted /p/ URL in search box
guestSearch.addEventListener('paste', (e) => {
  const pasted = (e.clipboardData || window.clipboardData)?.getData('text') || '';
  if (PASS_RE.test(pasted)) {
    e.preventDefault();
    guestSearch.value = '';
    updateSearchClear();
    if (mode !== 'door' && modes.includes('door')) setMode('door');
    handleScan({ text: pasted.trim() });
  }
});

guestSearch.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    e.preventDefault();
    const raw = guestSearch.value.trim();
    if (PASS_RE.test(raw)) {
      guestSearch.value = '';
      updateSearchClear();
      if (mode !== 'door' && modes.includes('door')) setMode('door');
      handleScan({ text: raw });
      return;
    }
    const matches = getFilteredGuests();
    const firstUnchecked = matches.find((g) => !g.checked_in_at && !isGuestQueued(g));
    if (firstUnchecked) {
      promptGuestCheckIn(firstUnchecked, { fromSearch: true });
    } else if (matches.length === 1) {
      showToast(`${matches[0].name} is already checked in`);
    }
  }
});

searchClear.addEventListener('click', () => {
  guestSearch.value = '';
  guestLimit = 80;
  updateSearchClear();
  renderGuests();
  guestSearch.focus();
});

function matchesSearch(g, q) {
  if (!q) return true;
  const name = (g.name || '').toLowerCase();
  const code = (g.code || '').toLowerCase();
  return name.includes(q) || code.includes(q);
}

function getFilteredGuests() {
  const q = guestSearch.value.trim().toLowerCase();
  const out = [];
  for (const g of guests) {
    if (!matchesSearch(g, q)) continue;
    const isIn = Boolean(g.checked_in_at);
    const isMine = isIn && ((me.email && g.checked_in_by === me.email) || g.checked_in_by === 'you');
    if (activeFilter === 'not' && isIn) continue;
    if (activeFilter === 'in' && !isIn) continue;
    if (activeFilter === 'mine' && !isMine) continue;
    out.push(g);
  }
  return out;
}

function updateFilterCounts() {
  const q = guestSearch.value.trim().toLowerCase();
  let cNot = 0;
  let cIn = 0;
  let cMine = 0;
  let cAll = 0;
  for (const g of guests) {
    if (!matchesSearch(g, q)) continue;
    cAll++;
    if (g.checked_in_at) {
      cIn++;
      if ((me.email && g.checked_in_by === me.email) || g.checked_in_by === 'you') cMine++;
    } else {
      cNot++;
    }
  }
  $('#cntNot').textContent = String(cNot);
  $('#cntIn').textContent = String(cIn);
  $('#cntMine').textContent = String(cMine);
  $('#cntAll').textContent = String(cAll);
}

function renderGuests() {
  updateFilterCounts();
  const list = getFilteredGuests();
  const q = guestSearch.value.trim();
  const frag = document.createDocumentFragment();

  if (!list.length) {
    frag.append(
      h(
        'div.empty-state',
        q ? `No guests matching “${q}”.` : guests.length ? 'No guests in this filter.' : 'Loading guests…',
      ),
    );
    guestListEl.replaceChildren(frag);
    return;
  }

  const slice = list.slice(0, guestLimit);
  for (const g of slice) {
    const isIn = Boolean(g.checked_in_at);
    const queued = Boolean(g._queued || isGuestQueued(g));
    const isMine = isIn && ((me.email && g.checked_in_by === me.email) || g.checked_in_by === 'you');
    const timeStr = fmtTime(g.checked_in_at);

    const statusCls = queued ? 'g-status queued' : isIn ? 'g-status in' : 'g-status not';
    const statusText = queued ? 'Queued' : isIn ? (timeStr ? `In · ${timeStr}` : 'In') : 'Not in';

    const card = h(
      'button.g-card',
      {
        type: 'button',
        role: 'listitem',
        class: `g-card${queued ? ' is-queued' : isIn ? ' is-in' : ''}`,
        onclick: () => {
          if (isIn || queued) {
            promptGuestUndo(g);
          } else if (oneTap) {
            checkInGuestCard(g, { optimisticToast: true });
          } else {
            promptGuestCheckIn(g, { fromSearch: false });
          }
        },
      },
      h(
        'div.g-main',
        h('span.g-name', g.name || 'Unnamed guest'),
        h(
          'span.g-meta',
          h('span.g-code', g.code || '—'),
          isMine ? h('span.g-by-you', 'by you') : null,
        ),
      ),
      h('span', { class: statusCls }, statusText),
    );
    frag.append(card);
  }

  if (list.length > slice.length) {
    const left = list.length - slice.length;
    frag.append(
      h(
        'button.g-more',
        {
          type: 'button',
          onclick: () => {
            guestLimit += 80;
            renderGuests();
          },
        },
        `Show more (${left} remaining)`,
      ),
    );
  }

  guestListEl.replaceChildren(frag);
}

// ---------- History View Rendering ----------
function buildCombinedHistory() {
  const map = new Map();

  // Local actions (preserve method badge like QR / Code / Card)
  for (const item of localHistory) {
    if (!item || !item.id) continue;
    const srv = guestMap.get(item.id);
    // If server explicitly has this guest as unchecked and it is not queued offline, skip stale local entry
    if (srv && !srv.checked_in_at && !isGuestQueued(srv)) continue;
    map.set(item.id, {
      id: item.id,
      name: srv?.name || item.name || 'Guest',
      code: srv?.code || item.code || '',
      checked_in_at: srv?.checked_in_at || item.checked_in_at,
      checked_in_by: srv?.checked_in_by || item.checked_in_by || me.email || 'you',
      method: item.method || 'QR',
      queued: Boolean(srv?._queued || isGuestQueued(srv || item)),
    });
  }

  // Server guests checked in by this staff member
  if (me.email) {
    for (const g of guests) {
      if (!g.checked_in_at || g.checked_in_by !== me.email) continue;
      const existing = map.get(g.id);
      if (existing) {
        existing.name = g.name || existing.name;
        existing.code = g.code || existing.code;
        existing.checked_in_at = g.checked_in_at;
        existing.queued = Boolean(g._queued || isGuestQueued(g));
      } else {
        map.set(g.id, {
          id: g.id,
          name: g.name || 'Guest',
          code: g.code || '',
          checked_in_at: g.checked_in_at,
          checked_in_by: g.checked_in_by,
          method: 'Door',
          queued: Boolean(g._queued || isGuestQueued(g)),
        });
      }
    }
  }

  return [...map.values()]
    .filter((item) => !activityClearedAt || toEpoch(item.checked_in_at) >= activityClearedAt)
    .sort((a, b) => toEpoch(b.checked_in_at) - toEpoch(a.checked_in_at));
}

function syncClearLogBtn() {
  if (clearLogBtn) clearLogBtn.hidden = !canClearLog;
}

clearLogBtn?.addEventListener('click', () => {
  if (!canClearLog) return;
  openConfirm({
    title: 'Clear live activity log?',
    sub: 'Clear live activity log for all devices?',
    okLabel: 'Clear Log',
    danger: true,
    onConfirm: async () => {
      try {
        const r = await api('/api/scan/activity/clear', { method: 'POST', body: {} });
        activityClearedAt = Number(r?.cleared_at || Date.now());
        localHistory = [];
        store.set(K_HISTORY, []);
        renderHistory();
        showToast('Activity log cleared for all devices');
      } catch (e) {
        if (e.status === 401 || e.signin) showAuthExpired();
        showToast(e.message || 'Could not clear log');
      }
    },
  });
});

function renderHistory() {
  const rows = buildCombinedHistory();
  $('#deskHistoryCount').textContent = String(rows.length);

  const frag = document.createDocumentFragment();
  if (!rows.length) {
    frag.append(h('div.empty-state', 'No recent check-ins yet. Scans and card check-ins will appear here.'));
    historyListEl.replaceChildren(frag);
    return;
  }

  for (const item of rows) {
    const timeStr = fmtTime(item.checked_in_at);
    const row = h(
      'div.h-row',
      { role: 'listitem' },
      h(
        'div.h-info',
        h(
          'div.h-top-line',
          h('span.h-name', item.name),
          h('span.h-badge', item.method),
          item.queued ? h('span.h-badge.queued', 'Queued') : null,
        ),
        h(
          'div.h-meta',
          h('span.g-code', item.code || '—'),
          timeStr ? h('span', `· ${timeStr}`) : null,
        ),
      ),
      h(
        'button.h-undo',
        {
          type: 'button',
          onclick: () => promptGuestUndo(guestMap.get(item.id) || item),
        },
        'Undo',
      ),
    );
    frag.append(row);
  }

  historyListEl.replaceChildren(frag);
}

// ---------- Desktop Keyboard Shortcuts ----------
document.addEventListener('keydown', (e) => {
  const tag = (document.activeElement?.tagName || '').toLowerCase();
  const inInput = tag === 'input' || tag === 'textarea' || tag === 'select';

  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    if (!isDesktop()) setTab('guests');
    else setDeskSub('guests');
    guestSearch.focus();
    guestSearch.select();
    return;
  }

  if (e.key === '/' && !inInput && confirmSheet.hidden && (!installSheet || installSheet.hidden)) {
    e.preventDefault();
    if (!isDesktop()) setTab('guests');
    else setDeskSub('guests');
    guestSearch.focus();
    guestSearch.select();
    return;
  }

  if (e.key === 'Escape') {
    if (installSheet && !installSheet.hidden) {
      e.preventDefault();
      closeInstallSheet();
      return;
    }
    if (!confirmSheet.hidden) {
      e.preventDefault();
      closeConfirm();
      return;
    }
    if (isResultSheetOpen()) {
      e.preventDefault();
      dismissResultSheet();
      return;
    }
    if (guestSearch.value) {
      e.preventDefault();
      guestSearch.value = '';
      updateSearchClear();
      renderGuests();
    }
  }
});

// ---------- Collect Mode (Preserved) ----------
async function collect(input) {
  const body = $('#orderBody');
  try {
    const r = await api('/api/scan/collect/lookup', { method: 'POST', body: input });
    if (!r.found) {
      triggerScanFeedback({
        kind: 'bad',
        name: 'Order Not Found',
        code: input.order_id || '',
        status: 'Check order ID or ask shop manager',
      });
      return beep(false);
    }
    beep(r.status === 'paid');
    const items = (r.items || []).map((i) => `${i.product_name} · ${i.variant_label} × ${i.qty}`);
    const dotColor = r.status === 'paid' ? 'var(--ok)' : r.status === 'collected' ? 'var(--mute)' : 'var(--warn)';
    const stText =
      r.status === 'paid'
        ? 'Paid · ready to collect'
        : r.status === 'collected'
          ? 'Already collected'
          : `Not paid (${r.status})`;

    const nodes = [
      h('div.ord-st', h('i', { style: { background: dotColor } }), stText),
      h('div.ord-name', r.name),
      h('div.ord-items', items.map((t) => h('div', t))),
      h('div.ord-note', `Order ${r.id}`),
    ];

    if (r.status === 'paid') {
      const b = h('button.ord-btn', { type: 'button' }, 'Hand over · mark collected');
      b.onclick = async () => {
        b.disabled = true;
        try {
          await api('/api/scan/collect/mark', { method: 'POST', body: { order_id: r.id } });
          beep(true);
          body.replaceChildren(
            h('div.ord-st', h('i'), 'Collected'),
            h('div.ord-name', r.name),
            h(
              'button.ord-btn.alt',
              {
                type: 'button',
                onclick: async () => {
                  await api('/api/scan/collect/mark', { method: 'POST', body: { order_id: r.id, undo: true } }).catch(() => {});
                  collect({ order_id: r.id });
                },
              },
              'Undo',
            ),
            h('button.sheet-btn', { type: 'button', 'data-next': '' }, 'Scan next order'),
          );
        } catch (e) {
          b.disabled = false;
          if (e.status === 401 || e.signin) showAuthExpired();
          body.append(h('div.ord-note', e.message));
        }
      };
      nodes.push(b, h('div.ord-note', 'Name on the ticket must match.'));
    } else if (r.status === 'collected') {
      nodes.push(
        h(
          'button.ord-btn.alt',
          {
            type: 'button',
            onclick: async () => {
              await api('/api/scan/collect/mark', { method: 'POST', body: { order_id: r.id, undo: true } }).catch(() => {});
              collect({ order_id: r.id });
            },
          },
          'Undo collected',
        ),
      );
    } else {
      nodes.push(h('div.ord-note', 'Not paid yet: send them to the approval team.'));
    }

    nodes.push(h('button.sheet-btn', { type: 'button', 'data-next': '' }, 'Scan next order'));
    body.replaceChildren(...nodes);
    showSheet('order');
  } catch (e) {
    if (e.status === 401 || e.signin) showAuthExpired();
    $('#aim').textContent = e.message || 'Lookup failed';
    beep(false);
  }
}

// ---------- Data Fetching & Refresh ----------
async function refreshGuests({ silent = false } = {}) {
  if (!hasDoorMode()) return;
  if (!silent) refreshBtn.classList.add('spinning');
  try {
    const r = await api('/api/scan/guests');
    if (Array.isArray(r.guests)) {
      guests = r.guests;
      rebuildGuestMap();
      applyQueueOverlay();
    }
    if (r.tally) setTally(r.tally);
    if (typeof r.my_today === 'number') setMyToday(r.my_today);
    if (typeof r.activity_cleared_at === 'number') activityClearedAt = Math.max(activityClearedAt, r.activity_cleared_at);
    saveGuestsCache();
    renderGuests();
    renderHistory();
  } catch (e) {
    if (e.status === 401 || e.signin) showAuthExpired();
    else if (!silent) showToast(e.message || 'Could not refresh guest list');
  } finally {
    if (!silent) refreshBtn.classList.remove('spinning');
  }
}

refreshBtn.addEventListener('click', () => {
  if (!hasDoorMode()) return;
  flush();
  refreshGuests({ silent: false });
});

// ---------- Cold Paint & Boot ----------
function restoreSavedState() {
  // Restore persisted preferences synchronously for 0ms cold paint
  activeFilter = prefGet(K_FILTER, 'not');
  if (!['not', 'in', 'mine', 'all'].includes(activeFilter)) activeFilter = 'not';

  oneTap = prefGet(K_ONETAP, '0') === '1';
  camWanted = prefGet(K_CAM_WANTED, '0') === '1';

  const savedTab = prefGet(K_TAB, 'scan');
  if (['scan', 'guests', 'history', 'collect'].includes(savedTab)) activeTab = savedTab;
  deskSub = activeTab === 'history' ? 'history' : 'guests';

  if (mayHaveDoorRole()) {
    const savedHist = store.get(K_HISTORY, []);
    localHistory = Array.isArray(savedHist) ? savedHist.slice(0, 100) : [];

    const cached = store.get(K_CACHE, null);
    if (cached && Array.isArray(cached.guests)) {
      guests = cached.guests;
      rebuildGuestMap();
      applyQueueOverlay();
      if (cached.tally) setTally(cached.tally);
      if (typeof cached.my_today === 'number') setMyToday(cached.my_today);
    }
  } else {
    modes = ['collect'];
    $('#paneRight').hidden = true;
    $('#statsWrap').hidden = true;
    for (const b of document.querySelectorAll('#phoneTabs .sc-tab')) {
      if (b.dataset.tab !== 'collect') b.hidden = true;
    }
  }

  // Show back-to-admin button only for staff with studio roles
  if (D.roles?.some((r) => ['creator', 'admin', 'shop_manager'].includes(r))) {
    $('#toStudio').hidden = false;
  }
  syncClearLogBtn();

  setOneTap(oneTap, { persist: false });
  setFilter(activeFilter, { persist: false });
  setDeskSub(deskSub);
  renderHistory();
  syncInstallBtn();
  netBanner();
}

async function init() {
  restoreSavedState();

  // Apply initial tab immediately before network
  appEl.dataset.tab = activeTab === 'collect' ? 'scan' : activeTab;
  for (const b of document.querySelectorAll('#phoneTabs .sc-tab')) {
    if (b.dataset.tab === appEl.dataset.tab) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  }

  // Fetch identity + modes
  try {
    const r = await api('/api/scan/me');
    me = r || me;
    modes = Array.isArray(r.modes) && r.modes.length ? r.modes : ['door'];
    if (typeof r.can_clear_log === 'boolean') canClearLog = r.can_clear_log;
    if (typeof r.activity_cleared_at === 'number') activityClearedAt = Math.max(activityClearedAt, r.activity_cleared_at);
    syncClearLogBtn();
    if (r.tally) setTally(r.tally);
    if (typeof r.my_today === 'number') setMyToday(r.my_today);

    const hasDoor = modes.includes('door');
    const hasCollect = modes.includes('collect');
    $('#paneRight').hidden = !hasDoor;
    $('#statsWrap').hidden = !hasDoor;
    $('#tabCollect').hidden = !hasCollect;
    $('#deskModes').hidden = modes.length <= 1;
    if (walkinLink) walkinLink.hidden = !hasDoor;
    for (const b of document.querySelectorAll('#phoneTabs .sc-tab')) {
      if (b.dataset.tab !== 'collect') b.hidden = !hasDoor;
    }
    if (!hasDoor) {
      guests = [];
      guestMap = new Map();
      localHistory = [];
    }
    renderGuests();
    renderHistory();

    // Now apply exact restored tab (including 'collect' if permitted)
    const restoredTab = prefGet(K_TAB, hasDoor ? 'scan' : 'collect');
    if (!hasDoor && hasCollect) {
      setMode('collect');
      setTab('collect', { persist: false });
    } else if (restoredTab === 'collect' && hasCollect) {
      setTab('collect', { persist: false });
    } else if (['scan', 'guests', 'history'].includes(restoredTab) && hasDoor) {
      setTab(restoredTab, { persist: false });
      setMode('door');
    } else {
      setMode(modes[0]);
      setTab(modes[0] === 'collect' ? 'collect' : 'scan', { persist: false });
    }
  } catch (e) {
    if (e.status === 401 || e.signin) {
      showAuthExpired();
    } else if (!e.offline) {
      $('#aim').textContent = e.message || 'Sign in again to continue.';
    }
  }

  // Auto-resume camera on boot if previously wanted and scan pane is visible
  if (camWanted && isScanVisible() && !stream) {
    startCam({ auto: true });
  }

  // Silent initial sync & queue drain
  if (navigator.onLine && hasDoorMode()) {
    flush();
    refreshGuests({ silent: true });
  }

  // Silent 20s background polling while visible & online
  setInterval(() => {
    if (!document.hidden && navigator.onLine && hasDoorMode()) {
      refreshGuests({ silent: true });
      if (getQueue().length) flush();
    }
  }, 20000);
}

init();
