// Speed budget: what a first visit downloads before the page can show (HTML, CSS, scripts, preloaded fonts and images).
// Run against local dev or the live site:  node scripts/budget.mjs [base]   (default http://127.0.0.1:8787)
// Fails (exit 1) when a page goes over its budget, so a heavy photo or script gets caught before it ships.
const base = (process.argv[2] || 'http://127.0.0.1:8787').replace(/\/$/, '');
const PAGES = { '/': 420, '/aboveall': 420, '/aboveall/tgbtg/tee': 420, '/ditl': 420 }; // KB each
const UA = { desktop: 'Mozilla/5.0 (X11; Linux x86_64) budget', phone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) budget' };

const size = async (u) => {
  try {
    const r = await fetch(u);
    return r.ok ? (await r.arrayBuffer()).byteLength : 0;
  } catch {
    return 0;
  }
};

let bad = 0;
for (const [path, kb] of Object.entries(PAGES)) {
  const r = await fetch(base + path, { headers: { 'User-Agent': UA.desktop } });
  const html = await r.text();
  const head = html.slice(0, html.indexOf('</head>') + 7);
  const urls = new Set();
  for (const m of head.matchAll(/<link[^>]+rel="stylesheet"[^>]+href="([^"]+)"/g)) urls.add(m[1]);
  for (const m of head.matchAll(/<script[^>]+src="([^"]+)"/g)) urls.add(m[1]);
  // preloads that apply on a phone (no min-width media query)
  for (const m of head.matchAll(/<link[^>]+rel="preload"[^>]*>/g)) {
    const tag = m[0];
    if (/media="[^"]*min-width/.test(tag)) continue;
    const href = tag.match(/href="([^"]+)"/)?.[1];
    if (href) urls.add(href);
  }
  const list = [...urls].filter((u) => u.startsWith('/'));
  const sizes = await Promise.all(list.map((u) => size(base + u)));
  const total = html.length + sizes.reduce((a, b) => a + b, 0);
  const over = total / 1024 > kb;
  bad += over;
  console.log(`${over ? 'OVER' : 'ok  '} ${path.padEnd(18)} ${(total / 1024).toFixed(0).padStart(4)} KB of ${kb} KB  (${list.length + 1} files)`);
  if (over) for (const [i, u] of list.entries()) console.log(`       ${(sizes[i] / 1024).toFixed(0).padStart(4)} KB ${u}`);
}
process.exit(bad ? 1 : 0);
