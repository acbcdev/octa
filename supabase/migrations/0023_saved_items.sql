-- Ver luego: links, textos e imágenes que el usuario guarda para no olvidarlos. No son notas: no
-- entran en la Cola de repaso. Las imágenes van al bucket 'notes-images' (0005).

create table saved_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  text text not null default '',
  image text check (image <> ''),
  seen_at timestamptz,                  -- null = pendiente
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  check (btrim(text) <> '' or image is not null)
);

create index saved_items_live on saved_items (user_id) where deleted_at is null;

alter table saved_items enable row level security;

create policy saved_items_owner on saved_items
  for all using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- Un cliente OAuth no la ve: el MCP remoto no tiene tools para esto (mismo criterio que skills, 0016).
create policy saved_items_oauth_none on saved_items as restrictive for all to authenticated
  using ((select auth.jwt() ->> 'client_id') is null);

-- Sin DELETE para nadie: el borrado es lógico (ADR 0002).
revoke all on saved_items from anon, authenticated;
grant select, insert, update on saved_items to authenticated;
