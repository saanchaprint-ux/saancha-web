-- ============================================================
--  Saancha — Cart + Razorpay + GST + Guest + Rate-limit
--  Run ONCE in Supabase → SQL Editor. Safe + additive (idempotent).
-- ============================================================

-- 1) Per-product delivery charge (admin editable). Charged once per product line.
alter table public.cms_products add column if not exists delivery_charge numeric default 0;

-- 2) Orders: extend for cart line-items, payment and shipping address
alter table public.orders add column if not exists email            text;
alter table public.orders add column if not exists phone            text;
alter table public.orders add column if not exists items            jsonb;      -- [{slug,name,sku,price,qty,delivery}]
alter table public.orders add column if not exists subtotal         numeric;
alter table public.orders add column if not exists delivery         numeric default 0;
alter table public.orders add column if not exists gst              numeric default 0;
alter table public.orders add column if not exists total            numeric;
alter table public.orders add column if not exists currency         text default 'INR';
alter table public.orders add column if not exists razorpay_order_id   text;
alter table public.orders add column if not exists razorpay_payment_id text;
alter table public.orders add column if not exists payment_status   text default 'created';  -- created / paid / failed
alter table public.orders add column if not exists ship_name        text;
alter table public.orders add column if not exists ship_phone       text;
alter table public.orders add column if not exists ship_line1       text;
alter table public.orders add column if not exists ship_line2       text;
alter table public.orders add column if not exists ship_city        text;
alter table public.orders add column if not exists ship_state       text;
alter table public.orders add column if not exists ship_pincode     text;
alter table public.orders add column if not exists is_guest         boolean default false;

-- guest orders have no logged-in user
alter table public.orders alter column user_id drop not null;

create index if not exists orders_rzp_order_idx on public.orders(razorpay_order_id);
create index if not exists orders_email_idx on public.orders(email);

-- orders RLS already has "own orders read" (auth.uid() = user_id).
-- Guest orders (user_id null) are read server-side via service_role only — safe.

-- 3) Guest customers — remember name/phone/address + order history by email
create table if not exists public.guest_customers (
  email      text primary key,
  name       text,
  phone      text,
  address    jsonb,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);
alter table public.guest_customers enable row level security;
-- No anon policies on purpose: only the server (service_role) reads/writes this.

-- 4) GST + company details for invoices (admin editable; settings table already exists)
insert into public.settings(key,value) values
  ('gst_percent','18'),
  ('gstin',''),
  ('company_name','Saancha'),
  ('company_address','Delhi, India'),
  ('company_state','Delhi')
on conflict (key) do nothing;

-- 5) Rate-limit hit log (per IP + bucket). Server-only.
create table if not exists public.rate_hits (
  id     bigint generated always as identity primary key,
  bucket text not null,
  ip     text not null,
  at     timestamptz default now()
);
alter table public.rate_hits enable row level security;
create index if not exists rate_hits_lookup on public.rate_hits(bucket, ip, at);
-- No anon policies: server-only.
