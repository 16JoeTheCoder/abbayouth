// AbbaYouth /desk — Unified Event Operations Hub (Door + Walk-In + Merch Booth POS/Preorder + Live Feed)
import { $, h, api, beep, store, pageData } from './lib.js';
import {
  live,
  visible,
  labelFor,
  check,
  checkAll,
  isChoice,
  optionsOf,
  answerText,
  normalizeEmail,
  OTHER,
  otherKey,
} from './shared/form.js';
import { checkPhone, formatPhone, waLink } from './shared/phone.js';
import { leadPhoto, coloursOf, colourOf, sizeOf, src as tgSrc } from './tg/looks.js';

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
const K_COLLAPSE_L = 'ditl.desk.col_left';
const K_COLLAPSE_R = 'ditl.desk.col_right';
const K_COLLAPSE_H = 'ditl.desk.col_hist';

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
const openLeftBtn = $('#openLeftBtn');
const collapseLeftBtn = $('#collapseLeftBtn');
const openRightBtn = $('#openRightBtn');
const collapseRightBtn = $('#collapseRightBtn');
const toggleLeftFromCenter = $('#toggleLeftFromCenter');
const toggleRightFromCenter = $('#toggleRightFromCenter');
const railLeftCnt = $('#railLeftCnt');
const railRightCnt = $('#railRightCnt');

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
const walkinBarFill = $('#walkinBarFill');
const walkinTrail = $('#walkinTrail');
const walkinBackBtn = $('#walkinBackBtn');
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

// Merch Mode (Focused Per-Person Wizard + Collapsible Purchase Log)
const merchStageFulBadge = $('#merchStageFulBadge');
const merchResetBtn = $('#merchResetBtn');
const toggleHistoryFromMerch = $('#toggleHistoryFromMerch');
const openHistoryBtn = $('#openHistoryBtn');
const collapseHistoryBtn = $('#collapseHistoryBtn');
const railHistCnt = $('#railHistCnt');
const merchStepper = $('#merchStepper');
const merchLockedBar = $('#merchLockedBar');
const merchLockedName = $('#merchLockedName');
const merchLockedMeta = $('#merchLockedMeta');
const merchJumpCartBtn = $('#merchJumpCartBtn');
const merchJumpCartCnt = $('#merchJumpCartCnt');
const merchChangePersonBtn = $('#merchChangePersonBtn');
const merchStageEl = $('#merchStage');
const merchBackBtn = $('#merchBackBtn');
const checkoutErr = $('#checkoutErr');
const merchOpenHistPhoneBtn = $('#merchOpenHistPhoneBtn');
const merchPhoneHistCnt = $('#merchPhoneHistCnt');
const recentOrdersCnt = $('#recentOrdersCnt');
const histTodayOrders = $('#histTodayOrders');
const histTodayRev = $('#histTodayRev');
const recentOrdersList = $('#recentOrdersList');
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

// Walk-in state (one-question-at-a-time wizard)
let formDef = { questions: [] };
let skipIds = new Set();
let walkinAnswers = {};
let walkinDateDrafts = {}; // qid -> raw DD/MM/YYYY text while typing
let walkinErrors = {};
let walkinStepIdx = 0;
let walkinConfirmOpen = false;
let walkinWaitKeyUp = false;
let walkinUnlockTimer = 0;
let walkinSubmitting = false;
let lastWalkinPass = null;
let lastDupExisting = null;
let activeWalkinQid = null;

// Collapsible side panels (desktop Door & Walk-In)
let leftCollapsed = store.get(K_COLLAPSE_L, false) === true;
let rightCollapsed = store.get(K_COLLAPSE_R, false) === true;

// Live feed & offline queue state
let activityEvents = [];
let liveFilter = 'all';
let todayMerch = { count: 0, revenue: 0 };
let pollTimer = null;
let deskFlushing = false;

// Merch state (Focused Per-Person Wizard — To God Be The Glory drop only)
let drops = [];
let attendees = [];
let recentOrders = [];
let fulfillment = { default: 'preorder', products: {} };
let todayBooth = { count: 0, revenue: 0, onsite_count: 0, preorder_count: 0 };
let variantIndex = new Map();
const cart = new Map(); // String(variantId) -> qty
let merchStep = 1; // 1 Person | 2 Merch | 3 Color | 4 Size | 5 Confirm | 6 Done
let merchPersonQuery = '';
let merchShowNewBuyer = false;
let merchNbDraft = { name: '', whatsapp: '', email: '', create_reg: false };
let selectedBuyer = null; // { type: 'reg'|'new'|'quick_pos', reg_id?, name, email, whatsapp, code?, create_reg?, quick_pos? }
let selectedProductId = null;
let selectedColorKey = null;
let preorderPayMode = 'paid'; // 'paid' | 'hold'
let payMethod = 'qris'; // 'qris' | 'cash'
let forcePickupLater = false;
let merchSubmitting = false;
let lastReceipt = null;
let histCollapsed = store.get(K_COLLAPSE_H, false) === true;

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
function focusedDrop() {
  return drops.find((d) => d.slug === 'tgbtg' || /to god be the glory/i.test(d.name || '')) || drops[0] || null;
}

function focusedProducts() {
  const d = focusedDrop();
  return d ? (d.products || []) : [];
}

function computeBoothSummary() {
  const prods = focusedProducts();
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
  if (railLeftCnt) railLeftCnt.textContent = String(Math.max(0, tally.total - tally.in));
  if (railRightCnt) railRightCnt.textContent = String(activityEvents.length);

  statBoothRev.textContent = idr(todayBooth.revenue);
  statBoothOrders.textContent = String(todayBooth.count);
  if (histTodayOrders) histTodayOrders.textContent = String(todayBooth.count);
  if (histTodayRev) histTodayRev.textContent = idr(todayBooth.revenue);

  const summary = computeBoothSummary();
  const label = summary === 'in_stock' ? 'IN STOCK · POS' : summary === 'mixed' ? 'MIXED' : 'PREORDER';
  for (const el of [modeMerchBadge, statFulPill, merchStageFulBadge]) {
    if (!el) continue;
    el.textContent = label;
    el.classList.toggle('is-stock', summary === 'in_stock');
    el.classList.toggle('is-mixed', summary === 'mixed');
  }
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
}

function setMode(next) {
  if (next === 'door' && !CAN_DOOR) next = 'merch';
  if (next === 'merch' && !CAN_SHOP) next = 'door';
  activeMode = next;
  if (next === 'merch') {
    if (location.hash !== '#merch') history.replaceState(null, '', '#merch');
    if (!isDesktop()) setPhoneTab('merch', { fromMode: true });
  } else {
    if (location.hash === '#merch') history.replaceState(null, '', location.pathname);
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
      if (location.hash === '#merch') history.replaceState(null, '', location.pathname);
    }
  }
  appEl.classList.remove('merch-drawer-open');
  syncModeUI();
}

function syncSidePanels() {
  doorView.classList.toggle('left-collapsed', leftCollapsed);
  doorView.classList.toggle('right-collapsed', rightCollapsed);
  if (toggleLeftFromCenter) {
    toggleLeftFromCenter.textContent = leftCollapsed ? '› Guests' : '‹ Guests';
    toggleLeftFromCenter.setAttribute('aria-pressed', String(!leftCollapsed));
  }
  if (toggleRightFromCenter) {
    toggleRightFromCenter.textContent = rightCollapsed ? 'Live ‹' : 'Live ›';
    toggleRightFromCenter.setAttribute('aria-pressed', String(!rightCollapsed));
  }
}

function setLeftCollapsed(val) {
  leftCollapsed = !!val;
  store.set(K_COLLAPSE_L, leftCollapsed);
  syncSidePanels();
}

function setRightCollapsed(val) {
  rightCollapsed = !!val;
  store.set(K_COLLAPSE_R, rightCollapsed);
  syncSidePanels();
}

collapseLeftBtn?.addEventListener('click', () => setLeftCollapsed(true));
openLeftBtn?.addEventListener('click', () => setLeftCollapsed(false));
toggleLeftFromCenter?.addEventListener('click', () => setLeftCollapsed(!leftCollapsed));
collapseRightBtn?.addEventListener('click', () => setRightCollapsed(true));
openRightBtn?.addEventListener('click', () => setRightCollapsed(false));
toggleRightFromCenter?.addEventListener('click', () => setRightCollapsed(!rightCollapsed));
syncSidePanels();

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
  walkinStepIdx = 0;
  closeWalkinConfirm();
  if (name.length >= 2 && !CODE_RE.test(name)) {
    walkinAnswers.name = name;
    walkinStepIdx = 1; // name filled -> jump straight to question 2 (birthday)
  }
  renderWalkinForm({ autoFocus: true });
  if (!isDesktop()) setPhoneTab('walkin');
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

// ---------------- Door Column 2: One-Question-at-a-Time Rapid-Fire Walk-In Desk
function activeWalkinDef() {
  return {
    ...formDef,
    questions: (formDef.questions || []).filter((q) => !q.retired && (q.core || !skipIds.has(q.id))),
  };
}

function visibleWalkinQuestions() {
  return visible(activeWalkinDef(), walkinAnswers);
}

// DD/MM/YYYY helpers (stores ISO YYYY-MM-DD in walkinAnswers for shared/form.js + backend compatibility)
function formatDmyDigits(raw) {
  const digits = String(raw || '').replace(/\D/g, '').slice(0, 8);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
}

function dmyToIso(dmy) {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(String(dmy || '').trim());
  if (!m) return null;
  return `${m[3]}-${m[2]}-${m[1]}`;
}

function isoToDmy(val) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(val || '').trim());
  if (!m) return String(val || '');
  return `${m[3]}/${m[2]}/${m[1]}`;
}

function smartPlaceholder(q) {
  if (q.core === 'name' || q.id === 'name') return 'Full name';
  if (q.core === 'whatsapp' || q.type === 'phone') return '0812 3456 7890';
  if (q.core === 'email' || q.type === 'email') return 'name@email.com';
  if (q.id === 'place') return 'School / Uni / Work';
  if (q.type === 'date') return 'DD/MM/YYYY';
  return q.placeholder || 'Type answer…';
}

function formatWalkinDisplay(q) {
  if (q.type === 'date') return isoToDmy(walkinAnswers[q.id] || '');
  if (q.type === 'phone' || q.core === 'whatsapp') return formatPhone(walkinAnswers[q.id] || '');
  return answerText(q, walkinAnswers);
}

function focusCurrentWalkinStep() {
  setTimeout(() => {
    const otherInp = walkinForm.querySelector('[data-other-input="1"]');
    const primary = walkinForm.querySelector('[data-step-focus="1"]');
    const target = otherInp || primary;
    if (target) {
      target.focus();
      if (target.tagName === 'INPUT') {
        try { target.setSelectionRange(target.value.length, target.value.length); } catch {}
      }
    }
  }, 15);
}

function goToWalkinStep(idx, { autoFocus = true } = {}) {
  const qs = visibleWalkinQuestions();
  if (!qs.length) return;
  closeWalkinConfirm();
  walkinStepIdx = Math.max(0, Math.min(qs.length - 1, idx));
  renderWalkinForm({ autoFocus });
}

function stepBackWalkin() {
  if (walkinConfirmOpen) {
    closeWalkinConfirm();
    renderWalkinForm({ autoFocus: true });
    return;
  }
  if (walkinStepIdx > 0) {
    walkinStepIdx -= 1;
    walkinErr.textContent = '';
    renderWalkinForm({ autoFocus: true });
  }
}

function stepNextWalkin() {
  const qs = visibleWalkinQuestions();
  if (!qs.length) return;
  const q = qs[Math.min(walkinStepIdx, qs.length - 1)];
  const r = check(q, walkinAnswers[q.id], walkinAnswers[otherKey(q.id)]);
  if (r.error) {
    const msg = q.type === 'date' ? 'Enter a valid birthday as DD/MM/YYYY' : r.error;
    walkinErrors[q.id] = msg;
    walkinErr.textContent = msg;
    renderWalkinForm({ autoFocus: true });
    return;
  }
  delete walkinErrors[q.id];
  walkinErr.textContent = '';

  const nextQs = visibleWalkinQuestions();
  const curIdx = nextQs.findIndex((x) => x.id === q.id);
  if (curIdx >= 0 && curIdx < nextQs.length - 1) {
    walkinStepIdx = curIdx + 1;
    renderWalkinForm({ autoFocus: true });
  } else {
    openWalkinConfirm();
  }
}

function renderWalkinForm({ autoFocus = false } = {}) {
  const qs = visibleWalkinQuestions();
  if (!qs.length) {
    walkinForm.replaceChildren(h('div.dk-empty', 'Loading registration questions…'));
    return;
  }
  if (walkinStepIdx >= qs.length) walkinStepIdx = qs.length - 1;
  if (walkinStepIdx < 0) walkinStepIdx = 0;

  // Progress bar & clickable answered trail
  const pct = walkinConfirmOpen ? 100 : Math.round(((walkinStepIdx + 1) / qs.length) * 100);
  if (walkinBarFill) walkinBarFill.style.width = `${pct}%`;

  if (walkinTrail) {
    const pills = qs
      .map((q, idx) => {
        const disp = formatWalkinDisplay(q);
        const isCur = !walkinConfirmOpen && idx === walkinStepIdx;
        if (!disp && !isCur) return null;
        return h(
          'button.dk-trail-pill' + (isCur ? '.is-active' : ''),
          {
            type: 'button',
            title: `Jump to ${labelFor(q, walkinAnswers)}`,
            onclick: () => goToWalkinStep(idx, { autoFocus: true }),
          },
          h('span', `${idx + 1}.`),
          h('strong', disp || labelFor(q, walkinAnswers)),
        );
      })
      .filter(Boolean);
    walkinTrail.replaceChildren(...pills);
  }

  // Review summary card when confirm bar is open
  if (walkinConfirmOpen) {
    const rows = qs.map((q, idx) =>
      h(
        'div.dk-review-row',
        { onclick: () => goToWalkinStep(idx, { autoFocus: true }) },
        h('span.dk-review-k', labelFor(q, walkinAnswers)),
        h('strong.dk-review-v', formatWalkinDisplay(q) || '—'),
      ),
    );
    walkinForm.replaceChildren(
      h(
        'div.dk-step-card',
        h('div.dk-step-kicker', h('span', 'Ready to submit'), h('span.dk-mute', 'Click any row to edit')),
        h('h3.dk-step-q', 'Review & Confirm Walk-In'),
        h('div.dk-review-card', ...rows),
      ),
    );
    return;
  }

  const q = qs[walkinStepIdx];
  activeWalkinQid = q.id;
  const lbl = labelFor(q, walkinAnswers);
  const err = walkinErrors[q.id] || '';
  const isLast = walkinStepIdx === qs.length - 1;

  if (walkinBackBtn) walkinBackBtn.hidden = walkinStepIdx === 0;
  if (walkinReviewBtn) {
    walkinReviewBtn.textContent = isLast
      ? (autoCheckInCb.checked ? 'Review & Check In →' : 'Review & Register →')
      : 'Next →';
  }

  let controlNode;
  let extraNode = null;
  let hintText = 'Press Enter to continue';

  if (isChoice(q)) {
    const opts = [...optionsOf(q), ...(q.other ? [{ value: OTHER, label: 'Other' }] : [])];
    const multi = q.type === 'multi';
    const cur = walkinAnswers[q.id];
    const selected = (val) => (multi ? Array.isArray(cur) && cur.includes(val) : cur === val);
    hintText = multi ? 'Press 1–9 to toggle · Enter to continue' : 'Press 1–9 or tap an option to continue';

    controlNode = h(
      'div.dk-chips',
      {
        tabindex: 0,
        'data-qid': q.id,
        'data-step-focus': '1',
        onkeydown: (e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            stepNextWalkin();
            return;
          }
          if (/^[1-9]$/.test(e.key)) {
            const i = Number(e.key) - 1;
            if (i < opts.length) {
              e.preventDefault();
              e.stopPropagation();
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

    if (q.other && selected(OTHER)) {
      const ok = otherKey(q.id);
      extraNode = h('input.dk-step-input', {
        type: 'text',
        'data-other-input': '1',
        placeholder: 'Please specify…',
        value: walkinAnswers[ok] || '',
        oninput: (e) => {
          walkinAnswers[ok] = e.target.value;
          delete walkinErrors[q.id];
          walkinErr.textContent = '';
        },
        onkeydown: (e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            stepNextWalkin();
          }
        },
      });
    }
  } else if (q.type === 'date') {
    hintText = 'Type 8 digits — format DD/MM/YYYY (e.g. 19/12/2006) · Enter to continue';
    const displayVal = walkinDateDrafts[q.id] ?? isoToDmy(walkinAnswers[q.id] || '');
    controlNode = h('input.dk-step-input.is-date', {
      type: 'text',
      inputmode: 'numeric',
      maxlength: 10,
      autocomplete: 'off',
      'data-qid': q.id,
      'data-step-focus': '1',
      placeholder: 'DD/MM/YYYY',
      value: displayVal,
      oninput: (e) => {
        const formatted = formatDmyDigits(e.target.value);
        e.target.value = formatted;
        walkinDateDrafts[q.id] = formatted;
        const iso = dmyToIso(formatted);
        walkinAnswers[q.id] = iso || formatted;
        if (walkinErrors[q.id]) {
          delete walkinErrors[q.id];
          const errEl = walkinForm.querySelector('.dk-field-err');
          if (errEl) errEl.textContent = '';
        }
        walkinErr.textContent = '';
      },
      onkeydown: (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          stepNextWalkin();
        }
      },
    });
  } else {
    const inputType = q.type === 'email' ? 'email' : q.type === 'phone' ? 'tel' : 'text';
    controlNode = h('input.dk-step-input', {
      type: inputType,
      'data-qid': q.id,
      'data-step-focus': '1',
      placeholder: smartPlaceholder(q),
      value: walkinAnswers[q.id] || '',
      oninput: (e) => {
        walkinAnswers[q.id] = e.target.value;
        if (walkinErrors[q.id]) {
          delete walkinErrors[q.id];
          const errEl = walkinForm.querySelector('.dk-field-err');
          if (errEl) errEl.textContent = '';
        }
        walkinErr.textContent = '';
      },
      onkeydown: (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          stepNextWalkin();
        }
      },
    });
  }

  walkinForm.replaceChildren(
    h(
      'div.dk-step-card',
      h(
        'div.dk-step-kicker',
        h('span', `Question ${walkinStepIdx + 1} of ${qs.length}`),
        q.type === 'date' ? h('span.dk-mute', 'DD / MM / YYYY') : isChoice(q) ? h('span.dk-mute', 'Keys 1–9') : null,
      ),
      h('h3.dk-step-q', lbl, q.required || q.core ? h('span.req', ' *') : null),
      controlNode,
      extraNode,
      h('div.dk-field-err', err),
      h('div.dk-step-hint', hintText),
    ),
  );

  if (autoFocus) focusCurrentWalkinStep();
}

function pickChoice(q, val, multi) {
  if (multi) {
    const cur = Array.isArray(walkinAnswers[q.id]) ? [...walkinAnswers[q.id]] : [];
    const i = cur.indexOf(val);
    if (i >= 0) cur.splice(i, 1);
    else cur.push(val);
    walkinAnswers[q.id] = cur;
    delete walkinErrors[q.id];
    walkinErr.textContent = '';
    renderWalkinForm({ autoFocus: true });
    return;
  }
  walkinAnswers[q.id] = val;
  delete walkinErrors[q.id];
  walkinErr.textContent = '';
  if (val === OTHER) {
    renderWalkinForm({ autoFocus: true });
    return;
  }
  // Auto-advance immediately on single-choice pick
  const qs = visibleWalkinQuestions();
  const curIdx = qs.findIndex((x) => x.id === q.id);
  if (curIdx >= 0 && curIdx < qs.length - 1) {
    walkinStepIdx = curIdx + 1;
    renderWalkinForm({ autoFocus: true });
  } else {
    openWalkinConfirm();
  }
}

function validateWalkin() {
  const def = activeWalkinDef();
  const { answers: cleanAnswers, errors: errs } = checkAll(def, walkinAnswers);
  walkinErrors = errs;
  if (Object.keys(errs).length) {
    const firstId = Object.keys(errs)[0];
    const qs = visibleWalkinQuestions();
    const errIdx = qs.findIndex((q) => q.id === firstId);
    if (errIdx >= 0) walkinStepIdx = errIdx;
    walkinErr.textContent = errs[firstId];
    renderWalkinForm({ autoFocus: true });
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
  renderWalkinForm({ autoFocus: false });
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
  walkinDateDrafts = {};
  walkinErrors = {};
  walkinStepIdx = 0;
  walkinErr.textContent = '';
  walkinDupBanner.hidden = true;
  lastDupExisting = null;
  if (!keepPassStrip) lastPassStrip.hidden = true;
  closeWalkinConfirm();
  renderWalkinForm({ autoFocus: true });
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

walkinReviewBtn.addEventListener('click', stepNextWalkin);
walkinBackBtn?.addEventListener('click', stepBackWalkin);
autoCheckInCb.addEventListener('change', () => renderWalkinForm({ autoFocus: false }));
walkinEditBtn.addEventListener('click', () => {
  closeWalkinConfirm();
  renderWalkinForm({ autoFocus: true });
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

// ---------------- Mode 2: Focused Per-Person Merch Wizard (To God Be The Glory drop only)
function syncHistoryPanel() {
  merchView.classList.toggle('hist-collapsed', histCollapsed);
  if (toggleHistoryFromMerch) {
    toggleHistoryFromMerch.textContent = histCollapsed ? 'History ‹' : 'History ›';
    toggleHistoryFromMerch.setAttribute('aria-pressed', String(!histCollapsed));
  }
}

function setHistCollapsed(val) {
  histCollapsed = !!val;
  store.set(K_COLLAPSE_H, histCollapsed);
  syncHistoryPanel();
}

collapseHistoryBtn?.addEventListener('click', () => setHistCollapsed(true));
openHistoryBtn?.addEventListener('click', () => setHistCollapsed(false));
toggleHistoryFromMerch?.addEventListener('click', () => setHistCollapsed(!histCollapsed));
merchOpenHistPhoneBtn?.addEventListener('click', () => appEl.classList.add('merch-drawer-open'));
closeMerchDrawerBtn?.addEventListener('click', () => appEl.classList.remove('merch-drawer-open'));
syncHistoryPanel();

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

function photoUrlOf(photo, fallbackThumb = '') {
  if (!photo) return fallbackThumb || '';
  return tgSrc(photo, 640);
}

function productThumb(p) {
  if (p.thumb) return p.thumb;
  const ph = leadPhoto({ ...p, slug: p.slug || '' });
  return ph ? tgSrc(ph, 640) : '';
}

function colorThumb(p, colorObj) {
  if (colorObj?.photos?.length) return photoUrlOf(colorObj.photos[0]);
  return productThumb(p);
}

function variantAvail(v) {
  if (!v || v.in_stock === false || v.in_stock === 0) return 0;
  return v.unlimited ? 99 : Math.max(0, Number(v.available || 0));
}

function cartLines() {
  const out = [];
  for (const [vid, qty] of cart.entries()) {
    if (qty <= 0) continue;
    const entry = variantIndex.get(vid);
    if (!entry) continue;
    const fMode = entry.product.fulfillment_mode || 'preorder';
    const cKey = colourOf(entry.variant.label);
    const cObj = coloursOf(entry.product).find((c) => c.key === cKey);
    out.push({
      variantId: entry.variant.id,
      drop: entry.drop,
      product: entry.product,
      variant: entry.variant,
      colorName: cObj?.name || cKey || '',
      sizeLabel: sizeOf(entry.variant.label),
      thumb: colorThumb(entry.product, cObj),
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
  if (!entry) return false;
  const cur = cart.get(key) || 0;
  const avail = variantAvail(entry.variant);
  const next = Math.max(0, Math.min(avail, cur + delta));
  if (delta > 0 && cur >= avail) {
    showToast(`Only ${avail} left of ${entry.product.name} (${entry.variant.label})`);
    return false;
  }
  if (next === 0) cart.delete(key);
  else cart.set(key, next);
  forcePickupLater = false;
  return true;
}

function resetMerchOrder({ keepBuyer = false } = {}) {
  cart.clear();
  if (!keepBuyer) {
    selectedBuyer = null;
    merchPersonQuery = '';
    merchShowNewBuyer = false;
    merchNbDraft = { name: '', whatsapp: '', email: '', create_reg: false };
  }
  selectedProductId = null;
  selectedColorKey = null;
  forcePickupLater = false;
  lastReceipt = null;
  checkoutErr.textContent = '';
  merchStep = keepBuyer && selectedBuyer ? 2 : 1;
  renderMerchWizard();
}

merchResetBtn?.addEventListener('click', () => {
  resetMerchOrder({ keepBuyer: false });
  showToast('Order reset — ready for next person');
});

merchChangePersonBtn?.addEventListener('click', () => {
  merchStep = 1;
  merchShowNewBuyer = false;
  renderMerchWizard();
});

merchJumpCartBtn?.addEventListener('click', () => {
  if (cartLines().length) {
    merchStep = 5;
    renderMerchWizard();
  }
});

merchBackBtn?.addEventListener('click', () => {
  checkoutErr.textContent = '';
  if (merchStep === 6) {
    resetMerchOrder({ keepBuyer: false });
    return;
  }
  if (merchStep === 5) {
    merchStep = selectedProductId ? 4 : 2;
  } else if (merchStep === 4) {
    const p = focusedProducts().find((x) => x.id === selectedProductId);
    const cols = p ? coloursOf(p) : [];
    merchStep = cols.length > 1 ? 3 : 2;
  } else if (merchStep > 1) {
    merchStep -= 1;
  }
  renderMerchWizard();
});

async function updateFulfillment(payload, toastMsg) {
  try {
    const res = await api('/api/admin/preorder/fulfillment', { method: 'POST', body: payload });
    fulfillment = res.fulfillment || { default: 'preorder', products: {} };
    rebuildVariantIndex();
    if (selectedBuyer?.type === 'quick_pos' && cartFulfillmentKind() !== 'in_stock') {
      selectedBuyer = null;
      if (merchStep === 5) merchStep = 1;
    }
    forcePickupLater = false;
    syncHeaderStats();
    renderBoothStatusPopover();
    renderMerchWizard();
    if (toastMsg) showToast(toastMsg);
  } catch (err) {
    if (!handleApiErr(err)) showToast(err.message || 'Could not update booth status');
  }
}

function renderBoothStatusPopover() {
  const prods = focusedProducts();
  boothStatusPop.replaceChildren(
    h('div.dk-col-title-row', h('strong', 'Booth Fulfillment Status'), h('button.dk-btn.dk-btn-xs', { type: 'button', onclick: () => { boothStatusPop.hidden = true; boothStatusBtn.setAttribute('aria-expanded', 'false'); } }, '×')),
    h(
      'div.dk-seg-row',
      h('button.dk-btn.dk-btn-xs.dk-btn-teal', { type: 'button', onclick: () => updateFulfillment({ default: 'in_stock', products: {} }, 'Booth set to All In Stock · POS') }, 'All In Stock'),
      h('button.dk-btn.dk-btn-xs.dk-btn-orange', { type: 'button', onclick: () => updateFulfillment({ default: 'preorder', products: {} }, 'Booth set to All Preorder') }, 'All Preorder'),
    ),
    h(
      'div.dk-pop-list',
      ...prods.map((p) => {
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

// Wire clickable stepper pills
for (const btn of merchStepper?.querySelectorAll('.dk-mstep') || []) {
  btn.addEventListener('click', () => {
    const target = Number(btn.dataset.mstep);
    if (merchStep === 6) return;
    if (target === 1) {
      merchStep = 1;
      renderMerchWizard();
    } else if (target === 2 && selectedBuyer) {
      merchStep = 2;
      renderMerchWizard();
    } else if (target === 3 && selectedBuyer && selectedProductId) {
      merchStep = 3;
      renderMerchWizard();
    } else if (target === 4 && selectedBuyer && selectedProductId && selectedColorKey !== null) {
      merchStep = 4;
      renderMerchWizard();
    } else if (target === 5 && selectedBuyer && cartLines().length) {
      merchStep = 5;
      renderMerchWizard();
    }
  });
}

function syncMerchChrome() {
  const lines = cartLines();
  const qty = lines.reduce((s, l) => s + l.qty, 0);

  // Locked person bar
  if (selectedBuyer && merchStep > 1 && merchStep < 6) {
    merchLockedBar.hidden = false;
    merchLockedName.textContent = selectedBuyer.name;
    merchLockedMeta.textContent =
      selectedBuyer.type === 'quick_pos'
        ? 'Quick POS · Walk-In'
        : [selectedBuyer.code ? `#${selectedBuyer.code}` : '', selectedBuyer.email || '', selectedBuyer.whatsapp ? formatPhone(selectedBuyer.whatsapp) : '']
            .filter(Boolean)
            .join(' · ');
    merchJumpCartBtn.hidden = !(qty > 0 && merchStep < 5);
    merchJumpCartCnt.textContent = String(qty);
  } else {
    merchLockedBar.hidden = true;
  }

  // Stepper states
  for (const btn of merchStepper?.querySelectorAll('.dk-mstep') || []) {
    const s = Number(btn.dataset.mstep);
    const cur = merchStep === 6 ? 5 : merchStep;
    btn.classList.toggle('is-done', s < cur || merchStep === 6);
    if (s === cur && merchStep !== 6) btn.setAttribute('aria-current', 'step');
    else btn.removeAttribute('aria-current');

    let enabled = false;
    if (s === 1) enabled = merchStep !== 6;
    if (s === 2) enabled = Boolean(selectedBuyer) && merchStep !== 6;
    if (s === 3) enabled = Boolean(selectedBuyer && selectedProductId) && merchStep !== 6;
    if (s === 4) enabled = Boolean(selectedBuyer && selectedProductId && selectedColorKey !== null) && merchStep !== 6;
    if (s === 5) enabled = Boolean(selectedBuyer && qty > 0) && merchStep !== 6;
    btn.disabled = !enabled;
  }

  merchBackBtn.hidden = merchStep <= 1 || merchStep === 6;
}

function renderMerchStep1Person() {
  const allowQuickPos = computeBoothSummary() === 'in_stock';
  const q = merchPersonQuery.trim().toLowerCase();
  const matches = attendees
    .filter(
      (a) =>
        !q ||
        String(a.name || '').toLowerCase().includes(q) ||
        String(a.code || '').includes(q) ||
        String(a.whatsapp || '').includes(q) ||
        String(a.email || '').toLowerCase().includes(q),
    )
    .slice(0, 12);

  const searchIn = h('input.dk-step-input', {
    type: 'search',
    placeholder: 'Search name, 5-digit code, WhatsApp, or email…',
    value: merchPersonQuery,
    autocomplete: 'off',
    oninput: (e) => {
      merchPersonQuery = e.target.value;
      renderPersonCardsOnly();
    },
    onkeydown: (e) => {
      if (e.key === 'Enter' && matches.length === 1) {
        e.preventDefault();
        lockInRegisteredPerson(matches[0]);
      }
    },
  });

  const personGrid = h('div.dk-person-grid');
  const lockInRegisteredPerson = (a) => {
    selectedBuyer = {
      type: 'reg',
      reg_id: a.id,
      name: a.name,
      email: a.email,
      whatsapp: a.whatsapp,
      code: a.code,
    };
    checkoutErr.textContent = '';
    merchStep = 2;
    renderMerchWizard();
  };

  const renderPersonCardsOnly = () => {
    const qq = merchPersonQuery.trim().toLowerCase();
    const list = attendees
      .filter(
        (a) =>
          !qq ||
          String(a.name || '').toLowerCase().includes(qq) ||
          String(a.code || '').includes(qq) ||
          String(a.whatsapp || '').includes(qq) ||
          String(a.email || '').toLowerCase().includes(qq),
      )
      .slice(0, 12);

    if (!list.length) {
      personGrid.replaceChildren(
        h(
          'div.dk-empty',
          qq ? `No registered guest matching “${merchPersonQuery.trim()}”. Click “+ New Buyer” above.` : 'No registered guests loaded yet.',
        ),
      );
      return;
    }

    personGrid.replaceChildren(
      ...list.map((a) =>
        h(
          'button.dk-person-card',
          { type: 'button', onclick: () => lockInRegisteredPerson(a) },
          h('div.dk-person-card-top', h('strong', a.name), h('span.dk-person-code', `#${a.code}`)),
          h('span.dk-person-meta', a.email || 'No email'),
          h('span.dk-person-meta', formatPhone(a.whatsapp || '')),
        ),
      ),
    );
  };
  renderPersonCardsOnly();

  let newBuyerBox = null;
  if (merchShowNewBuyer) {
    const nameIn = h('input.dk-input', { type: 'text', placeholder: 'Full name *', value: merchNbDraft.name, oninput: (e) => { merchNbDraft.name = e.target.value; } });
    const waIn = h('input.dk-input', { type: 'tel', placeholder: 'WhatsApp (0812…) *', value: merchNbDraft.whatsapp, oninput: (e) => { merchNbDraft.whatsapp = e.target.value; } });
    const emailIn = h('input.dk-input.dk-span2', { type: 'email', placeholder: 'Email for receipt (name@email.com) *', value: merchNbDraft.email, oninput: (e) => { merchNbDraft.email = e.target.value; } });
    const createRegCb = h('input', { type: 'checkbox', checked: merchNbDraft.create_reg, onchange: (e) => { merchNbDraft.create_reg = e.target.checked; } });

    newBuyerBox = h(
      'div.dk-new-buyer-card',
      h('strong', 'New Buyer Details (receipt will be emailed here)'),
      h('div.dk-nb-grid', nameIn, waIn, emailIn),
      h(
        'div.dk-nb-foot',
        h('label.dk-toggle', createRegCb, h('span', 'Also register for Dwell in the Light')),
        h(
          'div.dk-nb-acts',
          h('button.dk-btn.dk-btn-sm', { type: 'button', onclick: () => { merchShowNewBuyer = false; renderMerchWizard(); } }, 'Cancel'),
          h(
            'button.dk-btn.dk-btn-sm.dk-btn-orange',
            {
              type: 'button',
              onclick: () => {
                const nm = merchNbDraft.name.trim();
                const em = normalizeEmail(merchNbDraft.email);
                const ph = checkPhone(merchNbDraft.whatsapp);
                if (nm.length < 2) { checkoutErr.textContent = 'Enter buyer name (2+ characters)'; return nameIn.focus(); }
                if (ph.error) { checkoutErr.textContent = `WhatsApp: ${ph.error}`; return waIn.focus(); }
                if (!EMAIL_RE.test(em)) { checkoutErr.textContent = 'Enter a valid email address for the receipt'; return emailIn.focus(); }
                checkoutErr.textContent = '';
                selectedBuyer = { type: 'new', name: nm, email: em, whatsapp: ph.e164, create_reg: merchNbDraft.create_reg };
                merchShowNewBuyer = false;
                merchStep = 2;
                renderMerchWizard();
              },
            },
            'Lock In Person →',
          ),
        ),
      ),
    );
  }

  merchStageEl.replaceChildren(
    h(
      'div.dk-mstep-head',
      h('h3.dk-mstep-title', 'Step 1 · Who is ordering?'),
      h('p.dk-mstep-sub', 'Lock in the person first so their order receipt is sent straight to their email.'),
    ),
    h(
      'div.dk-person-bar',
      h('div.dk-person-search', searchIn),
      h(
        'button.dk-btn.dk-btn-orange',
        {
          type: 'button',
          onclick: () => {
            merchShowNewBuyer = !merchShowNewBuyer;
            if (merchShowNewBuyer && merchPersonQuery.trim() && !merchNbDraft.name) {
              merchNbDraft.name = merchPersonQuery.trim();
            }
            renderMerchWizard();
          },
        },
        '+ New Buyer',
      ),
      allowQuickPos
        ? h(
            'button.dk-btn.dk-btn-teal',
            {
              type: 'button',
              onclick: () => {
                selectedBuyer = { type: 'quick_pos', name: 'Walk-in Guest', email: '', whatsapp: '', quick_pos: true };
                checkoutErr.textContent = '';
                merchStep = 2;
                renderMerchWizard();
              },
            },
            'Quick Walk-In',
          )
        : null,
    ),
    newBuyerBox,
    !merchShowNewBuyer ? personGrid : null,
  );

  if (!merchShowNewBuyer) setTimeout(() => searchIn.focus(), 15);
}

function renderMerchStep2Piece() {
  const prods = focusedProducts();
  if (!prods.length) {
    merchStageEl.replaceChildren(h('div.dk-empty', 'No pieces found in the To God Be The Glory drop.'));
    return;
  }

  const cards = prods.map((p) => {
    const isIn = p.fulfillment_mode === 'in_stock';
    const thumbUrl = productThumb(p);
    const cols = coloursOf(p);
    const anySellable = (p.variants || []).some((v) => variantAvail(v) > 0);

    const fulToggle = h(
      'button.dk-pcard-ful' + (isIn ? '.is-stock' : '.is-preorder'),
      {
        type: 'button',
        title: 'Switch this piece between In Stock and Preorder',
        onclick: (e) => {
          e.stopPropagation();
          updateFulfillment(
            { product_id: p.id, mode: isIn ? 'preorder' : 'in_stock' },
            `${p.name}: ${isIn ? 'Preorder' : 'In Stock · POS'}`,
          );
        },
      },
      isIn ? 'IN STOCK' : 'PREORDER',
    );

    return h(
      'article.dk-big-card',
      {
        role: 'button',
        tabindex: anySellable ? 0 : -1,
        'aria-disabled': String(!anySellable),
        onclick: () => {
          if (!anySellable) return showToast(`${p.name} is sold out`);
          selectedProductId = p.id;
          if (cols.length <= 1) {
            selectedColorKey = cols[0]?.key ?? '';
            merchStep = 4; // single color -> skip straight to Size!
          } else {
            selectedColorKey = null;
            merchStep = 3;
          }
          renderMerchWizard();
        },
      },
      h(
        'div.dk-big-card-media',
        thumbUrl ? h('img', { src: thumbUrl, alt: p.name, loading: 'lazy', decoding: 'async' }) : h('div.dk-no-img', p.name),
        h(`span.dk-big-card-badge${isIn ? '.is-stock' : ''}`, isIn ? 'In Stock · Hand Over' : 'Preorder'),
      ),
      h(
        'div.dk-big-card-body',
        h('span.dk-big-card-title', p.name),
        h('span.dk-big-card-price', idr(p.price)),
        h(
          'div.dk-big-card-meta',
          ...cols.map((c) => h('span.dk-swatch-dot', { style: { background: c.hex }, title: c.name })),
          h('span', `${cols.length} color${cols.length === 1 ? '' : 's'}`),
        ),
        h('div.dk-big-card-foot', fulToggle, h('span.dk-mute.dk-xs', anySellable ? 'Select →' : 'Sold out')),
      ),
    );
  });

  merchStageEl.replaceChildren(
    h(
      'div.dk-mstep-head',
      h('h3.dk-mstep-title', 'Step 2 · Select Merch Piece'),
      h('p.dk-mstep-sub', 'aboveall · to god be the glory drop'),
    ),
    h('div.dk-big-cards', ...cards),
  );
}

function renderMerchStep3Color() {
  const p = focusedProducts().find((x) => x.id === selectedProductId);
  if (!p) {
    merchStep = 2;
    return renderMerchWizard();
  }
  const cols = coloursOf(p);
  const cards = cols.map((c) => {
    const vs = (p.variants || []).filter((v) => colourOf(v.label) === c.key);
    const sellableCount = vs.filter((v) => variantAvail(v) > 0).length;
    const thumbUrl = colorThumb(p, c);
    return h(
      'button.dk-big-card',
      {
        type: 'button',
        disabled: sellableCount === 0,
        onclick: () => {
          selectedColorKey = c.key;
          merchStep = 4;
          renderMerchWizard();
        },
      },
      h(
        'div.dk-big-card-media',
        thumbUrl ? h('img', { src: thumbUrl, alt: `${p.name} ${c.name}`, loading: 'lazy', decoding: 'async' }) : h('div.dk-no-img', c.name),
      ),
      h(
        'div.dk-big-card-body',
        h('div.dk-big-card-meta', h('span.dk-swatch-dot', { style: { background: c.hex } }), h('span', p.name)),
        h('span.dk-big-card-title', c.name || p.name),
        h('span.dk-mute.dk-xs', sellableCount ? `${sellableCount} size${sellableCount === 1 ? '' : 's'} available →` : 'Sold out'),
      ),
    );
  });

  merchStageEl.replaceChildren(
    h(
      'div.dk-mstep-head',
      h('h3.dk-mstep-title', `Step 3 · Pick Color — ${p.name}`),
      h('p.dk-mstep-sub', `${idr(p.price)} · Select a colorway`),
    ),
    h('div.dk-big-cards', ...cards),
  );
}

function renderMerchStep4Size() {
  const p = focusedProducts().find((x) => x.id === selectedProductId);
  if (!p) {
    merchStep = 2;
    return renderMerchWizard();
  }
  const cols = coloursOf(p);
  const cObj = cols.find((c) => c.key === selectedColorKey) || cols[0];
  const cKey = cObj?.key ?? '';
  const vs = (p.variants || []).filter((v) => colourOf(v.label) === cKey);
  const thumbUrl = colorThumb(p, cObj);

  const sizeCards = vs.map((v) => {
    const avail = variantAvail(v);
    const inCart = cart.get(String(v.id)) || 0;
    const sz = sizeOf(v.label) || v.label;
    const stockTxt = avail <= 0 ? 'Sold out' : inCart > 0 ? `${inCart} in order` : v.unlimited ? 'Available' : `${avail} left`;

    return h(
      'button.dk-size-card' + (inCart > 0 ? '.in-cart' : ''),
      {
        type: 'button',
        disabled: avail <= 0,
        onclick: () => {
          if (addToCart(v.id, 1)) {
            merchStep = 5;
            renderMerchWizard();
          }
        },
      },
      h('span.dk-size-lbl', sz),
      h('span.dk-size-stock', stockTxt),
    );
  });

  merchStageEl.replaceChildren(
    h(
      'div.dk-mstep-head',
      h('h3.dk-mstep-title', 'Step 4 · Pick Size'),
      h('p.dk-mstep-sub', 'Tap a size to add it to this person’s order and review.'),
    ),
    h(
      'div.dk-size-preview',
      thumbUrl ? h('img', { src: thumbUrl, alt: p.name }) : null,
      h(
        'div',
        h('div', { style: { fontFamily: 'var(--fd)', fontWeight: 700, fontSize: '17px', textTransform: 'lowercase' } }, `${p.name}${cObj?.name ? ` · ${cObj.name}` : ''}`),
        h('div.dk-teal', { style: { fontFamily: 'var(--fd)', fontWeight: 700 } }, idr(p.price)),
      ),
    ),
    h('div.dk-size-grid', ...sizeCards),
  );
}

async function submitMerchOrder() {
  if (merchSubmitting) return;
  const lines = cartLines();
  if (!lines.length || !selectedBuyer) return;
  const kind = cartFulfillmentKind(lines);
  const isOnsitePos = kind === 'in_stock' && !forcePickupLater;
  const mode = isOnsitePos ? 'onsite' : preorderPayMode;
  const method = mode === 'hold' ? null : payMethod;

  if (mode !== 'onsite' && selectedBuyer.type === 'quick_pos') {
    checkoutErr.textContent = 'Preorders need the buyer’s email & WhatsApp so we can send their ticket.';
    return;
  }
  checkoutErr.textContent = '';
  merchSubmitting = true;
  renderMerchWizard();

  try {
    const res = await api('/api/admin/preorder/create', {
      method: 'POST',
      body: {
        buyer: {
          reg_id: selectedBuyer.reg_id || undefined,
          name: selectedBuyer.name,
          email: selectedBuyer.email || '',
          whatsapp: selectedBuyer.whatsapp || '',
          create_reg: !!selectedBuyer.create_reg,
          quick_pos: selectedBuyer.type === 'quick_pos',
        },
        items: lines.map((l) => ({ variant_id: l.variantId, qty: l.qty })),
        mode,
        method,
      },
    });
    beep(true);
    const itemsSummary = lines.map((l) => `${l.product.name} (${l.variant.label}) ×${l.qty}`).join(', ');
    for (const l of lines) {
      if (!l.variant.unlimited) {
        l.variant.available = Math.max(0, Number(l.variant.available || 0) - l.qty);
      }
    }
    todayBooth.count += 1;
    todayBooth.revenue += Number(res.subtotal || 0);
    const newOrderRec = {
      id: res.id,
      name: selectedBuyer.name,
      email: selectedBuyer.email || '',
      whatsapp: selectedBuyer.whatsapp || '',
      status: res.status,
      mode,
      method,
      subtotal: res.subtotal,
      created_at: Date.now(),
      onsite: mode === 'onsite',
      items_summary: itemsSummary,
      email_sent: !!res.email_sent,
      ticket_url: res.ticket_url,
      order_url: res.order_url,
    };
    recentOrders.unshift(newOrderRec);
    lastReceipt = newOrderRec;
    cart.clear();
    merchStep = 6;
    syncHeaderStats();
    renderRecentOrders();
    renderMerchWizard();
    pollActivity({ silent: true });
    showToast(res.email_sent ? `Order ${res.id} complete · Receipt emailed!` : `Order ${res.id} complete`);
  } catch (err) {
    if (!handleApiErr(err)) {
      checkoutErr.textContent = err.message || 'Could not complete order';
      showToast(err.message || 'Could not complete order');
      if (err?.status === 409) loadMerchData().catch(() => {});
    }
  } finally {
    merchSubmitting = false;
    if (merchStep !== 6) renderMerchWizard();
  }
}

function renderMerchStep5Confirm() {
  const lines = cartLines();
  if (!lines.length) {
    merchStep = 2;
    return renderMerchWizard();
  }
  const subtotal = lines.reduce((s, l) => s + l.lineTotal, 0);
  const totalQty = lines.reduce((s, l) => s + l.qty, 0);
  const kind = cartFulfillmentKind(lines);
  const isOnsitePos = kind === 'in_stock' && !forcePickupLater;
  const mode = isOnsitePos ? 'onsite' : preorderPayMode;

  const itemRows = lines.map((l) =>
    h(
      'div.dk-cart-row',
      l.thumb ? h('img.dk-cart-thumb', { src: l.thumb, alt: '' }) : null,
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
        h('button.dk-step-btn', { type: 'button', onclick: () => { addToCart(l.variantId, -1); renderMerchWizard(); } }, '−'),
        h('span.dk-step-qty', String(l.qty)),
        h('button.dk-step-btn', { type: 'button', onclick: () => { addToCart(l.variantId, 1); renderMerchWizard(); } }, '+'),
        h('span.dk-cart-price', idr(l.lineTotal)),
        h('button.dk-step-btn', { type: 'button', onclick: () => { addToCart(l.variantId, -l.qty); renderMerchWizard(); } }, '×'),
      ),
    ),
  );

  const mixedEl =
    kind === 'mixed'
      ? h('div.dk-mixed-note', 'Mixed order: In-Stock items handed over now; Preorder items ready for pickup later.')
      : null;

  const emailNotice = selectedBuyer?.email
    ? h('div.dk-email-notice', `✉ Order receipt will be emailed to ${selectedBuyer.email}`)
    : h('div.dk-mute.dk-xs', 'Quick Walk-In order (no email attached).');

  const ctaLabel = merchSubmitting
    ? 'Processing & Sending Receipt…'
    : isOnsitePos
      ? `Confirm & Send Receipt · ${idr(subtotal)}`
      : preorderPayMode === 'hold'
        ? `Confirm Hold (24h) & Email · ${idr(subtotal)}`
        : `Confirm Paid & Email Ticket · ${idr(subtotal)}`;

  merchStageEl.replaceChildren(
    h(
      'div.dk-mstep-head',
      h('h3.dk-mstep-title', 'Step 5 · Confirm Order & Send Receipt'),
      h('p.dk-mstep-sub', `Review ${selectedBuyer.name}’s items, confirm payment, and email their receipt.`),
    ),
    h(
      'div.dk-confirm-grid',
      h(
        'div.dk-confirm-panel',
        h(
          'div.dk-col-title-row',
          h('strong', `Items (${totalQty})`),
          h('button.dk-btn.dk-btn-xs', { type: 'button', onclick: () => { merchStep = 2; renderMerchWizard(); } }, '+ Add Another Piece'),
        ),
        ...itemRows,
        mixedEl,
      ),
      h(
        'div.dk-confirm-panel',
        h('strong', 'Payment & Receipt'),
        !isOnsitePos
          ? h(
              'div.dk-seg-row',
              h('button.dk-seg-btn', { type: 'button', 'aria-pressed': String(preorderPayMode === 'paid'), onclick: () => { preorderPayMode = 'paid'; renderMerchWizard(); } }, 'Paid Now'),
              h('button.dk-seg-btn', { type: 'button', 'aria-pressed': String(preorderPayMode === 'hold'), onclick: () => { preorderPayMode = 'hold'; renderMerchWizard(); } }, 'Hold 24h'),
            )
          : null,
        isOnsitePos || preorderPayMode === 'paid'
          ? h(
              'div.dk-seg-row',
              h('button.dk-seg-btn', { type: 'button', 'aria-pressed': String(payMethod === 'qris'), onclick: () => { payMethod = 'qris'; renderMerchWizard(); } }, 'QRIS'),
              h('button.dk-seg-btn', { type: 'button', 'aria-pressed': String(payMethod === 'cash'), onclick: () => { payMethod = 'cash'; renderMerchWizard(); } }, 'Cash'),
            )
          : null,
        emailNotice,
        h('div.dk-total-row', h('span.dk-mute', 'Total'), h('strong.dk-total-val', idr(subtotal))),
        h(
          `button.dk-btn.${isOnsitePos ? 'dk-btn-teal' : 'dk-btn-orange'}.dk-checkout-cta`,
          { type: 'button', disabled: merchSubmitting, onclick: submitMerchOrder },
          ctaLabel,
        ),
        kind === 'in_stock'
          ? h(
              'button.dk-link-btn',
              {
                type: 'button',
                onclick: () => {
                  forcePickupLater = !forcePickupLater;
                  if (forcePickupLater && selectedBuyer?.type === 'quick_pos') {
                    selectedBuyer = null;
                    merchStep = 1;
                  }
                  renderMerchWizard();
                },
              },
              forcePickupLater ? 'Switch back to On-Site Hand Over' : 'Mark Paid · Pickup Later instead',
            )
          : null,
      ),
    ),
  );
}

function renderMerchStep6Done() {
  const r = lastReceipt;
  if (!r) return resetMerchOrder();
  const isOnsite = r.mode === 'onsite' || r.status === 'collected';
  const isHold = r.mode === 'hold' || r.status === 'pending';
  const badgeText = isOnsite ? 'COMPLETED · ON-SITE' : isHold ? 'PREORDER · HOLD (24H)' : 'PREORDER · PAID';
  const badgeCls = isOnsite ? 'dk-tag-teal' : isHold ? 'dk-tag-gold' : 'dk-tag-orange';

  const qrBlock =
    !isOnsite && r.ticket_url
      ? h(
          'div.dk-receipt-qr',
          h('img', { src: `/qr/o/${r.ticket_url.replace(/^\/o\//, '')}.png`, alt: 'Pickup QR' }),
          h('span.dk-xs', `Pickup Ticket · ${r.id}`),
        )
      : null;

  const waBtn = r.whatsapp
    ? h(
        'a.dk-btn',
        {
          href: waLink(
            r.whatsapp,
            isOnsite
              ? `Hi ${r.name}! Thanks for your AbbaYouth merch purchase (${r.id}, ${idr(r.subtotal)}).`
              : `Hi ${r.name}! Here is your AbbaYouth merch order ${r.id} (${idr(r.subtotal)}): ${location.origin}${r.order_url || ''}`,
          ),
          target: '_blank',
          rel: 'noopener',
        },
        'Share WhatsApp',
      )
    : null;

  merchStageEl.replaceChildren(
    h(
      'div.dk-done-card',
      h('div.dk-done-top', h(`span.dk-tag.${badgeCls}`, badgeText), h('strong.dk-receipt-id', r.id)),
      h('h3.dk-mstep-title', `${r.name} — ${idr(r.subtotal)}`),
      h('div.dk-mute', r.items_summary),
      r.email_sent
        ? h('div.dk-email-notice', `✓ Receipt emailed to ${r.email} and logged in Purchase History`)
        : h('div.dk-mute.dk-xs', '✓ Added to Purchase History & Live Activity Log'),
      qrBlock,
      h(
        'div.dk-done-acts',
        h('button.dk-btn.dk-btn-orange', { type: 'button', onclick: () => resetMerchOrder({ keepBuyer: false }) }, 'Next Person · Reset Order →'),
        waBtn,
        r.order_url ? h('a.dk-btn', { href: r.order_url, target: '_blank', rel: 'noopener' }, 'Open Order Page') : null,
      ),
    ),
  );
}

function renderMerchWizard() {
  syncMerchChrome();
  if (merchStep === 1) return renderMerchStep1Person();
  if (merchStep === 2) return renderMerchStep2Piece();
  if (merchStep === 3) return renderMerchStep3Color();
  if (merchStep === 4) return renderMerchStep4Size();
  if (merchStep === 5) return renderMerchStep5Confirm();
  return renderMerchStep6Done();
}

function renderRecentOrders() {
  recentOrdersCnt.textContent = String(recentOrders.length);
  if (railHistCnt) railHistCnt.textContent = String(recentOrders.length);
  if (merchPhoneHistCnt) merchPhoneHistCnt.textContent = String(recentOrders.length);
  if (!recentOrders.length) {
    recentOrdersList.replaceChildren(h('div.dk-empty', 'Completed booth orders will appear here.'));
    return;
  }
  recentOrdersList.replaceChildren(
    ...recentOrders.slice(0, 25).map((o) => {
      const isOnsite = o.onsite || o.status === 'collected';
      const isHold = o.status === 'pending';
      const tagCls = isOnsite ? 'dk-tag-teal' : isHold ? 'dk-tag-gold' : 'dk-tag-orange';
      const tagTxt = isOnsite ? 'POS' : isHold ? 'HOLD' : 'PAID';
      return h(
        'button.dk-hist-card',
        {
          type: 'button',
          role: 'listitem',
          onclick: () => openReceiptSheet({
            id: o.id,
            status: o.status,
            mode: o.onsite ? 'onsite' : o.status === 'pending' ? 'hold' : 'paid',
            subtotal: o.subtotal,
            buyerName: o.name,
            itemsSummary: o.items_summary,
            ticket_url: o.ticket_url,
            order_url: o.order_url,
          }),
        },
        h('div.dk-hist-card-top', h('span.dk-hist-card-id', o.id), h(`span.dk-tag.${tagCls}`, tagTxt)),
        h('span.dk-hist-card-name', o.name),
        h('span.dk-hist-card-items', o.items_summary || 'Merch order'),
        h('div.dk-hist-card-foot', h('span.dk-mute', relTime(o.created_at)), h('strong', idr(o.subtotal))),
      );
    }),
  );
}

function openReceiptSheet(r) {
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
  receiptWaBtn.hidden = true;
  receiptModal.hidden = false;
  receiptNewBtn.focus();
}

receiptNewBtn.addEventListener('click', () => {
  receiptModal.hidden = true;
});
receiptModal.addEventListener('click', (e) => {
  if (e.target === receiptModal) receiptModal.hidden = true;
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
      renderWalkinForm({ autoFocus: true });
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      if (!walkinWaitKeyUp && !e.repeat) submitWalkin();
      return;
    }
  }

  // Esc while inside Walk-In steps > 0 steps back one question
  if (e.key === 'Escape' && activeMode === 'door' && walkinStepIdx > 0 && walkinForm.contains(document.activeElement)) {
    e.preventDefault();
    stepBackWalkin();
    return;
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
  if (!inInput && !e.altKey && !e.ctrlKey && !e.metaKey && /^[1-9]$/.test(e.key) && activeMode === 'door' && CAN_DOOR && !walkinConfirmOpen) {
    const qs = visibleWalkinQuestions();
    const curQ = qs[walkinStepIdx];
    if (curQ && isChoice(curQ)) {
      const opts = [...optionsOf(curQ), ...(curQ.other ? [{ value: OTHER, label: 'Other' }] : [])];
      const idx = Number(e.key) - 1;
      if (idx < opts.length) {
        e.preventDefault();
        pickChoice(curQ, opts[idx].value, curQ.type === 'multi');
        return;
      }
    }
  }
  if ((e.key === '/' && !inInput) || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k')) {
    e.preventDefault();
    if (activeMode === 'door') {
      if (leftCollapsed && isDesktop()) setLeftCollapsed(false);
      guestSearchIn.focus();
      guestSearchIn.select();
    } else {
      const s = merchStageEl.querySelector('input[type="search"]');
      if (s) { s.focus(); s.select(); }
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
  renderMerchWizard();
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
