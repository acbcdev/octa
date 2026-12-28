-- Test de 0018: aislamiento entre usuarios, límites OAuth y clave de Importación.
-- Mismos stubs que 0016. Postgres vacío y descartable:
--
--   createdb investments_test
--   psql -d investments_test -v ON_ERROR_STOP=1 -f supabase/tests/0018_investments.test.sql

do $$ begin
  if not exists (select from pg_roles where rolname = 'anon') then create role anon; end if;
  if not exists (select from pg_roles where rolname = 'authenticated') then create role authenticated; end if;
end $$;

create schema auth;
create table auth.users (id uuid primary key);
create function auth.jwt() returns jsonb language sql stable
  as $$ select nullif(current_setting('request.jwt.claims', true), '')::jsonb $$;
create function auth.uid() returns uuid language sql stable
  as $$ select (auth.jwt() ->> 'sub')::uuid $$;

create schema storage;
create table storage.buckets (
  id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]
);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text);
alter table storage.objects enable row level security;
create function storage.foldername(name text) returns text[] language sql immutable
  as $$ select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1] $$;

\ir ../migrations/0001_initial_schema.sql
\ir ../migrations/0002_rls.sql
\ir ../migrations/0003_derived_queries.sql
\ir ../migrations/0004_course_icon.sql
\ir ../migrations/0005_notes_images.sql
\ir ../migrations/0006_courses_page.sql
\ir ../migrations/0007_courses_page_recientes_created.sql
\ir ../migrations/0008_courses_page_created_at_tiebreak.sql
\ir ../migrations/0009_courses_page_recientes_started_at.sql
\ir ../migrations/0010_habits.sql
\ir ../migrations/0011_habit_time_seconds.sql
\ir ../migrations/0012_notebook_rename.sql
\ir ../migrations/0013_notes_updated_at.sql
\ir ../migrations/0014_habit_tracks_reads.sql
\ir ../migrations/0015_skills.sql
\ir ../migrations/0016_oauth_client_limits.sql
\ir ../migrations/0017_oauth_soft_delete.sql

-- Los privilegios por defecto de Supabase, para probar que la migración los quita.
alter default privileges in schema public grant all on tables to anon, authenticated;
\ir ../migrations/0018_investments.sql

grant usage on schema public, auth to anon, authenticated;

insert into auth.users values
  ('00000000-0000-0000-0000-000000000001'), ('00000000-0000-0000-0000-000000000002');

-- Filas afectadas; -1 si RLS rechaza. Otro error (constraint, typo) revienta el test. Cada
-- sentencia se deshace, así los casos no dependen entre sí.
create function affected(q text) returns int language plpgsql as $$
declare n int; begin
  begin
    execute q;
    get diagnostics n = row_count;
    raise exception using errcode = 'OK000';
  exception
    when sqlstate 'OK000' then return n;
    when insufficient_privilege then return -1;
  end;
end $$;

do $$ declare u uuid := '00000000-0000-0000-0000-000000000001'; begin
  insert into assets (id, user_id, symbol, name, kind, price, price_currency, price_source, price_at)
    values ('00000000-0000-0000-0000-00000000000a', u, 'AAPL', 'Apple', 'stock', 100, 'USD', 'alpaca', now());
  insert into operations (user_id, asset_id, type, day, quantity, price, currency, rate, import_key)
    values (u, '00000000-0000-0000-0000-00000000000a', 'buy', '2026-01-02', 1, 100, 'USD', 4000, 'k1');
end $$;

create table cases (q text, app int, oauth int);
grant select on cases to authenticated;
insert into cases values
  ('select from assets', 1, 1),
  ('select from operations', 1, 1),
  ($q$insert into assets (symbol, name, kind) values ('BTC', 'Bitcoin', 'crypto')$q$, 1, 1),
  ($q$update assets set name = 'Apple Inc.'$q$, 1, 1),
  ($q$insert into operations (asset_id, type, day, amount, currency, rate)
      values ('00000000-0000-0000-0000-00000000000a', 'dividend', '2026-02-01', 3, 'USD', 4000)$q$, 1, 1),
  ('update operations set quantity = 2', 1, 1),
  -- Soft delete sí, hard delete nadie.
  ('update assets set deleted_at = now()', 1, 1),
  ('update operations set deleted_at = now()', 1, 1),
  ('delete from assets', -1, -1),
  ('delete from operations', -1, -1),
  -- Precio y datos de empresa: sólo la app.
  ('update assets set price = 1', 1, -1),
  ($q$update assets set price_currency = 'COP'$q$, 1, -1),
  ($q$update assets set price_source = 'manual'$q$, 1, -1),
  ($q$update assets set price_at = now()$q$, 1, -1),
  ($q$update assets set company = '{}'$q$, 1, -1),
  ($q$update assets set splits = '[{"day":"2026-01-01","ratio":2}]'$q$, 1, -1),
  ($q$insert into assets (symbol, name, kind, price, price_currency, price_source, price_at)
      values ('KO', 'Coca-Cola', 'stock', 1, 'USD', 'alpaca', now())$q$, 1, -1),
  ($q$insert into assets (symbol, name, kind, company) values ('KO', 'Coca-Cola', 'stock', '{}')$q$, 1, -1),
  ($q$insert into assets (symbol, name, kind, splits)
      values ('KO', 'Coca-Cola', 'stock', '[{"day":"2026-01-01","ratio":2}]')$q$, 1, -1),
  -- Ni cambiar de quién son esos datos: quedarían pegados a otro Activo.
  ($q$update assets set symbol = 'KO'$q$, 1, -1),
  ($q$update assets set kind = 'crypto'$q$, 1, -1),
  -- import_key inmutable para todos.
  ('update operations set import_key = null', -1, -1),
  ($q$update operations set import_key = 'k2'$q$, -1, -1);

set role authenticated;
do $$ declare c record; got int; begin
  for c in select * from cases loop
    perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000001"}', false);
    got := affected(c.q);
    assert got = c.app, format('app: %s → %s, esperaba %s', c.q, got, c.app);

    perform set_config('request.jwt.claims',
      '{"sub":"00000000-0000-0000-0000-000000000001","client_id":"c1"}', false);
    got := affected(c.q);
    assert got = c.oauth, format('oauth: %s → %s, esperaba %s', c.q, got, c.oauth);
  end loop;

  -- Otro usuario no lee, no edita y no cuelga Operaciones de un Activo ajeno.
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000002"}', false);
  assert affected('select from assets') = 0, 'otro usuario ve activos';
  assert affected('select from operations') = 0, 'otro usuario ve operaciones';
  assert affected($q$update operations set reason = 'x'$q$) = 0, 'otro usuario edita operaciones';
  begin
    insert into operations (asset_id, type, day, quantity, price, currency, rate)
      values ('00000000-0000-0000-0000-00000000000a', 'buy', '2026-01-02', 1, 1, 'USD', 4000);
    assert false, 'colgó una operación de un activo ajeno';
  exception when foreign_key_violation then null; end;

  -- La misma clave sirve en otra cuenta.
  insert into assets (id, symbol, name, kind)
    values ('00000000-0000-0000-0000-00000000000b', 'AAPL', 'Apple', 'stock');
  insert into operations (asset_id, type, day, quantity, price, currency, rate, import_key)
    values ('00000000-0000-0000-0000-00000000000b', 'buy', '2026-01-02', 1, 100, 'USD', 4000, 'k1');

  -- Reimportar choca aunque la Operación esté borrada.
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000001"}', false);
  update operations set deleted_at = now();
  begin
    insert into operations (asset_id, type, day, quantity, price, currency, rate, import_key)
      values ('00000000-0000-0000-0000-00000000000a', 'buy', '2026-01-02', 1, 100, 'USD', 4000, 'k1');
    assert false, 'reimportó una operación borrada';
  exception when unique_violation then null; end;

  -- Un dividendo no lleva cantidad.
  begin
    insert into operations (asset_id, type, day, quantity, amount, currency, rate)
      values ('00000000-0000-0000-0000-00000000000a', 'dividend', '2026-01-02', 1, 1, 'USD', 4000);
    assert false, 'dividendo con cantidad';
  exception when check_violation then null; end;

  -- Símbolo canónico: mayúsculas y sin espacios.
  begin
    insert into assets (symbol, name, kind) values ('aapl', 'Apple', 'stock');
    assert false, 'aceptó símbolo en minúsculas';
  exception when check_violation then null; end;
  begin
    insert into assets (symbol, name, kind) values (' AAPL ', 'Apple', 'stock');
    assert false, 'aceptó símbolo con espacios';
  exception when check_violation then null; end;

  -- Precio todo-o-nada.
  begin
    insert into assets (symbol, name, kind, price) values ('MSFT', 'Microsoft', 'stock', 100);
    assert false, 'aceptó precio sin moneda/fuente/hora';
  exception when check_violation then null; end;

  -- import_key vacío rechazado.
  begin
    insert into operations (asset_id, type, day, quantity, price, currency, rate, import_key)
      values ('00000000-0000-0000-0000-00000000000a', 'buy', '2026-01-02', 1, 100, 'USD', 4000, '');
    assert false, 'aceptó import_key vacío';
  exception when check_violation then null; end;

  -- assets_live_symbol: duplicado vivo falla; tras soft delete se puede recrear.
  begin
    insert into assets (symbol, name, kind) values ('AAPL', 'Apple', 'stock');
    assert false, 'duplicó símbolo vivo';
  exception when unique_violation then null; end;
  update assets set deleted_at = now() where id = '00000000-0000-0000-0000-00000000000a';
  insert into assets (symbol, name, kind) values ('AAPL', 'Apple', 'stock');

  raise notice 'OK — todas las asserts pasaron';
end $$;
reset role;

set role anon;
do $$ begin
  assert affected('select from assets') = -1, 'anon lee activos';
  assert affected('select from operations') = -1, 'anon lee operaciones';
end $$;
reset role;

-- Borrar la cuenta en auth.users limpia assets y operations sin chocar con la FK compuesta.
do $$ declare remaining int; begin
  delete from auth.users where id = '00000000-0000-0000-0000-000000000001';
  select count(*) into remaining from operations where user_id = '00000000-0000-0000-0000-000000000001';
  assert remaining = 0, 'quedaron operaciones tras borrar el usuario';
end $$;
