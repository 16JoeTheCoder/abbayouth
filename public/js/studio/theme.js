// Runs before first paint so the studio never flashes the wrong theme. Remembered per device.
(function () {
  var t = 'dark';
  try {
    t = localStorage.getItem('studio.theme') || 'dark';
  } catch (e) {}
  document.documentElement.setAttribute('data-theme', t === 'light' ? 'light' : 'dark');
  try {
    if (localStorage.getItem('studio.side') === 'rail') document.documentElement.classList.add('rail');
  } catch (e) {}
})();
