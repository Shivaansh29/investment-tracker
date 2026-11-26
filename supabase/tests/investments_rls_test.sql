-- Row Level Security test for assets, transactions and import_batches.
-- Run AFTER the migration: Supabase → SQL Editor → New query → paste → Run.
--
-- Creates two throwaway users (A and B) inside a transaction, checks that each can
-- only reach their own records, then ROLLS BACK so nothing is saved.
-- Success: the last result says "All RLS checks passed". Any failure stops the
-- script with an error starting with "FAIL:".

begin;

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-8000-00000000000a', 'rls-test-a@example.com', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-00000000000b', 'rls-test-b@example.com', 'authenticated', 'authenticated');

-- B's data, created as the admin (who bypasses RLS)
insert into public.assets (id, user_id, asset_type, name, identity_key, current_price, price_as_of)
values ('00000000-0000-4000-8000-0000000000b1', '00000000-0000-4000-8000-00000000000b',
        'stock', 'B''s stock', 'symbol:BSTOCK', 100, '2025-01-01');
insert into public.import_batches (id, user_id, source, file_sha256)
values ('00000000-0000-4000-8000-0000000000b2', '00000000-0000-4000-8000-00000000000b',
        'statement', repeat('b', 64));
insert into public.transactions (user_id, asset_id, kind, trade_date, quantity, price, amount, source, import_batch_id)
values ('00000000-0000-4000-8000-00000000000b', '00000000-0000-4000-8000-0000000000b1',
        'buy', '2024-01-01', 10, 90, 900, 'statement', '00000000-0000-4000-8000-0000000000b2');

-- Act as signed-in user A, exactly as the app does with A's login token
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-4000-8000-00000000000a", "role": "authenticated"}';

do $$
declare
  n int;
  saved jsonb;
  a_asset uuid;
  b_asset constant uuid := '00000000-0000-4000-8000-0000000000b1';
  b_batch constant uuid := '00000000-0000-4000-8000-0000000000b2';
  b constant uuid := '00000000-0000-4000-8000-00000000000b';
begin
  -- A sees none of B's records
  select count(*) into n from public.assets;          if n <> 0 then raise exception 'FAIL: A sees % assets of B', n; end if;
  select count(*) into n from public.transactions;    if n <> 0 then raise exception 'FAIL: A sees % transactions of B', n; end if;
  select count(*) into n from public.import_batches;  if n <> 0 then raise exception 'FAIL: A sees % imports of B', n; end if;

  -- Changing or deleting B's records affects nothing
  update public.assets set current_price = 1 where id = b_asset;
  get diagnostics n = row_count; if n <> 0 then raise exception 'FAIL: A changed B''s asset'; end if;
  delete from public.transactions where user_id = b;
  get diagnostics n = row_count; if n <> 0 then raise exception 'FAIL: A deleted B''s transaction'; end if;
  delete from public.assets where id = b_asset;
  get diagnostics n = row_count; if n <> 0 then raise exception 'FAIL: A deleted B''s asset'; end if;
  delete from public.import_batches where id = b_batch;
  get diagnostics n = row_count; if n <> 0 then raise exception 'FAIL: A deleted B''s import'; end if;

  -- Writing into B's account is refused
  begin
    insert into public.assets (user_id, asset_type, name, identity_key) values (b, 'stock', 'Sneaky', 'name:sneaky');
    raise exception 'FAIL: A added an asset to B''s account';
  exception when insufficient_privilege then null;
  end;

  -- A can't attach a transaction to B's asset, even under A's own user id
  begin
    insert into public.transactions (asset_id, kind, trade_date, quantity, price, amount, source)
    values (b_asset, 'buy', '2024-02-01', 1, 1, 1, 'manual');
    raise exception 'FAIL: A attached a transaction to B''s asset';
  exception when foreign_key_violation then null;
  end;

  -- The save function runs as A: it creates A's records only
  saved := public.save_investments('manual', null, jsonb_build_array(jsonb_build_object(
    'asset', jsonb_build_object('asset_type', 'stock', 'name', 'A''s stock', 'symbol', 'ASTOCK',
      'identity_key', 'symbol:ASTOCK', 'current_price', 120, 'price_as_of', '2025-01-01', 'price_source', 'manual'),
    'transactions', jsonb_build_array(jsonb_build_object(
      'kind', 'buy', 'trade_date', '2024-03-01', 'quantity', 5, 'price', 100, 'amount', 500))
  )));
  a_asset := (saved -> 'asset_ids' ->> 0)::uuid;
  select count(*) into n from public.assets where id = a_asset and user_id = '00000000-0000-4000-8000-00000000000a';
  if n <> 1 then raise exception 'FAIL: save_investments did not create A''s asset under A'; end if;
  select count(*) into n from public.transactions where asset_id = a_asset;
  if n <> 1 then raise exception 'FAIL: save_investments did not create A''s transaction'; end if;

  -- A can't move their own records into B's account
  begin
    update public.assets set user_id = b where id = a_asset;
    raise exception 'FAIL: A moved an asset into B''s account';
  exception when insufficient_privilege or foreign_key_violation then null;
  end;

  -- Import history can't be edited
  begin
    update public.import_batches set record_count = 99;
    raise exception 'FAIL: A edited import history';
  exception when insufficient_privilege then null;
  end;

  -- The same statement can't be imported twice
  perform public.save_investments('statement',
    jsonb_build_object('file_name', 'cas.pdf', 'file_sha256', repeat('a', 64), 'statement_format', 'cas'),
    jsonb_build_array(jsonb_build_object('asset', jsonb_build_object('asset_type', 'mutual_fund',
      'name', 'Fund', 'identity_key', 'name:fund'), 'transactions', '[]'::jsonb)));
  begin
    perform public.save_investments('statement',
      jsonb_build_object('file_name', 'cas.pdf', 'file_sha256', repeat('a', 64), 'statement_format', 'cas'),
      jsonb_build_array(jsonb_build_object('asset', jsonb_build_object('asset_type', 'mutual_fund',
        'name', 'Fund', 'identity_key', 'name:fund'), 'transactions', '[]'::jsonb)));
    raise exception 'FAIL: the same statement was imported twice';
  exception when unique_violation then null;
  end;

  -- A still manages their own records
  update public.assets set notes = 'ok' where id = a_asset;
  get diagnostics n = row_count; if n <> 1 then raise exception 'FAIL: A could not update their own asset'; end if;
  delete from public.assets where id = a_asset;
  get diagnostics n = row_count; if n <> 1 then raise exception 'FAIL: A could not delete their own asset'; end if;
end;
$$;

-- Signed-out visitors can't read anything
set local role anon;
set local request.jwt.claims = '{"role": "anon"}';
do $$
begin
  begin
    perform 1 from public.assets limit 1;
    raise exception 'FAIL: a signed-out visitor could query assets';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.save_investments('manual', null, '[]'::jsonb);
    raise exception 'FAIL: a signed-out visitor could call save_investments';
  exception when insufficient_privilege then null;
  end;
end;
$$;

select 'All RLS checks passed' as result;

rollback;
