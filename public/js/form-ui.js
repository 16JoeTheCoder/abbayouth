// Renders one question (any type) in the register style, and reads its value back.
import { h } from './lib.js';
import { optionsOf, isChoice, otherKey, OTHER } from './shared/form.js';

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
  return { value: wrap.querySelector('input,textarea').value };
}
