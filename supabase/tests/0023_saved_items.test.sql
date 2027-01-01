-- Test de 0023: aislamiento entre usuarios, sin acceso OAuth y sin DELETE.
-- Mismos stubs que 0016. Postgres vacío y descartable:
--
--   createdb saved_items_test
--   psql -d saved_items_test -v ON_ERROR_STOP=1 -f supabase/tests/0023_saved_items.test.sql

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
\ir ../migrations/0018_investments.sql
\ir ../migrations/0019_import_operations.sql
\ir ../migrations/0020_cash_operations.sql
\ir ../migrations/0021_note_versions.sql
\ir ../migrations/0022_drop_note_versions.sql

-- Los privilegios por defecto de Supabase, para probar que la migración los quita.
alter default privileges in schema public grant all on tables to anon, authenticated;
\ir ../migrations/0023_saved_items.sql

grant usage on schema public, auth to anon, authenticated;
insert into auth.users values
  ('00000000-0000-0000-0000-000000000001'), ('00000000-0000-0000-0000-000000000002');

set role authenticated;
set request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000000001"}';
insert into saved_items (text) values ('https://ejemplo.com');
insert into saved_items (image) values ('https://img');

do $$ begin
  assert (select count(*) from saved_items) = 2, 'el dueño ve lo suyo';
  begin
    insert into saved_items (text) values ('  ');
    raise 'aceptó un Guardado vacío';
  exception when check_violation then null; end;
  begin
    delete from saved_items;
    raise 'permitió DELETE';
  exception when insufficient_privilege then null; end;
  update saved_items set seen_at = now() where text <> '';
  assert (select count(*) from saved_items where seen_at is not null) = 1, 'marca como visto';
end $$;

-- El mismo usuario desde un cliente OAuth: ni lee ni escribe.
set request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000000001", "client_id": "c"}';
do $$ begin
  assert (select count(*) from saved_items) = 0, 'OAuth no lee';
  begin
    insert into saved_items (text) values ('x');
    raise 'OAuth pudo escribir';
  exception when insufficient_privilege then null; end;
end $$;

-- Otro usuario.
set request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000000002"}';
do $$ begin
  assert (select count(*) from saved_items) = 0, 'otro usuario no lee';
  begin
    insert into saved_items (user_id, text) values ('00000000-0000-0000-0000-000000000001', 'x');
    raise 'escribió a nombre de otro';
  exception when insufficient_privilege then null; end;
end $$;

reset role;
\echo OK
