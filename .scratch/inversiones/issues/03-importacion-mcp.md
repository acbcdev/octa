# 03: Importar Operaciones por MCP

Status: resolved
Blocked by: 02

Una tool que recibe un lote de Operaciones. `validation.ts` hoy no valida arrays ni objetos anidados.

## Acceptance

- [x] Importar un lote crea los Activos que faltan y sus Operaciones. — MET supabase/migrations/0019_import_operations.sql:16-44, supabase/tests/0019_import_operations.test.sql:33-46, supabase/functions/mcp/mcp.test.ts:530-537
- [x] Test: importar dos veces el mismo lote no crea nada la segunda vez, y la respuesta lo dice. — MET supabase/functions/mcp/mcp.test.ts:539-557, supabase/tests/0019_import_operations.test.sql:48-50
- [x] Test: dos compras idénticas el mismo día, dentro de un lote, crean dos Operaciones. — MET supabase/functions/mcp/mcp.test.ts:572-584
- [x] Test: reimportar una Operación editada o borrada no la vuelve a crear. — MET supabase/tests/0019_import_operations.test.sql:52-57
- [x] Un lote con una fila inválida no guarda ninguna y dice cuál falló. — MET supabase/functions/mcp/mcp.test.ts:586-629, supabase/tests/0019_import_operations.test.sql:64-73, src/investments/import.ts:99-102, supabase/functions/mcp/validation.ts:121-133
- [x] Sin Tasa de compra en la fila, se usa la TRM de ese día. — MET src/investments/import.ts:146-150, supabase/functions/mcp/index.ts:17, supabase/functions/mcp/mcp.test.ts:530-537
- [x] Se rechazan ETFs, CFDs, símbolos que no son `.US` y monedas fuera del spec. — MET src/investments/import.ts:81-85, src/investments/import.ts:74-79, src/investments/import.ts:169, supabase/functions/mcp/mcp.test.ts:641-661
- [x] Las instrucciones del MCP y `skills/octa-mcp/SKILL.md` exigen mostrar el lote completo y pedir confirmación antes de importar. — MET supabase/functions/mcp/handler.ts:33, skills/octa-mcp/SKILL.md:27-30

## Comments

- ETF y CFD se rechazan por el `instrument` que declara el cliente: octa no tiene un catálogo de
  instrumentos, así que un ETF declarado como `stock` (p. ej. `VOO.US`) entra. La tool y el skill
  piden declarar lo que la fila es, y el usuario ve el lote antes de confirmar.
- `broker` es `xtb`, `binance` o `arq`. Es parte de la clave de Importación; sumar uno es una línea.
- La clave no se puede cambiar de formato sin duplicar lo ya importado. Una Operación cargada a mano
  no tiene clave: importar el archivo que la contiene la crea otra vez.
- Símbolos canónicos: acciones sin `.US` (`AAPL`, `BRK.B`), crypto la moneda sola (`BTC`). El alta
  manual de un Activo tiene que guardar lo mismo, o la Importación crea un segundo Activo.
- Antes de desplegar `mcp`: aplicar 0018 y 0019 en la DB real. Probado contra un Postgres
  descartable, no a través de PostgREST ni de la función desplegada.
- Los tests SQL no corren en CI: `psql -f supabase/tests/0019_import_operations.test.sql` desde la
  raíz del repo.
