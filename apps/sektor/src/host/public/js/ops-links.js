// Inside the ops frame (/_ops/*), keep desk and scanner links on /_ops/ routes.
// External file because the page CSP (script-src 'self') blocks inline scripts.
if (location.pathname.startsWith('/_ops/')) {
  const MAP = { '/admin': '/_ops/studio', '/desk': '/_ops/desk', '/admin/walkin': '/_ops/walkin', '/scan': '/_ops/scan' };
  const fix = () => {
    for (const a of document.querySelectorAll('a[href]')) {
      const to = MAP[a.getAttribute('href')];
      if (to) a.setAttribute('href', to);
    }
  };
  fix();
  // Also catch links that page scripts add or change later.
  new MutationObserver(fix).observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ['href'] });
}
