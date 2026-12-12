// Transactional order emails via Resend. SERVER ONLY.
// Needs env RESEND_API_KEY. From address must be on your Resend-verified domain.
import { site } from '../data/site.js';

const FROM = import.meta.env.ORDER_EMAIL_FROM || `Saancha <orders@saancha.in>`;
const OWNER_TO = import.meta.env.ORDER_EMAIL_TO || site.email || 'saanchaprint@gmail.com';

const inr = (n) => '₹' + Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// one low-level send
export async function sendEmail({ to, subject, html, replyTo }) {
  const key = import.meta.env.RESEND_API_KEY;
  if (!key) { console.error('[email] RESEND_API_KEY missing'); return false; }
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: FROM, to: Array.isArray(to) ? to : [to], subject, html, ...(replyTo ? { reply_to: replyTo } : {}) }),
    });
    if (!res.ok) { const t = await res.text().catch(() => ''); console.error('[email] send failed', res.status, t.slice(0, 200)); return false; }
    return true;
  } catch (e) { console.error('[email]', e.message); return false; }
}

// ---- branded shell ----
function shell(preheader, inner) {
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:#f4f4f2;">
<span style="display:none;max-height:0;overflow:hidden;opacity:0;">${esc(preheader)}</span>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f4f2;padding:28px 12px;">
<tr><td align="center">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:600px;max-width:100%;background:#ffffff;border-radius:14px;overflow:hidden;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;">
  <tr><td style="background:#141414;padding:26px 32px;border-bottom:3px solid #c8963e;">
    <div style="font-size:24px;letter-spacing:.04em;color:#ffffff;font-weight:700;">Saancha</div>
    <div style="font-size:12px;letter-spacing:.14em;text-transform:uppercase;color:#c8963e;margin-top:4px;">Casting moulds, made in Delhi</div>
  </td></tr>
  <tr><td style="padding:32px;color:#1a1a1a;font-size:15px;line-height:1.6;">${inner}</td></tr>
  <tr><td style="background:#faf9f7;padding:22px 32px;border-top:1px solid #eee;color:#888;font-size:12px;line-height:1.6;">
    Questions? Reply to this email or write to <a href="mailto:${esc(site.email)}" style="color:#c8963e;">${esc(site.email)}</a>.<br>
    ${esc(site.name)} · ${esc(site.city)} · <a href="${esc(site.domain)}" style="color:#c8963e;">${esc(site.domain.replace('https://',''))}</a>
  </td></tr>
</table>
</td></tr></table></body></html>`;
}

function itemsTable(order) {
  const rows = (order.items || []).map(i => `
    <tr>
      <td style="padding:10px 0;border-bottom:1px solid #f0f0f0;font-size:14px;">${esc(i.name)} <span style="color:#999;">× ${i.qty}</span></td>
      <td style="padding:10px 0;border-bottom:1px solid #f0f0f0;font-size:14px;text-align:right;">${inr((Number(i.price)||0)*(Number(i.qty)||0))}</td>
    </tr>`).join('');
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:8px 0 4px;">
    ${rows}
    <tr><td style="padding:10px 0 2px;color:#666;font-size:13px;">Subtotal</td><td style="padding:10px 0 2px;text-align:right;color:#666;font-size:13px;">${inr(order.subtotal)}</td></tr>
    <tr><td style="padding:2px 0;color:#666;font-size:13px;">Delivery</td><td style="padding:2px 0;text-align:right;color:#666;font-size:13px;">${Number(order.delivery)>0?inr(order.delivery):'Free'}</td></tr>
    <tr><td style="padding:10px 0 0;font-weight:700;font-size:16px;border-top:2px solid #141414;">Total</td><td style="padding:10px 0 0;text-align:right;font-weight:700;font-size:16px;border-top:2px solid #141414;">${inr(order.total)}</td></tr>
  </table>`;
}

function addressBlock(order) {
  return `<div style="color:#444;font-size:14px;line-height:1.6;">
    <strong>${esc(order.ship_name)}</strong><br>
    ${esc(order.ship_line1)}${order.ship_line2 ? ', ' + esc(order.ship_line2) : ''}<br>
    ${esc(order.ship_city)}, ${esc(order.ship_state)} ${esc(order.ship_pincode)}<br>
    ${esc(order.phone)}${order.email ? ' · ' + esc(order.email) : ''}
  </div>`;
}

function button(href, label) {
  return `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:22px 0 6px;"><tr>
    <td style="background:#c8963e;border-radius:9px;">
      <a href="${esc(href)}" style="display:inline-block;padding:13px 26px;color:#141414;font-weight:700;font-size:14px;text-decoration:none;">${esc(label)}</a>
    </td></tr></table>`;
}

// ---- customer confirmation ----
function customerHtml(order) {
  const invoice = order.razorpay_payment_id
    ? `${site.domain}/invoice/${encodeURIComponent(order.order_no)}?p=${encodeURIComponent(order.razorpay_payment_id)}`
    : `${site.domain}/account`;
  const inner = `
    <h1 style="margin:0 0 6px;font-size:22px;">Thank you, ${esc((order.ship_name||'').split(' ')[0]||'there')}</h1>
    <p style="margin:0 0 18px;color:#555;">Your order is confirmed and we have started working on it. Here are the details.</p>
    <p style="margin:0 0 18px;font-size:14px;"><strong>Order no:</strong> ${esc(order.order_no)}</p>
    <h3 style="margin:18px 0 4px;font-size:13px;letter-spacing:.08em;text-transform:uppercase;color:#999;">Order</h3>
    ${itemsTable(order)}
    <h3 style="margin:24px 0 8px;font-size:13px;letter-spacing:.08em;text-transform:uppercase;color:#999;">Delivery address</h3>
    ${addressBlock(order)}
    ${button(invoice, 'View your GST invoice')}
    <p style="margin:18px 0 0;color:#888;font-size:13px;">We will email you again when your order ships. Prices include GST; the full tax breakup is on your invoice.</p>`;
  return shell(`Your Saancha order ${order.order_no} is confirmed`, inner);
}

// ---- owner notification ----
function ownerHtml(order) {
  const inner = `
    <h1 style="margin:0 0 6px;font-size:22px;">New paid order</h1>
    <p style="margin:0 0 18px;color:#555;">A new order was placed and paid on saancha.in.</p>
    <p style="margin:0 0 4px;font-size:14px;"><strong>Order no:</strong> ${esc(order.order_no)}</p>
    <p style="margin:0 0 18px;font-size:14px;"><strong>Payment id:</strong> ${esc(order.razorpay_payment_id||'-')}</p>
    <h3 style="margin:18px 0 4px;font-size:13px;letter-spacing:.08em;text-transform:uppercase;color:#999;">Items</h3>
    ${itemsTable(order)}
    <h3 style="margin:24px 0 8px;font-size:13px;letter-spacing:.08em;text-transform:uppercase;color:#999;">Customer &amp; delivery</h3>
    ${addressBlock(order)}
    ${button(`${site.domain}/admin`, 'Open admin orders')}`;
  return shell(`New order ${order.order_no} · ${inr(order.total)}`, inner);
}

// send both; returns true if at least one attempt was made (key present)
export async function sendOrderEmails(order) {
  if (!import.meta.env.RESEND_API_KEY) return false;
  const tasks = [];
  if (order.email) tasks.push(sendEmail({ to: order.email, subject: `Your Saancha order is confirmed (${order.order_no})`, html: customerHtml(order), replyTo: site.email }));
  tasks.push(sendEmail({ to: OWNER_TO, subject: `New order ${order.order_no} · ${inr(order.total)}`, html: ownerHtml(order), replyTo: order.email || undefined }));
  try { await Promise.all(tasks); } catch {}
  return true;
}
