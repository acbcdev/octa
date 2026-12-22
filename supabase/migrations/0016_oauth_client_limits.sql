-- Límites para clientes OAuth externos (ADR 0030). Su token es un JWT `authenticated` completo:
-- sirve contra PostgREST y Storage directo, sin pasar por las 7 tools del MCP remoto. Supabase
-- agrega el claim `client_id` sólo a esos tokens; las sesiones de la app no lo traen.
--
-- RESTRICTIVE = AND con las policies *_owner existentes: sólo quitan permisos, nunca los dan.

-- Sin hard delete.
create policy notebooks_oauth_no_delete on notebooks as restrictive for delete to authenticated
  using ((select auth.jwt() ->> 'client_id') is null);
create policy notes_oauth_no_delete on notes as restrictive for delete to authenticated
  using ((select auth.jwt() ->> 'client_id') is null);
create policy habits_oauth_no_delete on habits as restrictive for delete to authenticated
  using ((select auth.jwt() ->> 'client_id') is null);
create policy habit_log_oauth_no_delete on habit_log as restrictive for delete to authenticated
  using ((select auth.jwt() ->> 'client_id') is null);

-- Sin soft delete: para la app, borrar es un UPDATE de deleted_at.
create policy notebooks_oauth_no_soft_delete on notebooks as restrictive for update to authenticated
  using (true) with check ((select auth.jwt() ->> 'client_id') is null or deleted_at is null);
create policy notes_oauth_no_soft_delete on notes as restrictive for update to authenticated
  using (true) with check ((select auth.jwt() ->> 'client_id') is null or deleted_at is null);
create policy habits_oauth_no_soft_delete on habits as restrictive for update to authenticated
  using (true) with check ((select auth.jwt() ->> 'client_id') is null or deleted_at is null);

-- read_log: el MCP sólo lo lee.
create policy read_log_oauth_no_insert on read_log as restrictive for insert to authenticated
  with check ((select auth.jwt() ->> 'client_id') is null);
create policy read_log_oauth_no_update on read_log as restrictive for update to authenticated
  using ((select auth.jwt() ->> 'client_id') is null);
create policy read_log_oauth_no_delete on read_log as restrictive for delete to authenticated
  using ((select auth.jwt() ->> 'client_id') is null);

-- Sin acceso: skills (son instrucciones para el Agente) y Storage. Los buckets siguen siendo
-- públicos por URL; esto corta listar, subir, pisar y borrar.
create policy skills_oauth_none on skills as restrictive for all to authenticated
  using ((select auth.jwt() ->> 'client_id') is null);
create policy storage_oauth_none on storage.objects as restrictive for all to authenticated
  using ((select auth.jwt() ->> 'client_id') is null);
