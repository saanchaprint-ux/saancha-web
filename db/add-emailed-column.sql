-- Order confirmation emails: track whether emails were already sent (avoid duplicates).
-- Run ONCE in Supabase -> SQL Editor. Safe to re-run.
alter table public.orders add column if not exists emailed boolean default false;
