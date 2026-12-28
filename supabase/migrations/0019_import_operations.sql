-- Importación por MCP (.scratch/inversiones/spec.md). PostgREST no escribe dos tablas en una
-- transacción; la función sí: con una fila que la DB rechace no queda ni el Activo ni la Operación.
-- Corre con los permisos del que llama, así que RLS y los triggers de 0018 siguen aplicando.
--
-- `batch`: el arreglo que arma src/investments/import.ts.
-- Devuelve las claves creadas en un solo valor: PostgREST cortaría un `setof` en `max_rows`.
create function import_operations(batch jsonb)
returns text[]
language plpgsql
set search_path = ''
as $$
declare
  created text[];
begin
  -- Sólo los Activos de filas nuevas: reimportar no recrea un Activo que el usuario borró.
  insert into public.assets (symbol, name, kind)
  select distinct on (r.kind, r.symbol) r.symbol, r.name, r.kind
  from jsonb_to_recordset(batch) as r(kind text, symbol text, name text, import_key text)
  where not exists (
    select from public.operations o
    where o.user_id = (select auth.uid()) and o.import_key = r.import_key
  )
  -- Entre las filas de un Activo, la que trae nombre antes que la que repite el símbolo.
  order by r.kind, r.symbol, r.name = r.symbol
  on conflict (user_id, kind, symbol) where deleted_at is null do nothing;

  with inserted as (
    insert into public.operations
      (asset_id, type, day, quantity, price, amount, currency, fee, rate, reason, import_key)
    select a.id, r.type, r.day, r.quantity, r.price, r.amount, r.currency, r.fee, r.rate, r.reason,
      r.import_key
    from jsonb_to_recordset(batch) as r(kind text, symbol text, type text, day date,
      quantity numeric, price numeric, amount numeric, currency text, fee numeric, rate numeric,
      reason text, import_key text)
    join public.assets a
      on a.user_id = (select auth.uid()) and a.kind = r.kind and a.symbol = r.symbol
      and a.deleted_at is null
    on conflict (user_id, import_key) do nothing
    returning import_key
  )
  select coalesce(array_agg(import_key), '{}') into created from inserted;

  return created;
end;
$$;

revoke execute on function import_operations(jsonb) from public, anon;
grant execute on function import_operations(jsonb) to authenticated;
