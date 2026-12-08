import { supabaseAdmin } from './admin.js';

// Storefront products — published only, newest first.
// mrp is optional: if the column doesn't exist yet, we retry without it so the shop never breaks.
const BASE = 'id,name,slug,description,image_url,images,category,base_sku,price,stock,created_at';
// optional columns that may not exist on older databases; we drop them if the query fails
const FIELD_SETS = [
  BASE + ',mrp,delivery_charge',
  BASE + ',delivery_charge',
  BASE + ',mrp',
  BASE,
];

export async function publishedProducts(limit) {
  const run = async (fields) => {
    let q = supabaseAdmin().from('cms_products')
      .select(fields)
      .eq('status', 'published')
      .order('created_at', { ascending: false })
      .order('id', { ascending: false });
    if (Number.isInteger(limit) && limit > 0) q = q.limit(limit);
    return q;
  };
  try {
    let data = null, lastErr = null;
    for (const fields of FIELD_SETS) {
      const res = await run(fields);
      if (!res.error) { data = res.data; lastErr = null; break; }
      lastErr = res.error; // likely a missing optional column — try a smaller set
    }
    if (lastErr) throw lastErr;
    return { products: data || [], error: false };
  } catch (error) {
    console.error('[catalog] Unable to load published products:', error);
    return { products: [], error: true };
  }
}
