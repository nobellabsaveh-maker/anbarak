-- Anbarak Supabase schema.
-- Run this in the Supabase dashboard SQL editor for project
-- bhkhdmyxjucjzrjkuohd. It is idempotent: rerunning it converges the
-- database to the schema the app expects (products/stock_history keyed by
-- user_id). If an incompatible table from an earlier, different schema is
-- found (no user_id column), it is renamed to <table>_legacy_<timestamp>
-- instead of being dropped, so no data is lost, and a fresh table with the
-- correct columns is created below.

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
  id text not null,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 100),
  sku text not null default '' check (char_length(sku) <= 40),
  category text not null default '' check (char_length(category) <= 60),
  unit text not null default 'عدد' check (char_length(unit) <= 20),
  quantity numeric not null default 0 check (quantity >= 0),
  threshold numeric not null default 5 check (threshold >= 0),
  price bigint not null default 0 check (price >= 0),
  note text not null default '' check (char_length(note) <= 240),
  location text not null default '' check (char_length(location) <= 80),
  supplier text not null default '' check (char_length(supplier) <= 80),
  expiry_date date,
  target_quantity numeric not null default 0 check (target_quantity >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

create unique index if not exists products_user_sku_unique
  on public.products (user_id, lower(sku))
  where sku <> '';

create index if not exists products_user_updated_idx
  on public.products (user_id, updated_at desc);

create table if not exists public.stock_history (
  id text not null,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  product_id text not null default '',
  product_name text not null check (char_length(product_name) between 1 and 100),
  sku text not null default '' check (char_length(sku) <= 40),
  type text not null check (type in (
    'create', 'stock-in', 'stock-out', 'edit', 'delete',
    'restore', 'import', 'sample', 'undo-delete'
  )),
  delta numeric not null,
  quantity_before numeric not null check (quantity_before >= 0),
  quantity_after numeric not null check (quantity_after >= 0),
  reason text not null default '' check (char_length(reason) <= 240),
  created_at timestamptz not null default now(),
  primary key (user_id, id)
);

create index if not exists stock_history_user_created_idx
  on public.stock_history (user_id, created_at desc);

-- If a table already existed with user_id but is missing newer columns,
-- add them so the app's upserts always find the columns they send.
alter table public.products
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
  add column if not exists target_quantity numeric not null default 0,
  add column if not exists created_at timestamptz not null default now(),
  add column if not exists updated_at timestamptz not null default now();

alter table public.stock_history
  add column if not exists product_id text not null default '',
  add column if not exists sku text not null default '',
  add column if not exists delta numeric not null default 0,
  add column if not exists quantity_before numeric not null default 0,
  add column if not exists quantity_after numeric not null default 0,
  add column if not exists reason text not null default '',
  add column if not exists created_at timestamptz not null default now();

-- The app upserts with on_conflict=user_id,id, which needs a unique index
-- on exactly those columns even if the primary key is shaped differently.
create unique index if not exists products_user_id_id_unique
  on public.products (user_id, id);
create unique index if not exists stock_history_user_id_id_unique
  on public.stock_history (user_id, id);

alter table public.products enable row level security;
alter table public.stock_history enable row level security;

-- Drop every existing policy on both tables (including any left over from
-- an earlier schema) before recreating the owner-only set below.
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
