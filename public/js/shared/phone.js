// Phone numbers, shared by the Worker and the browser (libphonenumber-js, min metadata, vendored).
// Stored form is always E.164 (+6281234567890), so wa.me links and lookups always match.
import { parsePhoneNumberFromString, AsYouType, findNumbersInText, getCountries, getCountryCallingCode } from '../../vendor/phone.mjs';

export const DEFAULT_COUNTRY = 'ID';
export { AsYouType, getCountries, getCountryCallingCode };

// Countries offered first in pickers; the rest follow alphabetically.
export const COMMON = ['ID', 'SG', 'MY', 'AU', 'US', 'GB', 'NL', 'CN', 'HK', 'TW', 'JP', 'KR', 'PH', 'TH', 'VN'];

const cc = (c) => (typeof c === 'string' && /^[A-Z]{2}$/.test(c) ? c : DEFAULT_COUNTRY);

// Checks a typed number. A leading 0 is read as `country`; "+code" picks the country by itself.
// allowed: 'any' (or empty) or an array of ISO codes. Returns { e164, country, error }.
export function checkPhone(raw, { country = DEFAULT_COUNTRY, allowed = 'any' } = {}) {
  const s = String(raw ?? '').trim();
  const digits = s.replace(/\D/g, '');
  if (!digits) return { e164: '', country: null, error: 'add your number' };
  if (digits.length > 17) return { e164: '', country: null, error: 'that number is too long' };
  const p = parsePhoneNumberFromString(s.startsWith('00') ? '+' + digits.slice(2) : s, cc(country));
  if (!p) return { e164: '', country: null, error: s.startsWith('+') ? 'check the country code after +' : 'that number looks too short' };
  if (!p.isPossible()) {
    const len = p.nationalNumber.length;
    return { e164: '', country: p.country || null, error: len < 7 ? 'that number looks too short, check the digits' : 'that number doesn’t have the right number of digits' };
  }
  if (!p.isValid() && p.nationalNumber.length < 8) return { e164: '', country: p.country || null, error: 'that number looks too short, check the digits' };
  if (!p.isValid()) return { e164: '', country: p.country || null, error: `that isn’t a valid ${p.country ? countryName(p.country) + ' ' : ''}number` };
  const list = Array.isArray(allowed) ? allowed.filter((x) => /^[A-Z]{2}$/.test(x)) : [];
  if (list.length && !list.includes(p.country)) return { e164: p.number, country: p.country, error: `only ${list.map(countryName).join(', ')} numbers can be used` };
  return { e164: p.number, country: p.country || null, error: '' };
}

// For lookups (lost QR, find my order, abuse limit): best-effort E.164 that never throws.
// Valid numbers become proper E.164; anything else keeps the v1 rule (0… → +62…).
export function normalizePhone(s, country = DEFAULT_COUNTRY) {
  const raw = String(s ?? '').trim();
  let d = raw.replace(/\D/g, '');
  if (!d) return '';
  const p = parsePhoneNumberFromString(raw.startsWith('00') ? '+' + d.slice(2) : raw, cc(country));
  if (p && p.isValid()) return p.number;
  if (!raw.startsWith('+') && d.startsWith('0')) d = '62' + d.slice(1);
  return '+' + d;
}

// "+62 812-3456-7890" style, for display.
export function formatPhone(e164) {
  const p = parsePhoneNumberFromString(String(e164 || ''));
  return p ? p.formatInternational() : String(e164 || '');
}

export const waLink = (e164) => 'https://wa.me/' + String(e164 || '').replace(/\D/g, '');

let names;
export function countryName(code) {
  try {
    names ||= new Intl.DisplayNames(['en'], { type: 'region' });
    return names.of(code) || code;
  } catch {
    return code;
  }
}

// Phone numbers found in free text, with positions. Used by autolink.
export function phonesIn(text, country = DEFAULT_COUNTRY) {
  try {
    return findNumbersInText(String(text || ''), cc(country)).map((m) => ({ start: m.startsAt, end: m.endsAt, e164: m.number.number }));
  } catch {
    return [];
  }
}
