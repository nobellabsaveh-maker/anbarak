-- Anbarak Supabase schema.
-- Run this in the Supabase dashboard SQL editor. It is idempotent and
-- self-healing: rerunning it converges the database to the shape the app
-- (app.js) actually uses, without deleting any data.
--
-- Row shape (both tables): user_id + id (text) identify a row, with a
-- unique index on (user_id, id) for the app's upserts
-- (on_conflict=user_id,id). Each row also carries a `data` jsonb payload,
-- `deleted_at` tombstone, and created_at/updated_at timestamps, matching
-- the live database. The flat columns app.js sends on every upsert
-- (name, sku, quantity, ... for products; product_id, type, delta, ...
-- for stock_history) are kept alongside, so sync keeps working whichever
-- of the two shapes a row was written in.
--
-- If an incompatible table from an earlier schema is found (no user_id
-- column), it is renamed to <table>_legacy_<timestamp> instead of being
-- dropped, so no data is lost, and a fresh table is created below.
-- Legacy tables from previous repairs (*_legacy_*, *_old_*) are left
-- untouched.

create extension if not exists pgcrypto;

do $$
declare
  legacy_name text;
  target_table text;
begin
  foreach target_table in array array['products', 'stock_history'] loop
    if to_regclass('public.' || target_table) is not null
       and not exists (
         select 1 from information_schema.columns
         where table_schema = 'public'
           and table_name = target_table
           and column_name = 'user_id'
       ) then
      legacy_name := target_table || '_legacy_' || to_char(now(), 'YYYYMMDDHH24MISS');
      execute format('alter table public.%I rename to %I', target_table, legacy_name);
      raise notice 'Renamed incompatible public.% to public.%', target_table, legacy_name;
    end if;
  end loop;
end $$;

create table if not exists public.products (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null,
  data jsonb not null default '{}'::jsonb,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- Flat columns sent by app.js on upsert.
  name text not null default '',
  sku text not null default '',
  category text not null default '',
  unit text not null default 'عدد',
  quantity numeric not null default 0,
  threshold numeric not null default 5,
  price bigint not null default 0,
  note text not null default '',
  location text not null default '',
  supplier text not null default '',
  expiry_date date,
  target_quantity numeric not null default 0,
  primary key (user_id, id)
);

create table if not exists public.stock_history (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null,
  data jsonb not null default '{}'::jsonb,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- Flat columns sent by app.js on upsert.
  product_id text not null default '',
  product_name text not null default '',
  sku text not null default '',
  type text not null default '',
  delta numeric not null default 0,
  quantity_before numeric not null default 0,
  quantity_after numeric not null default 0,
  reason text not null default '',
  primary key (user_id, id)
);

-- Self-heal tables that already exist in either shape: add every column
-- the app or the live database relies on, without touching existing rows.
alter table public.products
  add column if not exists data jsonb not null default '{}'::jsonb,
  add column if not exists deleted_at timestamptz,
  add column if not exists created_at timestamptz not null default now(),
  add column if not exists updated_at timestamptz not null default now(),
  add column if not exists name text not null default '',
  add column if not exists sku text not null default '',
  add column if not exists category text not null default '',
  add column if not exists unit text not null default 'عدد',
  add column if not exists quantity numeric not null default 0,
  add column if not exists threshold numeric not null default 5,
  add column if not exists price bigint not null default 0,
  add column if not exists note text not null default '',
  add column if not exists location text not null default '',
  add column if not exists supplier text not null default '',
  add column if not exists expiry_date date,
  add column if not exists target_quantity numeric not null default 0;

alter table public.stock_history
  add column if not exists data jsonb not null default '{}'::jsonb,
  add column if not exists deleted_at timestamptz,
  add column if not exists created_at timestamptz not null default now(),
  add column if not exists updated_at timestamptz not null default now(),
  add column if not exists product_id text not null default '',
  add column if not exists product_name text not null default '',
  add column if not exists sku text not null default '',
  add column if not exists type text not null default '',
  add column if not exists delta numeric not null default 0,
  add column if not exists quantity_before numeric not null default 0,
  add column if not exists quantity_after numeric not null default 0,
  add column if not exists reason text not null default '';

-- The app upserts with on_conflict=user_id,id, which needs a unique index
-- on exactly those columns even if the primary key is shaped differently.
create unique index if not exists products_user_id_id_unique
  on public.products (user_id, id);
create unique index if not exists stock_history_user_id_id_unique
  on public.stock_history (user_id, id);

create index if not exists products_user_updated_idx
  on public.products (user_id, updated_at desc);
create index if not exists stock_history_user_created_idx
  on public.stock_history (user_id, created_at desc);

alter table public.products enable row level security;
alter table public.stock_history enable row level security;

-- Drop every existing policy on both tables (including any left over from
-- an earlier schema or manual dashboard fixes) before recreating the
-- owner-only set below.
do $$
declare
  pol record;
begin
  for pol in
    select schemaname, tablename, policyname
    from pg_policies
    where schemaname = 'public'
      and tablename in ('products', 'stock_history')
  loop
    execute format('drop policy %I on %I.%I', pol.policyname, pol.schemaname, pol.tablename);
  end loop;
end $$;

create policy "products_select_own"
  on public.products for select
  to authenticated
  using (auth.uid() = user_id);

create policy "products_insert_own"
  on public.products for insert
  to authenticated
  with check (auth.uid() = user_id);

create policy "products_update_own"
  on public.products for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "products_delete_own"
  on public.products for delete
  to authenticated
  using (auth.uid() = user_id);

create policy "stock_history_select_own"
  on public.stock_history for select
  to authenticated
  using (auth.uid() = user_id);

create policy "stock_history_insert_own"
  on public.stock_history for insert
  to authenticated
  with check (auth.uid() = user_id);

create policy "stock_history_update_own"
  on public.stock_history for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "stock_history_delete_own"
  on public.stock_history for delete
  to authenticated
  using (auth.uid() = user_id);

-- Data API access for signed-in users; RLS policies above still restrict
-- every row to its owner. Anonymous access stays denied.
revoke all on public.products from anon;
revoke all on public.stock_history from anon;
grant select, insert, update, delete on public.products to authenticated;
grant select, insert, update, delete on public.stock_history to authenticated;

-- Make PostgREST pick up the new tables/columns immediately.
notify pgrst, 'reload schema';
