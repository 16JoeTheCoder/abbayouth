// Form engine (registration + serve sign-up). Pure functions, shared by the Worker (validation on
// save/submit) and the browser (renderer, builder, preview). No DOM, no I/O.
import { checkPhone, normalizePhone } from './phone.js';
export { normalizePhone };

export const TYPES = ['text', 'longtext', 'email', 'phone', 'date', 'single', 'multi', 'yesno'];
export const CORE = ['name', 'email', 'whatsapp'];
const CORE_TYPE = { name: 'text', email: 'email', whatsapp: 'phone' };
const ID_RE = /^[a-z][a-z0-9_]{0,31}$/;
const EMAIL_RE = /^[^\s@<>"',;]+@[^\s@<>"',;]+\.[^\s@<>"',;]{2,}$/;

export const YESNO = [{ value: 'yes', label: 'yes' }, { value: 'no', label: 'no' }];
export const isChoice = (q) => q.type === 'single' || q.type === 'multi' || q.type === 'yesno';
export const optionsOf = (q) => (q.type === 'yesno' ? YESNO : q.options || []);
// The community question in the registration form (used by admin bulk add).
export function communityQuestion(def) {
  const qs = live(def || {}).filter((q) => isChoice(q) && !q.core);
  return (
    qs.find((q) => /abbayouth\s+xyz\s+community/i.test(q.label || '')) ||
    qs.find((q) => /community/i.test(q.label || '') && /abbayouth/i.test(q.label || '')) ||
    qs.find((q) => /community/i.test(q.label || '')) ||
    qs.find((q) => q.id === 'community') ||
    null
  );
}
export const OTHER = 'other';
export const otherKey = (id) => id + '.other';

export function normalizeEmail(s) {
  return String(s ?? '').trim().toLowerCase();
}

export function live(def) {
  return (def?.questions || []).filter((q) => !q.retired);
}

function ruleMatches(rule, answers) {
  const v = answers[rule.q];
  const vals = rule.values || [];
  if (Array.isArray(v)) return v.some((x) => vals.includes(x));
  return v != null && v !== '' && vals.includes(v);
}

export function isVisible(q, answers) {
  return (q.when || []).every((r) => ruleMatches(r, answers));
}

// Visible questions in order. Rules only point backwards, so one pass is exact.
export function visible(def, answers) {
  return live(def).filter((q) => isVisible(q, answers));
}

export function labelFor(q, answers) {
  const by = q.labelBy;
  if (by && by.q && by.map) {
    const v = answers[by.q];
    const l = typeof v === 'string' ? by.map[v] : undefined;
    if (l) return l;
  }
  return q.label;
}

// Drops answers to questions that are now hidden (and their "other" text). Returns a new object.
export function prune(def, answers) {
  const out = {};
  const qs = live(def);
  for (const q of qs) {
    if (!isVisible(q, out)) continue;
    if (answers[q.id] !== undefined) out[q.id] = answers[q.id];
    if (q.other && answers[otherKey(q.id)] !== undefined) {
      const v = out[q.id];
      if (v === OTHER || (Array.isArray(v) && v.includes(OTHER))) out[otherKey(q.id)] = answers[otherKey(q.id)];
    }
  }
  return out;
}

function validDate(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || '');
  if (!m) return false;
  const [y, mo, d] = [+m[1], +m[2], +m[3]];
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return false;
  return y >= 1900 && dt.getTime() <= Date.now();
}

// Validates one answer. Returns { value, error }. `value` is normalised.
export function check(q, raw, otherRaw) {
  const req = !!q.required;
  const min = Number(q.minLength) || 0;
  const t = q.type;
  if (t === 'multi') {
    const arr = Array.isArray(raw) ? raw.filter((x) => typeof x === 'string') : [];
    const allowed = optionsOf(q).map((o) => o.value).concat(q.other ? [OTHER] : []);
    const vals = [...new Set(arr.filter((x) => allowed.includes(x)))];
    if (req && !vals.length) return { value: vals, error: 'pick at least one' };
    if (vals.includes(OTHER) && !String(otherRaw ?? '').trim()) return { value: vals, error: 'tell us what “other” is' };
    return { value: vals, error: '' };
  }
  if (isChoice(q)) {
    const v = typeof raw === 'string' ? raw : '';
    const allowed = optionsOf(q).map((o) => o.value).concat(q.other ? [OTHER] : []);
    if (!v) return { value: '', error: req ? 'pick one' : '' };
    if (!allowed.includes(v)) return { value: '', error: 'pick one of the options' };
    if (v === OTHER && !String(otherRaw ?? '').trim()) return { value: v, error: 'tell us what “other” is' };
    return { value: v, error: '' };
  }
  let v = typeof raw === 'string' || typeof raw === 'number' ? String(raw).trim() : '';
  if (t === 'email') v = normalizeEmail(v);
  if (!v) return { value: '', error: req ? (t === 'date' ? 'add the full date' : 'this one is needed') : '' };
  if (v.length > (t === 'longtext' ? 2000 : 200)) return { value: v, error: 'that is a bit long' };
  if (t === 'email' && !EMAIL_RE.test(v)) return { value: v, error: 'that email doesn’t look right' };
  if (t === 'phone') {
    const r = checkPhone(v, { country: q.default_country || 'ID', allowed: q.allowed_countries || 'any' });
    return { value: r.e164 || v, error: r.error };
  }
  if (t === 'date' && !validDate(v)) return { value: v, error: 'that date doesn’t look right' };
  if (min && v.length < min) return { value: v, error: `at least ${min} characters` };
  return { value: v, error: '' };
}

// Validates a whole submission against a definition. Returns { answers, core, errors }.
export function checkAll(def, input) {
  const answers = prune(def, input || {});
  const out = {};
  const errors = {};
  for (const q of visible(def, answers)) {
    const r = check(q, answers[q.id], answers[otherKey(q.id)]);
    if (r.error) errors[q.id] = r.error;
    if (r.value !== '' && !(Array.isArray(r.value) && !r.value.length)) out[q.id] = r.value;
    const ov = answers[otherKey(q.id)];
    if (q.other && ov != null && (r.value === OTHER || (Array.isArray(r.value) && r.value.includes(OTHER)))) {
      out[otherKey(q.id)] = String(ov).trim().slice(0, 200);
    }
  }
  const final = prune(def, out);
  const core = {};
  for (const q of live(def)) if (q.core) core[q.core] = final[q.id] ?? '';
  return { answers: final, core, errors };
}

export function optionLabel(q, v) {
  if (v === OTHER) return 'other';
  return optionsOf(q).find((o) => o.value === v)?.label ?? v;
}

// Human-readable answer, for review screens and CSV.
export function answerText(q, answers) {
  const v = answers[q.id];
  if (v == null || v === '') return '';
  const other = answers[otherKey(q.id)];
  const one = (x) => (x === OTHER && other ? 'other: ' + other : optionLabel(q, x));
  if (Array.isArray(v)) return v.map(one).join('; ');
  if (isChoice(q)) return one(v);
  if (q.type === 'date') {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
    return m ? `${m[3]}/${m[2]}/${m[1]}` : v;
  }
  return String(v);
}

// Validates a form definition before save/publish. Returns a list of plain-language problems.
export function validateDefinition(def) {
  const errs = [];
  const qs = def?.questions;
  if (!Array.isArray(qs) || !qs.length) return ['the form has no questions'];
  if (qs.length > 60) errs.push('too many questions (60 max)');
  const seen = new Map();
  qs.forEach((q, i) => {
    const name = `question ${i + 1}${q?.label ? ` (“${String(q.label).slice(0, 40)}”)` : ''}`;
    if (!q || typeof q !== 'object') return errs.push(`${name} is broken`);
    if (!ID_RE.test(q.id || '')) errs.push(`${name} has an invalid id`);
    if (seen.has(q.id)) errs.push(`${name} reuses the id “${q.id}”`);
    if (!TYPES.includes(q.type)) errs.push(`${name} has an unknown type`);
    if (!String(q.label || '').trim()) errs.push(`${name} needs a label`);
    if (String(q.label || '').length > 120) errs.push(`${name}: label is too long`);
    for (const k of ['hint', 'placeholder']) if (q[k] != null && String(q[k]).length > 200) errs.push(`${name}: ${k} is too long`);
    if (q.core) {
      if (!CORE.includes(q.core)) errs.push(`${name} has an unknown core field`);
      else {
        if (q.type !== CORE_TYPE[q.core]) errs.push(`${name} must stay a ${CORE_TYPE[q.core]} question`);
        if (!q.required) errs.push(`${name} is a core field and must stay required`);
        if (q.retired) errs.push(`${name} is a core field and can’t be removed`);
        if (q.when?.length) errs.push(`${name} is a core field and must always be shown`);
      }
    }
    if (q.type === 'single' || q.type === 'multi') {
      const opts = q.options || [];
      if (opts.length < 2) errs.push(`${name} needs at least two options`);
      const vs = new Set();
      for (const o of opts) {
        if (!o || !/^[a-z0-9_-]{1,40}$/.test(o.value || '')) errs.push(`${name} has an option with an invalid value`);
        else if (vs.has(o.value) || o.value === OTHER) errs.push(`${name} repeats the option “${o.value}”`);
        vs.add(o?.value);
        if (!String(o?.label || '').trim()) errs.push(`${name} has an option without a label`);
      }
    }
    const earlier = (ref) => seen.get(ref);
    for (const r of q.when || []) {
      const t = earlier(r?.q);
      if (!t) errs.push(`${name} has a rule pointing at a question that is later, missing or removed`);
      else if (t.retired) errs.push(`${name} has a rule pointing at a removed question`);
      else if (!isChoice(t)) errs.push(`${name} has a rule on “${t.label}”, which is not a choice question`);
      else {
        const allowed = optionsOf(t).map((o) => o.value).concat(t.other ? [OTHER] : []);
        if (!Array.isArray(r.values) || !r.values.length) errs.push(`${name} has a rule with no values`);
        else if (r.values.some((v) => !allowed.includes(v))) errs.push(`${name} has a rule with a value “${t.label}” doesn’t offer`);
      }
    }
    if (q.type === 'phone') {
      if (q.default_country != null && !/^[A-Z]{2}$/.test(q.default_country)) errs.push(`${name}: pick a default country`);
      const ac = q.allowed_countries;
      if (ac != null && ac !== 'any' && !(Array.isArray(ac) && ac.length && ac.every((c) => /^[A-Z]{2}$/.test(c)))) errs.push(`${name}: allowed countries must be “any” or a list`);
      if (Array.isArray(ac) && q.default_country && !ac.includes(q.default_country)) errs.push(`${name}: the default country must be one of the allowed countries`);
    }
    if (q.labelBy) {
      const t = earlier(q.labelBy.q);
      if (!t || t.retired) errs.push(`${name} takes its label from a question that is later, missing or removed`);
      else if (!isChoice(t)) errs.push(`${name} takes its label from a non-choice question`);
    }
    seen.set(q.id, q);
  });
  for (const c of CORE) {
    const n = qs.filter((q) => q.core === c).length;
    if (n !== 1) errs.push(`the form must have exactly one ${c} question`);
  }
  if (!String(def.consent || '').trim()) errs.push('the consent line can’t be empty');
  return errs;
}

export const DEFAULT_FORM = {
  questions: [
    { id: 'name', core: 'name', type: 'text', label: 'what’s your name?', hint: 'First and last, the way your friends know you.', placeholder: 'your name', required: true, minLength: 2, autocomplete: 'name', enterkeyhint: 'next' },
    { id: 'birthday', type: 'date', label: 'when’s your birthday?', hint: 'Day, month, year.', required: true },
    { id: 'whatsapp', core: 'whatsapp', type: 'phone', label: 'your whatsapp number?', hint: 'We’ll only use it for event updates.', placeholder: '812 3456 7890', required: true, minDigits: 8, inputmode: 'tel', autocomplete: 'tel', enterkeyhint: 'next', default_country: 'ID', allowed_countries: 'any' },
    { id: 'email', core: 'email', type: 'email', label: 'where do we send your pass?', hint: 'One registration per email.', placeholder: 'you@email.com', required: true, inputmode: 'email', autocomplete: 'email', enterkeyhint: 'next' },
    { id: 'occupation', type: 'single', label: 'what do you do?', required: true, options: [{ value: 'school', label: 'school' }, { value: 'university', label: 'university' }, { value: 'work', label: 'work' }] },
    { id: 'place', type: 'text', label: 'where?', labelBy: { q: 'occupation', map: { school: 'which school?', university: 'which university?', work: 'where do you work?' } }, placeholder: 'name of the place', required: true, minLength: 2, autocomplete: 'organization', enterkeyhint: 'next' },
    { id: 'heard', type: 'single', label: 'how did you hear about xyz?', required: true, other: true, options: [{ value: 'instagram', label: 'instagram' }, { value: 'friend', label: 'friend' }, { value: 'church', label: 'church' }, { value: 'school', label: 'school' }] },
  ],
  consent: 'Your data is used only for this event by AbbaYouth XYZ. If you’re under 18, a parent or guardian knows you’re registering.',
};

// Serve sign-up (home › serve with us). Same engine, same rules; team is a normal choice question.
export const DEFAULT_SERVE_FORM = {
  questions: [
    { id: 'name', core: 'name', type: 'text', label: 'What’s your name?', placeholder: 'Your name', required: true, minLength: 2, autocomplete: 'name', enterkeyhint: 'next' },
    { id: 'whatsapp', core: 'whatsapp', type: 'phone', label: 'Your WhatsApp number?', hint: 'A team lead will message you here.', placeholder: '812 3456 7890', required: true, minDigits: 8, inputmode: 'tel', autocomplete: 'tel', enterkeyhint: 'next', default_country: 'ID', allowed_countries: 'any' },
    { id: 'email', core: 'email', type: 'email', label: 'Your email?', placeholder: 'you@email.com', required: true, inputmode: 'email', autocomplete: 'email', enterkeyhint: 'next' },
    { id: 'team', type: 'single', label: 'Which team?', required: true, options: [{ value: 'prophetic', label: 'Prophetic (worship · sound)' }, { value: 'gem', label: 'GEM (guest experience)' }, { value: 'production', label: 'Production (camera · recording)' }, { value: 'creative', label: 'Creative & design' }] },
    { id: 'note', type: 'longtext', label: 'Anything we should know?', hint: 'Instruments you play, tools you use, when you’re free. Optional.', required: false },
  ],
  consent: 'Your details are used only by AbbaYouth XYZ to contact you about serving.',
};
