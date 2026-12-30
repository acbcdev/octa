-- Versiones del cuerpo de una nota (.scratch/mcp/issues/01-historial-de-notas.md): un cliente OAuth
-- reemplaza `content` al instante, así que la base guarda el anterior.

create table note_versions (
  id uuid primary key default gen_random_uuid(),
  note_id uuid not null references notes (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  content jsonb not null,
  -- clock_timestamp y no now(): dos versiones de una misma transacción también se ordenan.
  created_at timestamptz not null default clock_timestamp()
);

create index note_versions_note on note_versions (note_id, created_at desc);

-- El dueño sólo lee. Sin policies de insert, update ni delete: escribe y poda el trigger.
alter table note_versions enable row level security;
create policy note_versions_owner on note_versions for select to authenticated
  using ((select auth.uid()) = user_id);
revoke all on note_versions from anon, authenticated;
grant select on note_versions to authenticated;

create function notes_keep_version()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.note_versions (note_id, user_id, content)
  values (old.id, old.user_id, old.content);

  -- Quedan las 2 más recientes.
  delete from public.note_versions
  where note_id = old.id and id not in (
    select v.id from public.note_versions v
    where v.note_id = old.id
    order by v.created_at desc, v.id desc
    limit 2
  );
  return null;
end;
$$;

-- Sólo cuando escribe un cliente OAuth (claim `client_id`, ver 0016) o cuando se restaura: el
-- autosave de la app no genera versiones.
create trigger notes_keep_version
  after update of content on notes
  for each row
  when (
    old.content is distinct from new.content
    and (
      (auth.jwt() ->> 'client_id') is not null
      or current_setting('octa.restoring', true) = 'on'
    )
  )
  execute function notes_keep_version();

-- El único camino para restaurar, de la app y del MCP. Corre con los permisos del que llama: RLS
-- decide qué versión se ve y qué nota se puede escribir. Devuelve el cuerpo restaurado.
create function restore_note_version(version uuid)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  chosen public.note_versions;
begin
  select * into chosen from public.note_versions where id = version;
  if not found then
    raise exception 'Versión no encontrada';
  end if;

  perform set_config('octa.restoring', 'on', true);
  update public.notes set content = chosen.content
  where id = chosen.note_id and deleted_at is null;
  if not found then
    raise exception 'La nota está borrada';
  end if;
  perform set_config('octa.restoring', 'off', true);
  return chosen.content;
end;
$$;

revoke execute on function restore_note_version(uuid) from public, anon;
grant execute on function restore_note_version(uuid) to authenticated;
