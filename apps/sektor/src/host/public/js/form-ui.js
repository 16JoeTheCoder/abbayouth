// Renders one question (any type) in the register style, and reads its value back.
import { h } from './lib.js';
import { optionsOf, isChoice, otherKey, OTHER } from './shared/form.js';
import { AsYouType, COMMON, getCountries, getCountryCallingCode, countryName, DEFAULT_COUNTRY } from './shared/phone.js';
import { parsePhoneNumberFromString } from '../vendor/phone.mjs';

// Countries for the phone picker: the allowed list, or common ones first then A–Z.
function phoneCountries(q) {
  const allowed = Array.isArray(q.allowed_countries) && q.allowed_countries.length ? q.allowed_countries : null;
  if (allowed) return allowed;
  const all = getCountries();
  return [...COMMON.filter((c) => all.includes(c)), ...all.filter((c) => !COMMON.includes(c)).sort((a, b) => countryName(a).localeCompare(countryName(b)))];
}

const ARROW = '<path d="M5 12h14M13 6l6 6-6 6"/>';
const TICK = '<path d="M4 12.5l5 5L20 6.5"/>';
const icon = (d) => {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  for (const [k, v] of Object.entries({ class: 'tick', viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': '2.5', 'aria-hidden': 'true' })) s.setAttribute(k, v);
  s.innerHTML = d;
  return s;
};

const INPUT_TYPE = { email: 'email', phone: 'tel', text: 'text' };
const MODE = { email: 'email', phone: 'tel' };

export function renderQuestion(q, { label, answers, err, onPick, onEnter }) {
  const id = 'q-' + q.id;
  const wrap = h('div', { style: { display: 'flex', flexDirection: 'column', gap: '14px' } });
  const title = h('h1.q.bz.burn', { id: id + '-h' }, label);
  wrap.append(title);
  if (q.hint) wrap.append(h('p.hint', { id: id + '-hint' }, q.hint));
  const errEl = h('span.err', { role: 'alert', id: id + '-err' }, err || '');
  const describedBy = [q.hint ? id + '-hint' : '', id + '-err'].filter(Boolean).join(' ');
  let focus = null;
  let needsButton = false;
  const enter = (e) => {
    if (e.key === 'Enter' && !e.isComposing && !(e.target.tagName === 'TEXTAREA' && !(e.ctrlKey || e.metaKey))) {
      e.preventDefault();
      onEnter();
    }
  };

  if (q.type === 'date') {
    const [y, m, d] = String(answers[q.id] || '').split('-');
    const mk = (name, ph, val, max) => {
      const i = h('input.in', { name, inputmode: 'numeric', autocomplete: name === 'dd' ? 'bday-day' : name === 'mm' ? 'bday-month' : 'bday-year', placeholder: ph, maxlength: max, value: val || '', 'aria-describedby': describedBy, enterkeyhint: 'next', onkeydown: enter });
      i.addEventListener('input', () => {
        i.value = i.value.replace(/\D/g, '').slice(0, max);
        if (i.value.length === max) i.closest('label').nextElementSibling?.querySelector('input')?.focus();
      });
      return i;
    };
    const dd = mk('dd', 'dd', d, 2);
    const mm = mk('mm', 'mm', m, 2);
    const yy = mk('yyyy', 'yyyy', y, 4);
    wrap.append(h('div.date3', { role: 'group', 'aria-labelledby': id + '-h' }, h('label', 'day', dd), h('label', 'month', mm), h('label', 'year', yy)), errEl);
    focus = () => (dd.value ? (mm.value ? yy : mm) : dd).focus();
  } else if (isChoice(q)) {
    const multi = q.type === 'multi';
    const cur = answers[q.id];
    const sel = new Set(Array.isArray(cur) ? cur : cur ? [cur] : []);
    const opts = optionsOf(q).concat(q.other ? [{ value: OTHER, label: 'other' }] : []);
    const otherIn = h('input.in', { 'aria-label': 'tell us more', placeholder: 'type it here', value: answers[otherKey(q.id)] || '', onkeydown: enter, enterkeyhint: 'next', hidden: !sel.has(OTHER) });
    const group = h('div', { role: 'group', 'aria-labelledby': id + '-h', 'aria-describedby': describedBy, style: { marginTop: '12px', display: 'flex', flexDirection: 'column', gap: '10px' } });
    const buttons = opts.map((o) => {
      const b = h('button.opt', { type: 'button', 'aria-pressed': String(sel.has(o.value)), 'data-v': o.value }, h('span', o.label), icon(multi ? TICK : ARROW));
      b.addEventListener('click', () => {
        if (multi) {
          sel.has(o.value) ? sel.delete(o.value) : sel.add(o.value);
          b.setAttribute('aria-pressed', String(sel.has(o.value)));
        } else {
          sel.clear();
          sel.add(o.value);
          for (const x of buttons) x.setAttribute('aria-pressed', String(x === b));
        }
        otherIn.hidden = !sel.has(OTHER);
        if (!multi && o.value !== OTHER) onPick(o.value);
        else if (o.value === OTHER && !otherIn.hidden) otherIn.focus();
        refreshButton();
      });
      return b;
    });
    group.append(...buttons);
    wrap.append(group, otherIn, errEl);
    wrap.dataset.multi = multi ? '1' : '';
    wrap._sel = sel;
    wrap._other = otherIn;
    needsButton = sel.has(OTHER);
    if (sel.has(OTHER) && err) setTimeout(() => otherIn.focus());
    const refreshButton = () => {
      // Single choice with "other" picked needs a continue button for the typed text.
      if (!multi) wrap.dispatchEvent(new CustomEvent('needbutton', { detail: sel.has(OTHER) }));
    };
    focus = () => (buttons.find((b) => b.getAttribute('aria-pressed') === 'true') || buttons[0]).focus();
  } else if (q.type === 'phone') {
    // Country picker + as-you-type formatting. A leading 0 is read as the picked country;
    // typing + and a code switches the picker by itself. Checked when they press continue.
    const list = phoneCountries(q);
    const def = list.includes(q.default_country) ? q.default_country : list.includes(DEFAULT_COUNTRY) ? DEFAULT_COUNTRY : list[0];
    const saved = parsePhoneNumberFromString(String(answers[q.id] || ''));
    const start = saved?.country && list.includes(saved.country) ? saved.country : def;
    const cc = h('select.in.cc', { 'aria-label': 'country code', autocomplete: 'tel-country-code' }, list.map((c) => h('option', { value: c, selected: c === start }, `${c} +${getCountryCallingCode(c)}`)));
    const el = h('input.in', { id, type: 'tel', inputmode: 'tel', autocomplete: 'tel', 'aria-labelledby': id + '-h', 'aria-describedby': describedBy, placeholder: q.placeholder || '', maxlength: 24, onkeydown: enter, enterkeyhint: q.enterkeyhint || 'next', 'aria-invalid': err ? 'true' : null });
    el.value = saved ? (saved.country === start ? saved.formatNational() : saved.formatInternational()) : String(answers[q.id] || '');
    el.addEventListener('input', (e) => {
      if (errEl.textContent) {
        errEl.textContent = '';
        el.removeAttribute('aria-invalid');
      }
      const v = el.value;
      if (v.trim().startsWith('+')) {
        const t = new AsYouType();
        const out = t.input(v);
        const c = t.getCountry();
        if (c && list.includes(c) && cc.value !== c) cc.value = c;
        if (e.inputType !== 'deleteContentBackward' && el.selectionStart === v.length) el.value = out;
      } else if (e.inputType !== 'deleteContentBackward' && el.selectionStart === v.length) {
        el.value = new AsYouType(cc.value).input(v);
      }
    });
    cc.addEventListener('change', () => el.focus());
    wrap.append(h('div', { style: { marginTop: '12px', display: 'flex', flexDirection: 'column', gap: '8px' } }, h('div.phone-row', cc, el), errEl));
    wrap._cc = cc;
    focus = () => {
      el.focus();
      el.scrollIntoView({ block: 'nearest' });
    };
  } else {
    const long = q.type === 'longtext';
    const attrs = {
      id,
      'aria-labelledby': id + '-h',
      'aria-describedby': describedBy,
      placeholder: q.placeholder || '',
      value: answers[q.id] || '',
      onkeydown: enter,
      enterkeyhint: q.enterkeyhint || (long ? 'enter' : 'next'),
      autocomplete: q.autocomplete || 'off',
      'aria-invalid': err ? 'true' : null,
    };
    let el;
    if (long) el = h('textarea.in', { ...attrs, rows: 4, maxlength: 2000 });
    else el = h('input.in', { ...attrs, type: INPUT_TYPE[q.type] || 'text', inputmode: q.inputmode || MODE[q.type] || 'text', maxlength: 200, autocapitalize: q.type === 'email' ? 'off' : 'words', spellcheck: q.type === 'text' ? null : 'false' });
    wrap.append(h('div', { style: { marginTop: '12px', display: 'flex', flexDirection: 'column', gap: '8px' } }, el, errEl));
    focus = () => {
      el.focus();
      el.scrollIntoView({ block: 'nearest' });
    };
  }
  return { el: wrap, focus, needsButton };
}

export function collect(q, wrap) {
  if (q.type === 'date') {
    const [d, m, y] = [...wrap.querySelectorAll('input')].map((i) => i.value.trim());
    if (!d && !m && !y) return { value: '' };
    return { value: `${y.padStart(4, '0')}-${m.padStart(2, '0')}-${d.padStart(2, '0')}` };
  }
  if (isChoice(q)) {
    const sel = [...wrap._sel];
    const other = wrap._other.value;
    return { value: q.type === 'multi' ? sel : sel[0] || '', other };
  }
  if (q.type === 'phone') {
    const raw = wrap.querySelector('input').value.trim();
    if (!raw) return { value: '' };
    // Read with the picked country; the engine then checks it (and the server checks it again).
    const p = parsePhoneNumberFromString(raw.startsWith('00') ? '+' + raw.slice(2).replace(/\D/g, '') : raw, wrap._cc?.value || DEFAULT_COUNTRY);
    return { value: p ? p.number : raw };
  }
  return { value: wrap.querySelector('input,textarea').value };
}
