// Pass: real QR (level H) of the signed URL, save-as-image, resend email.
import { $, pageData, api, toast } from './lib.js';
import { svg, draw } from './qr.js';

const D = pageData();
$('#pname').textContent = D.name;
$('#cname').textContent = D.name;
$('#code').textContent = D.code;
$('#qr').append(svg(D.url));

const text = (sel) => $(sel).textContent.trim();

$('#save').addEventListener('click', async () => {
  await document.fonts.ready;
  const W = 1080, H = 1500;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const x = c.getContext('2d');
  x.fillStyle = '#000';
  x.fillRect(0, 0, W, H);
  x.fillStyle = '#0B0012';
  x.fillRect(80, 120, W - 160, H - 240);
  x.strokeStyle = '#711C92';
  x.lineWidth = 3;
  x.strokeRect(80, 120, W - 160, H - 240);
  x.fillStyle = '#FFFC00';
  x.font = '64px Bootzy, "Helvetica World", sans-serif';
  x.fillText(text('[data-c="event.name"]'), 130, 230);
  x.font = '700 34px "Helvetica World", Helvetica, Arial, sans-serif';
  x.fillStyle = '#C7B3E0';
  x.textAlign = 'right';
  x.fillText(text('[data-c="pass.admit"]'), W - 130, 222);
  x.textAlign = 'left';
  draw(x, D.url, (W - 640) / 2, 290, 640);
  x.fillStyle = '#DFF459';
  x.font = '700 64px "Helvetica World", Helvetica, Arial, sans-serif';
  x.textAlign = 'center';
  x.letterSpacing = '9px';
  x.fillText(D.code, W / 2, 1020);
  x.letterSpacing = '0px';
  x.setLineDash([16, 12]);
  x.beginPath();
  x.moveTo(80, 1090);
  x.lineTo(W - 80, 1090);
  x.stroke();
  x.setLineDash([]);
  x.textAlign = 'left';
  const cell = (label, value, cx, cy) => {
    x.fillStyle = '#C7B3E0';
    x.font = '700 30px "Helvetica World", Helvetica, Arial, sans-serif';
    x.fillText(label, cx, cy);
    x.fillStyle = '#FFFC00';
    x.font = '700 42px "Helvetica World", Helvetica, Arial, sans-serif';
    let v = value;
    while (x.measureText(v).width > 400 && v.length > 4) v = v.slice(0, -2);
    x.fillText(v === value ? v : v + '…', cx, cy + 52);
  };
  cell('name', D.name, 130, 1160);
  cell('where', text('.cells2 [data-c="event.venue"]'), 560, 1160);
  cell('date', text('.cells2 [data-c="event.when"]'), 130, 1280);
  c.toBlob((b) => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(b);
    a.download = 'ditl-pass.png';
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    toast('saved. open your photos or downloads to find it.');
  }, 'image/png');
});

$('#resend').addEventListener('click', async (e) => {
  const b = e.currentTarget;
  b.disabled = true;
  try {
    await api('/api/pass/resend', { method: 'POST', body: { token: D.token } });
    toast('sent. check your inbox (and spam).');
  } catch (err) {
    toast(err.message);
  } finally {
    setTimeout(() => (b.disabled = false), 4000);
  }
});
