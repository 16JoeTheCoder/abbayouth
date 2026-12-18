// AbbaYouth /desk — Unified Event Operations Hub (Door + Walk-In + Merch Booth POS/Preorder + Live Feed)
import { $, h, api, beep, store, pageData } from './lib.js';
import {
  live,
  visible,
  labelFor,
  checkAll,
  isChoice,
  optionsOf,
  normalizeEmail,
  OTHER,
  otherKey,
} from './shared/form.js';
import { checkPhone, formatPhone, waLink } from './shared/phone.js';
import { leadPhoto, src as tgSrc } from './tg/looks.js';

const D = pageData();
const ME_EMAIL = String(D.email || '').toLowerCase();
const CAN_DOOR = !!D.can_door;
const CAN_SHOP = !!D.can_shop;
const CAN_FORM = !!D.can_form;
const CAN_CLEAR_LOG = !!D.can_clear_log || CAN_FORM || CAN_SHOP;
const IS_ADMIN = !!D.is_admin;

const EMAIL_RE = /^[^\s@<>"',;]+@[^\s@<>"',;]+\.[^\s@<>"',;]{2,}$/;
const CODE_RE = /^\d{5}$/;
const PASS_RE = /\/p\/[A-Za-z0-9-]{4,40}\.[A-Za-z0-9_-]{22}/;
const K_ONETAP = 'ditl.desk.onetap';
const K_QUEUE = 'ditl.scanq';

const idr = (n) => 'Rp ' + Number(n || 0).toLocaleString('id-ID');
const shortActor = (actor) => {
  if (!actor) return '';
  const low = String(actor).toLowerCase();
  if (ME_EMAIL && low === ME_EMAIL) return 'You';
  return low.split('@')[0];
};
const relTime = (ms) => {
  const diff = Math.max(0, Math.floor((Date.now() - Number(ms || 0)) / 1000));
  if (diff < 10) return 'just now';
  if (diff < 60) return `${diff}s ago`;
  const m = Math.floor(diff / 60);
  if (m < 60) return `${m}m ago`;
  const hr = Math.floor(m / 60);
  if (hr < 24) return `${hr}h ago`;
  return `${Math.floor(hr / 24)}d ago`;
};
const isDesktop = () => window.innerWidth >= 1024;

// ---------------- DOM Refs
const appEl = $('#deskApp');
const modeDoorBtn = $('#modeDoorBtn');
const modeMerchBtn = $('#modeMerchBtn');
const modeDoorBadge = $('#modeDoorBadge');
const modeMerchBadge = $('#modeMerchBadge');
const doorStats = $('#doorStats');
const merchStats = $('#merchStats');
const statMyToday = $('#statMyToday');
const statWalkins = $('#statWalkins');
const statTally = $('#statTally');
const statBoothRev = $('#statBoothRev');
const statBoothOrders = $('#statBoothOrders');
const statFulPill = $('#statFulPill');
const liveIndicator = $('#liveIndicator');
const camToggleBtn = $('#camToggleBtn');
const fieldsCfgBtn = $('#fieldsCfgBtn');
const boothStatusWrap = $('#boothStatusWrap');
const boothStatusBtn = $('#boothStatusBtn');
const boothStatusPop = $('#boothStatusPop');
const studioLink = $('#studioLink');
const refreshAllBtn = $('#refreshAllBtn');
const authBanner = $('#authBanner');

const doorView = $('#doorView');
const merchView = $('#merchView');

// Door Col 1
const camBox = $('#camBox');
const camStage = $('#camStage');
const camVideo = $('#camVideo');
const camAim = $('#camAim');
const camStartBtn = $('#camStartBtn');
const camStopBtn = $('#camStopBtn');
const camTorchBtn = $('#camTorchBtn');
const deskEdgeGlow = $('#deskEdgeGlow');
const deskScanPill = $('#deskScanPill');
const deskScanPillIc = $('#deskScanPillIc');
const deskScanPillName = $('#deskScanPillName');
const deskScanPillCode = $('#deskScanPillCode');
const deskScanPillSub = $('#deskScanPillSub');
const deskClearLogBtn = $('#deskClearLogBtn');
const guestSearchForm = $('#guestSearchForm');
const guestSearchBox = $('#guestSearchBox');
const guestSearchIn = $('#guestSearchIn');
const guestSearchClear = $('#guestSearchClear');
const oneTapSwitch = $('#oneTapSwitch');
const guestListEl = $('#guestList');
const walkinBridge = $('#walkinBridge');
const walkinBridgeBtn = $('#walkinBridgeBtn');

// Door Col 2
const autoCheckInCb = $('#autoCheckInCb');
const walkinClearBtn = $('#walkinClearBtn');
const lastPassStrip = $('#lastPassStrip');
const lastPassBadge = $('#lastPassBadge');
const lastPassName = $('#lastPassName');
const lastPassCode = $('#lastPassCode');
const lastPassQrBtn = $('#lastPassQrBtn');
const lastPassCloseBtn = $('#lastPassCloseBtn');
const walkinDupBanner = $('#walkinDupBanner');
const walkinDupTitle = $('#walkinDupTitle');
const walkinDupSub = $('#walkinDupSub');
const walkinDupCheckInBtn = $('#walkinDupCheckInBtn');
const walkinDupDismissBtn = $('#walkinDupDismissBtn');
const walkinForm = $('#walkinForm');
const walkinConfirmBar = $('#walkinConfirmBar');
const walkinConfirmSummary = $('#walkinConfirmSummary');
const walkinEditBtn = $('#walkinEditBtn');
const walkinFinalBtn = $('#walkinFinalBtn');
const walkinSubmitBar = $('#walkinSubmitBar');
const walkinErr = $('#walkinErr');
const walkinReviewBtn = $('#walkinReviewBtn');

// Door Col 3
const liveUpdatedAt = $('#liveUpdatedAt');
const liveListEl = $('#liveList');

// Merch Mode
const merchSearchIn = $('#merchSearchIn');
const dropFiltersEl = $('#dropFilters');
const posGridEl = $('#posGrid');
const bulkInStockBtn = $('#bulkInStockBtn');
const bulkPreorderBtn = $('#bulkPreorderBtn');
const buyerSearchWrap = $('#buyerSearchWrap');
const buyerComboIn = $('#buyerComboIn');
const buyerComboDrop = $('#buyerComboDrop');
const newBuyerBtn = $('#newBuyerBtn');
const quickPosRow = $('#quickPosRow');
const quickPosChip = $('#quickPosChip');
const buyerChip = $('#buyerChip');
const buyerChipName = $('#buyerChipName');
const buyerChipMeta = $('#buyerChipMeta');
const buyerChangeBtn = $('#buyerChangeBtn');
const newBuyerForm = $('#newBuyerForm');
const nbName = $('#nbName');
const nbWa = $('#nbWa');
const nbEmail = $('#nbEmail');
const nbCreateReg = $('#nbCreateReg');
const nbCancelBtn = $('#nbCancelBtn');
const nbUseBtn = $('#nbUseBtn');
const cartListEl = $('#cartList');
const mixedCallout = $('#mixedCallout');
const preorderModeRow = $('#preorderModeRow');
const payMethodRow = $('#payMethodRow');
const cartQtyTotal = $('#cartQtyTotal');
const cartTotalVal = $('#cartTotalVal');
const checkoutErr = $('#checkoutErr');
const checkoutCta = $('#checkoutCta');
const altPickupLink = $('#altPickupLink');
const recentOrdersCnt = $('#recentOrdersCnt');
const recentOrdersList = $('#recentOrdersList');
const phoneCartBar = $('#phoneCartBar');
const phoneCartOpenBtn = $('#phoneCartOpenBtn');
const phoneCartLabel = $('#phoneCartLabel');
const closeMerchDrawerBtn = $('#closeMerchDrawerBtn');

// Modals & Toast
const confirmModal = $('#confirmModal');
const confirmModalTitle = $('#confirmModalTitle');
const confirmModalBody = $('#confirmModalBody');
const confirmModalCancel = $('#confirmModalCancel');
const confirmModalOk = $('#confirmModalOk');
const receiptModal = $('#receiptModal');
const receiptBadge = $('#receiptBadge');
const receiptId = $('#receiptId');
const receiptTitle = $('#receiptTitle');
const receiptBody = $('#receiptBody');
const receiptWaBtn = $('#receiptWaBtn');
const receiptNewBtn = $('#receiptNewBtn');
const qrModal = $('#qrModal');
const qrModalTitle = $('#qrModalTitle');
const qrModalCode = $('#qrModalCode');
const qrModalImg = $('#qrModalImg');
const qrModalLink = $('#qrModalLink');
const qrModalClose = $('#qrModalClose');
const fieldsModal = $('#fieldsModal');
const fieldsListEl = $('#fieldsList');
const fieldsCancelBtn = $('#fieldsCancelBtn');
const fieldsSaveBtn = $('#fieldsSaveBtn');
const deskToast = $('#deskToast');
const deskToastMsg = $('#deskToastMsg');
const deskToastBtn = $('#deskToastBtn');

// ---------------- App State
let activeMode = CAN_DOOR ? 'door' : 'merch';
if (location.hash === '#merch' && CAN_SHOP) activeMode = 'merch';
let phoneTab = activeMode === 'merch' ? 'merch' : CAN_DOOR ? 'guests' : 'merch';

// Door state
let guests = [];
let guestMap = new Map();
let tally = { in: 0, total: 0 };
let myToday = 0;
let todayWalkins = 0;
let guestFilter = 'not';
let oneTap = store.get(K_ONETAP, false) === true;
let camExpandedDesktop = false;

// Walk-in state
let formDef = { questions: [] };
let skipIds = new Set();
let walkinAnswers = {};
let walkinErrors = {};
let walkinConfirmOpen = false;
let walkinWaitKeyUp = false;
let walkinUnlockTimer = 0;
let walkinSubmitting = false;
let lastWalkinPass = null;
let lastDupExisting = null;
let activeWalkinQid = null;

// Live feed & offline queue state
let activityEvents = [];
let liveFilter = 'all';
let todayMerch = { count: 0, revenue: 0 };
let pollTimer = null;
let deskFlushing = false;

// Merch state
let drops = [];
let attendees = [];
let recentOrders = [];
let fulfillment = { default: 'preorder', products: {} };
let todayBooth = { count: 0, revenue: 0, onsite_count: 0, preorder_count: 0 };
let variantIndex = new Map();
let merchDropFilter = 'all';
let merchQuery = '';
const cart = new Map(); // String(variantId) -> qty
let selectedBuyer = null; // { type: 'reg'|'new'|'quick_pos', reg_id?, name, email, whatsapp, code?, create_reg?, quick_pos? }
let preorderPayMode = 'paid'; // 'paid' | 'hold'
let payMethod = 'qris'; // 'qris' | 'cash'
let forcePickupLater = false;
let merchSubmitting = false;
let lastReceipt = null;

// Confirm modal state (with anti-double-fire waitForKeyUp guard)
let modalConfirmFn = null;
let modalWaitKeyUp = false;
let modalUnlockTimer = 0;
let modalReturnFocus = null;

// Toast state
let toastTimer = 0;
let toastUndoFn = null;

// ---------------- Toast & Auth helpers
function showToast(msg, { undoLabel, onUndo, ms = 3600 } = {}) {
  clearTimeout(toastTimer);
  deskToastMsg.textContent = msg;
  if (onUndo) {
    deskToastBtn.textContent = undoLabel || 'Undo';
    deskToastBtn.hidden = false;
    toastUndoFn = onUndo;
  } else {
    deskToastBtn.hidden = true;
    toastUndoFn = null;
  }
  deskToast.hidden = false;
  toastTimer = setTimeout(() => {
    deskToast.hidden = true;
    toastUndoFn = null;
  }, ms);
}
deskToastBtn.addEventListener('click', () => {
  const fn = toastUndoFn;
  clearTimeout(toastTimer);
  deskToast.hidden = true;
  toastUndoFn = null;
  if (fn) fn();
});

function handleApiErr(err) {
  if (err?.status === 401) {
    authBanner.hidden = false;
    return true;
  }
  return false;
}

// ---------------- Universal Confirm Modal (with waitForKeyUp anti-double-fire Enter guard)
function unlockConfirmModal() {
  clearTimeout(modalUnlockTimer);
  modalUnlockTimer = 0;
  window.removeEventListener('keyup', unlockConfirmModal, true);
  modalWaitKeyUp = false;
  if (!confirmModal.hidden) setTimeout(() => { if (!confirmModal.hidden) confirmModalOk.focus(); }, 0);
}

function openConfirmModal({ title, bodyEl, okLabel = 'Confirm (Enter)', okClass = 'dk-btn-orange', onConfirm }) {
  modalReturnFocus = document.activeElement;
  if (document.activeElement && typeof document.activeElement.blur === 'function') document.activeElement.blur();
  confirmModalTitle.textContent = title;
  confirmModalBody.replaceChildren(bodyEl);
  confirmModalOk.textContent = okLabel;
  confirmModalOk.className = `dk-btn ${okClass}`;
  confirmModalOk.disabled = false;
  modalConfirmFn = onConfirm;
  modalWaitKeyUp = true;
  confirmModal.hidden = false;
  clearTimeout(modalUnlockTimer);
  window.addEventListener('keyup', unlockConfirmModal, { capture: true, once: true });
  modalUnlockTimer = setTimeout(unlockConfirmModal, 160);
}

function closeConfirmModal() {
  clearTimeout(modalUnlockTimer);
  modalUnlockTimer = 0;
  window.removeEventListener('keyup', unlockConfirmModal, true);
  confirmModal.hidden = true;
  modalConfirmFn = null;
  modalWaitKeyUp = false;
  if (modalReturnFocus && modalReturnFocus.isConnected) modalReturnFocus.focus();
}

async function runConfirmModal() {
  if (!modalConfirmFn || modalWaitKeyUp) return;
  const fn = modalConfirmFn;
  confirmModalOk.disabled = true;
  try {
    await fn();
    closeConfirmModal();
  } catch (err) {
    if (err?.status === 409) {
      closeConfirmModal();
      showToast(err.message || 'Stock changed — refreshed');
      return;
    }
    confirmModalOk.disabled = false;
    if (!handleApiErr(err)) showToast(err.message || 'Action failed');
  }
}

confirmModalCancel.addEventListener('click', closeConfirmModal);
confirmModalOk.addEventListener('click', runConfirmModal);
confirmModal.addEventListener('click', (e) => {
  if (e.target === confirmModal) closeConfirmModal();
});

// ---------------- Top Bar & Mode / Phone Tab Switching
function computeBoothSummary() {
  const prods = drops.flatMap((d) => d.products || []);
  if (!prods.length) return fulfillment.default === 'in_stock' ? 'in_stock' : 'preorder';
  let hasIn = false;
  let hasPre = false;
  for (const p of prods) {
    const m = p.fulfillment_mode || fulfillment.products?.[String(p.id)] || fulfillment.default || 'preorder';
    if (m === 'in_stock') hasIn = true;
    else hasPre = true;
  }
  if (hasIn && hasPre) return 'mixed';
  return hasIn ? 'in_stock' : 'preorder';
}

function syncHeaderStats() {
  statMyToday.textContent = String(myToday);
  statWalkins.textContent = String(todayWalkins);
  statTally.textContent = `${tally.in} / ${tally.total}`;
  modeDoorBadge.textContent = `${tally.in} / ${tally.total}`;

  statBoothRev.textContent = idr(todayBooth.revenue);
  statBoothOrders.textContent = String(todayBooth.count);

  const summary = computeBoothSummary();
  const label = summary === 'in_stock' ? 'IN STOCK · POS' : summary === 'mixed' ? 'MIXED' : 'PREORDER';
  modeMerchBadge.textContent = label;
  modeMerchBadge.classList.toggle('is-stock', summary === 'in_stock');
  modeMerchBadge.classList.toggle('is-mixed', summary === 'mixed');

  statFulPill.textContent = label;
  statFulPill.classList.toggle('is-stock', summary === 'in_stock');
  statFulPill.classList.toggle('is-mixed', summary === 'mixed');
}

function syncModeUI() {
  const phoneLiveOnly = !isDesktop() && phoneTab === 'live';
  appEl.dataset.mode = activeMode;
  doorView.hidden = phoneLiveOnly ? false : activeMode !== 'door';
  merchView.hidden = phoneLiveOnly ? true : activeMode !== 'merch';
  doorStats.hidden = activeMode !== 'door';
  merchStats.hidden = activeMode !== 'merch';

  modeDoorBtn.setAttribute('aria-selected', String(activeMode === 'door'));
  modeMerchBtn.setAttribute('aria-selected', String(activeMode === 'merch'));

  camToggleBtn.hidden = activeMode !== 'door' || !CAN_DOOR;
  fieldsCfgBtn.hidden = activeMode !== 'door' || !CAN_FORM;
  boothStatusWrap.hidden = activeMode !== 'merch' || !CAN_SHOP;
  if (activeMode !== 'merch' || phoneLiveOnly) {
    boothStatusPop.hidden = true;
    boothStatusBtn.setAttribute('aria-expanded', 'false');
    appEl.classList.remove('merch-drawer-open');
  }
  syncCamVisibility();
  syncPhoneCartBar();
}

function setMode(next) {
  if (next === 'door' && !CAN_DOOR) next = 'merch';
  if (next === 'merch' && !CAN_SHOP) next = 'door';
  activeMode = next;
  if (next === 'merch') {
    if (location.hash !== '#merch') history.replaceState(null, '', '#merch');
    if (!isDesktop()) setPhoneTab('merch', { fromMode: true });
  } else {
    if (location.hash === '#merch') history.replaceState(null, '', '/desk');
    if (!isDesktop() && phoneTab === 'merch') setPhoneTab('guests', { fromMode: true });
  }
  syncModeUI();
}

function setPhoneTab(tab, { fromMode = false } = {}) {
  phoneTab = tab;
  appEl.dataset.phoneTab = tab;
  for (const b of document.querySelectorAll('#phoneTabs .dk-ptab')) {
    if (b.dataset.ptab === tab) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  }
  if (!fromMode) {
    if (tab === 'merch' && CAN_SHOP) {
      activeMode = 'merch';
      if (location.hash !== '#merch') history.replaceState(null, '', '#merch');
    } else if (tab !== 'live' && CAN_DOOR) {
      activeMode = 'door';
      if (location.hash === '#merch') history.replaceState(null, '', '/desk');
    }
  }
  appEl.classList.remove('merch-drawer-open');
  syncModeUI();
}

modeDoorBtn.addEventListener('click', () => setMode('door'));
modeMerchBtn.addEventListener('click', () => setMode('merch'));
for (const b of document.querySelectorAll('#phoneTabs .dk-ptab')) {
  b.addEventListener('click', () => setPhoneTab(b.dataset.ptab));
}

// ---------------- Camera QR Reader (Collapsible on Desktop, Open on Phone Scan Tab)
let camStream = null;
let camDetector = null;
let camLoopTimer = 0;
let camRunning = false;
let camBusy = false;
const scanCooldown = new Map(); // text -> last scanned ms (3s per-code cooldown)
let scanPillTimer = 0;
let edgeGlowTimer = 0;

function isCamActiveView() {
  if (document.hidden || activeMode !== 'door' || !CAN_DOOR) return false;
  if (isDesktop()) return camExpandedDesktop;
  return phoneTab === 'scan';
}

function syncCamVisibility() {
  if (isDesktop()) {
    camBox.hidden = !camExpandedDesktop;
    camToggleBtn.setAttribute('aria-pressed', String(camExpandedDesktop));
  } else {
    camBox.hidden = phoneTab !== 'scan';
  }
  if (!isCamActiveView()) pauseCamLoop();
  else if (camStream) resumeCamLoop();
}

camToggleBtn.addEventListener('click', () => {
  camExpandedDesktop = !camExpandedDesktop;
  syncCamVisibility();
});

function pauseCamLoop() {
  camRunning = false;
  if (camLoopTimer) {
    clearTimeout(camLoopTimer);
    camLoopTimer = 0;
  }
}

function resumeCamLoop() {
  if (!camStream || camRunning || !isCamActiveView()) return;
  camRunning = true;
  camLoop();
}

function stopCam() {
  pauseCamLoop();
  if (camStream) {
    for (const t of camStream.getTracks()) {
      try { t.stop(); } catch {}
    }
    camStream = null;
  }
  camVideo.srcObject = null;
  camStage.classList.remove('on');
  camStartBtn.hidden = false;
  camStopBtn.hidden = true;
  camTorchBtn.hidden = true;
}

function loadJsQR() {
  return new Promise((res) => {
    if (window.jsQR) return res();
    const s = document.createElement('script');
    s.src = '/vendor/jsqr.js';
    s.onload = res;
    s.onerror = res;
    document.head.appendChild(s);
  });
}

async function startCam() {
  if (camStream) return resumeCamLoop();
  if (!navigator.mediaDevices?.getUserMedia) {
    camAim.textContent = 'Camera unavailable. Type 5-digit code below.';
    return;
  }
  try {
    camStream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: 'environment', width: { ideal: 1280 } },
      audio: false,
    });
  } catch {
    camAim.textContent = 'Camera blocked. Allow access or type 5-digit code.';
    return;
  }
  camVideo.muted = true;
  camVideo.playsInline = true;
  camVideo.srcObject = camStream;
  await camVideo.play().catch(() => {});
  camStage.classList.add('on');
  camStartBtn.hidden = true;
  camStopBtn.hidden = false;

  const track = camStream.getVideoTracks()[0];
  const caps = track?.getCapabilities?.() || {};
  if (caps.torch) {
    camTorchBtn.hidden = false;
    camTorchBtn.onclick = async () => {
      const on = camTorchBtn.getAttribute('aria-pressed') !== 'true';
      await track.applyConstraints({ advanced: [{ torch: on }] }).catch(() => {});
      camTorchBtn.setAttribute('aria-pressed', String(on));
    };
  }
  if ('BarcodeDetector' in window && !camDetector) {
    try { camDetector = new window.BarcodeDetector({ formats: ['qr_code'] }); } catch {}
  }
  if (!camDetector) await loadJsQR();
  resumeCamLoop();
}

const qrCanvas = document.createElement('canvas');
const qrCtx = qrCanvas.getContext('2d', { willReadFrequently: true });
async function decodeFrame() {
  if (!camVideo.videoWidth || camVideo.readyState < 2) return null;
  if (camDetector) {
    const codes = await camDetector.detect(camVideo).catch(() => []);
    return codes[0]?.rawValue || null;
  }
  if (!window.jsQR) return null;
  const w = 480;
  const hgt = Math.round((camVideo.videoHeight / camVideo.videoWidth) * w);
  if (!hgt) return null;
  qrCanvas.width = w;
  qrCanvas.height = hgt;
  qrCtx.drawImage(camVideo, 0, 0, w, hgt);
  const imgData = qrCtx.getImageData(0, 0, w, hgt);
  return window.jsQR(imgData.data, w, hgt, { inversionAttempts: 'dontInvert' })?.data || null;
}

function triggerDeskScanFeedback({ kind = 'ok', name = '', code = '', status = '' }) {
  // 1. Haptics
  try {
    if (kind === 'ok' || kind === 'queued') navigator.vibrate?.([45]);
    else if (kind === 'dup') navigator.vibrate?.([50, 45, 50]);
    else navigator.vibrate?.([75, 40, 75, 40, 75]);
  } catch {}

  // 2. Screen-edge ambient glow (2.5s smooth pulse)
  if (deskEdgeGlow) {
    clearTimeout(edgeGlowTimer);
    deskEdgeGlow.classList.remove('is-ok', 'is-dup', 'is-bad', 'is-queued');
    requestAnimationFrame(() => deskEdgeGlow.classList.add(`is-${kind}`));
    edgeGlowTimer = setTimeout(() => {
      deskEdgeGlow.classList.remove('is-ok', 'is-dup', 'is-bad', 'is-queued');
    }, 2550);
  }

  // 3. Slim floating bottom status pill (2.5s auto-dismiss, tap-to-dismiss)
  if (deskScanPill) {
    clearTimeout(scanPillTimer);
    deskScanPill.className = `dk-scan-pill is-${kind}`;
    deskScanPillIc.textContent = kind === 'ok' ? '✓' : kind === 'bad' ? '✕' : '!';
    deskScanPillName.textContent = name || (kind === 'bad' ? 'Invalid QR' : 'Guest');
    deskScanPillCode.textContent = code ? `#${code}` : '';
    deskScanPillSub.textContent = status;
    deskScanPill.hidden = false;
    scanPillTimer = setTimeout(() => {
      deskScanPill.hidden = true;
      scanPillTimer = 0;
    }, 2500);
  }
}

deskScanPill?.addEventListener('click', () => {
  clearTimeout(scanPillTimer);
  scanPillTimer = 0;
  deskScanPill.hidden = true;
});

async function camLoop() {
  if (!camRunning || !camStream || !isCamActiveView()) {
    camRunning = false;
    return;
  }
  if (!camBusy && confirmModal.hidden) {
    const text = await decodeFrame();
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
        camBusy = true;
        try {
          await performCheckIn({ text }, { fromCam: true });
        } finally {
          scanCooldown.set(text, Date.now());
          camBusy = false;
        }
      }
    }
  }
  if (!camRunning) return;
  camLoopTimer = setTimeout(() => {
    if (camRunning) requestAnimationFrame(camLoop);
  }, camDetector ? 130 : 230);
}

camStartBtn.addEventListener('click', startCam);
camStopBtn.addEventListener('click', stopCam);

// ---------------- Door Column 1: Guest Search, Check-In, Undo & Walk-In Bridge
function rebuildGuestMap() {
  guestMap = new Map();
  for (const g of guests) {
    if (g && g.id) guestMap.set(g.id, g);
  }
}

function applyGuestUpdate(gData) {
  if (!gData?.id) return;
  let g = guestMap.get(gData.id);
  if (!g) {
    g = {
      id: gData.id,
      name: gData.name || 'Guest',
      code: gData.code || '',
      registered_at: gData.registered_at || Date.now(),
      checked_in_at: gData.checked_in_at ?? null,
      checked_in_by: gData.checked_in_by ?? null,
    };
    guests.push(g);
    guests.sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), undefined, { sensitivity: 'base' }));
    guestMap.set(g.id, g);
  } else {
    if (gData.name) g.name = gData.name;
    if (gData.code) g.code = gData.code;
    if ('checked_in_at' in gData) g.checked_in_at = gData.checked_in_at;
    if ('checked_in_by' in gData) g.checked_in_by = gData.checked_in_by;
  }
}

function getOfflineQueue() {
  const q = store.get(K_QUEUE, []);
  return Array.isArray(q) ? q : [];
}

function isQueueableCheckIn(payload) {
  if (!payload || typeof payload !== 'object') return false;
  if (typeof payload.id === 'string' && payload.id.length > 0) return true;
  if (payload.code && CODE_RE.test(String(payload.code))) return true;
  if (payload.text && PASS_RE.test(String(payload.text))) return true;
  return false;
}

function setLiveConnectionState(online) {
  if (!liveIndicator) return;
  liveIndicator.classList.toggle('is-offline', !online);
  const lbl = liveIndicator.querySelector('span');
  if (lbl) lbl.textContent = online ? 'Live' : 'Offline';
  if (!online && liveUpdatedAt) liveUpdatedAt.textContent = 'Offline';
}

async function flushOfflineQueue() {
  if (deskFlushing || !CAN_DOOR || !navigator.onLine) return;
  const q = getOfflineQueue();
  if (!q.length) return;
  deskFlushing = true;
  const remaining = [];
  let drained = 0;
  try {
    for (let i = 0; i < q.length; i++) {
      try {
        const r = await api('/api/scan/door', { method: 'POST', body: q[i] });
        drained++;
        if (r.tally) tally = r.tally;
        if (typeof r.my_today === 'number') myToday = r.my_today;
        if (r.valid && r.id) {
          applyGuestUpdate({
            id: r.id,
            name: r.name,
            code: r.code,
            checked_in_at: r.checked_in_at || Date.now(),
            checked_in_by: r.checked_in_by || ME_EMAIL,
          });
        }
      } catch (err) {
        if (err?.status === 401 || err?.offline || err?.status === 429 || err?.status >= 500) {
          remaining.push(...q.slice(i));
          break;
        }
      }
    }
    store.set(K_QUEUE, remaining);
    if (drained > 0) {
      syncHeaderStats();
      renderGuests();
      showToast(`Synced ${drained} offline check-in${drained === 1 ? '' : 's'}`);
      pollActivity({ silent: true });
    }
  } finally {
    deskFlushing = false;
  }
}

async function performCheckIn(payload, { fromCam = false } = {}) {
  try {
    const r = await api('/api/scan/door', { method: 'POST', body: payload });
    setLiveConnectionState(true);
    if (r.tally) tally = r.tally;
    if (typeof r.my_today === 'number') myToday = r.my_today;
    syncHeaderStats();

    if (!r.valid) {
      beep(false);
      triggerDeskScanFeedback({
        kind: 'bad',
        name: 'Invalid QR',
        code: payload.code || '',
        status: 'Not on guest list',
      });
      if (!fromCam) showToast('Guest code not found');
      return r;
    }

    applyGuestUpdate({
      id: r.id,
      name: r.name,
      code: r.code,
      checked_in_at: r.checked_in_at || Date.now(),
      checked_in_by: r.checked_in_by || ME_EMAIL,
    });
    renderGuests();

    if (r.first_scanned) {
      beep(false);
      triggerDeskScanFeedback({
        kind: 'dup',
        name: r.name,
        code: r.code,
        status: `Already in · ${r.first_scanned}`,
      });
      if (!fromCam) showToast(`${r.name} was already checked in at ${r.first_scanned}`);
    } else {
      beep(true);
      triggerDeskScanFeedback({
        kind: 'ok',
        name: r.name,
        code: r.code,
        status: 'Checked In',
      });
      if (!fromCam) {
        showToast(`Checked in ${r.name} (#${r.code})`, {
          undoLabel: 'Undo',
          ms: 5000,
          onUndo: () => performUndoCheckIn(r.id, r.name),
        });
      }
      pollActivity({ silent: true });
    }
    return r;
  } catch (err) {
    if (handleApiErr(err)) return null;
    if (err?.offline || (err?.status >= 502 && err?.status <= 504)) {
      setLiveConnectionState(false);
      if (isQueueableCheckIn(payload)) {
        const at = Date.now();
        const q = getOfflineQueue();
        q.push({ ...payload, at });
        store.set(K_QUEUE, q.slice(-500));
        const known = payload.id
          ? guestMap.get(payload.id)
          : payload.code
            ? guests.find((x) => x.code === payload.code)
            : null;
        if (known && !known.checked_in_at) {
          known.checked_in_at = at;
          known.checked_in_by = ME_EMAIL || 'you';
          tally = { in: tally.in + 1, total: tally.total };
          myToday += 1;
          syncHeaderStats();
          renderGuests();
        }
        beep(true);
        triggerDeskScanFeedback({
          kind: 'queued',
          name: known ? known.name : 'Saved Offline',
          code: known?.code || payload.code || '',
          status: 'Queued · will sync when online',
        });
        if (!fromCam) showToast(`Offline · queued check-in (${q.length} pending)`);
        return { ok: true, queued: true };
      }
    }
    showToast(err.message || 'Check-in failed');
    return null;
  }
}

async function performUndoCheckIn(id, name) {
  try {
    const r = await api('/api/scan/door', { method: 'POST', body: { id, undo: true } });
    if (r.tally) tally = r.tally;
    if (typeof r.my_today === 'number') myToday = r.my_today;
    applyGuestUpdate({ id, checked_in_at: null, checked_in_by: null });
    syncHeaderStats();
    renderGuests();
    showToast(r.undone ? `Undid check-in for ${name || r.name || 'guest'}` : 'Already unchecked');
    pollActivity({ silent: true });
  } catch (err) {
    if (!handleApiErr(err)) showToast(err.message || 'Could not undo check-in');
  }
}

function handleGuestCardTap(g) {
  if (g.checked_in_at) {
    openConfirmModal({
      title: 'Undo check-in?',
      bodyEl: h('p', { style: { margin: 0 } }, `Revert check-in for `, h('strong', g.name), ` (#${g.code})?`),
      okLabel: 'Undo Check-In (Enter)',
      okClass: 'dk-btn-orange',
      onConfirm: () => performUndoCheckIn(g.id, g.name),
    });
    return;
  }
  if (oneTap) {
    performCheckIn({ id: g.id, method: 'card' });
    return;
  }
  openConfirmModal({
    title: 'Check in guest?',
    bodyEl: h('div', h('strong', { style: { fontSize: '16px' } }, g.name), h('div.dk-mute.dk-xs', `Pass code #${g.code}`)),
    okLabel: 'Confirm Check-In (Enter)',
    okClass: 'dk-btn-teal',
    onConfirm: () => performCheckIn({ id: g.id, method: 'card' }),
  });
}

function renderGuests() {
  const rawQ = guestSearchIn.value.trim();
  const q = rawQ.toLowerCase();
  guestSearchBox.classList.toggle('has-val', rawQ.length > 0);
  guestSearchClear.hidden = rawQ.length === 0;

  let cntNot = 0;
  let cntIn = 0;
  let cntMine = 0;
  for (const g of guests) {
    if (g.checked_in_at) {
      cntIn++;
      if (ME_EMAIL && String(g.checked_in_by || '').toLowerCase() === ME_EMAIL) cntMine++;
    } else {
      cntNot++;
    }
  }
  $('#gCntNot').textContent = String(cntNot);
  $('#gCntIn').textContent = String(cntIn);
  $('#gCntMine').textContent = String(cntMine);
  $('#gCntAll').textContent = String(guests.length);

  // Filter
  const filtered = [];
  for (const g of guests) {
    if (q) {
      const hit = String(g.name || '').toLowerCase().includes(q) || String(g.code || '').includes(q);
      if (!hit) continue;
    } else {
      if (guestFilter === 'not' && g.checked_in_at) continue;
      if (guestFilter === 'in' && !g.checked_in_at) continue;
      if (guestFilter === 'mine' && !(g.checked_in_at && String(g.checked_in_by || '').toLowerCase() === ME_EMAIL)) continue;
    }
    filtered.push(g);
  }

  const slice = filtered.slice(0, 120);
  if (!slice.length) {
    guestListEl.replaceChildren(
      h('div.dk-empty', rawQ ? `No guest matching “${rawQ}”.` : 'No guests in this filter.'),
    );
  } else {
    guestListEl.replaceChildren(
      ...slice.map((g) => {
        const isIn = !!g.checked_in_at;
        const btn = h(
          'button.dk-btn.dk-gcard-btn' + (isIn ? '' : '.dk-btn-teal'),
          { type: 'button', onclick: () => handleGuestCardTap(g) },
          isIn ? 'Undo' : 'Check In',
        );
        return h(
          'div.dk-gcard' + (isIn ? '.is-in' : ''),
          { role: 'listitem' },
          h(
            'div.dk-gcard-main',
            h('span.dk-gcard-name', g.name),
            h(
              'span.dk-gcard-meta',
              h('span.dk-gcard-code', `#${g.code}`),
              isIn ? h('span.dk-teal', `In · ${shortActor(g.checked_in_by)}`) : h('span', 'Not in yet'),
            ),
          ),
          btn,
        );
      }),
    );
  }

  // Pinned "Not Found -> Register Walk-In" bridge whenever search has >= 2 chars (and not purely a 5-digit code)
  if (rawQ.length >= 2 && !CODE_RE.test(rawQ)) {
    walkinBridge.hidden = false;
    walkinBridgeBtn.textContent = `+ Register “${rawQ}” as Walk-in (Alt+W)`;
  } else {
    walkinBridge.hidden = true;
  }
}

function triggerWalkinBridge() {
  const name = guestSearchIn.value.trim();
  if (name.length >= 2 && !CODE_RE.test(name)) {
    walkinAnswers.name = name;
    renderWalkinForm();
  }
  if (!isDesktop()) setPhoneTab('walkin');
  setTimeout(() => {
    const inp = walkinForm.querySelector('[data-qid="name"]');
    if (inp) {
      inp.focus();
      inp.setSelectionRange?.(inp.value.length, inp.value.length);
    }
  }, 20);
}

walkinBridgeBtn.addEventListener('click', triggerWalkinBridge);

guestSearchIn.addEventListener('input', renderGuests);
guestSearchClear.addEventListener('click', () => {
  guestSearchIn.value = '';
  renderGuests();
  guestSearchIn.focus();
});

guestSearchForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const v = guestSearchIn.value.trim();
  if (CODE_RE.test(v)) {
    guestSearchIn.value = '';
    renderGuests();
    performCheckIn({ code: v });
  }
});

oneTapSwitch.setAttribute('aria-checked', String(oneTap));
oneTapSwitch.addEventListener('click', () => {
  oneTap = !oneTap;
  store.set(K_ONETAP, oneTap);
  oneTapSwitch.setAttribute('aria-checked', String(oneTap));
  showToast(oneTap ? 'Quick 1-Tap ON (5s Undo toast)' : 'Quick 1-Tap OFF (2-tap confirm)');
});

for (const b of document.querySelectorAll('#guestFilters .dk-pill')) {
  b.addEventListener('click', () => {
    guestFilter = b.dataset.filter;
    for (const x of document.querySelectorAll('#guestFilters .dk-pill')) {
      x.setAttribute('aria-pressed', String(x === b));
    }
    renderGuests();
  });
}

// ---------------- Door Column 2: Compact Rapid-Fire Walk-In Desk
function activeWalkinDef() {
  return {
    ...formDef,
    questions: (formDef.questions || []).filter((q) => !q.retired && (q.core || !skipIds.has(q.id))),
  };
}

function visibleWalkinQuestions() {
  return visible(activeWalkinDef(), walkinAnswers);
}

function smartPlaceholder(q) {
  if (q.core === 'name' || q.id === 'name') return 'Full name';
  if (q.core === 'whatsapp' || q.type === 'phone') return '0812 3456 7890';
  if (q.core === 'email' || q.type === 'email') return 'name@email.com';
  if (q.id === 'place') return 'School / Uni / Work';
  if (q.type === 'date') return 'YYYY-MM-DD';
  return q.placeholder || 'Type answer…';
}

function isFullWidthField(q) {
  if (q.core === 'name' || q.id === 'name') return true;
  if (q.core === 'email' || q.type === 'email') return true;
  if (isChoice(q) || q.type === 'longtext') return true;
  return false;
}

function focusWalkinField(qid) {
  const el = walkinForm.querySelector(`[data-qid="${qid}"]`);
  if (el) el.focus();
}

function advanceWalkinField(currentQid) {
  const qs = visibleWalkinQuestions();
  const idx = qs.findIndex((q) => q.id === currentQid);
  if (idx >= 0 && idx < qs.length - 1) {
    focusWalkinField(qs[idx + 1].id);
  } else {
    openWalkinConfirm();
  }
}

function renderWalkinForm() {
  const qs = visibleWalkinQuestions();
  const focusedQid = document.activeElement?.dataset?.qid || null;

  const nodes = qs.map((q) => {
    const lbl = labelFor(q, walkinAnswers);
    const err = walkinErrors[q.id] || '';
    const spanCls = isFullWidthField(q) ? '.dk-span2' : '';

    if (isChoice(q)) {
      const opts = [...optionsOf(q), ...(q.other ? [{ value: OTHER, label: 'Other' }] : [])];
      const multi = q.type === 'multi';
      const cur = walkinAnswers[q.id];
      const selected = (val) => (multi ? Array.isArray(cur) && cur.includes(val) : cur === val);

      const chipWrap = h(
        'div.dk-chips',
        {
          tabindex: 0,
          'data-qid': q.id,
          onfocus: () => { activeWalkinQid = q.id; },
          onkeydown: (e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              advanceWalkinField(q.id);
              return;
            }
            if (/^[1-9]$/.test(e.key)) {
              const i = Number(e.key) - 1;
              if (i < opts.length) {
                e.preventDefault();
                pickChoice(q, opts[i].value, multi);
              }
            }
          },
        },
        ...opts.map((o, idx) =>
          h(
            'button.dk-choice-chip',
            {
              type: 'button',
              'aria-pressed': String(selected(o.value)),
              onclick: () => pickChoice(q, o.value, multi),
            },
            idx < 9 ? h('em', String(idx + 1)) : null,
            o.label,
          ),
        ),
      );

      let otherInput = null;
      if (q.other && selected(OTHER)) {
        const ok = otherKey(q.id);
        otherInput = h('input.dk-input.dk-input-sm', {
          type: 'text',
          placeholder: 'Please specify…',
          value: walkinAnswers[ok] || '',
          oninput: (e) => { walkinAnswers[ok] = e.target.value; },
          onkeydown: (e) => { if (e.key === 'Enter') { e.preventDefault(); advanceWalkinField(q.id); } },
        });
      }

      return h(
        `div.dk-field${spanCls}`,
        h('label.dk-label', h('span', lbl, q.required ? h('span.req', ' *') : null), h('span.dk-xs.dk-mute', '1–9')),
        chipWrap,
        otherInput,
        err ? h('span.dk-field-err', err) : null,
      );
    }

    const inputType = q.type === 'email' ? 'email' : q.type === 'phone' ? 'tel' : q.type === 'date' ? 'date' : 'text';
    const inp = h('input.dk-input.dk-input-sm', {
      type: inputType,
      'data-qid': q.id,
      placeholder: smartPlaceholder(q),
      value: walkinAnswers[q.id] || '',
      onfocus: () => { activeWalkinQid = q.id; },
      oninput: (e) => {
        walkinAnswers[q.id] = e.target.value;
        if (walkinErrors[q.id]) {
          delete walkinErrors[q.id];
          const errEl = e.target.closest('.dk-field')?.querySelector('.dk-field-err');
          if (errEl) errEl.textContent = '';
        }
        walkinErr.textContent = '';
      },
      onkeydown: (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          advanceWalkinField(q.id);
        }
      },
    });

    return h(
      `div.dk-field${spanCls}`,
      h('label.dk-label', h('span', lbl, q.required || q.core ? h('span.req', ' *') : null)),
      inp,
      err ? h('span.dk-field-err', err) : null,
    );
  });

  walkinForm.replaceChildren(...nodes);
  if (focusedQid) {
    const el = walkinForm.querySelector(`[data-qid="${focusedQid}"]`);
    if (el && document.activeElement !== el) el.focus();
  }
}

function pickChoice(q, val, multi) {
  if (multi) {
    const cur = Array.isArray(walkinAnswers[q.id]) ? [...walkinAnswers[q.id]] : [];
    const i = cur.indexOf(val);
    if (i >= 0) cur.splice(i, 1);
    else cur.push(val);
    walkinAnswers[q.id] = cur;
  } else {
    walkinAnswers[q.id] = val;
  }
  delete walkinErrors[q.id];
  renderWalkinForm();
  if (!multi && val !== OTHER) {
    setTimeout(() => advanceWalkinField(q.id), 20);
  }
}

function validateWalkin() {
  const def = activeWalkinDef();
  const { answers: cleanAnswers, errors: errs } = checkAll(def, walkinAnswers);
  walkinErrors = errs;
  if (Object.keys(errs).length) {
    renderWalkinForm();
    const firstId = Object.keys(errs)[0];
    walkinErr.textContent = errs[firstId];
    focusWalkinField(firstId);
    return null;
  }
  walkinErr.textContent = '';
  return cleanAnswers;
}

function unlockWalkinConfirm() {
  clearTimeout(walkinUnlockTimer);
  walkinUnlockTimer = 0;
  window.removeEventListener('keyup', unlockWalkinConfirm, true);
  walkinWaitKeyUp = false;
  if (walkinConfirmOpen) setTimeout(() => { if (walkinConfirmOpen) walkinFinalBtn.focus(); }, 0);
}

function openWalkinConfirm() {
  const pruned = validateWalkin();
  if (!pruned) return;
  if (document.activeElement && typeof document.activeElement.blur === 'function') document.activeElement.blur();
  const checkInNow = autoCheckInCb.checked;
  walkinConfirmSummary.replaceChildren(
    h('strong', pruned.name || ''),
    ` · ${formatPhone(pruned.whatsapp || '')} · ${normalizeEmail(pruned.email || '')} — `,
    h('strong', checkInNow ? 'Register + Check In Now' : 'Register Only'),
  );
  walkinFinalBtn.textContent = checkInNow ? 'Confirm & Check In (Enter)' : 'Confirm Register (Enter)';
  walkinConfirmOpen = true;
  walkinWaitKeyUp = true;
  walkinSubmitBar.hidden = true;
  walkinConfirmBar.hidden = false;
  clearTimeout(walkinUnlockTimer);
  window.addEventListener('keyup', unlockWalkinConfirm, { capture: true, once: true });
  walkinUnlockTimer = setTimeout(unlockWalkinConfirm, 160);
}

function closeWalkinConfirm() {
  clearTimeout(walkinUnlockTimer);
  walkinUnlockTimer = 0;
  window.removeEventListener('keyup', unlockWalkinConfirm, true);
  walkinConfirmOpen = false;
  walkinWaitKeyUp = false;
  walkinConfirmBar.hidden = true;
  walkinSubmitBar.hidden = false;
}

function clearWalkinForm({ keepPassStrip = false } = {}) {
  walkinAnswers = {};
  walkinErrors = {};
  walkinErr.textContent = '';
  walkinDupBanner.hidden = true;
  lastDupExisting = null;
  if (!keepPassStrip) lastPassStrip.hidden = true;
  closeWalkinConfirm();
  renderWalkinForm();
  setTimeout(() => focusWalkinField('name'), 10);
}

async function submitWalkin() {
  if (walkinSubmitting || walkinWaitKeyUp) return;
  const pruned = validateWalkin();
  if (!pruned) return closeWalkinConfirm();
  walkinSubmitting = true;
  walkinFinalBtn.disabled = true;
  try {
    const checkInNow = autoCheckInCb.checked;
    const res = await api('/api/admin/walkin/register', {
      method: 'POST',
      body: { answers: pruned, check_in_now: checkInNow },
    });

    if (res.already && res.existing) {
      closeWalkinConfirm();
      lastDupExisting = res.existing;
      walkinDupTitle.textContent = `${res.existing.name} (#${res.existing.code}) is already registered`;
      walkinDupSub.textContent = res.existing.checked_in_at
        ? 'Already checked in.'
        : 'Not checked in yet — click to check them in now.';
      walkinDupCheckInBtn.hidden = !!res.existing.checked_in_at;
      walkinDupBanner.hidden = false;
      beep(false);
      return;
    }

    beep(true);
    todayWalkins += 1;
    tally = { in: tally.in + (res.checked_in_at ? 1 : 0), total: tally.total + 1 };
    if (res.checked_in_at) myToday += 1;

    applyGuestUpdate({
      id: res.id,
      name: res.name,
      code: res.code,
      registered_at: Date.now(),
      checked_in_at: res.checked_in_at,
      checked_in_by: res.checked_in_at ? ME_EMAIL : null,
    });
    // Also add to merch attendees combobox immediately
    attendees.push({
      id: res.id,
      name: res.name,
      email: res.email,
      whatsapp: pruned.whatsapp || '',
      code: res.code,
    });

    syncHeaderStats();
    renderGuests();

    // Show Last Registered Pass Strip
    lastWalkinPass = res;
    lastPassBadge.textContent = res.checked_in_at ? 'REGISTERED & IN' : 'REGISTERED';
    lastPassName.textContent = res.name;
    lastPassCode.textContent = res.code;
    lastPassStrip.hidden = false;

    clearWalkinForm({ keepPassStrip: true });
    showToast(`Registered ${res.name} · #${res.code}`);
    pollActivity({ silent: true });
  } catch (err) {
    closeWalkinConfirm();
    if (!handleApiErr(err)) {
      walkinErr.textContent = err.message || 'Registration failed';
      showToast(err.message || 'Registration failed');
    }
  } finally {
    walkinSubmitting = false;
    walkinFinalBtn.disabled = false;
  }
}

walkinReviewBtn.addEventListener('click', openWalkinConfirm);
walkinEditBtn.addEventListener('click', () => {
  closeWalkinConfirm();
  focusWalkinField('name');
});
walkinFinalBtn.addEventListener('click', submitWalkin);
walkinClearBtn.addEventListener('click', () => clearWalkinForm());
lastPassCloseBtn.addEventListener('click', () => { lastPassStrip.hidden = true; });
lastPassQrBtn.addEventListener('click', () => {
  if (!lastWalkinPass) return;
  qrModalTitle.textContent = lastWalkinPass.name;
  qrModalCode.textContent = `#${lastWalkinPass.code}`;
  qrModalImg.src = lastWalkinPass.qr_png_url;
  qrModalLink.href = lastWalkinPass.pass_url;
  qrModal.hidden = false;
});
qrModalClose.addEventListener('click', () => { qrModal.hidden = true; });
qrModal.addEventListener('click', (e) => { if (e.target === qrModal) qrModal.hidden = true; });

walkinDupDismissBtn.addEventListener('click', () => { walkinDupBanner.hidden = true; });
walkinDupCheckInBtn.addEventListener('click', async () => {
  if (!lastDupExisting) return;
  const ex = lastDupExisting;
  await performCheckIn({ id: ex.id, method: 'card' });
  walkinDupBanner.hidden = true;
  clearWalkinForm({ keepPassStrip: true });
});

// Customize Walk-In Fields Modal (can_form only)
fieldsCfgBtn.addEventListener('click', () => {
  const allQs = live(formDef);
  const draft = new Set(skipIds);
  fieldsListEl.replaceChildren(
    ...allQs.map((q) => {
      const isCore = !!q.core;
      const cb = h('input', {
        type: 'checkbox',
        checked: isCore || !draft.has(q.id),
        disabled: isCore,
        onchange: () => {
          if (cb.checked) draft.delete(q.id);
          else draft.add(q.id);
        },
      });
      return h(
        'label.dk-field-cfg-row',
        h('span', h('strong', q.label || q.id), isCore ? h('span.dk-mute.dk-xs', ' (core)') : null),
        cb,
      );
    }),
  );
  fieldsSaveBtn.onclick = async () => {
    fieldsSaveBtn.disabled = true;
    try {
      const res = await api('/api/admin/walkin/config', { method: 'POST', body: { skip_ids: [...draft] } });
      skipIds = new Set(res.skip_ids || []);
      fieldsModal.hidden = true;
      renderWalkinForm();
      showToast('Walk-in fields updated');
    } catch (err) {
      if (!handleApiErr(err)) showToast(err.message || 'Could not save fields');
    } finally {
      fieldsSaveBtn.disabled = false;
    }
  };
  fieldsModal.hidden = false;
});
fieldsCancelBtn.addEventListener('click', () => { fieldsModal.hidden = true; });
fieldsModal.addEventListener('click', (e) => { if (e.target === fieldsModal) fieldsModal.hidden = true; });

// ---------------- Door Column 3: Live Activity Feed (Auto-polls every 6s)
function eventBadge(ev) {
  if (ev.action === 'walkin.register') return ['WALK-IN', 'dk-tag-orange'];
  if (ev.action === 'checkin.scan') return ['CHECK-IN', 'dk-tag-teal'];
  if (ev.action === 'checkin.undo') return ['UNDO', 'dk-tag-mute'];
  if (ev.action === 'preorder.create') {
    if (ev.detail?.mode === 'onsite') return ['POS SALE', 'dk-tag-teal'];
    return ['PREORDER', 'dk-tag-gold'];
  }
  if (ev.action === 'order.collect') return ['COLLECTED', 'dk-tag-purple'];
  return ['UNDO', 'dk-tag-mute'];
}

function renderActivity() {
  const list = activityEvents.filter((ev) => {
    if (liveFilter === 'walkin') return ev.action === 'walkin.register';
    if (liveFilter === 'checkin') return ev.action === 'checkin.scan' || ev.action === 'checkin.undo';
    if (liveFilter === 'merch') return ev.action === 'preorder.create' || ev.action === 'order.collect' || ev.action === 'order.collect_undo';
    if (liveFilter === 'mine') return ME_EMAIL && String(ev.actor || '').toLowerCase() === ME_EMAIL;
    return true;
  });

  if (!list.length) {
    liveListEl.replaceChildren(h('div.dk-empty', 'No recent activity yet.'));
    return;
  }

  liveListEl.replaceChildren(
    ...list.map((ev) => {
      const [lbl, cls] = eventBadge(ev);
      const isDoorEv = ev.action === 'walkin.register' || ev.action === 'checkin.scan' || ev.action === 'checkin.undo';
      const title = isDoorEv ? (ev.reg_name || 'Guest') : (ev.order_name || 'Buyer');
      const codeOrId = isDoorEv
        ? (ev.reg_code ? `#${ev.reg_code}` : '')
        : `${ev.target || ''}${ev.order_subtotal ? ' · ' + idr(ev.order_subtotal) : ''}`;
      const canUndo =
        CAN_DOOR &&
        (ev.action === 'checkin.scan' || ev.action === 'walkin.register') &&
        ev.checked_in_at &&
        ev.target;

      return h(
        'div.dk-ev-row',
        { role: 'listitem' },
        h(
          'div.dk-ev-main',
          h('div.dk-ev-top', h(`span.dk-tag.${cls}`, lbl), h('strong.dk-ev-name', title)),
          h('span.dk-ev-meta', `${codeOrId}${codeOrId ? ' · ' : ''}${shortActor(ev.actor)} · ${relTime(ev.at)}`),
        ),
        canUndo
          ? h('button.dk-btn.dk-btn-xs', { type: 'button', onclick: () => performUndoCheckIn(ev.target, title) }, 'Undo')
          : null,
      );
    }),
  );
}

for (const b of document.querySelectorAll('#liveFilters .dk-pill')) {
  b.addEventListener('click', () => {
    liveFilter = b.dataset.lf;
    for (const x of document.querySelectorAll('#liveFilters .dk-pill')) {
      x.setAttribute('aria-pressed', String(x === b));
    }
    renderActivity();
  });
}

deskClearLogBtn?.addEventListener('click', () => {
  if (!CAN_CLEAR_LOG) return;
  openConfirmModal({
    title: 'Clear live activity log?',
    bodyEl: h('p', { style: { margin: 0 } }, 'Clear live activity log for all devices? Raw audit records remain safe in D1.'),
    okLabel: 'Clear Log (Enter)',
    okClass: 'dk-btn-danger',
    onConfirm: async () => {
      await api('/api/scan/activity/clear', { method: 'POST', body: {} });
      try { localStorage.removeItem('ditl.scan.history'); } catch {}
      activityEvents = [];
      renderActivity();
      showToast('Live activity log cleared for all devices');
    },
  });
});

async function pollActivity({ silent = false } = {}) {
  if (!CAN_DOOR && !CAN_SHOP) return;
  try {
    const r = await api('/api/scan/activity');
    setLiveConnectionState(true);
    activityEvents = Array.isArray(r.events) ? r.events : [];
    if (r.tally) tally = r.tally;
    if (typeof r.my_today === 'number' && CAN_DOOR) myToday = r.my_today;
    if (typeof r.today_walkins === 'number' && CAN_DOOR) todayWalkins = r.today_walkins;
    if (r.today_merch && CAN_SHOP) {
      todayMerch = r.today_merch;
      todayBooth.count = r.today_merch.count;
      todayBooth.revenue = r.today_merch.revenue;
    }
    // Sync remote walk-ins and check-in states from newest event per guest without full guest reload
    let changed = false;
    if (CAN_DOOR) {
      const seenTarget = new Set();
      for (const ev of activityEvents) {
        if (!ev.target || !ev.reg_name || seenTarget.has(ev.target)) continue;
        seenTarget.add(ev.target);
        if (!guestMap.has(ev.target)) {
          applyGuestUpdate({
            id: ev.target,
            name: ev.reg_name,
            code: ev.reg_code || '',
            registered_at: ev.at || Date.now(),
            checked_in_at: ev.checked_in_at ?? null,
            checked_in_by: ev.checked_in_at ? (ev.actor || null) : null,
          });
          changed = true;
        } else {
          const g = guestMap.get(ev.target);
          if (g.checked_in_at !== ev.checked_in_at) {
            g.checked_in_at = ev.checked_in_at;
            g.checked_in_by = ev.checked_in_at ? (g.checked_in_by || ev.actor || null) : null;
            changed = true;
          }
        }
      }
    }
    syncHeaderStats();
    renderActivity();
    if (changed) renderGuests();
    liveUpdatedAt.textContent = 'Updated just now';
  } catch (err) {
    if (!handleApiErr(err)) {
      setLiveConnectionState(false);
    }
  }
}

function startPolling() {
  clearInterval(pollTimer);
  pollTimer = setInterval(() => {
    if (!document.hidden) pollActivity({ silent: true });
  }, 6000);
}

// ---------------- Mode 2: Merch Booth POS & Preorder
function rebuildVariantIndex() {
  variantIndex = new Map();
  for (const d of drops) {
    for (const p of d.products || []) {
      p.fulfillment_mode = fulfillment.products?.[String(p.id)] || fulfillment.default || p.fulfillment_mode || 'preorder';
      for (const vr of p.variants || []) {
        variantIndex.set(String(vr.id), { drop: d, product: p, variant: vr });
      }
    }
  }
}

function productThumb(p) {
  if (p.thumb) return p.thumb;
  const ph = leadPhoto({ ...p, slug: p.slug || '' });
  return ph ? tgSrc(ph, 640) : '';
}

function cartLines() {
  const out = [];
  for (const [vid, qty] of cart.entries()) {
    if (qty <= 0) continue;
    const entry = variantIndex.get(vid);
    if (!entry) continue;
    const fMode = entry.product.fulfillment_mode || 'preorder';
    out.push({
      variantId: entry.variant.id,
      drop: entry.drop,
      product: entry.product,
      variant: entry.variant,
      fulfillmentMode: fMode,
      qty,
      lineTotal: Number(entry.product.price || 0) * qty,
    });
  }
  return out;
}

function cartFulfillmentKind(lines = cartLines()) {
  if (!lines.length) return computeBoothSummary();
  let hasIn = false;
  let hasPre = false;
  for (const l of lines) {
    if (l.fulfillmentMode === 'in_stock') hasIn = true;
    else hasPre = true;
  }
  if (hasIn && hasPre) return 'mixed';
  return hasIn ? 'in_stock' : 'preorder';
}

function addToCart(vid, delta = 1) {
  const key = String(vid);
  const entry = variantIndex.get(key);
  if (!entry) return;
  const cur = cart.get(key) || 0;
  const avail = Number(entry.variant.available || 0);
  const next = Math.max(0, Math.min(avail, cur + delta));
  if (delta > 0 && cur >= avail) {
    showToast(`Only ${avail} left of ${entry.product.name} (${entry.variant.label})`);
    return;
  }
  if (next === 0) cart.delete(key);
  else cart.set(key, next);
  forcePickupLater = false;
  renderPosGrid();
  renderCart();
}

async function updateFulfillment(payload, toastMsg) {
  try {
    const res = await api('/api/admin/preorder/fulfillment', { method: 'POST', body: payload });
    fulfillment = res.fulfillment || { default: 'preorder', products: {} };
    rebuildVariantIndex();
    // If cart became non-in-stock while Quick POS was selected, clear quick_pos buyer
    if (selectedBuyer?.type === 'quick_pos' && cartFulfillmentKind() !== 'in_stock') {
      selectedBuyer = null;
    }
    forcePickupLater = false;
    syncHeaderStats();
    renderPosGrid();
    renderBoothStatusPopover();
    renderBuyerBox();
    renderCart();
    if (toastMsg) showToast(toastMsg);
  } catch (err) {
    if (!handleApiErr(err)) showToast(err.message || 'Could not update booth status');
  }
}

function renderBoothStatusPopover() {
  const prods = drops.flatMap((d) => (d.products || []).map((p) => ({ d, p })));
  boothStatusPop.replaceChildren(
    h('div.dk-col-title-row', h('strong', 'Booth Fulfillment Status'), h('button.dk-btn.dk-btn-xs', { type: 'button', onclick: () => { boothStatusPop.hidden = true; boothStatusBtn.setAttribute('aria-expanded', 'false'); } }, '×')),
    h(
      'div.dk-seg-row',
      h('button.dk-btn.dk-btn-xs.dk-btn-teal', { type: 'button', onclick: () => updateFulfillment({ default: 'in_stock', products: {} }, 'Booth set to All In Stock · POS') }, 'All In Stock'),
      h('button.dk-btn.dk-btn-xs.dk-btn-orange', { type: 'button', onclick: () => updateFulfillment({ default: 'preorder', products: {} }, 'Booth set to All Preorder') }, 'All Preorder'),
    ),
    h(
      'div.dk-pop-list',
      ...prods.map(({ p }) => {
        const isIn = p.fulfillment_mode === 'in_stock';
        return h(
          'div.dk-pop-row',
          h('span.dk-pop-name', p.name),
          h(
            'button.dk-pcard-ful' + (isIn ? '.is-stock' : '.is-preorder'),
            {
              type: 'button',
              onclick: () =>
                updateFulfillment(
                  { product_id: p.id, mode: isIn ? 'preorder' : 'in_stock' },
                  `${p.name}: ${isIn ? 'Preorder' : 'In Stock · POS'}`,
                ),
            },
            isIn ? 'In Stock · POS' : 'Preorder',
          ),
        );
      }),
    ),
    CAN_CLEAR_LOG
      ? h(
          'button.dk-btn.dk-btn-xs.dk-btn-danger',
          {
            type: 'button',
            onclick: () => {
              boothStatusPop.hidden = true;
              boothStatusBtn.setAttribute('aria-expanded', 'false');
              deskClearLogBtn?.click();
            },
          },
          'Clear Live Activity Log',
        )
      : null,
  );
}

boothStatusBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  const nextOpen = boothStatusPop.hidden;
  boothStatusPop.hidden = !nextOpen;
  boothStatusBtn.setAttribute('aria-expanded', String(nextOpen));
  if (nextOpen) renderBoothStatusPopover();
});
document.addEventListener('click', (e) => {
  if (!boothStatusPop.hidden && !boothStatusWrap.contains(e.target)) {
    boothStatusPop.hidden = true;
    boothStatusBtn.setAttribute('aria-expanded', 'false');
  }
});

bulkInStockBtn.addEventListener('click', () => updateFulfillment({ default: 'in_stock', products: {} }, 'All products set to In Stock · POS'));
bulkPreorderBtn.addEventListener('click', () => updateFulfillment({ default: 'preorder', products: {} }, 'All products set to Preorder'));

function renderDropFilters() {
  const pills = [
    { id: 'all', label: 'All Drops' },
    ...drops.map((d) => ({ id: String(d.id), label: d.name })),
  ];
  dropFiltersEl.replaceChildren(
    ...pills.map((x) =>
      h(
        'button.dk-pill',
        {
          type: 'button',
          'aria-pressed': String(merchDropFilter === x.id),
          onclick: () => {
            merchDropFilter = x.id;
            renderDropFilters();
            renderPosGrid();
          },
        },
        x.label,
      ),
    ),
  );
}

function renderPosGrid() {
  const q = merchQuery.trim().toLowerCase();
  const cards = [];

  for (const d of drops) {
    if (merchDropFilter !== 'all' && String(d.id) !== merchDropFilter) continue;
    for (const p of d.products || []) {
      if (q) {
        const hit =
          String(p.name || '').toLowerCase().includes(q) ||
          (p.variants || []).some((v) => String(v.label || '').toLowerCase().includes(q));
        if (!hit) continue;
      }
      const isIn = p.fulfillment_mode === 'in_stock';
      const thumbUrl = productThumb(p);

      const fulBtn = h(
        'button.dk-pcard-ful' + (isIn ? '.is-stock' : '.is-preorder'),
        {
          type: 'button',
          title: 'Click to switch between In Stock · POS and Preorder',
          onclick: () =>
            updateFulfillment(
              { product_id: p.id, mode: isIn ? 'preorder' : 'in_stock' },
              `${p.name}: ${isIn ? 'Preorder' : 'In Stock · POS'}`,
            ),
        },
        isIn ? 'IN STOCK · Hand Over' : 'PREORDER · Pickup Later',
      );

      const vBtns = (p.variants || []).map((v) => {
        const inCart = cart.get(String(v.id)) || 0;
        const avail = Number(v.available || 0);
        const soldOut = avail <= 0;
        return h(
          'button.dk-vbtn' + (inCart > 0 ? '.in-cart' : ''),
          {
            type: 'button',
            disabled: soldOut,
            onclick: () => addToCart(v.id, 1),
          },
          h('span', v.label),
          h('span.dk-vbtn-stock', soldOut ? '0' : `· ${avail}`),
          inCart > 0 ? h('span.dk-vbtn-qty', String(inCart)) : null,
        );
      });

      cards.push(
        h(
          'article.dk-pcard' + (isIn ? '.is-stock' : ''),
          h(
            'div.dk-pcard-head',
            thumbUrl
              ? h('img.dk-pcard-thumb', { src: thumbUrl, alt: '', loading: 'lazy', decoding: 'async' })
              : h('div.dk-pcard-thumb.dk-no-img', p.name.slice(0, 14)),
            h(
              'div.dk-pcard-info',
              h('span.dk-pcard-name', p.name),
              h('span.dk-pcard-price', idr(p.price)),
              fulBtn,
            ),
          ),
          h('div.dk-variants', ...vBtns),
        ),
      );
    }
  }

  if (!cards.length) {
    posGridEl.replaceChildren(h('div.dk-empty', 'No merch products found.'));
  } else {
    posGridEl.replaceChildren(...cards);
  }
}

merchSearchIn.addEventListener('input', () => {
  merchQuery = merchSearchIn.value;
  renderPosGrid();
});

// ---------------- Merch Right Rail: Compact Buyer Combobox & Quick POS
function renderBuyerBox() {
  const kind = cartFulfillmentKind();
  const allowQuickPos = kind === 'in_stock' && !forcePickupLater;

  if (selectedBuyer) {
    buyerSearchWrap.hidden = true;
    quickPosRow.hidden = true;
    newBuyerForm.hidden = true;
    buyerChip.hidden = false;
    buyerChipName.textContent = selectedBuyer.name;
    buyerChipMeta.textContent =
      selectedBuyer.type === 'quick_pos'
        ? 'Quick POS · Walk-In'
        : selectedBuyer.code
          ? `#${selectedBuyer.code}`
          : selectedBuyer.whatsapp || selectedBuyer.email || '';
  } else {
    buyerChip.hidden = true;
    buyerSearchWrap.hidden = false;
    quickPosRow.hidden = !allowQuickPos;
  }
}

function renderBuyerCombo() {
  const q = buyerComboIn.value.trim().toLowerCase();
  if (!q) {
    buyerComboDrop.hidden = true;
    return;
  }
  const matches = attendees
    .filter(
      (a) =>
        String(a.name || '').toLowerCase().includes(q) ||
        String(a.code || '').includes(q) ||
        String(a.whatsapp || '').includes(q) ||
        String(a.email || '').toLowerCase().includes(q),
    )
    .slice(0, 8);

  if (!matches.length) {
    buyerComboDrop.replaceChildren(h('div.dk-empty', { style: { padding: '10px' } }, 'No registered guest found. Click + New Buyer.'));
  } else {
    buyerComboDrop.replaceChildren(
      ...matches.map((a) =>
        h(
          'button.dk-combo-item',
          {
            type: 'button',
            onclick: () => {
              selectedBuyer = {
                type: 'reg',
                reg_id: a.id,
                name: a.name,
                email: a.email,
                whatsapp: a.whatsapp,
                code: a.code,
              };
              buyerComboIn.value = '';
              buyerComboDrop.hidden = true;
              checkoutErr.textContent = '';
              renderBuyerBox();
              renderCart();
            },
          },
          h('strong', a.name),
          h('small', `#${a.code} · ${formatPhone(a.whatsapp || '')}`),
        ),
      ),
    );
  }
  buyerComboDrop.hidden = false;
}

buyerComboIn.addEventListener('input', renderBuyerCombo);
buyerComboIn.addEventListener('focus', () => { if (buyerComboIn.value.trim()) renderBuyerCombo(); });
document.addEventListener('click', (e) => {
  if (!buyerComboDrop.hidden && !buyerSearchWrap.contains(e.target)) buyerComboDrop.hidden = true;
});

quickPosChip.addEventListener('click', () => {
  selectedBuyer = { type: 'quick_pos', name: 'Walk-in Guest', email: '', whatsapp: '', quick_pos: true };
  checkoutErr.textContent = '';
  renderBuyerBox();
  renderCart();
});

buyerChangeBtn.addEventListener('click', () => {
  selectedBuyer = null;
  renderBuyerBox();
  renderCart();
  buyerComboIn.focus();
});

newBuyerBtn.addEventListener('click', () => {
  newBuyerForm.hidden = !newBuyerForm.hidden;
  if (!newBuyerForm.hidden) {
    if (buyerComboIn.value.trim() && !nbName.value) nbName.value = buyerComboIn.value.trim();
    nbName.focus();
  }
});
nbCancelBtn.addEventListener('click', () => { newBuyerForm.hidden = true; });
nbUseBtn.addEventListener('click', () => {
  const nm = nbName.value.trim();
  const em = normalizeEmail(nbEmail.value);
  const ph = checkPhone(nbWa.value);
  if (nm.length < 2) { checkoutErr.textContent = 'Enter buyer name (2+ chars)'; return nbName.focus(); }
  if (ph.error) { checkoutErr.textContent = `WhatsApp: ${ph.error}`; return nbWa.focus(); }
  if (!EMAIL_RE.test(em)) { checkoutErr.textContent = 'Enter a valid email address'; return nbEmail.focus(); }
  checkoutErr.textContent = '';
  selectedBuyer = {
    type: 'new',
    name: nm,
    email: em,
    whatsapp: ph.e164,
    create_reg: nbCreateReg.checked,
  };
  nbName.value = '';
  nbWa.value = '';
  nbEmail.value = '';
  nbCreateReg.checked = false;
  newBuyerForm.hidden = true;
  renderBuyerBox();
  renderCart();
});

// ---------------- Cart & Auto-Determined Checkout Footer
function syncPhoneCartBar() {
  if (isDesktop() || activeMode !== 'merch' || phoneTab === 'live') {
    phoneCartBar.hidden = true;
    return;
  }
  const lines = cartLines();
  const qty = lines.reduce((s, l) => s + l.qty, 0);
  const total = lines.reduce((s, l) => s + l.lineTotal, 0);
  phoneCartLabel.textContent = `Cart (${qty}) · ${idr(total)}`;
  phoneCartBar.hidden = false;
}

phoneCartOpenBtn.addEventListener('click', () => appEl.classList.add('merch-drawer-open'));
closeMerchDrawerBtn.addEventListener('click', () => appEl.classList.remove('merch-drawer-open'));

function renderCart() {
  const lines = cartLines();
  const totalQty = lines.reduce((s, l) => s + l.qty, 0);
  const subtotal = lines.reduce((s, l) => s + l.lineTotal, 0);
  const kind = cartFulfillmentKind(lines);
  const isOnsitePos = kind === 'in_stock' && !forcePickupLater;

  cartQtyTotal.textContent = String(totalQty);
  cartTotalVal.textContent = idr(subtotal);

  if (!lines.length) {
    cartListEl.replaceChildren(h('div.dk-cart-empty', 'Tap any size pill on the left to add items to the cart.'));
  } else {
    cartListEl.replaceChildren(
      ...lines.map((l) =>
        h(
          'div.dk-cart-row',
          h(
            'div.dk-cart-info',
            h('span.dk-cart-title', l.product.name),
            h(
              'span.dk-cart-sub',
              h('span.dk-tag.dk-tag-mute', l.variant.label),
              h(`span.dk-tag.${l.fulfillmentMode === 'in_stock' ? 'dk-tag-teal' : 'dk-tag-orange'}`, l.fulfillmentMode === 'in_stock' ? 'In Stock' : 'Preorder'),
            ),
          ),
          h(
            'div.dk-cart-ctrl',
            h('button.dk-step-btn', { type: 'button', 'aria-label': 'Decrease qty', onclick: () => addToCart(l.variantId, -1) }, '−'),
            h('span.dk-step-qty', String(l.qty)),
            h('button.dk-step-btn', { type: 'button', 'aria-label': 'Increase qty', onclick: () => addToCart(l.variantId, 1) }, '+'),
            h('span.dk-cart-price', idr(l.lineTotal)),
            h('button.dk-step-btn', { type: 'button', 'aria-label': 'Remove item', onclick: () => addToCart(l.variantId, -l.qty) }, '×'),
          ),
        ),
      ),
    );
  }

  // Mixed cart callout
  if (kind === 'mixed' && lines.length) {
    const inNames = lines.filter((l) => l.fulfillmentMode === 'in_stock').map((l) => `${l.product.name} (${l.variant.label})`).join(', ');
    const preNames = lines.filter((l) => l.fulfillmentMode !== 'in_stock').map((l) => `${l.product.name} (${l.variant.label})`).join(', ');
    mixedCallout.textContent = `Mixed order — Hand over now: ${inNames}. Preorder pickup later: ${preNames}.`;
    mixedCallout.hidden = false;
  } else {
    mixedCallout.hidden = true;
  }

  // Auto-determine checkout mode controls
  preorderModeRow.hidden = isOnsitePos;
  payMethodRow.hidden = !isOnsitePos && preorderPayMode === 'hold';

  for (const b of preorderModeRow.querySelectorAll('.dk-seg-btn')) {
    b.setAttribute('aria-pressed', String(b.dataset.pm === preorderPayMode));
  }
  for (const b of payMethodRow.querySelectorAll('.dk-seg-btn')) {
    b.setAttribute('aria-pressed', String(b.dataset.method === payMethod));
  }

  if (!lines.length) {
    checkoutCta.disabled = true;
    checkoutCta.className = 'dk-btn dk-checkout-cta';
    checkoutCta.textContent = 'Add items to start';
    altPickupLink.hidden = true;
  } else if (isOnsitePos) {
    checkoutCta.disabled = false;
    checkoutCta.className = 'dk-btn dk-btn-teal dk-checkout-cta';
    checkoutCta.textContent = `Take Payment & Complete · ${idr(subtotal)}`;
    altPickupLink.hidden = false;
    altPickupLink.textContent = 'Mark Paid · Pickup Later instead';
  } else {
    checkoutCta.disabled = false;
    checkoutCta.className = 'dk-btn dk-btn-orange dk-checkout-cta';
    checkoutCta.textContent =
      preorderPayMode === 'hold'
        ? `Hold 24h Preorder · ${idr(subtotal)}`
        : `Review & Confirm Preorder · ${idr(subtotal)}`;
    altPickupLink.hidden = kind !== 'in_stock';
    if (kind === 'in_stock') altPickupLink.textContent = 'Switch back to On-Site Hand Over';
  }

  renderBuyerBox();
  syncPhoneCartBar();
}

for (const b of preorderModeRow.querySelectorAll('.dk-seg-btn')) {
  b.addEventListener('click', () => {
    preorderPayMode = b.dataset.pm;
    renderCart();
  });
}
for (const b of payMethodRow.querySelectorAll('.dk-seg-btn')) {
  b.addEventListener('click', () => {
    payMethod = b.dataset.method;
    renderCart();
  });
}
altPickupLink.addEventListener('click', () => {
  forcePickupLater = !forcePickupLater;
  if (forcePickupLater && selectedBuyer?.type === 'quick_pos') selectedBuyer = null;
  renderCart();
});

function renderRecentOrders() {
  recentOrdersCnt.textContent = String(recentOrders.length);
  if (!recentOrders.length) {
    recentOrdersList.replaceChildren(h('div.dk-empty', 'No booth orders yet.'));
    return;
  }
  recentOrdersList.replaceChildren(
    ...recentOrders.slice(0, 15).map((o) =>
      h(
        'button.dk-recent-row',
        {
          type: 'button',
          onclick: () => openReceiptSheet({
            id: o.id,
            status: o.status,
            mode: o.onsite ? 'onsite' : o.status === 'pending' ? 'hold' : 'paid',
            subtotal: o.subtotal,
            buyerName: o.name,
            itemsSummary: o.items_summary,
          }),
        },
        h('div', h('strong', `${o.id} · ${o.name}`), h('div.dk-mute.dk-xs', o.items_summary || '')),
        h('div', { style: { textAlign: 'right' } }, h('strong', idr(o.subtotal)), h('div.dk-xs.dk-teal', o.onsite ? 'POS' : o.status)),
      ),
    ),
  );
}

function openReceiptSheet(r) {
  lastReceipt = r;
  const isOnsite = r.mode === 'onsite' || r.status === 'collected';
  const isHold = r.mode === 'hold' || r.status === 'pending';
  receiptBadge.textContent = isOnsite ? 'COMPLETED · ON-SITE' : isHold ? 'PREORDER · HOLD (24H)' : 'PREORDER · PAID';
  receiptBadge.className = 'dk-tag ' + (isOnsite ? 'dk-tag-teal' : isHold ? 'dk-tag-gold' : 'dk-tag-orange');
  receiptId.textContent = r.id;
  receiptTitle.textContent = r.buyerName || 'Guest';

  const bodyNodes = [
    h('div', h('strong', idr(r.subtotal)), r.method ? h('span.dk-mute', ` · ${String(r.method).toUpperCase()}`) : null),
  ];
  if (r.itemsSummary) bodyNodes.push(h('div.dk-mute.dk-xs', r.itemsSummary));

  if (!isOnsite && r.ticket_url) {
    const token = r.ticket_url.replace(/^\/o\//, '');
    bodyNodes.push(
      h(
        'div.dk-receipt-qr',
        h('img', { src: `/qr/o/${token}.png`, alt: 'Pickup QR' }),
        h('span.dk-xs', `Pickup Ticket · ${r.id}`),
      ),
    );
  }
  if (r.order_url) {
    bodyNodes.push(h('a.dk-btn.dk-btn-xs', { href: r.order_url, target: '_blank', rel: 'noopener' }, 'Open Order Page →'));
  }
  receiptBody.replaceChildren(...bodyNodes);

  if (r.whatsapp) {
    const msg = isOnsite
      ? `Hi ${r.buyerName}! Thanks for your AbbaYouth merch purchase (${r.id}, ${idr(r.subtotal)}).`
      : `Hi ${r.buyerName}! Here is your AbbaYouth merch order ${r.id} (${idr(r.subtotal)}): ${location.origin}${r.order_url || ''}`;
    receiptWaBtn.href = waLink(r.whatsapp, msg);
    receiptWaBtn.hidden = false;
  } else {
    receiptWaBtn.hidden = true;
  }

  receiptModal.hidden = false;
  receiptNewBtn.focus();
}

receiptNewBtn.addEventListener('click', () => {
  receiptModal.hidden = true;
});
receiptModal.addEventListener('click', (e) => {
  if (e.target === receiptModal) receiptModal.hidden = true;
});

checkoutCta.addEventListener('click', () => {
  const lines = cartLines();
  if (!lines.length) return;
  const kind = cartFulfillmentKind(lines);
  const isOnsitePos = kind === 'in_stock' && !forcePickupLater;
  const mode = isOnsitePos ? 'onsite' : preorderPayMode;
  const method = mode === 'hold' ? null : payMethod;

  // Validate buyer
  let buyerPayload = selectedBuyer;
  if (!buyerPayload) {
    if (mode === 'onsite') {
      buyerPayload = { type: 'quick_pos', name: 'Walk-in Guest', email: '', whatsapp: '', quick_pos: true };
      selectedBuyer = buyerPayload;
      renderBuyerBox();
    } else {
      checkoutErr.textContent = 'Select a registered guest or click + New Buyer first.';
      buyerComboIn.focus();
      return;
    }
  }
  if (mode !== 'onsite' && buyerPayload.type === 'quick_pos') {
    checkoutErr.textContent = 'Preorders require a buyer with email and WhatsApp.';
    return;
  }
  checkoutErr.textContent = '';

  const subtotal = lines.reduce((s, l) => s + l.lineTotal, 0);
  const summaryEl = h(
    'div',
    { style: { display: 'flex', flexDirection: 'column', gap: '6px' } },
    h('div', h('span.dk-mute', 'Buyer: '), h('strong', buyerPayload.name)),
    h(
      'div',
      h('span.dk-mute', 'Mode: '),
      h(
        'strong',
        mode === 'onsite'
          ? `On-Site POS (${String(method).toUpperCase()}) · Hand Over Now`
          : mode === 'paid'
            ? `Preorder Paid (${String(method).toUpperCase()})`
            : 'Preorder Hold (24h)',
      ),
    ),
    h(
      'ul',
      { style: { margin: '4px 0', paddingLeft: '18px' } },
      ...lines.map((l) => h('li', `${l.product.name} (${l.variant.label}) ×${l.qty} — ${idr(l.lineTotal)}`)),
    ),
    h('div', { style: { fontSize: '16px', fontWeight: 700, paddingTop: '4px', borderTop: '1px solid var(--line)' } }, `Total: ${idr(subtotal)}`),
  );

  openConfirmModal({
    title: mode === 'onsite' ? 'Complete On-Site Sale?' : 'Confirm Preorder?',
    bodyEl: summaryEl,
    okLabel: mode === 'onsite' ? 'Complete Sale (Enter)' : 'Confirm Preorder (Enter)',
    okClass: mode === 'onsite' ? 'dk-btn-teal' : 'dk-btn-orange',
    onConfirm: async () => {
      if (merchSubmitting) return;
      merchSubmitting = true;
      try {
        const res = await api('/api/admin/preorder/create', {
          method: 'POST',
          body: {
            buyer: {
              reg_id: buyerPayload.reg_id || undefined,
              name: buyerPayload.name,
              email: buyerPayload.email || '',
              whatsapp: buyerPayload.whatsapp || '',
              create_reg: !!buyerPayload.create_reg,
              quick_pos: buyerPayload.type === 'quick_pos',
            },
            items: lines.map((l) => ({ variant_id: l.variantId, qty: l.qty })),
            mode,
            method,
          },
        });
        beep(true);
        const itemsSummary = lines.map((l) => `${l.product.name} (${l.variant.label}) x${l.qty}`).join(', ');
        // Decrement local variant stock immediately
        for (const l of lines) {
          l.variant.available = Math.max(0, Number(l.variant.available || 0) - l.qty);
        }
        todayBooth.count += 1;
        todayBooth.revenue += Number(res.subtotal || subtotal);
        recentOrders.unshift({
          id: res.id,
          name: buyerPayload.name,
          status: res.status,
          subtotal: res.subtotal,
          created_at: Date.now(),
          onsite: mode === 'onsite',
          items_summary: itemsSummary,
        });
        cart.clear();
        selectedBuyer = null;
        forcePickupLater = false;
        appEl.classList.remove('merch-drawer-open');
        syncHeaderStats();
        renderPosGrid();
        renderBuyerBox();
        renderCart();
        renderRecentOrders();
        pollActivity({ silent: true });

        openReceiptSheet({
          id: res.id,
          status: res.status,
          mode,
          method,
          subtotal: res.subtotal,
          buyerName: buyerPayload.name,
          whatsapp: buyerPayload.whatsapp,
          itemsSummary,
          ticket_url: res.ticket_url,
          order_url: res.order_url,
        });
      } catch (err) {
        if (err?.status === 409) {
          checkoutErr.textContent = err.message || 'Not enough stock left — refreshing stock…';
          loadMerchData().catch(() => {});
        }
        throw err;
      } finally {
        merchSubmitting = false;
      }
    },
  });
});

// ---------------- Global Keyboard Shortcuts & KeyUp Anti-Double-Fire Guard
window.addEventListener('keyup', (e) => {
  if (e.key === 'Enter') {
    modalWaitKeyUp = false;
    walkinWaitKeyUp = false;
  }
});

window.addEventListener('keydown', (e) => {
  // Confirm Modal Enter / Esc
  if (!confirmModal.hidden) {
    if (e.key === 'Escape') {
      e.preventDefault();
      closeConfirmModal();
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (!modalWaitKeyUp && !e.repeat) runConfirmModal();
    }
    return;
  }
  if (!receiptModal.hidden) {
    if (e.key === 'Escape' || e.key === 'Enter') {
      e.preventDefault();
      receiptModal.hidden = true;
    }
    return;
  }
  if (!qrModal.hidden && e.key === 'Escape') {
    qrModal.hidden = true;
    return;
  }
  if (!fieldsModal.hidden && e.key === 'Escape') {
    fieldsModal.hidden = true;
    return;
  }

  // Inline Walk-In Confirm Bar Enter / Esc
  if (walkinConfirmOpen) {
    if (e.key === 'Escape') {
      e.preventDefault();
      closeWalkinConfirm();
      focusWalkinField('name');
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      if (!walkinWaitKeyUp && !e.repeat) submitWalkin();
      return;
    }
  }

  // Alt+W -> Bridge search query to Walk-In Name
  if (e.altKey && e.key.toLowerCase() === 'w' && CAN_DOOR) {
    e.preventDefault();
    if (activeMode !== 'door') setMode('door');
    triggerWalkinBridge();
    return;
  }

  // Alt+R -> Clear Walk-In form
  if (e.altKey && e.key.toLowerCase() === 'r' && CAN_DOOR && activeMode === 'door') {
    e.preventDefault();
    clearWalkinForm();
    return;
  }

  // "/" or Ctrl+K -> focus unified search
  const tag = document.activeElement?.tagName;
  const inInput = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
  if ((e.key === '/' && !inInput) || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k')) {
    e.preventDefault();
    if (activeMode === 'door') {
      guestSearchIn.focus();
      guestSearchIn.select();
    } else {
      merchSearchIn.focus();
      merchSearchIn.select();
    }
  }
});

// ---------------- Boot & Refresh
async function loadDoorData() {
  if (!CAN_DOOR) return;
  const [gRes, wRes] = await Promise.all([
    api('/api/scan/guests'),
    api('/api/admin/walkin/boot'),
  ]);
  guests = Array.isArray(gRes.guests) ? gRes.guests : [];
  rebuildGuestMap();
  if (gRes.tally) tally = gRes.tally;
  if (typeof gRes.my_today === 'number') myToday = gRes.my_today;
  if (typeof gRes.today_walkins === 'number') todayWalkins = gRes.today_walkins;
  else if (typeof wRes.today_walkins === 'number') todayWalkins = wRes.today_walkins;

  formDef = wRes.form?.questions ? wRes.form : wRes.form?.definition || { questions: [] };
  skipIds = new Set(Array.isArray(wRes.skip_ids) ? wRes.skip_ids : []);

  renderGuests();
  renderWalkinForm();
}

async function loadMerchData() {
  if (!CAN_SHOP) return;
  const b = await api('/api/admin/preorder/boot');
  drops = Array.isArray(b.drops) ? b.drops : [];
  attendees = Array.isArray(b.attendees) ? b.attendees : [];
  recentOrders = Array.isArray(b.recent) ? b.recent : [];
  fulfillment = b.fulfillment || { default: 'preorder', products: {} };
  if (b.today_booth) todayBooth = b.today_booth;
  rebuildVariantIndex();
  renderDropFilters();
  renderPosGrid();
  renderBuyerBox();
  renderCart();
  renderRecentOrders();
}

async function refreshAll({ showSpin = false } = {}) {
  if (showSpin) refreshAllBtn.classList.add('spinning');
  try {
    await Promise.all([loadDoorData(), loadMerchData(), pollActivity({ silent: true })]);
    syncHeaderStats();
  } catch (err) {
    if (!handleApiErr(err)) showToast(err.message || 'Refresh failed');
  } finally {
    refreshAllBtn.classList.remove('spinning');
  }
}

refreshAllBtn.addEventListener('click', () => refreshAll({ showSpin: true }));

document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    pauseCamLoop();
  } else {
    if (isCamActiveView() && camStream) resumeCamLoop();
    pollActivity({ silent: true });
  }
});

window.addEventListener('online', () => {
  setLiveConnectionState(true);
  flushOfflineQueue();
  pollActivity({ silent: true });
});
window.addEventListener('offline', () => {
  setLiveConnectionState(false);
});

window.addEventListener('resize', () => {
  syncModeUI();
});

// Permission-aware chrome setup
modeDoorBtn.hidden = !CAN_DOOR;
modeMerchBtn.hidden = !CAN_SHOP;
studioLink.hidden = !IS_ADMIN;
if (deskClearLogBtn) deskClearLogBtn.hidden = !CAN_CLEAR_LOG;
for (const b of document.querySelectorAll('#phoneTabs .dk-ptab')) {
  const t = b.dataset.ptab;
  if ((t === 'scan' || t === 'guests' || t === 'walkin') && !CAN_DOOR) b.hidden = true;
  if (t === 'merch' && !CAN_SHOP) b.hidden = true;
  if (t === 'live' && !CAN_DOOR && !CAN_SHOP) b.hidden = true;
}

// Initial boot
syncModeUI();
if (!isDesktop()) setPhoneTab(phoneTab, { fromMode: true });
refreshAll().then(() => {
  startPolling();
});
