// QR (level H) as SVG path or onto a canvas. Wraps the vendored qrcode-generator.
import qrcode from '/vendor/qrcode.mjs';

export function matrix(text) {
  const q = qrcode(0, 'H');
  q.addData(text);
  q.make();
  const n = q.getModuleCount();
  return { n, dark: (r, c) => q.isDark(r, c) };
}

export function svg(text, { quiet = 0 } = {}) {
  const { n, dark } = matrix(text);
  let d = '';
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (dark(r, c)) d += `M${c + quiet} ${r + quiet}h1v1h-1z`;
  const s = n + quiet * 2;
  const el = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  el.setAttribute('viewBox', `0 0 ${s} ${s}`);
  el.setAttribute('shape-rendering', 'crispEdges');
  el.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  p.setAttribute('d', d);
  p.setAttribute('fill', '#000');
  el.append(p);
  return el;
}

export function draw(ctx, text, x, y, size, { dark = '#000', light = '#FFFC00', quiet = 2 } = {}) {
  const { n, dark: on } = matrix(text);
  const cell = size / (n + quiet * 2);
  ctx.fillStyle = light;
  ctx.fillRect(x, y, size, size);
  ctx.fillStyle = dark;
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (on(r, c)) ctx.fillRect(Math.floor(x + (c + quiet) * cell), Math.floor(y + (r + quiet) * cell), Math.ceil(cell), Math.ceil(cell));
}
