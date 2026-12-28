# 02: Guardar Operaciones y derivar la Posición

Status: resolved
Blocked by: —

## Acceptance

- [x] Migración con Activos y Operaciones: RLS, `GRANT` explícitos, soft delete y clave de Importación única por usuario. — MET supabase/migrations/0018_investments.sql:4,25,54-60,65,17,39,49
- [x] Test SQL: un usuario no lee filas de otro, y un cliente OAuth no puede hacer hard delete ni escribir precios o datos de empresa. — MET supabase/tests/0018_investments.test.sql:121-123,89-90,92-102,114-117
- [x] El `Snapshot` trae Activos y Operaciones vivos, y no pierde filas con más de 1.000 Operaciones. — MET src/core/store/supabase-store.ts:161-170, src/core/store/supabase-store.test.ts:206
- [x] Test: el ejemplo de costo promedio del spec da US$150. — MET src/investments/position.test.ts:41
- [x] Test: el ejemplo en pesos da +70.000 COP, con +370.000 del Activo y −300.000 del dólar. — MET src/investments/position.test.ts:53
- [x] Test: una compra anterior a un split 4:1 deriva 4× la cantidad y el mismo costo total. — MET src/investments/position.test.ts:70
- [x] Test: vender más de lo comprado da "historial incompleto". — MET src/investments/position.test.ts:79
- [x] Dada una fecha, se obtiene la TRM vigente ese día, incluidos fines de semana y festivos. — MET src/investments/trm.ts:6, src/investments/trm.test.ts:8
- [x] El backup de datos en Ajustes incluye Activos y Operaciones. — MET src/settings/data-backup.test.ts:81

## Comments

- La migración 0018 está probada en un Postgres descartable. Hay que aplicarla en la DB real **antes**
  de desplegar: el `Snapshot` lee las tablas nuevas y sin ellas falla entero.
- Un dividendo guarda `amount`; una compra o venta guarda cantidad y precio, y su monto se calcula.
- En el mismo día, las compras se cuentan antes que las ventas (sólo se guarda la fecha).
- Nadie tiene `DELETE` sobre estas tablas, tampoco la sesión de la app.
