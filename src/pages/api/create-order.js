// Create a Razorpay order. Amounts are ALWAYS recomputed on the server from the
// database — the browser's prices are never trusted.
export const prerender = false;
import { supabaseAdmin } from '../../lib/admin.js';
import { getUser } from '../../lib/supabase.js';
import { createRazorpayOrder, razorpayKeyId, razorpayConfigured } from '../../lib/razorpay.js';
import { gstBreakup, sameState } from '../../lib/gst.js';
import { rateLimit, clientIp } from '../../lib/ratelimit.js';

const J = (obj, status = 200) =>
  new Response(JSON.stringify(obj), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });

export async function POST({ request, cookies }) {
  if (!razorpayConfigured()) return J({ error: 'Payments are not configured yet.' }, 503);

  // rate limit: 10 order attempts / minute / IP
  const rl = await rateLimit('create-order', clientIp(request), 10, 60);
  if (!rl.ok) return J({ error: 'Too many attempts. Please wait a minute and try again.' }, 429);

  let body;
  try { body = await request.json(); } catch { return J({ error: 'Invalid request.' }, 400); }

  const items = Array.isArray(body?.items) ? body.items : [];
  const ship = body?.shipping || {};
  if (!items.length) return J({ error: 'Your cart is empty.' }, 400);

  // basic shipping validation
  const need = ['name', 'email', 'phone', 'line1', 'city', 'state', 'pincode'];
  for (const f of need) if (!String(ship[f] || '').trim()) return J({ error: 'Please fill all address fields.' }, 400);
  if (!/^\S+@\S+\.\S+$/.test(ship.email)) return J({ error: 'Enter a valid email.' }, 400);
  if (!/^\d{6}$/.test(String(ship.pincode).trim())) return J({ error: 'Enter a valid 6-digit pincode.' }, 400);

  const sb = supabaseAdmin();

  // fetch the real products from DB
  const slugs = [...new Set(items.map(i => String(i.slug || '')).filter(Boolean))];
  if (!slugs.length) return J({ error: 'Invalid cart.' }, 400);
  const { data: rows, error } = await sb.from('cms_products')
    .select('slug,name,base_sku,price,delivery_charge,stock,status')
    .in('slug', slugs).eq('status', 'published');
  if (error) { console.error('[create-order] products', error.message); return J({ error: 'Could not load products.' }, 500); }
  const bySlug = Object.fromEntries((rows || []).map(r => [r.slug, r]));

  // recompute totals from DB prices
  let subtotal = 0, delivery = 0;
  const lineItems = [];
  for (const it of items) {
    const p = bySlug[String(it.slug || '')];
    if (!p) return J({ error: 'A product in your cart is no longer available.' }, 400);
    const qty = Math.max(1, Math.min(999, parseInt(it.qty) || 1));
    const price = Number(p.price) || 0;
    if (price <= 0) return J({ error: `${p.name} is enquiry-only and cannot be bought online yet.` }, 400);
    const lineDelivery = Number(p.delivery_charge) || 0; // once per product line
    subtotal += price * qty;
    delivery += lineDelivery;
    lineItems.push({ slug: p.slug, name: p.name, sku: p.base_sku, price, qty, delivery: lineDelivery });
  }
  const total = Math.round((subtotal + delivery) * 100) / 100;
  if (total <= 0) return J({ error: 'Cart total is invalid.' }, 400);

  // GST config for the stored breakup (prices are GST-inclusive)
  let gstPercent = 18, companyState = 'Delhi';
  try {
    const { data: cfg } = await sb.from('settings').select('key,value').in('key', ['gst_percent', 'company_state']);
    const m = Object.fromEntries((cfg || []).map(r => [r.key, r.value]));
    if (m.gst_percent) gstPercent = Number(m.gst_percent) || 18;
    if (m.company_state) companyState = m.company_state;
  } catch {}
  const gb = gstBreakup(total, gstPercent, sameState(companyState, ship.state));

  // who is ordering (optional logged-in user)
  let userId = null;
  try { const u = await getUser(cookies); if (u) userId = u.id; } catch {}

  const orderNo = 'SA-' + Date.now().toString().slice(-7) + '-' + Math.floor(Math.random() * 90 + 10);
  const amountPaise = Math.round(total * 100);

  // create the Razorpay order first
  let rzp;
  try {
    rzp = await createRazorpayOrder(amountPaise, orderNo, { order_no: orderNo });
  } catch (e) {
    console.error('[create-order] razorpay', e.message);
    return J({ error: 'Could not start payment. Please try again.' }, 502);
  }

  // save a pending order
  const row = {
    user_id: userId, is_guest: !userId,
    order_no: orderNo,
    email: ship.email, phone: ship.phone,
    items: lineItems,
    subtotal, delivery, gst: gb.gst, total, currency: 'INR',
    razorpay_order_id: rzp.id, payment_status: 'created', status: 'pending',
    ship_name: ship.name, ship_phone: ship.phone,
    ship_line1: ship.line1, ship_line2: ship.line2 || '',
    ship_city: ship.city, ship_state: ship.state, ship_pincode: String(ship.pincode).trim(),
  };
  const { error: insErr } = await sb.from('orders').insert(row);
  if (insErr) { console.error('[create-order] insert', insErr.message); return J({ error: 'Could not save your order.' }, 500); }

  return J({
    ok: true,
    keyId: razorpayKeyId(),
    razorpayOrderId: rzp.id,
    amount: amountPaise,
    orderNo,
    prefill: { name: ship.name, email: ship.email, contact: ship.phone },
    breakdown: { subtotal, delivery, total, gst: gb.gst, gstPercent },
  });
}
