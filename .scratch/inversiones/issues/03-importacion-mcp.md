# 03: Importar Operaciones por MCP

Status: ready-for-human
Blocked by: 02

Una tool que recibe un lote de Operaciones. `validation.ts` hoy no valida arrays ni objetos anidados.

## Acceptance

- [x] Importar un lote crea los Activos que faltan y sus Operaciones. — MET supabase/migrations/0019_import_operations.sql:16
  - Los Activos que faltan — MET supabase/migrations/0019_import_operations.sql:16, supabase/tests/0019_import_operations.test.sql:36
  - Sus Operaciones — MET supabase/migrations/0019_import_operations.sql:28, supabase/tests/0019_import_operations.test.sql:38, supabase/functions/mcp/mcp.test.ts:530
- [x] Test: importar dos veces el mismo lote no crea nada la segunda vez, y la respuesta lo dice. — MET supabase/functions/mcp/mcp.test.ts:539
  - No crea nada la segunda vez — MET supabase/tests/0019_import_operations.test.sql:49
  - La respuesta lo dice — MET supabase/functions/mcp/mcp.test.ts:555
- [x] Test: dos compras idénticas el mismo día, dentro de un lote, crean dos Operaciones. — MET supabase/functions/mcp/mcp.test.ts:572
- [x] Test: reimportar una Operación editada o borrada no la vuelve a crear. — MET supabase/tests/0019_import_operations.test.sql:55
  - Editada — MET supabase/tests/0019_import_operations.test.sql:53, supabase/tests/0019_import_operations.test.sql:55
  - Borrada — MET supabase/tests/0019_import_operations.test.sql:54, supabase/tests/0019_import_operations.test.sql:55
- [x] Un lote con una fila inválida no guarda ninguna y dice cuál falló. — MET supabase/functions/mcp/mcp.test.ts:613
  - No guarda ninguna — MET src/investments/import.ts:126, supabase/tests/0019_import_operations.test.sql:72, supabase/functions/mcp/mcp.test.ts:613
  - Dice cuál falló — MET src/investments/import.ts:117, supabase/functions/mcp/validation.ts:130, supabase/functions/mcp/mcp.test.ts:601
- [x] Sin Tasa de compra en la fila, se usa la TRM de ese día. — MET src/investments/import.ts:163
- [ ] Se rechazan ETFs, CFDs, símbolos que no son `.US` y monedas fuera del spec. — PARTIAL src/investments/import.ts:98
  - ETFs — PARTIAL src/investments/import.ts:98, sólo si el cliente declara `instrument: "etf"`
  - CFDs — PARTIAL src/investments/import.ts:98, sólo si el cliente declara `instrument: "cfd"`
  - Símbolos que no son `.US` — MET src/investments/import.ts:101, supabase/functions/mcp/mcp.test.ts:641
  - Monedas fuera del spec — MET src/investments/import.ts:185, src/investments/import.ts:93, supabase/functions/mcp/mcp.test.ts:653
- [x] Las instrucciones del MCP y `skills/octa-mcp/SKILL.md` exigen mostrar el lote completo y pedir confirmación antes de importar. — MET supabase/functions/mcp/handler.ts:33
  - Las instrucciones del MCP — MET supabase/functions/mcp/handler.ts:33
  - `skills/octa-mcp/SKILL.md` — MET skills/octa-mcp/SKILL.md:27, skills/octa-mcp/SKILL.md:112

## Comments

- **Abierto** por ETFs y CFDs (`PARTIAL`). ETF y CFD se rechazan por el `instrument` que declara el cliente: octa no tiene un catálogo de
  instrumentos, así que un ETF declarado como `stock` (p. ej. `VOO.US`) entra. La tool y el skill
  piden declarar lo que la fila es, y el usuario ve el lote antes de confirmar.
  Decide el usuario: aceptar que la regla se apoya en lo declarado (y reescribir el criterio), o
  validar el símbolo contra un catálogo de instrumentos.
- De una crypto, además de USDT y USDC, se rechaza el par de BTC, ETH, BNB, SOL, XRP, ADA o DOGE
  contra USD, BUSD, FDUSD, TUSD, EUR, COP, BTC, ETH o BNB. Otros pares (`LTCBTC`, `AVAXUSD`) siguen
  entrando: por el nombre no se distinguen de una moneda como `WBTC` o `PYUSD`.
- `broker` es `xtb`, `binance` o `arq`. Es parte de la clave de Importación; sumar uno es una línea.
- La clave no se puede cambiar de formato sin duplicar lo ya importado. Una Operación cargada a mano
  no tiene clave: importar el archivo que la contiene la crea otra vez.
- Símbolos canónicos: acciones sin `.US` (`AAPL`, `BRK.B`), crypto la moneda sola (`BTC`). El alta
  manual de un Activo tiene que guardar lo mismo, o la Importación crea un segundo Activo.
- Antes de desplegar `mcp`: aplicar 0018 y 0019 en la DB real. Probado contra un Postgres
  descartable, no a través de PostgREST ni de la función desplegada.
- Los tests SQL no corren en CI: `psql -f supabase/tests/0019_import_operations.test.sql` desde la
  raíz del repo.
