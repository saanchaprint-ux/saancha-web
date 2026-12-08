// Simple per-IP rate limiter backed by Supabase (works on serverless).
// Fail-OPEN: if the check errors, we allow the request (never block real users).
import { supabaseAdmin } from './admin.js';

export function clientIp(request) {
  const h = request.headers;
  const xff = (h.get('x-forwarded-for') || '').split(',')[0].trim();
  return xff || h.get('x-real-ip') || h.get('cf-connecting-ip') || '';
}

// Allow at most `max` hits per `windowSec` seconds for this bucket+ip.
export async function rateLimit(bucket, ip, max, windowSec) {
  if (!ip) return { ok: true };
  try {
    const sb = supabaseAdmin();
    const since = new Date(Date.now() - windowSec * 1000).toISOString();
    const { count } = await sb.from('rate_hits')
      .select('id', { count: 'exact', head: true })
      .eq('bucket', bucket).eq('ip', ip).gte('at', since);
    if ((count || 0) >= max) return { ok: false };
    await sb.from('rate_hits').insert({ bucket, ip });
    // opportunistic cleanup of rows older than a day (fire-and-forget)
    sb.from('rate_hits').delete()
      .lt('at', new Date(Date.now() - 24 * 3600 * 1000).toISOString())
      .then(() => {}, () => {});
    return { ok: true };
  } catch (e) {
    return { ok: true }; // fail-open
  }
}
