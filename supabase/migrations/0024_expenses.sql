-- Gastos (ADR 0034): Cuentas y Movimientos. El saldo y los totales no se guardan: se derivan en
-- src/expenses/.

create table accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null check (btrim(name) <> ''),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  initial numeric not null default 0,        -- Saldo inicial; negativo = se debe (tarjeta de crédito)
  cards text[] not null default '{}',        -- últimos 4 dígitos de las tarjetas que pagan desde acá
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  unique (id, user_id)                       -- destino de las FK compuestas de movements
);

create table movements (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  type text not null check (type in ('expense', 'income', 'transfer')),
  day date not null,
  amount numeric not null check (amount > 0),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  account_id uuid,                           -- null = sin cuenta
  to_account_id uuid,                        -- sólo en una transferencia
  to_amount numeric check (to_amount > 0),   -- lo que llegó, si la otra Cuenta es de otra moneda
  to_currency text check (to_currency ~ '^[A-Z]{3}$'),
  category text check (category <> ''),
  description text not null default '',
  card text check (card ~ '^[0-9]{4}$'),     -- la tarjeta que nombraba la notificación
  capture_key text check (capture_key <> ''),-- null = cargado a mano
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  check (case when type = 'transfer'
    then account_id is not null and to_account_id is not null and account_id <> to_account_id
    else to_account_id is null and to_amount is null end),
  check ((to_amount is null) = (to_currency is null)),
  -- Compuestas: una FK simple no pasa por RLS y dejaría apuntar a la Cuenta de otro usuario.
  -- Cascade: nadie tiene DELETE sobre accounts; sólo corre si se borra el usuario en auth.users.
  foreign key (account_id, user_id) references accounts (id, user_id) on delete cascade,
  foreign key (to_account_id, user_id) references accounts (id, user_id) on delete cascade,
  -- Sin `where deleted_at is null`: una notificación repetida no revive un Movimiento borrado.
  unique (user_id, capture_key)
);

create index accounts_live on accounts (user_id) where deleted_at is null;
create index movements_live_id on movements (user_id, id) where deleted_at is null;

alter table accounts  enable row level security;
alter table movements enable row level security;

create policy accounts_owner on accounts
  for all using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy movements_owner on movements
  for all using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- Un cliente OAuth no las ve: el MCP remoto no tiene tools para esto (mismo criterio que skills, 0016).
create policy accounts_oauth_none on accounts as restrictive for all to authenticated
  using ((select auth.jwt() ->> 'client_id') is null);
create policy movements_oauth_none on movements as restrictive for all to authenticated
  using ((select auth.jwt() ->> 'client_id') is null);

-- Sin DELETE para nadie: el borrado es lógico (ADR 0002).
revoke all on accounts, movements from anon, authenticated;
grant select, insert, update on accounts, movements to authenticated;
