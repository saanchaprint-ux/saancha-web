// Razorpay helpers — SERVER ONLY. Keys live in Vercel env, never in the browser.
import { createHmac } from 'node:crypto';

function keys() {
  return {
    id:      import.meta.env.RAZORPAY_KEY_ID || '',
    secret:  import.meta.env.RAZORPAY_KEY_SECRET || '',
    webhook: import.meta.env.RAZORPAY_WEBHOOK_SECRET || '',
  };
}

// Key ID is safe to expose to the browser (checkout popup needs it). Secret is NOT.
export function razorpayKeyId() { return import.meta.env.RAZORPAY_KEY_ID || ''; }
export function razorpayConfigured() { const k = keys(); return !!(k.id && k.secret); }

// Create an order on Razorpay. amountPaise = integer paise (₹1 = 100).
export async function createRazorpayOrder(amountPaise, receipt, notes) {
  const k = keys();
  if (!k.id || !k.secret) throw new Error('Razorpay keys not configured');
  const auth = Buffer.from(`${k.id}:${k.secret}`).toString('base64');
  const res = await fetch('https://api.razorpay.com/v1/orders', {
    method: 'POST',
    headers: { 'Authorization': `Basic ${auth}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ amount: amountPaise, currency: 'INR', receipt: receipt || '', notes: notes || {} }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error?.description || 'Razorpay order create failed');
  return data; // { id: "order_...", amount, currency, ... }
}

// Checkout signature = HMAC_SHA256(razorpay_order_id + "|" + razorpay_payment_id, key_secret)
export function verifyPaymentSignature(orderId, paymentId, signature) {
  const k = keys();
  if (!k.secret || !orderId || !paymentId || !signature) return false;
  const expected = createHmac('sha256', k.secret).update(`${orderId}|${paymentId}`).digest('hex');
  return timingEqual(expected, signature);
}

// Webhook signature = HMAC_SHA256(rawBody, webhook_secret) from header X-Razorpay-Signature
export function verifyWebhookSignature(rawBody, signature) {
  const k = keys();
  if (!k.webhook || !signature) return false;
  const expected = createHmac('sha256', k.webhook).update(rawBody).digest('hex');
  return timingEqual(expected, signature);
}

// constant-time string compare (equal length guard built in)
function timingEqual(a, b) {
  if (!a || !b || a.length !== b.length) return false;
  let out = 0;
  for (let i = 0; i < a.length; i++) out |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return out === 0;
}
