// Small browser helpers shared by every page.
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];

export function pageData() {
  try {
    return JSON.parse(document.getElementById('page-data')?.textContent || '{}');
  } catch {
    return {};
  }
}

// h('button.cls', {onclick, type}, 'text', child) — text is always text, never HTML.
export function h(tag, attrs, ...kids) {
  const [name, ...cls] = tag.split('.');
  const el = document.createElement(name || 'div');
  if (cls.length) el.className = cls.join(' ');
  if (attrs && (typeof attrs !== 'object' || attrs instanceof Node || Array.isArray(attrs))) {
    kids.unshift(attrs);
    attrs = null;
  }
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k === 'class') el.className = v;
    else if (k === 'value' || (k in el && typeof v !== 'string' && k !== 'list')) el[k] = v;
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  for (const k of kids.flat(Infinity)) {
    if (k == null || k === false) continue;
    el.append(k instanceof Node ? k : document.createTextNode(String(k)));
  }
  return el;
}

export async function api(path, { method = 'GET', body, form } = {}) {
  const opt = { method, headers: {} };
  if (form) opt.body = form;
  else if (body !== undefined) {
    opt.body = JSON.stringify(body);
    opt.headers['Content-Type'] = 'application/json';
  }
  let res;
  try {
    res = await fetch(path, opt);
  } catch {
    const e = new Error('no connection. check your internet and try again');
    e.offline = true;
    throw e;
  }
  const isJson = (res.headers.get('Content-Type') || '').includes('json');
  const data = isJson ? await res.json().catch(() => ({})) : await res.text();
  if (!res.ok) {
    const e = new Error((data && data.error) || `something went wrong (${res.status})`);
    Object.assign(e, typeof data === 'object' ? data : {}, { status: res.status });
    throw e;
  }
  return data;
}

let toastT;
export function toast(msg, ms = 3200) {
  let t = document.getElementById('toast');
  if (!t) {
    t = h('div.toast', { id: 'toast', role: 'status', 'aria-live': 'polite' });
    document.body.append(t);
  }
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toastT);
  toastT = setTimeout(() => (t.hidden = true), ms);
}

// Cloudflare Turnstile, loaded only on pages that need it.
let tsLoad;
export function turnstile(el, sitekey) {
  if (!sitekey || sitekey.startsWith('REPLACE')) {
    el.dataset.token = 'dev';
    return { token: () => 'dev', reset() {} };
  }
  tsLoad ||= new Promise((res, rej) => {
    window.__tsReady = res;
    const s = document.createElement('script');
    s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit&onload=__tsReady';
    s.async = true;
    s.onerror = rej;
    document.head.append(s);
  });
  let id = null;
  let token = '';
  tsLoad.then(() => {
    id = window.turnstile.render(el, { sitekey, theme: 'dark', callback: (t) => (token = t), 'expired-callback': () => (token = ''), 'error-callback': () => (token = '') });
  });
  return {
    token: () => token,
    reset() {
      token = '';
      if (id != null) window.turnstile.reset(id);
    },
  };
}

export const idr = (n) => 'idr ' + Number(n || 0).toLocaleString('id-ID');
export const pad2 = (n) => String(n).padStart(2, '0');

export function clock(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${pad2(Math.floor(s / 60))}:${pad2(s % 60)}`;
}

// Sound + haptic feedback for the scanner.
let ac;
export function beep(ok) {
  try {
    navigator.vibrate?.(ok ? 60 : [80, 60, 80]);
    ac ||= new AudioContext();
    const o = ac.createOscillator();
    const g = ac.createGain();
    o.frequency.value = ok ? 880 : 220;
    o.type = ok ? 'sine' : 'square';
    g.gain.setValueAtTime(0.18, ac.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + (ok ? 0.18 : 0.4));
    o.connect(g).connect(ac.destination);
    o.start();
    o.stop(ac.currentTime + 0.4);
  } catch {}
}

export const store = {
  get(k, d = null) {
    try {
      const v = localStorage.getItem(k);
      return v == null ? d : JSON.parse(v);
    } catch {
      return d;
    }
  },
  set(k, v) {
    try {
      localStorage.setItem(k, JSON.stringify(v));
    } catch {}
  },
  del(k) {
    try {
      localStorage.removeItem(k);
    } catch {}
  },
};
