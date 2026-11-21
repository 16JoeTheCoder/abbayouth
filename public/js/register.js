// One question per screen, rendered from the published form definition.
// Edit-from-review, dependent answers cleared on branch change, focus moves to the new input,
// Enter advances, progress kept in sessionStorage, keyboard-safe via visualViewport.
import { $, h, pageData, api, turnstile } from './lib.js';
import { visible, labelFor, check, prune, answerText, isChoice, otherKey, OTHER } from './shared/form.js';
import { renderQuestion, collect } from './form-ui.js';

const D = pageData();
const T = {};
for (const el of $('#copy').content.querySelectorAll('[data-k]')) T[el.dataset.k] = el.textContent;
const main = $('#main');
const prog = $('#prog');
const count = $('#count');
const backBtn = $('#back');
const homeLink = $('#home');
const SERVE = D.kind === 'serve'; // /serve reuses this engine for the serve sign-up form
const KEY = (SERVE ? 'ay.serve.' : D.preview ? 'ditl.preview.' : 'ditl.reg.') + (D.version || 0);
const HOME = SERVE ? '/#serve' : '/ditl';

const arrow = () => {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('width', '22');
  s.setAttribute('height', '22');
  s.setAttribute('viewBox', '0 0 24 24');
  s.setAttribute('fill', 'none');
  s.setAttribute('stroke', 'currentColor');
  s.setAttribute('stroke-width', '2.5');
  s.setAttribute('aria-hidden', 'true');
  s.innerHTML = '<path d="M5 12h14M13 6l6 6-6 6"/>';
  return s;
};

// Keyboard-safe height on phones.
const vv = window.visualViewport;
if (vv) {
  const fit = () => document.documentElement.style.setProperty('--vvh', vv.height + 'px');
  vv.addEventListener('resize', fit);
  fit();
}

if (!D.open || !D.form) {
  closed();
} else {
  start();
}

function closed() {
  prog.hidden = true;
  count.hidden = true;
  main.replaceChildren(
    h('div.closed', h('h1.q.bz.burn', T.closedT), h('p.hint', T.closedB), h('a.next', { href: HOME }, 'back to home', arrow())),
  );
}

// /serve?team=gem: pick the team they came from (matches an option whose label starts with it).
function preselect(def) {
  if (!SERVE || !D.team) return {};
  const slug = (x) => String(x).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  for (const q of def.questions) {
    if (q.type !== 'single' || q.id !== 'team') continue;
    const o = (q.options || []).find((x) => slug(x.value) === D.team || slug(x.label).startsWith(D.team));
    if (o) return { [q.id]: o.value };
  }
  return {};
}

function start() {
  const def = D.form;
  let saved = {};
  try {
    saved = JSON.parse(sessionStorage.getItem(KEY) || '{}');
  } catch {}
  const st = {
    answers: prune(def, { ...preselect(def), ...(saved.answers || {}) }),
    at: typeof saved.at === 'string' ? saved.at : null, // question id, or 'review'
    editing: null, // { id, before }
    filling: false, // after an edit opened new required questions
    consent: false,
    err: '',
    busy: false,
  };
  const persist = () => {
    try {
      sessionStorage.setItem(KEY, JSON.stringify({ answers: st.answers, at: st.at }));
    } catch {}
  };
  const qs = () => visible(def, st.answers);
  const unanswered = () => qs().filter((q) => q.required && check(q, st.answers[q.id], st.answers[otherKey(q.id)]).error);
  if (!st.at || (st.at !== 'review' && !qs().some((q) => q.id === st.at))) st.at = qs()[0].id;

  let ts = null;

  function setProgress() {
    const list = qs();
    const total = list.length + 1;
    const pos = st.at === 'review' ? total : list.findIndex((q) => q.id === st.at) + 1;
    prog.replaceChildren(...Array.from({ length: total }, (_, k) => h('span', { class: k < pos ? 'on' : '' })));
    prog.setAttribute('aria-valuemax', total);
    prog.setAttribute('aria-valuenow', pos);
    count.textContent = `${pos}/${total}`;
    const first = pos === 1 && !st.editing;
    homeLink.hidden = !first;
    backBtn.hidden = first;
    backBtn.setAttribute('aria-label', st.editing ? 'cancel edit' : 'previous question');
  }

  function goto(id) {
    st.pending = null;
    st.at = id;
    st.err = '';
    persist();
    render();
  }

  function advance() {
    if (st.editing || st.filling) {
      const left = unanswered();
      if (left.length) {
        st.editing = null;
        st.filling = true;
        return goto(left[0].id);
      }
      st.editing = null;
      st.filling = false;
      return goto('review');
    }
    const list = qs();
    const k = list.findIndex((q) => q.id === st.at);
    goto(k + 1 < list.length ? list[k + 1].id : 'review');
  }

  backBtn.onclick = () => {
    if (st.editing) {
      // cancel: restore the answer as it was
      const { id, before } = st.editing;
      st.answers = { ...st.answers, [id]: before.v, [otherKey(id)]: before.o };
      if (before.v === undefined) delete st.answers[id];
      if (before.o === undefined) delete st.answers[otherKey(id)];
      st.answers = prune(def, st.answers);
      st.editing = null;
      return goto('review');
    }
    const list = qs();
    if (st.at === 'review') return goto(list[list.length - 1].id);
    const k = list.findIndex((q) => q.id === st.at);
    if (k > 0) goto(list[k - 1].id);
  };

  function commit(q, value, other) {
    const r = check(q, value, other);
    if (r.error) {
      st.err = r.error;
      st.pending = { id: q.id, v: value, o: other }; // keep what they picked visible
      render(true);
      return;
    }
    st.pending = null;
    const next = { ...st.answers };
    // A question whose label follows this answer was asked under the old label: ask it again.
    const prev = st.answers[q.id];
    if (prev !== undefined && JSON.stringify(prev) !== JSON.stringify(r.value)) {
      for (const x of def.questions) if (x.labelBy?.q === q.id) { delete next[x.id]; delete next[otherKey(x.id)]; }
    }
    if (r.value === '' || (Array.isArray(r.value) && !r.value.length)) delete next[q.id];
    else next[q.id] = r.value;
    if (q.other) {
      const hasOther = r.value === OTHER || (Array.isArray(r.value) && r.value.includes(OTHER));
      if (hasOther) next[otherKey(q.id)] = String(other || '').trim();
      else delete next[otherKey(q.id)];
    }
    // Changing a branching answer clears answers that no longer apply.
    st.answers = prune(def, next);
    advance();
  }

  function render(keepFocus) {
    setProgress();
    if (st.at === 'review') return review();
    const q = qs().find((x) => x.id === st.at);
    const label = labelFor(q, st.answers);
    const nodes = [];
    if (st.editing) nodes.push(h('span.badge', 'editing one answer, then back to review'));
    const ui = renderQuestion(q, {
      label,
      answers: st.pending?.id === q.id ? { ...st.answers, [q.id]: st.pending.v, [otherKey(q.id)]: st.pending.o } : st.answers,
      err: st.err,
      onPick: (v) => commit(q, v, st.answers[otherKey(q.id)]),
      onEnter: () => submitCurrent(),
    });
    nodes.push(ui.el);
    const showButton = !isChoice(q) || q.type === 'multi' || ui.needsButton;
    const btnLabel = st.editing ? 'save' : !q.required && (st.answers[q.id] == null || st.answers[q.id] === '') ? 'skip' : T.next;
    const btn = h('button.next', { type: 'button', onclick: () => submitCurrent() }, btnLabel, arrow());
    btn.hidden = !showButton;
    nodes.push(btn);
    ui.el.addEventListener('needbutton', (e) => (btn.hidden = !e.detail));
    if (qs()[0].id === q.id && !st.editing) nodes.push(h('p.hint', { style: { marginTop: '6px' } }, T.intro));
    main.replaceChildren(...nodes);
    function submitCurrent() {
      const { value, other } = collect(q, ui.el, st.answers);
      commit(q, value, other);
    }
    // Live label update for "skip" vs "continue".
    ui.el.addEventListener('input', () => {
      if (!st.editing && !q.required) btn.firstChild.textContent = ui.el.querySelector('input,textarea')?.value ? T.next : 'skip';
    });
    if (!keepFocus || st.err) requestAnimationFrame(() => (ui.focus || (() => {}))());
  }

  function review() {
    const list = qs();
    const rows = list.map((q) =>
      h('div.rev-row',
        h('div', h('span.l', labelFor(q, st.answers)), h('span.v.data', answerText(q, st.answers) || '—')),
        h('button.ghost', {
          type: 'button',
          'aria-label': 'edit ' + labelFor(q, st.answers),
          onclick: () => {
            st.editing = { id: q.id, before: { v: st.answers[q.id], o: st.answers[otherKey(q.id)] } };
            goto(q.id);
          },
        }, 'edit'),
      ),
    );
    const box = h('input', { type: 'checkbox', id: 'consent', checked: st.consent, onchange: (e) => (st.consent = e.target.checked) });
    const tsEl = h('div.ts');
    const err = h('span.err', { role: 'alert' }, st.err);
    const btn = h('button.next', { type: 'button', onclick: submit, disabled: st.busy }, st.busy ? 'registering…' : T.submit, arrow());
    main.replaceChildren(
      h('h1.q.bz.burn', { id: 'qh', tabindex: '-1' }, T.review),
      h('div.rev', rows),
      h('label.consent', { for: 'consent' }, box, h('span', def.consent)),
      tsEl,
      err,
      btn,
    );
    ts = turnstile(tsEl, D.sitekey);
    requestAnimationFrame(() => $('#qh')?.focus());

    async function submit() {
      if (st.busy) return;
      if (unanswered().length) return goto(unanswered()[0].id);
      if (!st.consent) {
        err.textContent = 'please tick the box above first';
        return box.focus();
      }
      const token = D.preview ? 'preview' : ts.token();
      if (!token) {
        err.textContent = 'one moment, the check is still loading';
        return;
      }
      if (D.preview) {
        err.textContent = 'preview only: nothing was saved. this is where the pass would open.';
        return;
      }
      st.busy = true;
      btn.disabled = true;
      btn.firstChild.textContent = SERVE ? 'sending…' : 'registering…';
      err.textContent = '';
      try {
        const r = await api(SERVE ? '/api/serve' : '/api/register', { method: 'POST', body: { answers: st.answers, consent: true, turnstile: token } });
        if (SERVE) {
          sessionStorage.removeItem(KEY);
          return thanks();
        }
        if (r.already) return already();
        sessionStorage.removeItem(KEY);
        location.href = r.pass;
      } catch (e) {
        st.busy = false;
        ts.reset();
        if (e.closed) return closed();
        if (e.errors) {
          const first = list.find((q) => e.errors[q.id]);
          if (first) {
            st.err = e.errors[first.id];
            st.at = first.id;
            return render(true);
          }
        }
        err.textContent = e.message;
        btn.disabled = false;
        btn.firstChild.textContent = T.submit;
      }
    }
  }

  function thanks() {
    prog.hidden = true;
    count.hidden = true;
    main.replaceChildren(h('h1.q.bz.burn', { tabindex: '-1', id: 'qh' }, T.doneT || 'you’re on the list'), h('p.hint', T.doneB || 'A team lead will message you on WhatsApp this week.'), h('a.next', { href: '/' }, 'back to home', arrow()));
    $('#qh').focus();
  }

  function already() {
    const email = st.answers[def.questions.find((q) => q.core === 'email').id];
    const tsEl = h('div.ts');
    const msg = h('span.err', { role: 'status', style: { color: 'var(--lime)' } });
    const btn = h('button.next', { type: 'button' }, 'send my pass again', arrow());
    prog.hidden = true;
    count.hidden = true;
    main.replaceChildren(h('h1.q.bz.burn', { tabindex: '-1', id: 'qh' }, T.alreadyT), h('p.hint', T.alreadyB), h('p.hint.data', email), tsEl, msg, btn, h('a.ghost', { href: '/ditl' }, 'back to home'));
    const t2 = turnstile(tsEl, D.sitekey);
    $('#qh').focus();
    btn.onclick = async () => {
      if (!t2.token()) return (msg.textContent = 'one moment, the check is still loading');
      btn.disabled = true;
      try {
        await api('/api/lost', { method: 'POST', body: { identifier: email, turnstile: t2.token() } });
        sessionStorage.removeItem(KEY);
        msg.textContent = 'sent. check your inbox (and the spam folder).';
        btn.hidden = true;
      } catch (e) {
        msg.textContent = e.message;
        btn.disabled = false;
        t2.reset();
      }
    };
  }

  render();
}
