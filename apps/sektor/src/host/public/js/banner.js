// Calm "complete your payment" banner on every page while a shop hold is open.
// The server owns the hold; this only shows the time left and links back to the order.
import { store, clock, api } from './lib.js';

const KEY = 'ditl.order';
const o = store.get(KEY);

function mount(order) {
  if (location.pathname.startsWith('/aboveall/order/')) return; // the order page shows its own timer
  const bar = document.createElement('a');
  bar.href = order.url;
  bar.className = 'holdbar';
  bar.setAttribute('role', 'status');
  const css = document.createElement('style');
  css.textContent = `.holdbar{position:fixed;left:12px;right:12px;bottom:12px;z-index:90;display:flex;justify-content:space-between;align-items:center;gap:12px;min-height:48px;padding:10px 16px;background:#0D0D0D;color:#F2F2F2;border:1px solid #2E2E2E;font:700 15px/1.2 "Helvetica World",Helvetica,Arial,sans-serif;letter-spacing:0;text-transform:lowercase;text-decoration:none;max-width:560px;margin:0 auto}
.holdbar b{color:#FFFC00;font-variant-numeric:tabular-nums}.holdbar:hover{border-color:#F2F2F2;color:#F2F2F2}.holdbar:focus-visible{outline:2px solid #FFFC00;outline-offset:2px}`;
  document.head.append(css);
  document.body.append(bar);
  document.body.classList.add('has-holdbar');
  const skew = (order.now || Date.now()) - Date.now();
  const tick = () => {
    const left = order.hold_until - (Date.now() + skew);
    if (left <= 0) {
      bar.remove();
      document.body.classList.remove('has-holdbar');
      store.del(KEY);
      return;
    }
    bar.textContent = '';
    bar.append('complete your payment · order ' + order.id + ' ');
    const b = document.createElement('b');
    b.textContent = clock(left) + ' left';
    bar.append(b);
    setTimeout(tick, 1000);
  };
  tick();
}

if (o && o.token && o.hold_until > Date.now()) {
  // Re-check the server: once proof is uploaded (or the order is decided) the banner goes away.
  api(`/api/shop/order/${o.token}`)
    .then((s) => {
      if (s.status === 'pending' && s.hold_until > s.now) mount({ ...o, hold_until: s.hold_until, now: s.now });
      else store.del(KEY);
    })
    .catch((e) => {
      if (!e.offline) store.del(KEY);
    });
} else if (o) store.del(KEY);
