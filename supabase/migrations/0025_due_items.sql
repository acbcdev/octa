-- Suscripciones y fechas: cobros que se repiten y fechas que vencen (documentos, seguros, garantías).
-- El próximo cobro no se guarda: se deriva de `day` y `cycle` (ADR 0003).

create table due_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null check (btrim(name) <> ''),
  day date not null,                    -- un día de cobro cualquiera, o el día en que vence
  -- null = Fecha: no se repite sola
  cycle text check (cycle in ('week', 'month', 'quarter', 'semester', 'year')),
  amount numeric check (amount > 0),
  currency text check (currency ~ '^[A-Z]{3}$'),
  remind_days integer check (remind_days between 0 and 365), -- null = sin aviso
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  -- Una Suscripción lleva monto y moneda; una Fecha, ninguno.
  check ((cycle is null) = (amount is null) and (cycle is null) = (currency is null))
);

create index due_items_live on due_items (user_id) where deleted_at is null;

alter table due_items enable row level security;

create policy due_items_owner on due_items
  for all using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- Un cliente OAuth no la ve: el MCP remoto no tiene tools para esto (mismo criterio que skills, 0016).
create policy due_items_oauth_none on due_items as restrictive for all to authenticated
  using ((select auth.jwt() ->> 'client_id') is null);

-- Sin DELETE para nadie: el borrado es lógico (ADR 0002).
revoke all on due_items from anon, authenticated;
grant select, insert, update on due_items to authenticated;
