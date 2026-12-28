-- Test de 0020: la TRM es de cada usuario y un cliente OAuth la lee pero no la escribe.
-- Mismos stubs que 0016. Postgres vacío y descartable:
--
--   createdb market_test
--   psql -d market_test -v ON_ERROR_STOP=1 -f supabase/tests/0020_market.test.sql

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
\ir ../migrations/0020_market.sql

grant usage on schema public, auth to anon, authenticated;

insert into auth.users values
  ('00000000-0000-0000-0000-000000000001'), ('00000000-0000-0000-0000-000000000002');

-- Filas afectadas; -1 si la DB lo rechaza por permisos. Otro error revienta el test. Cada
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

insert into trm (user_id, rate, source, fetched_at)
  values ('00000000-0000-0000-0000-000000000001', 4000, 'datos.gov.co', now());

create table cases (q text, app int, oauth int);
grant select on cases to authenticated;
insert into cases values
  ('select from trm', 1, 1),
  ('update trm set rate = 1', 1, 0),
  -- El upsert que hace la función `market`.
  ($q$insert into trm (user_id, rate, source, fetched_at)
      values ('00000000-0000-0000-0000-000000000001', 1, 'x', now())
      on conflict (user_id) do update set rate = excluded.rate$q$, 1, -1),
  ('delete from trm', -1, -1);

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

  -- Otro usuario no ve ni pisa la de éste, y la suya es aparte.
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000002"}', false);
  assert affected('select from trm') = 0, 'otro usuario ve la TRM';
  assert affected('update trm set rate = 1') = 0, 'otro usuario edita la TRM';
  assert affected($q$insert into trm (user_id, rate, source, fetched_at)
    values ('00000000-0000-0000-0000-000000000001', 1, 'x', now())
    on conflict (user_id) do update set rate = excluded.rate$q$) = -1, 'otro usuario pisa la TRM';
  assert affected($q$insert into trm (rate, source, fetched_at) values (1, 'x', now())$q$) = 1,
    'no puede crear la suya';

  begin
    insert into trm (rate, source, fetched_at) values (0, 'x', now());
    assert false, 'aceptó una TRM en cero';
  exception when check_violation then null; end;

  raise notice 'OK — todas las asserts pasaron';
end $$;
reset role;

set role anon;
do $$ begin
  assert affected('select from trm') = -1, 'anon lee la TRM';
end $$;
reset role;
