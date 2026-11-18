// CSV per the handoff: header row, CRLF, RFC 4180 quoting, formula-injection guard,
// UTF-8 BOM, local times as YYYY-MM-DD HH:mm (24h, Asia/Jakarta). Shared by Worker and browser.

export const BOM = '﻿';

export function cell(v) {
  let s = v == null ? '' : String(v);
  // Block spreadsheet formula injection. = + - @ and leading tab/CR all start formulas in some apps.
  // Plain numbers like +62812… or -5 are left alone (they can't run as formulas).
  if (/^[=+\-@\t\r]/.test(s) && !/^[+-]?[\d ]+$/.test(s)) s = "'" + s;
  if (/[",\r\n]/.test(s)) s = '"' + s.replace(/"/g, '""') + '"';
  return s;
}

export function toCsv(header, rows) {
  const lines = [header.map(cell).join(',')];
  for (const r of rows) lines.push(r.map(cell).join(','));
  return BOM + lines.join('\r\n') + '\r\n';
}

const WIB = 7 * 3600 * 1000; // Asia/Jakarta has no DST
export function localTime(ms) {
  if (ms == null || ms === '') return '';
  const d = new Date(Number(ms) + WIB);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`;
}
export function localDate(ms) {
  return localTime(ms).slice(0, 10);
}

// Minimal RFC 4180 parser for imports. Returns array of rows (arrays of strings).
export function parseCsv(text) {
  const s = String(text).replace(/^﻿/, '');
  const rows = [];
  let row = [];
  let f = '';
  let q = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) {
      if (c === '"') {
        if (s[i + 1] === '"') { f += '"'; i++; } else q = false;
      } else f += c;
    } else if (c === '"' && f === '') q = true;
    else if (c === ',') { row.push(f); f = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && s[i + 1] === '\n') i++;
      row.push(f); f = '';
      if (row.length > 1 || row[0] !== '') rows.push(row);
      row = [];
    } else f += c;
  }
  if (f !== '' || row.length) { row.push(f); if (row.length > 1 || row[0] !== '') rows.push(row); }
  return rows;
}
