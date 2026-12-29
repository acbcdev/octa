# 02: Guardar Operaciones y derivar la Posición

Status: resolved
Blocked by: —

## Acceptance

- [x] Migración con Activos y Operaciones: RLS, `GRANT` explícitos, soft delete y clave de Importación única por usuario. — MET supabase/migrations/0018_investments.sql:4
  - Activos y Operaciones — MET supabase/migrations/0018_investments.sql:4, supabase/migrations/0018_investments.sql:26
  - RLS — MET supabase/migrations/0018_investments.sql:55, supabase/migrations/0018_investments.sql:56, supabase/migrations/0018_investments.sql:58, supabase/migrations/0018_investments.sql:60
  - `GRANT` explícitos — MET supabase/migrations/0018_investments.sql:66
  - Soft delete — MET supabase/migrations/0018_investments.sql:18, supabase/migrations/0018_investments.sql:40
  - Clave de Importación única por usuario — MET supabase/migrations/0018_investments.sql:50
- [x] Test SQL: un usuario no lee filas de otro, y un cliente OAuth no puede hacer hard delete ni escribir precios o datos de empresa. — MET supabase/tests/0018_investments.test.sql:125
  - Un usuario no lee filas de otro — MET supabase/tests/0018_investments.test.sql:125, supabase/tests/0018_investments.test.sql:126
  - Un cliente OAuth no hace hard delete — MET supabase/tests/0018_investments.test.sql:89, supabase/tests/0018_investments.test.sql:90
  - Un cliente OAuth no escribe precios — MET supabase/tests/0018_investments.test.sql:92, supabase/tests/0018_investments.test.sql:98; ni los mueve a otro Activo cambiando `symbol` o `kind` — MET supabase/tests/0018_investments.test.sql:104, supabase/migrations/0018_investments.sql:84
  - Un cliente OAuth no escribe datos de empresa — MET supabase/tests/0018_investments.test.sql:96, supabase/tests/0018_investments.test.sql:100
- [x] El `Snapshot` trae Activos y Operaciones vivos, y no pierde filas con más de 1.000 Operaciones. — MET src/core/store/supabase-store.ts:148
  - Activos y Operaciones vivos — MET src/core/store/supabase-store.ts:148, src/core/store/supabase-store.ts:149
  - Más de 1.000 Operaciones — MET src/core/store/supabase-store.ts:149, src/core/store/supabase-store.test.ts:216
- [x] Test: el ejemplo de costo promedio del spec da US$150. — MET src/investments/position.test.ts:47
- [x] Test: el ejemplo en pesos da +70.000 COP, con +370.000 del Activo y −300.000 del dólar. — MET src/investments/position.test.ts:53
  - +70.000 COP — MET src/investments/position.test.ts:55
  - +370.000 del Activo — MET src/investments/position.test.ts:56
  - −300.000 del dólar — MET src/investments/position.test.ts:57
- [x] Test: una compra anterior a un split 4:1 deriva 4× la cantidad y el mismo costo total. — MET src/investments/position.test.ts:70
  - 4× la cantidad — MET src/investments/position.test.ts:74
  - El mismo costo total — MET src/investments/position.test.ts:75
- [x] Test: vender más de lo comprado da "historial incompleto". — MET src/investments/position.test.ts:81
- [x] Dada una fecha, se obtiene la TRM vigente ese día, incluidos fines de semana y festivos. — MET src/investments/trm.ts:20
  - La TRM vigente ese día — MET src/investments/trm.ts:20
  - Fines de semana y festivos — MET src/investments/trm.test.ts:22
- [x] El backup de datos en Ajustes incluye Activos y Operaciones. — MET src/settings/data-backup.test.ts:88
  - Activos — MET src/settings/data-backup.test.ts:88
  - Operaciones — MET src/settings/data-backup.test.ts:88

## Comments

- La migración 0018 está probada en un Postgres descartable. Hay que aplicarla en la DB real **antes**
  de desplegar: el `Snapshot` lee las tablas nuevas y sin ellas falla entero.
- Un dividendo guarda `amount`; una compra o venta guarda cantidad y precio, y su monto se calcula.
- En el mismo día, las compras se cuentan antes que las ventas (sólo se guarda la fecha).
- Nadie tiene `DELETE` sobre estas tablas, tampoco la sesión de la app.
