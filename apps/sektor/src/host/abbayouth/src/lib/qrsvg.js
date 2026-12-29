// Printable QR codes for /q/<slug> short links: error correction H, the official mark in the centre
// (circle + heartbeat from design/v2/brand/abbayouth-pluit-logo.svg, its text is too small at this
// size), covering well under 20% of the code, and the short link printed underneath.
import { qrMatrix } from './qr.js';

const MARK = '<circle cx="295.5" cy="254.5" r="217.5" fill="#fff"/><path d="M 77 278 L 193 278 L 254 111 L 264 111 L 355 351 L 399 237 L 514 237 M 355 351 L 355 412" fill="none" stroke="#000" stroke-width="29" stroke-linejoin="miter"/>';
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

// Returns { svg, modules, markShare } (markShare = share of the code area the mark covers).
export function qrSvg(url, caption = url.replace(/^https?:\/\//, '')) {
  const rows = qrMatrix(url);
  const m = rows.length;
  const q = 4; // quiet zone, in modules
  const n = m + q * 2;
  let d = '';
  for (let y = 0; y < m; y++) for (let x = 0; x < m; x++) if (rows[y][x]) d += `M${x + q} ${y + q}h1v1h-1z`;
  const c = n / 2;
  const r = Math.min(0.15 * n, 0.2 * m); // black disc behind the mark
  const s = (r * 0.8) / 217.5; // logo circle (r 217.5 in logo units) sits inside the disc
  const markShare = (Math.PI * r * r) / (m * m);
  const capH = caption ? 4 : 0;
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n} ${n + capH}" shape-rendering="crispEdges" role="img" aria-label="QR code for ${esc(caption || url)}">` +
    `<rect width="${n}" height="${n + capH}" fill="#fff"/><path d="${d}" fill="#000"/>` +
    `<circle cx="${c}" cy="${c}" r="${r.toFixed(3)}" fill="#000" shape-rendering="geometricPrecision"/>` +
    `<g transform="translate(${(c - 295.5 * s).toFixed(3)} ${(c - 254.5 * s).toFixed(3)}) scale(${s.toFixed(5)})" shape-rendering="geometricPrecision">${MARK}</g>` +
    (caption ? `<text x="${c}" y="${n + 1.2}" text-anchor="middle" font-family="Helvetica, Arial, sans-serif" font-weight="700" font-size="2.1" letter-spacing=".12" fill="#111" shape-rendering="geometricPrecision">${esc(caption)}</text>` : '') +
    `</svg>`;
  return { svg, modules: m, markShare };
}
