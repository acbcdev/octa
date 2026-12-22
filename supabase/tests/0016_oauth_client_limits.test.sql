-- Test de 0016 + 0017: qué puede y qué no un token OAuth (claim client_id) frente a la sesión de la app.
-- Corre TODAS las migraciones reales sobre stubs mínimos de auth/storage. Postgres vacío y
-- descartable (crea los roles anon/authenticated si faltan):
--
--   createdb oauth_limits_test
--   psql -d oauth_limits_test -v ON_ERROR_STOP=1 -f supabase/tests/0016_oauth_client_limits.test.sql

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

grant usage on schema public, auth, storage to authenticated;
grant all on all tables in schema public, storage to authenticated;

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

-- Fixtures: ids fijos, todo del usuario 1.
do $$ declare u uuid := '00000000-0000-0000-0000-000000000001'; begin
  insert into notebooks (id, user_id, name) values ('00000000-0000-0000-0000-00000000000a', u, 'NB');
  insert into notes (id, user_id, title) values ('00000000-0000-0000-0000-00000000000b', u, 'Nota');
  insert into habits (id, user_id, name) values ('00000000-0000-0000-0000-00000000000c', u, 'Leer');
  insert into habit_log (user_id, habit_id, day, target)
    values (u, '00000000-0000-0000-0000-00000000000c', '2026-01-01', 1);
  insert into read_log (user_id, note_id) values (u, '00000000-0000-0000-0000-00000000000b');
  insert into skills (user_id, name, prompt) values (u, 'resumir', 'x');
  insert into storage.objects (bucket_id, name) values
    ('notes-images', u || '/a.png'), ('course-icons', u || '/b.png');
end $$;

create table cases (q text, app int, oauth int);
grant select on cases to authenticated;
insert into cases values
  -- Lo que usan las tools del MCP: igual para ambos.
  ('select from notebooks', 1, 1),
  ('select from notes', 1, 1),
  ('select from habits', 1, 1),
  ('select from habit_log', 1, 1),
  ('select from read_log', 1, 1),
  ($q$insert into notebooks (name) values ('n')$q$, 1, 1),
  ($q$insert into notes (title) values ('n')$q$, 1, 1),
  ($q$insert into habits (name) values ('n')$q$, 1, 1),
  ($q$update notebooks set name = 'n'$q$, 1, 1),
  ($q$update notes set title = 'n'$q$, 1, 1),
  ($q$update habits set name = 'n'$q$, 1, 1),
  ($q$insert into habit_log (habit_id, day, amount, target)
      values ('00000000-0000-0000-0000-00000000000c', '2026-01-01', 2, 1)
      on conflict (habit_id, day) do update set amount = excluded.amount$q$, 1, 1),
  -- Hard delete.
  ('delete from notebooks', 1, 0),
  ('delete from notes', 1, 0),
  ('delete from habits', 1, 0),
  ('delete from habit_log', 1, 0),
  ('delete from read_log', 1, 0),
  -- Soft delete: permitido desde 0017.
  ('update notebooks set deleted_at = now()', 1, 1),
  ('update notes set deleted_at = now()', 1, 1),
  ('update habits set deleted_at = now()', 1, 1),
  -- read_log es sólo lectura.
  ($q$insert into read_log (note_id) values ('00000000-0000-0000-0000-00000000000b')$q$, 1, -1),
  ('update read_log set read_at = now()', 1, 0),
  -- skills y Storage: nada.
  ('select from skills', 1, 0),
  ($q$insert into skills (name, prompt) values ('n', 'x')$q$, 1, -1),
  ($q$update skills set prompt = 'y'$q$, 1, 0),
  ('delete from skills', 1, 0),
  ('select from storage.objects', 2, 0),
  ($q$insert into storage.objects (bucket_id, name)
      values ('notes-images', '00000000-0000-0000-0000-000000000001/n.png')$q$, 1, -1),
  ('update storage.objects set name = name', 2, 0),
  ('delete from storage.objects', 2, 0);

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

  -- Las restrictive no abren nada: el cliente OAuth de otro usuario sigue sin ver filas.
  perform set_config('request.jwt.claims',
    '{"sub":"00000000-0000-0000-0000-000000000002","client_id":"c1"}', false);
  assert affected('select from notes') = 0, 'otro usuario ve notas';
  assert affected($q$update notes set title = 'n'$q$) = 0, 'otro usuario edita notas';

  raise notice 'OK — todas las asserts pasaron';
end $$;
reset role;
