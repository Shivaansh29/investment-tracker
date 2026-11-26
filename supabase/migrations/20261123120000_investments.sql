-- Milestone 4: each user's investments, as assets and the transactions behind them.
-- Run once: Supabase dashboard → SQL Editor → New query → paste this whole file → Run.
-- Then run supabase/tests/investments_rls_test.sql to check that users are kept apart.
--
-- Design (see docs/milestone-4-architecture.md):
--   assets          what a user owns (a stock, a fund in a folio, an FD...)
--   transactions    what happened: buys (including SIP instalments), sells, dividends
--   import_batches  where imported records came from (a statement, or a text import)
-- Holdings are worked out from transactions in the app, by the average-cost method.

-- 0. Shared helper ---------------------------------------------------------------

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- 1. Import batches ----------------------------------------------------------------
-- One row per confirmed import. The PDF itself is never stored, only its SHA-256 so
-- the same statement can't be imported twice.

create table public.import_batches (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  source text not null check (source in ('statement', 'text')),
  file_name text check (char_length(file_name) between 1 and 200),
  file_sha256 text check (file_sha256 ~ '^[0-9a-f]{64}$'),
  statement_format text check (char_length(statement_format) between 1 and 40),
  statement_date date,
  record_count integer not null default 0 check (record_count >= 0),
  created_at timestamptz not null default now(),
  -- Lets transactions reference (id, user_id) together, so they can only point at their own user's batch
  unique (id, user_id)
);

create unique index import_batches_one_per_file
  on public.import_batches (user_id, file_sha256)
  where file_sha256 is not null;
create index import_batches_user_recent on public.import_batches (user_id, created_at desc);

comment on table public.import_batches is 'Source tracking for imported records. Owner-only via RLS.';

-- 2. Assets ------------------------------------------------------------------------

create table public.assets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  asset_type text not null
    check (asset_type in ('stock', 'mutual_fund', 'etf', 'fd', 'gold', 'crypto', 'other')),
  name text not null check (char_length(name) between 1 and 120),
  -- Exchange ticker (RELIANCE), crypto code (BTC)...
  symbol text check (char_length(symbol) between 1 and 40),
  -- 12-character ISIN, e.g. INE002A01018
  isin text check (isin ~ '^[A-Z]{2}[A-Z0-9]{9}[0-9]$'),
  -- AMFI scheme code for mutual funds
  scheme_code text check (char_length(scheme_code) between 1 and 20),
  folio text check (char_length(folio) between 1 and 40),
  -- The normalised identifier the app uses to recognise the same asset again
  -- (e.g. "isin:INE002A01018|folio:123/45"); unique per user.
  identity_key text not null check (char_length(identity_key) between 3 and 200),
  -- Latest known price per unit, and the date it is from. Null until known: the app
  -- never makes prices up.
  current_price numeric(20, 4) check (current_price >= 0),
  price_as_of date,
  price_source text check (price_source in ('manual', 'statement')),
  -- Fixed deposits
  interest_rate numeric(6, 3) check (interest_rate >= 0 and interest_rate <= 100),
  maturity_date date,
  notes text check (char_length(notes) <= 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, identity_key),
  unique (id, user_id),
  check ((current_price is null) = (price_as_of is null))
);

create trigger assets_set_updated_at
  before update on public.assets
  for each row execute function public.set_updated_at();

comment on table public.assets is 'What each user owns. Owner-only via RLS.';

-- 3. Transactions -------------------------------------------------------------------

create table public.transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  asset_id uuid not null,
  kind text not null check (kind in ('buy', 'sell', 'dividend')),
  trade_date date not null check (trade_date >= date '1900-01-01'),
  -- Units bought or sold (8 decimals: fund units, crypto); empty for dividends
  quantity numeric(24, 8) check (quantity > 0),
  -- Price per unit
  price numeric(20, 4) check (price >= 0),
  -- Money that changed hands, before fees
  amount numeric(20, 2) not null check (amount >= 0),
  fees numeric(20, 2) not null default 0 check (fees >= 0),
  source text not null check (source in ('manual', 'text', 'statement')),
  import_batch_id uuid,
  -- Hash of asset, kind, date, quantity and price, used to spot duplicates
  fingerprint text check (fingerprint ~ '^[0-9a-f]{64}$'),
  -- Narration from a statement, e.g. "SIP Purchase - Instalment 12/120"
  description text check (char_length(description) <= 200),
  notes text check (char_length(notes) <= 1000),
  created_at timestamptz not null default now(),
  -- Buys and sells have units and a price; dividends don't
  check (
    (kind in ('buy', 'sell') and quantity is not null and price is not null)
    or (kind = 'dividend' and quantity is null and price is null)
  ),
  -- The asset (and the import) must belong to the same user as the transaction
  foreign key (asset_id, user_id) references public.assets (id, user_id) on delete cascade,
  foreign key (import_batch_id, user_id)
    references public.import_batches (id, user_id) on delete set null (import_batch_id)
);

create index transactions_asset_date on public.transactions (asset_id, trade_date);
create index transactions_user on public.transactions (user_id);
create index transactions_batch on public.transactions (import_batch_id)
  where import_batch_id is not null;
-- A statement line can only be imported once
create unique index transactions_statement_once
  on public.transactions (user_id, fingerprint)
  where source = 'statement' and fingerprint is not null;

comment on table public.transactions is 'Buys, sells and dividends per asset. Owner-only via RLS.';

-- 4. Row Level Security ---------------------------------------------------------------
-- With RLS on, every query is denied unless a policy allows it. auth.uid() is the user
-- id from the signed, verified login token; (select auth.uid()) runs once per query.

alter table public.import_batches enable row level security;
alter table public.assets enable row level security;
alter table public.transactions enable row level security;

create policy "Own import history: read" on public.import_batches
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "Own import history: add" on public.import_batches
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "Own import history: delete" on public.import_batches
  for delete to authenticated using ((select auth.uid()) = user_id);

create policy "Own assets: read" on public.assets
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "Own assets: add" on public.assets
  for insert to authenticated with check ((select auth.uid()) = user_id);
-- USING: it must be yours before the change; WITH CHECK: and still yours after it
create policy "Own assets: change" on public.assets
  for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "Own assets: delete" on public.assets
  for delete to authenticated using ((select auth.uid()) = user_id);

create policy "Own transactions: read" on public.transactions
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "Own transactions: add" on public.transactions
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "Own transactions: change" on public.transactions
  for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "Own transactions: delete" on public.transactions
  for delete to authenticated using ((select auth.uid()) = user_id);

-- 5. Least privilege -------------------------------------------------------------------
-- Supabase grants everything on new tables by default, including TRUNCATE, which
-- ignores RLS. Signed-out visitors get nothing; signed-in users get only what the
-- policies above govern. Import history is never edited, only added or removed.

revoke all on table public.import_batches, public.assets, public.transactions from anon, authenticated;
grant select, insert, delete on table public.import_batches to authenticated;
grant select, insert, update, delete on table public.assets, public.transactions to authenticated;

-- 6. Saving investments in one go ---------------------------------------------------------
-- Adds assets (or updates the matching one) and their transactions, and records the
-- import, as ONE transaction: everything is saved or nothing is. SECURITY INVOKER means
-- it runs as the caller, so every insert and update above is still checked by RLS.
--
-- p_source  'manual' | 'text' | 'statement'
-- p_batch   null, or {file_name, file_sha256, statement_format, statement_date}
-- p_items   [{asset: {...}, transactions: [{...}, ...]}, ...]  (validated by the app first)
-- Returns   {batch_id, asset_ids: [...]}

create function public.save_investments(p_source text, p_batch jsonb, p_items jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_batch_id uuid;
  v_item jsonb;
  v_asset jsonb;
  v_asset_id uuid;
  v_asset_ids uuid[] := '{}';
  v_tx jsonb;
  v_count integer;
begin
  if p_source is null or p_source not in ('manual', 'text', 'statement') then
    raise exception 'save_investments: unknown source %', p_source;
  end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'save_investments: nothing to save';
  end if;
  if jsonb_array_length(p_items) > 500 then
    raise exception 'save_investments: at most 500 investments per save';
  end if;

  if p_batch is not null then
    select coalesce(sum(jsonb_array_length(coalesce(i -> 'transactions', '[]'::jsonb))), 0)
      into v_count from jsonb_array_elements(p_items) as i;
    insert into public.import_batches (source, file_name, file_sha256, statement_format, statement_date, record_count)
    values (
      case when p_source = 'statement' then 'statement' else 'text' end,
      p_batch ->> 'file_name',
      p_batch ->> 'file_sha256',
      p_batch ->> 'statement_format',
      (p_batch ->> 'statement_date')::date,
      v_count
    )
    returning id into v_batch_id;
  end if;

  for v_item in select * from jsonb_array_elements(p_items) loop
    v_asset := v_item -> 'asset';

    insert into public.assets as a (
      asset_type, name, symbol, isin, scheme_code, folio, identity_key,
      current_price, price_as_of, price_source, interest_rate, maturity_date, notes
    )
    values (
      v_asset ->> 'asset_type',
      v_asset ->> 'name',
      nullif(v_asset ->> 'symbol', ''),
      nullif(v_asset ->> 'isin', ''),
      nullif(v_asset ->> 'scheme_code', ''),
      nullif(v_asset ->> 'folio', ''),
      v_asset ->> 'identity_key',
      (v_asset ->> 'current_price')::numeric,
      (v_asset ->> 'price_as_of')::date,
      v_asset ->> 'price_source',
      (v_asset ->> 'interest_rate')::numeric,
      (v_asset ->> 'maturity_date')::date,
      nullif(v_asset ->> 'notes', '')
    )
    -- Already have it: keep its details, fill in missing identifiers, and take the
    -- new price only if it is at least as recent as the saved one
    on conflict (user_id, identity_key) do update set
      symbol = coalesce(a.symbol, excluded.symbol),
      isin = coalesce(a.isin, excluded.isin),
      scheme_code = coalesce(a.scheme_code, excluded.scheme_code),
      folio = coalesce(a.folio, excluded.folio),
      current_price = case
        when excluded.current_price is not null
          and (a.price_as_of is null or excluded.price_as_of >= a.price_as_of)
        then excluded.current_price else a.current_price end,
      price_source = case
        when excluded.current_price is not null
          and (a.price_as_of is null or excluded.price_as_of >= a.price_as_of)
        then excluded.price_source else a.price_source end,
      price_as_of = case
        when excluded.current_price is not null
          and (a.price_as_of is null or excluded.price_as_of >= a.price_as_of)
        then excluded.price_as_of else a.price_as_of end
    returning a.id into v_asset_id;

    v_asset_ids := v_asset_ids || v_asset_id;

    for v_tx in select * from jsonb_array_elements(coalesce(v_item -> 'transactions', '[]'::jsonb)) loop
      insert into public.transactions (
        asset_id, kind, trade_date, quantity, price, amount, fees,
        source, import_batch_id, fingerprint, description, notes
      )
      values (
        v_asset_id,
        v_tx ->> 'kind',
        (v_tx ->> 'trade_date')::date,
        (v_tx ->> 'quantity')::numeric,
        (v_tx ->> 'price')::numeric,
        (v_tx ->> 'amount')::numeric,
        coalesce((v_tx ->> 'fees')::numeric, 0),
        p_source,
        v_batch_id,
        nullif(v_tx ->> 'fingerprint', ''),
        nullif(v_tx ->> 'description', ''),
        nullif(v_tx ->> 'notes', '')
      );
    end loop;
  end loop;

  return jsonb_build_object('batch_id', v_batch_id, 'asset_ids', to_jsonb(v_asset_ids));
end;
$$;

revoke execute on function public.save_investments(text, jsonb, jsonb) from public, anon;
grant execute on function public.save_investments(text, jsonb, jsonb) to authenticated;
