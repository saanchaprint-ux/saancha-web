-- ============================================================
--  Saancha — Quotation + Invoice generators (admin documents)
--  Run ONCE in Supabase -> SQL Editor. Safe + additive.
-- ============================================================

create extension if not exists pgcrypto;

-- Quotations (admin fills, client gets a shareable/printable quotation)
create table if not exists public.quotations (
  id          uuid primary key default gen_random_uuid(),
  quote_no    text,
  client_name text,
  project     text,
  quote_date  date default current_date,
  intro       text,
  scope       jsonb,   -- [{label, value}]
  designs     jsonb,   -- [{theme, size}]  (optional design list)
  items       jsonb,   -- [{description, amount}]
  discount_pct numeric default 0,
  advance_pct  numeric default 60,
  terms        jsonb,  -- ["term 1", "term 2", ...]
  notes        text,
  created_at   timestamptz default now()
);
alter table public.quotations enable row level security;
-- server (service_role) only; the public print page reads via service_role by id

-- Manual / custom invoices (GST-inclusive prices)
create table if not exists public.doc_invoices (
  id          uuid primary key default gen_random_uuid(),
  inv_no      text,
  to_name     text,
  to_address  text,
  to_phone    text,
  to_email    text,
  to_gstin    text,
  items       jsonb,   -- [{description, hsn, qty, rate}]  rate = GST-inclusive per unit
  gst_pct     numeric default 18,
  buyer_state text,
  inv_date    date default current_date,
  notes       text,
  created_at  timestamptz default now()
);
alter table public.doc_invoices enable row level security;
-- server (service_role) only
