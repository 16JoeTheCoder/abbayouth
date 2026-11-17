// Attendee CSV: locked core fields, then one column per question (current, then retired),
// then registered_at, checked_in_at. Old answers export under the label they last had.
import { toCsv, localTime, localDate } from './csv.js';
import { answerText } from './form.js';

// versions: form definitions, oldest first; current: the published definition.
export function attendeeColumns(current, versions = []) {
  const cols = [];
  const seen = new Set();
  const add = (q) => {
    if (q.core || seen.has(q.id)) return;
    seen.add(q.id);
    cols.push(q);
  };
  for (const q of current.questions) if (!q.retired) add(q);
  for (const q of current.questions) if (q.retired) add(q);
  for (let i = versions.length - 1; i >= 0; i--) for (const q of versions[i].questions || []) add(q);
  return cols;
}

const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'question';

export function attendeeCsv(current, versions, regs) {
  const cols = attendeeColumns(current, versions);
  const used = new Set(['name', 'email', 'whatsapp', 'registered_at', 'checked_in_at']);
  const header = ['name', 'email', 'whatsapp'];
  for (const q of cols) {
    let h = slug(q.label);
    while (used.has(h)) h += '_' + q.id;
    used.add(h);
    header.push(h);
  }
  header.push('registered_at', 'checked_in_at');
  const rows = regs.map((r) => {
    const a = typeof r.answers === 'string' ? JSON.parse(r.answers || '{}') : r.answers || {};
    return [r.name, r.email, r.whatsapp, ...cols.map((q) => answerText(q, a)), localTime(r.registered_at), localTime(r.checked_in_at)];
  });
  return toCsv(header, rows);
}

export const attendeeFilename = (now = Date.now()) => `ditl-registrations-${localDate(now)}.csv`;
