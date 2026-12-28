-- Test de 0019: la Importación es atómica, idempotente y respeta RLS. Carga el lote que arma
-- src/investments/import.ts (0019_import_batch.json, comparado en mcp.test.ts).
-- Correr desde la raíz del repo, en un Postgres vacío y descartable:
--
--   createdb import_test
--   psql -d import_test -v ON_ERROR_STOP=1 -f supabase/tests/0019_import_operations.test.sql

-- Stubs, migraciones hasta 0018 y sus propias asserts.
\ir 0018_investments.test.sql

-- Los privilegios por defecto de Supabase sobre funciones, para probar que la migración los quita.
alter default privileges in schema public grant execute on functions to anon, authenticated;
\ir ../migrations/0019_import_operations.sql

insert into auth.users values
  ('00000000-0000-0000-0000-000000000003'), ('00000000-0000-0000-0000-000000000004');

\set batch `cat supabase/tests/0019_import_batch.json`
create table fixture as select :'batch'::jsonb as batch;
grant select on fixture to anon, authenticated;

set role authenticated;
do $$
declare
  lot jsonb := (select batch from fixture);
  fresh jsonb;
  created text[];
begin
  -- Como cliente OAuth, que es quien importa.
  perform set_config('request.jwt.claims',
    '{"sub":"00000000-0000-0000-0000-000000000003","client_id":"c1"}', false);

  -- Crea los Activos que faltan y sus Operaciones.
  created := import_operations(lot);
  assert cardinality(created) = 3, format('creadas: %s', created);
  assert (select array_agg(kind || ':' || symbol || ':' || name order by symbol) from assets)
    = array['stock:AAPL:Apple', 'stock:BRK.B:BRK.B', 'crypto:BTC:BTC'], 'activos mal creados';
  assert (select count(*) from operations o join assets a on a.id = o.asset_id
    join jsonb_to_recordset(lot) as r(symbol text, type text, day date, quantity numeric,
        price numeric, amount numeric, currency text, fee numeric, rate numeric, reason text,
        import_key text)
      on r.import_key = o.import_key and r.symbol = a.symbol
    where (o.type, o.day, o.quantity, o.price, o.amount, o.currency, o.fee, o.rate, o.reason)
      is not distinct from
      (r.type, r.day, r.quantity, r.price, r.amount, r.currency, r.fee, r.rate, r.reason)) = 3,
    'las filas guardadas no son las del lote';

  -- Importar dos veces no crea nada la segunda.
  assert import_operations(lot) = '{}', 'repitió la importación';
  assert (select count(*) from operations) = 3 and (select count(*) from assets) = 3;

  -- Una Operación editada o borrada no vuelve.
  update operations set quantity = 7, day = '2026-03-03' where type = 'buy';
  update operations set deleted_at = now() where type = 'sell';
  assert import_operations(lot) = '{}', 'revivió una operación editada o borrada';
  assert (select count(*) from operations) = 3;
  assert (select count(*) from operations where deleted_at is null) = 2;

  -- Tampoco recrea un Activo borrado cuyas Operaciones ya se habían importado.
  update assets set deleted_at = now() where symbol = 'BTC';
  assert import_operations(lot) = '{}';
  assert (select count(*) from assets where symbol = 'BTC') = 1, 'recreó un activo sin operaciones';

  -- Todo o nada: una fila que la DB rechaza deshace también las buenas y sus Activos.
  fresh := jsonb_build_array(
    lot -> 0 || '{"symbol":"KO","name":"Coca-Cola","import_key":"ko-1"}',
    lot -> 0 || '{"symbol":"PEP","name":"PepsiCo","import_key":"pep-1","quantity":-1}');
  begin
    perform import_operations(fresh);
    assert false, 'aceptó una cantidad negativa';
  exception when check_violation then null; end;
  assert (select count(*) from assets where symbol in ('KO', 'PEP')) = 0, 'quedó un activo';
  assert (select count(*) from operations) = 3, 'quedó una operación';

  -- Un Activo vivo se reusa; las filas repetidas se omiten y las nuevas entran.
  created := import_operations(lot || jsonb_build_array(lot -> 0 || '{"import_key":"aapl-2"}'));
  assert created = '{aapl-2}', format('creadas: %s', created);
  assert (select count(*) from assets where symbol = 'AAPL') = 1, 'duplicó el activo';

  -- El nombre del archivo gana sobre el símbolo, venga en la fila que venga.
  perform import_operations(jsonb_build_array(
    lot -> 0 || '{"symbol":"KO","name":"KO","import_key":"ko-1"}',
    lot -> 0 || '{"symbol":"KO","name":"Coca-Cola","import_key":"ko-2"}'));
  assert (select name from assets where symbol = 'KO') = 'Coca-Cola';

  -- Otra cuenta importa el mismo archivo en lo suyo.
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000004"}', false);
  assert cardinality(import_operations(lot)) = 3, 'las claves chocan entre cuentas';
  assert (select count(*) from operations) = 3;

  raise notice 'OK — 0019: todas las asserts pasaron';
end $$;
reset role;

set role anon;
do $$ begin
  assert affected($q$select import_operations('[]')$q$) = -1, 'anon ejecuta import_operations';
end $$;
reset role;
