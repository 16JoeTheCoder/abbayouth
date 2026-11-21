// Runs before first paint so the studio never flashes the wrong theme. Remembered per device.
(function () {
  var t = 'light';
  try {
    t = localStorage.getItem('studio.theme') || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  } catch (e) {}
  document.documentElement.setAttribute('data-theme', t === 'dark' ? 'dark' : 'light');
  try {
    if (localStorage.getItem('studio.side') === 'rail') document.documentElement.classList.add('rail');
  } catch (e) {}
})();
