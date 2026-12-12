// Verify a Razorpay checkout payment, mark the order paid, reduce stock,
// and remember the guest for next time.
export const prerender = false;
import { supabaseAdmin } from '../../lib/admin.js';
import { verifyPaymentSignature } from '../../lib/razorpay.js';
import { sendOrderEmails } from '../../lib/email.js';

const J = (obj, status = 200) =>
  new Response(JSON.stringify(obj), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });

export async function POST({ request }) {
  let body;
  try { body = await request.json(); } catch { return J({ error: 'Invalid request.' }, 400); }
  const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = body || {};
  if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature)
    return J({ error: 'Missing payment details.' }, 400);

  if (!verifyPaymentSignature(razorpay_order_id, razorpay_payment_id, razorpay_signature))
    return J({ error: 'Payment could not be verified.' }, 400);

  const sb = supabaseAdmin();
  const { data: order, error } = await sb.from('orders')
    .select('*').eq('razorpay_order_id', razorpay_order_id).maybeSingle();
  if (error || !order) { console.error('[verify] order lookup', error?.message); return J({ error: 'Order not found.' }, 404); }

  // idempotent: if already paid, just return success
  if (order.payment_status !== 'paid') {
    const { error: upErr } = await sb.from('orders')
      .update({ payment_status: 'paid', razorpay_payment_id, status: 'confirmed' })
      .eq('razorpay_order_id', razorpay_order_id);
    if (upErr) { console.error('[verify] update', upErr.message); return J({ error: 'Could not confirm order.' }, 500); }

    // reduce stock per line (best-effort; never block confirmation)
    try {
      for (const it of (order.items || [])) {
        const { data: p } = await sb.from('cms_products').select('stock').eq('slug', it.slug).maybeSingle();
        if (p && Number(p.stock) > 0) {
          const next = Math.max(0, Number(p.stock) - Number(it.qty || 1));
          await sb.from('cms_products').update({ stock: next }).eq('slug', it.slug);
        }
      }
    } catch (e) { console.error('[verify] stock', e.message); }

    // remember guest for prefill + history
    try {
      if (order.email) {
        await sb.from('guest_customers').upsert({
          email: order.email, name: order.ship_name, phone: order.ship_phone,
          address: { line1: order.ship_line1, line2: order.ship_line2, city: order.ship_city, state: order.ship_state, pincode: order.ship_pincode },
          updated_at: new Date().toISOString(),
        }, { onConflict: 'email' });
      }
    } catch (e) { console.error('[verify] guest', e.message); }

    // send order emails (customer + owner), once per order
    try {
      if (!order.emailed) {
        const sent = await sendOrderEmails({ ...order, razorpay_payment_id, payment_status: 'paid' });
        if (sent) await sb.from('orders').update({ emailed: true }).eq('razorpay_order_id', razorpay_order_id);
      }
    } catch (e) { console.error('[verify] email', e.message); }
  }

  return J({ ok: true, orderNo: order.order_no });
}
