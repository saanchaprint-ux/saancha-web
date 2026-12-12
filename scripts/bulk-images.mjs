/*
  Saancha — bulk product image updater
  ------------------------------------------------------------------
  Updates product PHOTOS in bulk. Does NOT touch product name or price.

  HOW IT MATCHES:
    Put each product's photos inside a sub-folder named by the product's
    slug OR its SKU. Up to 5 photos per product (sorted by file name).

    product-images/
      single-rose/          <- folder name = product slug (or SKU)
        1.jpg
        2.jpg
        3.jpg
      rectangular-ribbed-tray/
        a.png
        b.png
      ...

  WHAT IT DOES per folder:
    - finds the product by slug, then by SKU, then by exact name
    - squares + compresses each photo to WebP (1200x1200)
    - uploads to Supabase Storage (bucket: site-images)
    - sets the product's images + main image_url
    - leaves name, price, everything else untouched

  SAFE TO RE-RUN. Run with --dry to preview without changing anything.

  SETUP (once, on your computer):
    1) Node 18+ installed
    2) In this project folder run:  npm i @supabase/supabase-js sharp
    3) Make a file named  .env  in this folder with:
         PUBLIC_SUPABASE_URL=https://xxxx.supabase.co
         SUPABASE_SERVICE_ROLE=eyJhbGc...the service_role key...
       (service_role key: Supabase -> Project Settings -> API -> service_role.
        NEVER put this key on GitHub. The .env stays only on your PC.)

  RUN:
    node scripts/bulk-images.mjs ./product-images          (preview first: add --dry)
    node scripts/bulk-images.mjs ./product-images --dry
*/
import { createClient } from '@supabase/supabase-js';
import sharp from 'sharp';
import fs from 'node:fs';
import path from 'node:path';

// ---- load .env (simple parser, no extra dependency) ----
try {
  const envPath = path.resolve('.env');
  if (fs.existsSync(envPath)) {
    for (const line of fs.readFileSync(envPath, 'utf8').split('\n')) {
      const m = line.match(/^\s*([\w.]+)\s*=\s*(.*)\s*$/);
      if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
    }
  }
} catch {}

const URL = process.env.PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
const KEY = process.env.SUPABASE_SERVICE_ROLE;
const BUCKET = 'site-images';
const MAX_PHOTOS = 5;
const DRY = process.argv.includes('--dry');
const dir = process.argv.find((a, i) => i >= 2 && !a.startsWith('--'));

if (!URL || !KEY) { console.error('❌ Set PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE (in .env or env vars).'); process.exit(1); }
if (!dir || !fs.existsSync(dir)) { console.error('❌ Give the images folder path, e.g.  node scripts/bulk-images.mjs ./product-images'); process.exit(1); }

const sb = createClient(URL, KEY, { auth: { persistSession: false } });
const IMG_RE = /\.(jpe?g|png|webp|avif)$/i;

async function findProduct(folderName) {
  const name = folderName.trim();
  // try slug, then base_sku (case-insensitive), then exact name
  let { data } = await sb.from('cms_products').select('id,slug,base_sku,name').eq('slug', name).maybeSingle();
  if (data) return data;
  ({ data } = await sb.from('cms_products').select('id,slug,base_sku,name').ilike('base_sku', name).maybeSingle());
  if (data) return data;
  ({ data } = await sb.from('cms_products').select('id,slug,base_sku,name').ilike('name', name).maybeSingle());
  return data || null;
}

async function run() {
  const folders = fs.readdirSync(dir, { withFileTypes: true }).filter(d => d.isDirectory());
  if (!folders.length) { console.error('❌ No sub-folders found in', dir); process.exit(1); }
  console.log(`\n${DRY ? '🔎 DRY RUN — nothing will be changed' : '🚀 Uploading'} · ${folders.length} folders\n`);

  let ok = 0, skip = 0;
  for (const f of folders) {
    const folderPath = path.join(dir, f.name);
    const files = fs.readdirSync(folderPath).filter(n => IMG_RE.test(n)).sort().slice(0, MAX_PHOTOS);
    if (!files.length) { console.log(`⚠️  ${f.name}: no images, skipped`); skip++; continue; }

    const product = await findProduct(f.name);
    if (!product) { console.log(`⚠️  ${f.name}: no matching product (slug/SKU/name), skipped`); skip++; continue; }

    if (DRY) { console.log(`✅ ${f.name} -> "${product.name}" (${files.length} photo(s))`); ok++; continue; }

    const images = [];
    let pos = 0;
    for (const file of files) {
      pos++;
      const buf = await sharp(path.join(folderPath, file))
        .resize(1200, 1200, { fit: 'cover', position: 'centre' })
        .webp({ quality: 82 }).toBuffer();
      const key = `products/${product.slug}/${pos}.webp`;
      const up = await sb.storage.from(BUCKET).upload(key, buf, { contentType: 'image/webp', upsert: true });
      if (up.error) { console.log(`   ❌ ${file}: ${up.error.message}`); continue; }
      let url = sb.storage.from(BUCKET).getPublicUrl(key).data.publicUrl;
      url += (url.includes('?') ? '&' : '?') + 't=' + Date.now(); // cache-bust so new photo shows
      const alt = pos === 1 ? product.name : `${product.name} photo ${pos}`;
      images.push({ url, alt });
    }
    if (!images.length) { console.log(`⚠️  ${f.name}: all uploads failed, skipped`); skip++; continue; }

    // update ONLY the image fields
    const upd = await sb.from('cms_products').update({ images, image_url: images[0].url }).eq('id', product.id);
    if (upd.error) { console.log(`❌ ${f.name}: DB update failed — ${upd.error.message}`); skip++; continue; }
    console.log(`✅ ${f.name} -> "${product.name}": ${images.length} photo(s) updated`);
    ok++;
  }
  console.log(`\nDone. Updated: ${ok}, skipped: ${skip}.\n`);
}
run().catch(e => { console.error('Fatal:', e.message); process.exit(1); });
