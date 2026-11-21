// Form builder: list view (add, reorder by drag or keyboard, edit, retire), conditions,
// dynamic labels, a read-only flow diagram, preview, draft → publish, version history + rollback.
import { h, api, act, toast, confirmDlg, field, fmtTime } from './ui.js';
import { validateDefinition, TYPES, optionsOf, isChoice, OTHER } from '../shared/form.js';
import { checkPhone, formatPhone, COMMON, countryName, getCountries, getCountryCallingCode } from '../shared/phone.js';

const COUNTRIES = [...COMMON, ...getCountries().filter((c) => !COMMON.includes(c)).sort((a, b) => countryName(a).localeCompare(countryName(b)))];
const ccOpt = (c, sel) => h('option', { value: c, selected: c === sel }, `${countryName(c)} (+${getCountryCallingCode(c)})`);

const TYPE_LABEL = { text: 'short text', longtext: 'long text', email: 'email', phone: 'phone', date: 'date', single: 'single choice', multi: 'multiple choice', yesno: 'yes / no' };
const clone = (x) => JSON.parse(JSON.stringify(x));

export async function formView(v, form = 'register', head = []) {
  const Q = '?form=' + form;
  const data = await api('/api/studio/form' + Q);
  const base = data.draft || data.published;
  let def = clone(base.definition);
  let dirty = false;
  let tab = 'list';
  const errBox = h('div');
  const body = h('div');
  const status = h('span.muted');

  const mark = () => {
    dirty = true;
    status.textContent = 'unsaved changes';
    check();
    draw();
  };
  const check = () => {
    const errs = validateDefinition(def);
    errBox.replaceChildren(errs.length ? h('ul.err-list', errs.map((e) => h('li', e))) : h('p.ok-text', 'form checks out'));
    return errs;
  };

  const saveDraft = async (btn) => {
    if (check().length) throw new Error('fix the problems listed above first');
    await act(btn, () => api('/api/studio/form/draft' + Q, { method: 'PUT', body: { definition: def } }), 'draft saved');
    dirty = false;
    bDiscard.hidden = false;
    status.textContent = 'draft saved, not live yet';
  };
  const bSave = h('button.btn.line', { type: 'button', onclick: (e) => saveDraft(e.currentTarget).catch(() => {}) }, 'save draft');
  const bPreview = h('button.btn.line', { type: 'button' }, 'preview');
  bPreview.onclick = async () => {
    try {
      await saveDraft(bPreview);
      window.open(form === 'serve' ? '/serve' : '/studio/preview', '_blank', 'noopener');
    } catch {}
  };
  const bPublish = h('button.btn.pri', { type: 'button' }, 'publish');
  bPublish.onclick = async () => {
    try {
      await saveDraft(bPublish);
    } catch {
      return;
    }
    if (!(await confirmDlg('publish this form?', 'New registrations will use it straight away. Existing registrations keep their answers.'))) return;
    await act(bPublish, () => api('/api/studio/form/publish' + Q, { method: 'POST', body: { note: '' } }), 'published. the live form is updated');
    formView(v);
  };
  const bDiscard = h('button.btn.danger', { type: 'button', hidden: !data.draft }, 'discard draft');
  bDiscard.onclick = async () => {
    if (!(await confirmDlg('discard the draft?', 'Your unpublished changes are thrown away. The live form stays as it is.', { danger: true, ok: 'discard' }))) return;
    await act(bDiscard, () => api('/api/studio/form/draft' + Q, { method: 'DELETE' }), 'draft discarded');
    formView(v);
  };
  status.textContent = data.draft ? 'editing a draft (not live yet)' : 'this is the live form';

  const tabs = h('div.row', { role: 'group', 'aria-label': 'view' });
  const drawTabs = () => tabs.replaceChildren(...[['list', 'questions'], ['flow', 'flow'], ['history', 'versions']].map(([k, l]) => h('button.chip', { type: 'button', 'aria-pressed': String(tab === k), onclick: () => { tab = k; drawTabs(); draw(); } }, l)));
  drawTabs();

  function draw() {
    if (tab === 'list') body.replaceChildren(listView());
    else if (tab === 'flow') body.replaceChildren(flowView());
    else body.replaceChildren(historyView());
  }

  // ---------------- list
  function listView() {
    const ul = h('div.q-list', { role: 'list' });
    let dragFrom = null;
    def.questions.forEach((q, k) => {
      const move = (d) => {
        const j = k + d;
        if (j < 0 || j >= def.questions.length) return;
        [def.questions[k], def.questions[j]] = [def.questions[j], def.questions[k]];
        mark();
        requestAnimationFrame(() => document.querySelectorAll('.q-item')[j]?.focus());
      };
      const tags = [TYPE_LABEL[q.type], q.required ? 'required' : 'optional', q.core ? 'locked' : null, q.when?.length ? 'conditional' : null, q.labelBy ? 'label changes' : null, q.retired ? 'retired' : null].filter(Boolean);
      const item = h('div.q-item' + (q.retired ? '.retired' : ''), {
        role: 'listitem', tabindex: 0, draggable: 'true', 'aria-label': `${k + 1}. ${q.label}. alt + arrow keys to move`,
        ondragstart: () => { dragFrom = k; item.classList.add('drag'); },
        ondragend: () => item.classList.remove('drag'),
        ondragover: (e) => e.preventDefault(),
        ondrop: (e) => { e.preventDefault(); if (dragFrom == null || dragFrom === k) return; const [x] = def.questions.splice(dragFrom, 1); def.questions.splice(k, 0, x); mark(); },
        onkeydown: (e) => { if (e.altKey && e.key === 'ArrowUp') { e.preventDefault(); move(-1); } if (e.altKey && e.key === 'ArrowDown') { e.preventDefault(); move(1); } if (e.key === 'Enter' && e.target === item) edit(k); },
      },
      h('span.muted', String(k + 1)),
      h('div', h('div', q.label), h('div', tags.map((t) => h('span.tag', t)))),
      h('div.row', h('button.btn.line.sm', { type: 'button', 'aria-label': 'move up', onclick: () => move(-1) }, '↑'), h('button.btn.line.sm', { type: 'button', 'aria-label': 'move down', onclick: () => move(1) }, '↓'), h('button.btn.sm', { type: 'button', onclick: () => edit(k) }, 'edit'),
        q.core ? null : h('button.btn.line.sm', { type: 'button', onclick: () => { q.retired = !q.retired; if (!q.retired) delete q.retired; mark(); } }, q.retired ? 'restore' : 'retire')));
      ul.append(item);
    });
    const add = h('button.btn', { type: 'button', onclick: addQuestion }, '+ add question');
    const consent = h('textarea', { maxlength: 400, rows: 3 });
    consent.value = def.consent;
    consent.onchange = () => { def.consent = consent.value; mark(); };
    return h('div.col', h('p.muted', 'Drag to reorder, or focus a question and press alt + ↑/↓. Retired questions are hidden from the form but their old answers stay in the export. Name, email and whatsapp are locked: relabel them, but they can’t be removed.'), ul, h('div.row', add), field('consent line on the review screen', consent));
  }

  function addQuestion() {
    const used = new Set(def.questions.map((q) => q.id));
    let n = def.questions.length + 1;
    while (used.has('q' + n)) n++;
    def.questions.push({ id: 'q' + n, type: 'text', label: 'new question?', required: false });
    mark();
    edit(def.questions.length - 1);
  }

  // ---------------- editor
  function edit(k) {
    const q = clone(def.questions[k]);
    const earlier = def.questions.slice(0, k).filter((x) => !x.retired && isChoice(x));
    const d = h('dialog');
    const render = () => {
      const label = h('input', { type: 'text', maxlength: 120, value: q.label });
      label.oninput = () => (q.label = label.value);
      const type = h('select', { disabled: !!q.core }, ...TYPES.map((t) => h('option', { value: t, selected: q.type === t }, TYPE_LABEL[t])));
      type.onchange = () => { q.type = type.value; if (isChoice(q) && q.type !== 'yesno' && !q.options?.length) q.options = [{ value: 'a', label: 'option a' }, { value: 'b', label: 'option b' }]; render(); };
      const hint = h('input', { type: 'text', maxlength: 200, value: q.hint || '' });
      hint.oninput = () => (q.hint = hint.value || undefined);
      const ph = h('input', { type: 'text', maxlength: 200, value: q.placeholder || '' });
      ph.oninput = () => (q.placeholder = ph.value || undefined);
      const req = h('input', { type: 'checkbox', checked: !!q.required, disabled: !!q.core });
      req.onchange = () => (q.required = req.checked);
      const parts = [h('h2', q.core ? `edit (locked ${q.core} field)` : 'edit question'), field('question', label), field('type', type), field('hint under the question', hint), h('label.check', req, 'required')];
      if (!isChoice(q) && q.type !== 'date') {
        parts.push(field('placeholder', ph));
        const minL = h('input', { type: 'number', min: 0, max: 200, value: q.minLength ?? '' });
        minL.oninput = () => (q.minLength = minL.value ? +minL.value : undefined);
        if (q.type === 'phone') {
          q.default_country ||= 'ID';
          q.allowed_countries ||= 'any';
          const dc = h('select', ...COUNTRIES.map((c) => ccOpt(c, q.default_country)));
          dc.onchange = () => { q.default_country = dc.value; render(); };
          const only = Array.isArray(q.allowed_countries);
          const rAny = h('input', { type: 'radio', name: 'ac', checked: !only });
          const rOnly = h('input', { type: 'radio', name: 'ac', checked: only });
          rAny.onchange = () => { q.allowed_countries = 'any'; render(); };
          rOnly.onchange = () => { q.allowed_countries = [q.default_country]; render(); };
          parts.push(field('Default country', dc, 'A number starting with 0 is read as this country. Typing + and a code switches country by itself.'),
            h('fieldset.box', { style: { padding: '14px' } }, h('legend', { style: { fontSize: '14px', margin: 0 } }, 'Which countries are allowed'), h('label.check', rAny, 'Any country'), h('label.check', rOnly, `Only ${countryName(q.default_country)}`)),
            h('p.mute.small', 'Saved as an international number, so WhatsApp links always work.'));
          // Try it like a visitor
          const tin = h('input', { type: 'tel', inputmode: 'tel', placeholder: '0812 3456 7890', 'aria-label': 'phone number to try' });
          const out = h('div', { style: { padding: '12px', borderRadius: '8px', display: 'flex', flexDirection: 'column', gap: '4px' } });
          const test = () => {
            const r = checkPhone(tin.value, { country: q.default_country, allowed: q.allowed_countries });
            const ok = !r.error;
            out.style.background = ok ? 'var(--okBg)' : 'var(--warnBg)';
            out.style.color = ok ? 'var(--ok)' : 'var(--warn)';
            out.replaceChildren(h('b', !tin.value.trim() ? 'Type a number' : ok ? 'Looks good' : 'Visitor sees an error'), h('span.small.num', !tin.value.trim() ? 'Try 0812 3456 7890, +65 9123 4567, or a short number.' : ok ? `Saved as ${r.e164} · ${formatPhone(r.e164)}` : r.error));
          };
          tin.oninput = test;
          test();
          parts.push(h('div.box', h('h3', 'Try it like a visitor'), tin, out));
        } else parts.push(field('minimum characters', minL));
        const im = h('select', ...['', 'text', 'email', 'tel', 'numeric', 'decimal', 'url'].map((x) => h('option', { value: x, selected: (q.inputmode || '') === x }, x || 'automatic')));
        im.onchange = () => (q.inputmode = im.value || undefined);
        const ek = h('select', ...['', 'next', 'done', 'go', 'send'].map((x) => h('option', { value: x, selected: (q.enterkeyhint || '') === x }, x || 'automatic')));
        ek.onchange = () => (q.enterkeyhint = ek.value || undefined);
        const ac = h('input', { type: 'text', maxlength: 40, value: q.autocomplete || '', placeholder: 'e.g. name, email, tel, organization' });
        ac.oninput = () => (q.autocomplete = ac.value || undefined);
        parts.push(h('div.row', field('phone keyboard', im), field('enter key label', ek)), field('autofill hint', ac));
      }
      if (q.type === 'single' || q.type === 'multi') {
        const ta = h('textarea', { rows: 5 });
        ta.value = (q.options || []).map((o) => o.label).join('\n');
        ta.oninput = () => {
          const old = new Map((q.options || []).map((o) => [o.label, o.value]));
          const taken = new Set();
          q.options = ta.value.split('\n').map((s) => s.trim()).filter(Boolean).slice(0, 30).map((l) => {
            let val = old.get(l) || l.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'option';
            while (taken.has(val) || val === OTHER) val += '-2';
            taken.add(val);
            return { value: val, label: l };
          });
        };
        const oth = h('input', { type: 'checkbox', checked: !!q.other });
        oth.onchange = () => (q.other = oth.checked || undefined);
        parts.push(field('options, one per line', ta, 'Changing a line keeps old answers readable under their old value.'), h('label.check', oth, 'add “other → type it” option'));
      }
      // dynamic label
      if (earlier.length) {
        const sel = h('select', h('option', { value: '' }, 'no, always the same label'), ...earlier.map((x) => h('option', { value: x.id, selected: q.labelBy?.q === x.id }, `depends on: ${x.label}`)));
        sel.onchange = () => { q.labelBy = sel.value ? { q: sel.value, map: {} } : undefined; render(); };
        parts.push(h('h3', 'label changes with an earlier answer'), sel);
        if (q.labelBy) {
          const src = def.questions.find((x) => x.id === q.labelBy.q);
          for (const o of optionsOf(src)) {
            const i = h('input', { type: 'text', maxlength: 120, value: q.labelBy.map[o.value] || '', placeholder: q.label });
            i.oninput = () => (i.value ? (q.labelBy.map[o.value] = i.value) : delete q.labelBy.map[o.value]);
            parts.push(field(`if “${o.label}”`, i));
          }
        }
        // conditions
        if (!q.core) {
          parts.push(h('h3', 'show this question only when'), h('p.muted', 'All rules must match. Only earlier questions can be used.'));
          (q.when ||= []);
          q.when.forEach((r, ri) => {
            const src = def.questions.find((x) => x.id === r.q) || earlier[0];
            const qs = h('select', ...earlier.map((x) => h('option', { value: x.id, selected: x.id === r.q }, x.label)));
            qs.onchange = () => { r.q = qs.value; r.values = []; render(); };
            const opts = optionsOf(src).concat(src?.other ? [{ value: OTHER, label: 'other' }] : []).map((o) => {
              const cb = h('input', { type: 'checkbox', checked: r.values.includes(o.value) });
              cb.onchange = () => (r.values = cb.checked ? [...r.values, o.value] : r.values.filter((x) => x !== o.value));
              return h('label.check', cb, o.label);
            });
            parts.push(h('div.box', h('div.row', field('answer to', qs), h('button.btn.danger.sm', { type: 'button', onclick: () => { q.when.splice(ri, 1); render(); } }, 'remove rule')), h('span.muted', 'is one of'), h('div.row', opts)));
          });
          parts.push(h('button.btn.line.sm', { type: 'button', onclick: () => { q.when.push({ q: earlier[0].id, values: [] }); render(); } }, '+ add rule'));
        }
      }
      const errs = h('div');
      const ok = h('button.btn', { type: 'button' }, 'done');
      ok.onclick = () => {
        if (q.when && !q.when.length) delete q.when;
        const trial = clone(def);
        trial.questions[k] = q;
        const problems = validateDefinition(trial).filter((e) => e.includes(`question ${k + 1}`) || e.includes(q.label));
        if (problems.length) return errs.replaceChildren(h('ul.err-list', problems.map((e) => h('li', e))));
        def.questions[k] = q;
        d.close();
        mark();
      };
      parts.push(errs, h('div.row', { style: { marginTop: '12px' } }, ok, h('button.btn.line', { type: 'button', onclick: () => d.close() }, 'cancel')));
      d.replaceChildren(h('div.col', parts));
    };
    render();
    d.addEventListener('close', () => d.remove());
    document.body.append(d);
    d.showModal();
  }

  // ---------------- flow (read-only SVG, top-down)
  function flowView() {
    const qs = def.questions.filter((q) => !q.retired);
    const NS = 'http://www.w3.org/2000/svg';
    const el = (n, a = {}, txt) => { const x = document.createElementNS(NS, n); for (const [k, val] of Object.entries(a)) x.setAttribute(k, val); if (txt != null) x.textContent = txt; return x; };
    const W = 360, H = 56, GAP = 40, X = 200;
    const total = qs.length + 1;
    const svg = el('svg', { viewBox: `0 0 ${X + W + 300} ${total * (H + GAP) + 20}`, role: 'img', 'aria-label': 'form flow' });
    const defs = el('defs');
    const mk = (id, color) => { const m = el('marker', { id, viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 7, markerHeight: 7, orient: 'auto-start-reverse' }); m.append(el('path', { d: 'M0 0L10 5L0 10z', fill: color })); defs.append(m); };
    mk('arr', '#8A8A96');
    mk('arrc', '#FFFC00');
    svg.append(defs);
    const y = (k) => 10 + k * (H + GAP);
    const nodes = [...qs.map((q) => q.label), 'review → register'];
    nodes.forEach((label, k) => {
      if (k < nodes.length - 1) svg.append(el('line', { x1: X + W / 2, y1: y(k) + H, x2: X + W / 2, y2: y(k + 1) - 2, stroke: '#8A8A96', 'stroke-width': 1.5, 'marker-end': 'url(#arr)' }));
      const g = el('g', { class: 'node', tabindex: 0, role: 'button', 'aria-label': `edit ${label}` });
      const q = qs[k];
      g.append(el('rect', { x: X, y: y(k), width: W, height: H, fill: q?.when?.length ? '#14140A' : '#141419', stroke: q?.core ? '#711C92' : '#3A3A44', 'stroke-width': 2 }));
      g.append(el('text', { x: X + 14, y: y(k) + 24, fill: '#F2F2F2', 'font-size': 15, 'font-weight': 700 }, (label.length > 40 ? label.slice(0, 39) + '…' : label)));
      if (q) g.append(el('text', { x: X + 14, y: y(k) + 44, fill: '#8A8A96', 'font-size': 12 }, `${TYPE_LABEL[q.type]}${q.required ? '' : ' · optional'}${q.labelBy ? ' · label changes' : ''}`));
      if (q) {
        const idx = def.questions.indexOf(q);
        g.addEventListener('click', () => edit(idx));
        g.addEventListener('keydown', (e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), edit(idx)));
      }
      svg.append(g);
      // condition arrows: from the referenced question, around the right side, labelled
      (q?.when || []).forEach((r, ri) => {
        const from = qs.findIndex((x) => x.id === r.q);
        if (from < 0) return;
        const src = qs[from];
        const off = X + W + 30 + ri * 24 + (k % 3) * 10;
        const path = `M${X + W} ${y(from) + H / 2} H${off} V${y(k) + H / 2} H${X + W + 4}`;
        svg.append(el('path', { d: path, fill: 'none', stroke: '#FFFC00', 'stroke-width': 1.5, 'stroke-dasharray': '5 4', 'marker-end': 'url(#arrc)' }));
        const txt = `if ${src.label.replace(/\?$/, '')} = ${r.values.map((vv) => optionsOf(src).find((o) => o.value === vv)?.label || vv).join(' / ')}`;
        svg.append(el('text', { x: off + 6, y: (y(from) + y(k)) / 2 + H / 2, fill: '#FFFC00', 'font-size': 12 }, txt.length > 44 ? txt.slice(0, 43) + '…' : txt));
      });
    });
    svg.style.minWidth = '720px';
    return h('div.flow.col', h('p.muted', 'Read-only map of the form, top to bottom. Yellow dashed arrows are conditions: that question only shows when the rule matches. Click a question to edit it.'), h('div', { style: { overflowX: 'auto' } }, svg));
  }

  // ---------------- history
  function historyView() {
    return h('div.col', h('p.muted', 'Every published version. Rolling back publishes a copy of that version; registrations already made are never changed.'),
      h('div.tablewrap', h('table', h('thead', h('tr', h('th', 'version'), h('th', 'published'), h('th', 'by'), h('th', 'questions'), h('th', ''))),
        h('tbody', data.history.map((x) => {
          const b = h('button.btn.line.sm', { type: 'button', disabled: x.status === 'published' }, x.status === 'published' ? 'live now' : 'roll back to this');
          b.onclick = async () => {
            if (!(await confirmDlg(`roll back to version ${x.id}?`, 'This becomes the live form straight away. Your current draft is kept.'))) return;
            await act(b, () => api('/api/studio/form/rollback' + Q, { method: 'POST', body: { id: x.id } }), 'rolled back. the live form is updated');
            formView(v);
          };
          return h('tr', h('td', `v${x.id}${x.note ? ' · ' + x.note : ''}`), h('td', fmtTime(x.published_at || x.created_at)), h('td.data', x.created_by || ''), h('td', String(x.definition.questions.filter((q) => !q.retired).length)), h('td', b));
        })))));
  }

  addEventListener('beforeunload', (e) => dirty && e.preventDefault());
  v.replaceChildren(h('div.page', ...head, h('p.lead', form === 'serve' ? 'The sign-up form behind “sign up to serve” on the home page. Changes stay in a draft until you publish.' : 'The Dwell in the Light registration questions. Changes stay in a draft until you publish. Preview walks the real form without saving anything.'),
    h('div.row', bSave, bPreview, bPublish, bDiscard, status), errBox, tabs, h('div', body)));
  check();
  draw();
  void toast;
}
