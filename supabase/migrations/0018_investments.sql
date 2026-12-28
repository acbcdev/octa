-- Inversiones (.scratch/inversiones/spec.md, ADR 0032): Activos y Operaciones.
-- Posición, ganancia y valoración no se guardan: se derivan en src/investments/.

create table assets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  symbol text not null check (symbol = upper(btrim(symbol)) and symbol <> ''),
  name text not null,
  kind text not null check (kind in ('stock', 'crypto')),
  -- Datos de mercado y de la empresa: los escribe la app, nunca un cliente OAuth (trigger de abajo).
  -- Son de un symbol + kind: el cliente OAuth tampoco puede cambiar esos dos.
  price numeric check (price > 0),
  price_currency text,
  price_source text,
  price_at timestamptz,
  splits jsonb not null default '[]',   -- [{ "day": "2020-08-31", "ratio": 4 }]
  company jsonb,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  check (num_nulls(price, price_currency, price_source, price_at) in (0, 4)),
  unique (id, user_id)                  -- destino de la FK compuesta de operations
);

create unique index assets_live_symbol on assets (user_id, kind, symbol) where deleted_at is null;

create table operations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  asset_id uuid not null,
  type text not null check (type in ('buy', 'sell', 'dividend')),
  day date not null,
  quantity numeric check (quantity > 0),
  price numeric check (price >= 0),
  amount numeric check (amount > 0),
  currency text not null check (currency in ('USD', 'USDT', 'USDC', 'COP')),
  fee numeric not null default 0 check (fee >= 0),
  rate numeric not null check (rate > 0),   -- Tasa de compra: COP por dólar, congelada
  reason text,
  import_key text check (import_key <> ''), -- null = cargada a mano
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  -- El monto de una compra o venta es cantidad × precio: guardarlo aparte permitiría que no coincidan.
  check (case when type = 'dividend'
    then amount is not null and quantity is null and price is null
    else amount is null and quantity is not null and price is not null end),
  -- Compuesta: una FK simple no pasa por RLS y dejaría apuntar al Activo de otro usuario.
  -- Cascade: nadie tiene DELETE sobre assets; sólo corre si se borra la cuenta en auth.users.
  foreign key (asset_id, user_id) references assets (id, user_id) on delete cascade,
  -- Sin `where deleted_at is null`: reimportar no revive una Operación borrada.
  unique (user_id, import_key)
);

create index operations_live_id on operations (user_id, id) where deleted_at is null;

alter table assets     enable row level security;
alter table operations enable row level security;

create policy assets_owner on assets
  for all using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy operations_owner on operations
  for all using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- Sin DELETE para nadie: el borrado es lógico (ADR 0002). El revoke quita los privilegios por
-- defecto de Supabase.
revoke all on assets, operations from anon, authenticated;
grant select, insert, update on assets, operations to authenticated;

-- Una policy no puede comparar la fila vieja con la nueva, por eso es un trigger. El claim
-- `client_id` sólo viene en los tokens OAuth (0016).
create function assets_guard_market_data()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (select auth.jwt() ->> 'client_id') is null then
    return new;
  end if;
  if tg_op = 'INSERT' then
    if num_nonnulls(new.price, new.price_currency, new.price_source, new.price_at, new.company) = 0
      and new.splits = '[]' then
      return new;
    end if;
  elsif (new.symbol, new.kind,
      new.price, new.price_currency, new.price_source, new.price_at, new.company, new.splits)
    is not distinct from
    (old.symbol, old.kind,
      old.price, old.price_currency, old.price_source, old.price_at, old.company, old.splits) then
    return new;
  end if;
  raise insufficient_privilege using message = 'Un cliente OAuth no puede escribir datos de mercado';
end;
$$;

create trigger assets_guard_market_data
  before insert or update on assets
  for each row execute function assets_guard_market_data();

-- La clave de Importación se fija al crear: cambiarla o blanquearla permitiría revivir una
-- Operación borrada al reimportar.
create function operations_guard_import_key()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.import_key is distinct from old.import_key then
    raise insufficient_privilege using message = 'import_key no se puede modificar';
  end if;
  return new;
end;
$$;

create trigger operations_guard_import_key
  before update on operations
  for each row execute function operations_guard_import_key();
