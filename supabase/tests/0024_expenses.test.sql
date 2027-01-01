-- Test de 0024: aislamiento entre usuarios, sin acceso OAuth, sin DELETE y captura sin repetir.
-- Mismos stubs que 0016. Postgres vacío y descartable:
--
--   createdb expenses_test
--   psql -d expenses_test -v ON_ERROR_STOP=1 -f supabase/tests/0024_expenses.test.sql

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
\ir ../migrations/0024_expenses.sql

grant usage on schema public, auth to anon, authenticated;

insert into auth.users values
  ('00000000-0000-0000-0000-000000000001'), ('00000000-0000-0000-0000-000000000002');
insert into accounts (id, user_id, name, currency) values
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000001', 'Banco', 'COP'),
  ('00000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-000000000001', 'Ahorros', 'COP'),
  ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-000000000002', 'Ajena', 'USD');
insert into movements (id, user_id, type, day, amount, currency, capture_key, deleted_at) values
  ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-000000000001',
   'expense', '2027-01-01', 10, 'COP', 'borrado', now());

-- Corre `q` con el rol y los claims activos y exige el sqlstate `want` (null = tiene que andar).
-- Cada sentencia se deshace, así los casos no dependen entre sí.
create function expect_state(label text, want text, q text) returns void language plpgsql as $$
declare got text; begin
  begin
    execute q;
    raise exception 'undo' using errcode = 'ZZ999';
  exception when others then
    got := nullif(sqlstate, 'ZZ999');
  end;
  if got is distinct from want then
    raise exception '%: esperaba %, dio %', label, coalesce(want, 'éxito'), coalesce(got, 'éxito');
  end if;
end $$;
grant execute on function expect_state to authenticated;

set role authenticated;
set request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000000001"}';

do $$ begin
  assert (select count(*) from accounts) = 2, 'sólo se ven las Cuentas propias';
  perform expect_state('gasto sin cuenta', null,
    $q$insert into movements (type, day, amount, currency) values ('expense', '2027-01-01', 5, 'USD')$q$);
  perform expect_state('transferencia', null,
    $q$insert into movements (type, day, amount, currency, account_id, to_account_id) values ('transfer',
      '2027-01-01', 5, 'COP', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a2')$q$);
  perform expect_state('transferencia a la misma cuenta', '23514',
    $q$insert into movements (type, day, amount, currency, account_id, to_account_id) values ('transfer',
      '2027-01-01', 5, 'COP', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a1')$q$);
  perform expect_state('gasto con destino', '23514',
    $q$insert into movements (type, day, amount, currency, to_account_id) values ('expense',
      '2027-01-01', 5, 'COP', '00000000-0000-0000-0000-0000000000a1')$q$);
  perform expect_state('monto cero', '23514',
    $q$insert into movements (type, day, amount, currency) values ('expense', '2027-01-01', 0, 'COP')$q$);
  perform expect_state('cuenta de otro usuario', '23503',
    $q$insert into movements (type, day, amount, currency, account_id) values ('expense', '2027-01-01', 5,
      'COP', '00000000-0000-0000-0000-0000000000b1')$q$);
  perform expect_state('una captura borrada no vuelve', '23505',
    $q$insert into movements (type, day, amount, currency, capture_key) values ('expense', '2027-01-01', 10,
      'COP', 'borrado')$q$);
  perform expect_state('sin DELETE', '42501', 'delete from movements');
  perform expect_state('sin DELETE de cuentas', '42501', 'delete from accounts');
end $$;

-- Cliente OAuth: ni lee ni escribe.
set request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000000001","client_id":"x"}';
do $$ begin
  assert (select count(*) from accounts) = 0, 'OAuth no ve Cuentas';
  assert (select count(*) from movements) = 0, 'OAuth no ve Movimientos';
  perform expect_state('OAuth no escribe', '42501',
    $q$insert into movements (type, day, amount, currency) values ('expense', '2027-01-01', 5, 'USD')$q$);
end $$;

reset role;
delete from auth.users where id = '00000000-0000-0000-0000-000000000001';
do $$ begin
  assert (select count(*) from movements) = 0, 'borrar el usuario borra lo suyo';
end $$;
select 'ok 0024' as result;
