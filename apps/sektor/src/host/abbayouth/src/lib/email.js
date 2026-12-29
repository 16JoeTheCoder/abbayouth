// Transactional email via the Resend HTTP API (env.RESEND_API_KEY). Every user value is escaped.
import { escapeHtml as e } from './http.js';
import { qrPng } from './qr.js';
import { idr } from '../../../public/js/shared/stock.js';

const b64 = (u8) => {
  let s = '';
  for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
  return btoa(s);
};

export async function sendMail(env, msg) {
  const from = `AbbaYouth XYZ <${env.MAIL_FROM || 'noreply@abbayouthpluit.com'}>`;
  if (!env.RESEND_API_KEY) {
    console.log('[email:dev]', msg.to, msg.subject);
    return true;
  }
  try {
    const body = { from, to: [msg.to], subject: msg.subject, html: msg.html, text: msg.text };
    if (msg.attachments) {
      body.attachments = msg.attachments.map((a) => ({ filename: a.filename, content: b64(a.content), content_type: a.type, content_id: a.contentId }));
    }
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!res.ok) throw new Error(res.status + ' ' + (await res.text()).slice(0, 200));
    return true;
  } catch (err) {
    console.error('email failed', msg.subject, err && err.message);
    return false;
  }
}

const wrap = (title, inner) => `<!doctype html><html><body style="margin:0;background:#000;color:#DFF459;font-family:Helvetica,Arial,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#000"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px">
<tr><td style="font-size:28px;font-weight:700;color:#FFFC00;padding-bottom:16px">${title}</td></tr>
${inner}
<tr><td style="padding-top:28px;font-size:13px;color:#C7B3E0">AbbaYouth XYZ · abbayouthpluit.com</td></tr>
</table></td></tr></table></body></html>`;

const p = (s, color = '#DFF459') => `<tr><td style="font-size:16px;line-height:1.5;color:${color};padding-bottom:12px">${s}</td></tr>`;
const btn = (href, label) => `<tr><td style="padding:8px 0 16px"><a href="${e(href)}" style="display:inline-block;background:#FFFC00;color:#000;font-weight:700;font-size:17px;text-decoration:none;padding:14px 24px">${e(label)}</a></td></tr>`;

export async function passEmail(env, cfg, reg, token) {
  const site = env.SITE_URL || 'https://abbayouthpluit.com';
  const url = `${site}/p/${token}`;
  const c = cfg.content;
  const png = await qrPng(url, { scale: 8 });
  const html = wrap(`${e(c['pass.title'])} ${e(reg.name)}`, [
    p(`${e(c['event.name'])} · ${e(c['event.when'])} · ${e(c['event.venue'])}`),
    `<tr><td style="padding:8px 0 12px"><img src="cid:passqr" width="232" height="232" alt="your QR pass" style="display:block;background:#FFFC00"></td></tr>`,
    p(`manual code: <strong style="color:#FFFC00;letter-spacing:.14em">${e(reg.code)}</strong>`),
    btn(url, 'open your pass'),
    p(e(c['pass.note']), '#C7B3E0'),
  ].join(''));
  const text = `${c['pass.title']} ${reg.name}\n\n${c['event.name']} · ${c['event.when']} · ${c['event.venue']}\n\nYour pass: ${url}\nManual code: ${reg.code}\n\n${c['pass.note']}`;
  return sendMail(env, {
    to: reg.email,
    subject: `your pass · ${c['event.name']}`,
    html,
    text,
    attachments: [{ disposition: 'inline', contentId: 'passqr', filename: 'pass-qr.png', type: 'image/png', content: png }],
  });
}

// One clean email with the phone-first QR portal link + attendee list (never attaches 20–500 inline PNGs).
// input: { label, portalUrl, regs: [{ name, code, token }] } (or legacy array of regs)
export async function bulkPassEmail(env, cfg, email, input) {
  const site = env.SITE_URL || 'https://abbayouthpluit.com';
  const c = cfg.content;
  const isArr = Array.isArray(input);
  const regs = isArr ? input : input?.regs || [];
  const label = isArr ? '' : input?.label || '';
  const portalUrl = isArr ? '' : input?.portalUrl || '';
  const heading = label ? `${label} (${regs.length} passes)` : `your passes (${regs.length})`;
  const htmlParts = [
    p(`${e(c['event.name'])} · ${e(c['event.when'])} · ${e(c['event.venue'])}`),
    p(`${regs.length} pass${regs.length === 1 ? '' : 'es'} are ready. Open the phone-friendly QR portal below to search any name and save each QR pass in one tap.`),
  ];
  const textLines = [
    `${c['event.name']} · ${c['event.when']} · ${c['event.venue']}`,
    label ? `Batch: ${label}` : '',
    `${regs.length} pass${regs.length === 1 ? '' : 'es'} ready.`,
    portalUrl ? `QR Portal (share with your group): ${portalUrl}` : '',
  ].filter(Boolean);
  if (portalUrl) {
    htmlParts.push(btn(portalUrl, 'open qr portal'));
    htmlParts.push(p(`Shareable link: <a href="${e(portalUrl)}" style="color:#FFFC00">${e(portalUrl)}</a>`, '#C7B3E0'));
  }
  const rowsHtml = regs
    .map((reg) => {
      const url = `${site}/p/${reg.token}`;
      textLines.push(`- ${reg.name} (code ${reg.code}): ${url}`);
      return `<tr><td style="padding:8px 0;border-top:1px solid #2B2724;font-size:15px;color:#F4EDE1"><strong>${e(reg.name)}</strong></td><td align="right" style="padding:8px 0;border-top:1px solid #2B2724;font-size:14px;color:#DFF459;font-family:monospace">${e(reg.code)}</td></tr>`;
    })
    .join('');
  if (rowsHtml) {
    htmlParts.push(`<tr><td style="padding:12px 0"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">${rowsHtml}</table></td></tr>`);
  }
  htmlParts.push(p(e(c['pass.note']), '#C7B3E0'));
  const html = wrap(e(heading), htmlParts.join(''));
  const text = `${textLines.join('\n')}\n\n${c['pass.note']}`;
  return sendMail(env, {
    to: email,
    subject: label ? `qr portal · ${label} (${regs.length})` : `your passes · ${c['event.name']} (${regs.length})`,
    html,
    text,
  });
}

const itemsHtml = (items) => items.map((i) => `${e(i.product_name)} · ${e(i.variant_label)} × ${i.qty}`).join('<br>');
const itemsText = (items) => items.map((i) => `${i.product_name} · ${i.variant_label} x ${i.qty}`).join('\n');

export async function orderPlacedEmail(env, order, items, orderUrl) {
  const html = wrap('order received', [
    p(`hi ${e(order.name)}, we’re holding your items for 60 minutes.`),
    p(itemsHtml(items)),
    p(`total <strong style="color:#FFFC00">${idr(order.subtotal)}</strong>`),
    btn(orderUrl, 'pay and upload proof'),
    p(`order ${e(order.id)} · pickup at church only`, '#C7B3E0'),
  ].join(''));
  return sendMail(env, { to: order.email, subject: `order ${order.id}: pay within 60 minutes`, html, text: `Order ${order.id}\n${itemsText(items)}\nTotal ${idr(order.subtotal)}\nPay and upload proof: ${orderUrl}` });
}

export async function ticketEmail(env, order, items, token) {
  const site = env.SITE_URL || 'https://abbayouthpluit.com';
  const url = `${site}/o/${token}`;
  const png = await qrPng(url, { scale: 8 });
  const html = wrap('payment approved', [
    p(`thanks ${e(order.name)}, your order is paid. show this QR at the merch table at church.`),
    `<tr><td style="padding:8px 0 12px"><img src="cid:ticketqr" width="232" height="232" alt="your order QR" style="display:block;background:#FFFC00"></td></tr>`,
    p(`<strong style="color:#FFFC00">${e(order.name)}</strong><br>${itemsHtml(items)}`),
    btn(url, 'open your ticket'),
    p(`order ${e(order.id)}`, '#C7B3E0'),
  ].join(''));
  return sendMail(env, {
    to: order.email,
    subject: `your ticket · order ${order.id}`,
    html,
    text: `Payment approved. Ticket: ${url}\n${order.name}\n${itemsText(items)}`,
    attachments: [{ disposition: 'inline', contentId: 'ticketqr', filename: 'ticket-qr.png', type: 'image/png', content: png }],
  });
}

export async function receiptEmail(env, order, items, orderUrl, method = null) {
  const payLabel = method ? `paid via ${String(method).toUpperCase()}` : 'paid at the booth';
  const html = wrap('order receipt', [
    p(`thanks ${e(order.name)}, here is your receipt for your aboveall merch purchase (${e(payLabel)}, collected at the booth).`),
    p(`<strong style="color:#FFFC00">${e(order.name)}</strong><br>${itemsHtml(items)}`),
    p(`total <strong style="color:#FFFC00">${idr(order.subtotal)}</strong>`),
    orderUrl ? btn(orderUrl, 'view order receipt') : '',
    p(`order ${e(order.id)} · aboveall · to god be the glory`, '#C7B3E0'),
  ].join(''));
  return sendMail(env, {
    to: order.email,
    subject: `your receipt · order ${order.id}`,
    html,
    text: `Order Receipt ${order.id} (${payLabel})\n${order.name}\n${itemsText(items)}\nTotal ${idr(order.subtotal)}${orderUrl ? `\nView order: ${orderUrl}` : ''}`,
  });
}

export async function rejectedEmail(env, order, reason, managerWa) {
  const wa = managerWa ? `https://wa.me/${managerWa.replace(/\D/g, '')}` : '';
  const html = wrap('payment not approved', [
    p(`hi ${e(order.name)}, we couldn’t approve the payment for order ${e(order.id)}, so the items went back on sale.`),
    reason ? p(`reason: ${e(reason)}`) : '',
    wa ? btn(wa, 'message the shop manager') : '',
  ].join(''));
  return sendMail(env, { to: order.email, subject: `order ${order.id}: payment not approved`, html, text: `We couldn't approve the payment for order ${order.id}. ${reason || ''} ${wa}` });
}

export async function alertEmail(env, to, subject, lines) {
  if (!to) return false;
  const html = wrap(e(subject), lines.map((l) => p(e(l))).join(''));
  return sendMail(env, { to, subject: `[abbayouthpluit] ${subject}`, html, text: lines.join('\n') });
}
