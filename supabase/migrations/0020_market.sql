-- TRM vigente que trae la Edge Function `market` (ADR 0033), con su fuente y su hora. Una fila por
-- usuario: la función escribe con el JWT de quien la llama, sin `service_role`. El precio y los
-- splits van en `assets` (0018).
create table trm (
  user_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  rate numeric not null check (rate > 0),   -- COP por dólar
  source text not null,
  fetched_at timestamptz not null
);

alter table trm enable row level security;

create policy trm_owner on trm
  for all using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- Un cliente OAuth la lee, pero no la escribe (ADR 0030). RESTRICTIVE: sólo quita permisos.
create policy trm_oauth_no_insert on trm as restrictive for insert to authenticated
  with check ((select auth.jwt() ->> 'client_id') is null);
create policy trm_oauth_no_update on trm as restrictive for update to authenticated
  using ((select auth.jwt() ->> 'client_id') is null);

-- Sin DELETE para nadie. El revoke quita los privilegios por defecto de Supabase.
revoke all on trm from anon, authenticated;
grant select, insert, update on trm to authenticated;
