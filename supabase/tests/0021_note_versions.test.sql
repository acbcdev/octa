-- Test de 0021: versiones del cuerpo de una nota. Correr desde la raíz del repo, en un Postgres
-- vacío y descartable:
--
--   createdb versions_test
--   psql -d versions_test -v ON_ERROR_STOP=1 -f supabase/tests/0021_note_versions.test.sql

-- Stubs, migraciones hasta 0018 y sus propias asserts.
\ir 0018_investments.test.sql

grant all on notebooks, notes, read_log to authenticated;
\ir ../migrations/0021_note_versions.sql

insert into auth.users values
  ('00000000-0000-0000-0000-000000000005'), ('00000000-0000-0000-0000-000000000006');

-- n1 y n2 nacen iguales: una la restaura la app y la otra el MCP.
insert into notes (id, user_id, title, content) values
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000005', 't', '{"v":0}'),
  ('00000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-000000000005', 't', '{"v":0}');

-- La sesión de la app no trae `client_id`; un token OAuth sí.
create function login(user_n int, oauth boolean) returns void language sql as $$
  select set_config('request.jwt.claims', jsonb_strip_nulls(jsonb_build_object(
    'sub', '00000000-0000-0000-0000-00000000000' || user_n,
    'client_id', case when oauth then 'c1' end
  ))::text, false)
$$;

-- Las versiones visibles de una nota, de la más vieja a la más nueva.
create function versions(note uuid) returns jsonb language sql stable as $$
  select coalesce(jsonb_agg(content order by created_at, id), '[]') from note_versions
  where note_id = note
$$;

create function version_id(note uuid, body jsonb) returns uuid language sql stable as $$
  select id from note_versions where note_id = note and content = body
$$;

-- El mensaje con el que falla, o null si no falla.
create function failure(q text) returns text language plpgsql as $$
begin
  execute q;
  return null;
exception when others then return sqlerrm;
end $$;

set role authenticated;

do $$
declare
  n1 uuid := '00000000-0000-0000-0000-0000000000a1';
  n2 uuid := '00000000-0000-0000-0000-0000000000a2';
  -- El cuerpo tal como lo guarda el editor, con algo que Markdown no conserva.
  rich jsonb := '{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"a","marks":[{"type":"underline"}]}]}]}';
  mine uuid;
  note uuid;
begin
  -- El autosave de la app no crea versiones.
  perform login(5, false);
  update notes set content = rich where notes.id in (n1, n2);
  assert versions(n1) = '[]', format('la app creó versiones: %s', versions(n1));

  -- Cliente OAuth: ni sólo título ni el mismo cuerpo.
  perform login(5, true);
  update notes set title = 'otro' where notes.id = n1;
  update notes set title = 'otro', content = rich where notes.id = n1;
  assert versions(n1) = '[]', format('versión sin cambio de cuerpo: %s', versions(n1));

  -- Un cambio de cuerpo guarda el anterior.
  update notes set content = '{"v":2}' where notes.id = n1;
  update notes set content = '{"v":2}' where notes.id = n2;
  assert versions(n1) = jsonb_build_array(rich), format('falta la anterior: %s', versions(n1));

  -- Tres escrituras: quedan las 2 más recientes.
  update notes set content = '{"v":3}' where notes.id in (n1, n2);
  update notes set content = '{"v":4}' where notes.id in (n1, n2);
  assert versions(n1) = '[{"v":2},{"v":3}]', format('poda: %s', versions(n1));

  -- El dueño sólo lee, con cualquiera de las dos sesiones.
  for i in 0..1 loop
    perform login(5, i = 1);
    assert affected(format(
      'insert into note_versions (note_id, content) values (%L, %L)', n1, '{}')) = -1, 'insert';
    assert affected('update note_versions set content = ''{}''') = -1, 'update';
    assert affected('delete from note_versions') = -1, 'delete';
  end loop;

  -- Otro usuario no ve ni restaura.
  mine := version_id(n1, '{"v":2}');
  for i in 0..1 loop
    perform login(6, i = 1);
    assert (select count(*) from note_versions) = 0, 'otro usuario lee versiones';
    assert failure(format('select restore_note_version(%L)', mine)) = 'Versión no encontrada';
  end loop;

  -- La app y el MCP restauran por la misma función y dan el mismo resultado.
  perform login(5, false);
  assert restore_note_version(mine) = '{"v":2}', 'no devolvió el cuerpo';
  perform login(5, true);
  perform restore_note_version(version_id(n2, '{"v":2}'));
  foreach note in array array[n1, n2] loop
    assert (select content from notes where notes.id = note) = '{"v":2}', 'no quedó la elegida';
    assert versions(note) = '[{"v":3},{"v":4}]', format('no guardó la que había: %s', versions(note));
  end loop;

  -- Restaurar no deja prendido el guardado de versiones para las escrituras de la app.
  perform login(5, false);
  perform restore_note_version(version_id(n1, '{"v":3}'));
  update notes set content = '{"v":9}' where notes.id = n1;
  assert versions(n1) = '[{"v":4},{"v":2}]', format('la app creó versiones: %s', versions(n1));

  -- Nota borrada: no se restaura, ni desde la app ni desde el MCP.
  update notes set deleted_at = now() where notes.id = n1;
  mine := version_id(n1, '{"v":4}');
  for i in 0..1 loop
    perform login(5, i = 1);
    assert failure(format('select restore_note_version(%L)', mine)) = 'La nota está borrada';
  end loop;
  assert (select content from notes where notes.id = n1) = '{"v":9}', 'restauró una borrada';

  -- Las versiones caen con la nota.
  perform login(5, false);
  delete from notes where notes.id = n1;
  assert versions(n1) = '[]', 'quedaron versiones huérfanas';
end $$;

do $$ begin
  assert not has_function_privilege('anon', 'restore_note_version(uuid)', 'execute'), 'anon restaura';
end $$;

reset role;
\echo '0021 OK'
