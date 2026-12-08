// Razorpay webhook — the reliable backup confirmation (fires even if the
// customer closes the browser after paying). Verifies the signature, then
// marks the order paid (idempotent).
export const prerender = false;
import { supabaseAdmin } from '../../lib/admin.js';
import { verifyWebhookSignature } from '../../lib/razorpay.js';

export async function POST({ request }) {
  const raw = await request.text();
  const sig = request.headers.get('x-razorpay-signature') || '';
  if (!verifyWebhookSignature(raw, sig)) {
    return new Response(JSON.stringify({ ok: false }), { status: 400 });
  }

  let evt;
  try { evt = JSON.parse(raw); } catch { return new Response(JSON.stringify({ ok: false }), { status: 400 }); }

  try {
    const entity = evt?.payload?.payment?.entity || evt?.payload?.order?.entity || {};
    const orderId = entity.order_id || entity.id;
    const paymentId = evt?.payload?.payment?.entity?.id || null;
    const event = evt?.event || '';

    if (orderId && (event === 'payment.captured' || event === 'order.paid')) {
      const sb = supabaseAdmin();
      const { data: order } = await sb.from('orders')
        .select('razorpay_order_id,payment_status').eq('razorpay_order_id', orderId).maybeSingle();
      if (order && order.payment_status !== 'paid') {
        await sb.from('orders').update({
          payment_status: 'paid',
          razorpay_payment_id: paymentId,
          status: 'confirmed',
        }).eq('razorpay_order_id', orderId);
      }
    }
  } catch (e) {
    console.error('[webhook]', e.message);
    // still 200 so Razorpay does not retry forever on our internal error
  }

  return new Response(JSON.stringify({ ok: true }), { status: 200 });
}
