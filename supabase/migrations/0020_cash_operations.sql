-- Depósitos y retiros: Operaciones de efectivo sin Activo (`asset_id` null).
-- El resto de las Operaciones sigue exigiendo un Activo vivo.

alter table public.operations
  alter column asset_id drop not null;

alter table public.operations
  drop constraint operations_type_check,
  drop constraint operations_check,
  add constraint operations_type_check
    check (type in ('buy', 'sell', 'dividend', 'deposit', 'withdrawal')),
  add constraint operations_asset_check
    check (case when type in ('deposit', 'withdrawal')
      then asset_id is null
      else asset_id is not null end),
  add constraint operations_check
    check (case when type in ('dividend', 'deposit', 'withdrawal')
      then amount is not null and quantity is null and price is null
      else amount is null and quantity is not null and price is not null end);

create or replace function import_operations(batch jsonb)
returns text[]
language plpgsql
set search_path = ''
as $$
declare
  created text[];
begin
  -- Sólo los Activos de filas nuevas con Activo: depósitos y retiros no crean Activos.
  insert into public.assets (symbol, name, kind)
  select distinct on (r.kind, r.symbol) r.symbol, r.name, r.kind
  from jsonb_to_recordset(batch) as r(kind text, symbol text, name text, type text, import_key text)
  where r.type not in ('deposit', 'withdrawal')
    and not exists (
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
    left join public.assets a
      on r.type not in ('deposit', 'withdrawal')
      and a.user_id = (select auth.uid()) and a.kind = r.kind and a.symbol = r.symbol
      and a.deleted_at is null
    on conflict (user_id, import_key) do nothing
    returning import_key
  )
  select coalesce(array_agg(import_key), '{}') into created from inserted;

  return created;
end;
$$;
