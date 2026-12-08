// Delete the logged-in customer's account and personal data (DPDP: right to erasure).
// Orders are kept for tax/business records but stripped of personal details.
export const prerender = false;
import { supabaseAdmin } from '../../lib/admin.js';
import { getUser } from '../../lib/supabase.js';

const J = (obj, status = 200) =>
  new Response(JSON.stringify(obj), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });

export async function POST({ request, cookies }) {
  const user = await getUser(cookies);
  if (!user) return J({ error: 'Not logged in.' }, 401);

  const sb = supabaseAdmin();
  try {
    // 1) anonymise this user's orders (keep records, remove personal data)
    await sb.from('orders').update({
      user_id: null, is_guest: true,
      email: null, phone: null,
      ship_name: 'Deleted', ship_phone: null, ship_line1: null, ship_line2: null,
      ship_city: null, ship_state: null, ship_pincode: null,
    }).eq('user_id', user.id);

    // 2) delete addresses + quote requests linked to the user
    await sb.from('addresses').delete().eq('user_id', user.id);
    try { await sb.from('quote_requests').update({ user_id: null }).eq('user_id', user.id); } catch {}

    // 3) delete profile
    await sb.from('profiles').delete().eq('id', user.id);

    // 4) delete the auth user itself
    await sb.auth.admin.deleteUser(user.id);
  } catch (e) {
    console.error('[delete-account]', e.message);
    return J({ error: 'Could not delete account. Please email us and we will remove it.' }, 500);
  }

  // clear session cookies
  for (const c of ['sb-access-token', 'sb-refresh-token', 'sb-auth']) {
    cookies.set(c, '', { path: '/', maxAge: 0, expires: new Date(0) });
  }
  return J({ ok: true });
}
