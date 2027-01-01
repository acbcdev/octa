-- Metas: un objetivo con fecha. Con `habit_id` el avance se deriva de lo que registra ese hábito
-- (ADR 0003); sin hábito, es la suma de sus filas de goal_log.

create table goals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null check (btrim(name) <> ''),
  target numeric not null check (target > 0),
  -- 'time' en segundos, como los hábitos (0011); tres mayúsculas = moneda ISO.
  unit text not null check (unit in ('count', 'time') or unit ~ '^[A-Z]{3}$'),
  habit_id uuid references habits(id) on delete set null,
  start_day date not null,              -- días locales del usuario, como habit_log.day
  end_day date not null,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  check (end_day >= start_day)
);

create table goal_log (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  goal_id uuid not null references goals(id) on delete cascade,
  day date not null,
  amount numeric not null check (amount <> 0),   -- negativo = retiro
  deleted_at timestamptz,
  created_at timestamptz not null default now()
);

create index goals_live on goals (user_id) where deleted_at is null;
create index goal_log_live on goal_log (user_id) where deleted_at is null;

alter table goals enable row level security;
alter table goal_log enable row level security;

create policy goals_owner on goals
  for all using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy goal_log_owner on goal_log
  for all using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- Un cliente OAuth no las ve: el MCP remoto no tiene tools para esto (mismo criterio que skills, 0016).
create policy goals_oauth_none on goals as restrictive for all to authenticated
  using ((select auth.jwt() ->> 'client_id') is null);
create policy goal_log_oauth_none on goal_log as restrictive for all to authenticated
  using ((select auth.jwt() ->> 'client_id') is null);

-- Sin DELETE para nadie: el borrado es lógico (ADR 0002).
revoke all on goals, goal_log from anon, authenticated;
grant select, insert, update on goals, goal_log to authenticated;
