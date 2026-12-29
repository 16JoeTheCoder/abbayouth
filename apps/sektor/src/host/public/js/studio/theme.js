// Runs before first paint so the studio never flashes the wrong theme. Remembered per device.
(function () {
  var t = 'dark';
  try {
    t = localStorage.getItem('studio.theme') || 'dark';
  } catch (e) {}
  var resolved = t === 'light' ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', resolved);
  var m = document.querySelector('meta[name="theme-color"]');
  if (m) m.setAttribute('content', resolved === 'light' ? '#F5F4F1' : '#0E0E10');
  try {
    if (localStorage.getItem('studio.side') === 'rail') document.documentElement.classList.add('rail');
  } catch (e) {}
})();
