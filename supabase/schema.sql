-- Anbarak Supabase schema.
-- Run this once in the Supabase dashboard SQL editor for project
-- bhkhdmyxjucjzrjkuohd. It is idempotent for tables/indexes; policies are
-- dropped and recreated so rerunning it converges to the same rules.

create extension if not exists pgcrypto;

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

alter table public.products enable row level security;
alter table public.stock_history enable row level security;

drop policy if exists "products_select_own" on public.products;
drop policy if exists "products_insert_own" on public.products;
drop policy if exists "products_update_own" on public.products;
drop policy if exists "products_delete_own" on public.products;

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

drop policy if exists "stock_history_select_own" on public.stock_history;
drop policy if exists "stock_history_insert_own" on public.stock_history;
drop policy if exists "stock_history_update_own" on public.stock_history;
drop policy if exists "stock_history_delete_own" on public.stock_history;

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
grant select, insert, update, delete on public.products to authenticated;
grant select, insert, update, delete on public.stock_history to authenticated;
