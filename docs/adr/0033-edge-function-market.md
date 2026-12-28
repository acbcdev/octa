# ADR 0033 — Edge Function `market` para precios y TRM

**Status:** Accepted (2026-12-28). Enmienda [ADR 0030](0030-mcp-remoto-oauth-supabase.md): el MCP
remoto deja de ser la única superficie server-side.

Inversiones necesita datos externos: precio y splits de acciones (Alpaca), precio de crypto
(Binance) y TRM vigente (datos.gov.co). La key de Alpaca no puede llegar al browser, así que los trae
una **Supabase Edge Function** (`supabase/functions/market`) que la app llama detrás del `Store`.

- **Sesión del usuario.** La función valida el Bearer JWT y lee y escribe con **ese** JWT, bajo RLS.
  Nunca usa `service_role`. Como `mcp`, se despliega con `verify_jwt = false` y valida adentro.
- **Secretos.** `ALPACA_KEY_ID` y `ALPACA_SECRET_KEY` viven sólo como secretos de Supabase.
- **Cuándo.** La app la llama al abrir y al volver pasados 15 minutos; la función pide sólo lo que
  tiene más de 15 minutos. El botón manda `force` y pide todo.
- **Si algo falla.** Se escribe sólo lo que llegó completo: el dato anterior queda con su hora y la
  respuesta nombra lo que faltó. El precio y los splits de una acción se escriben juntos o ninguno,
  porque un precio nuevo con splits viejos da un valor falso.
- **Dónde queda.** Precio, moneda, fuente y hora en `assets`; los splits comparten esa fuente y esa
  hora. La TRM en `trm`, una fila por usuario (migración 0020). La hora es la de la consulta: Binance
  no informa otra.
- **Splits.** Se guarda toda la historia desde 1990, no sólo desde la primera Operación: la
  valoración ajusta con ellos los resultados por acción desde 2016.
- **Clientes OAuth.** No escriben precios, datos de empresa (trigger de 0018) ni TRM (policies de
  0020).
- **Resultados de las empresas** (ticket 06). La misma función trae de SEC EDGAR un renglón por año
  fiscal de los 10-K, y de Alpaca el cierre mensual sin ajustar del mes en que termina cada uno, y
  los guarda en `assets.company`. Los valores por acción van como se presentaron, con su fecha: el
  ajuste por split se hace al derivar (`src/investments/valuation.ts`), así un split posterior a la
  descarga no los deja mal.
- **Cada cuánto, los resultados.** Cada 7 días, porque cambian una vez al año. `force` no los pide:
  el botón actualiza precios. Van de a una empresa, por el tamaño de los archivos y el límite de 10
  pedidos por segundo de la SEC.
- **Contacto para la SEC.** El User-Agent sale del secreto `SEC_USER_AGENT`; lo elige el dueño del
  proyecto. Sin él no se le pide nada a la SEC y la respuesta nombra lo que faltó.

## Considered Options

- **Pedirlos desde el browser:** sirve para Binance y la TRM, que son públicos y aceptan CORS, pero no
  para Alpaca, ni para SEC EDGAR (ticket 06). Dos caminos para lo mismo.
- **Tarea programada en el servidor:** necesita `service_role` para escribir por el usuario y gasta
  consultas aunque nadie abra la app.
- **TRM sólo en el navegador:** evita una tabla, pero se pierde al cambiar de dispositivo y el MCP
  podría calcular con una tasa distinta a la de la pantalla.

## Consecuencias

- Una función más para desplegar (`pnpm market:deploy`), después de aplicar la migración 0020: el
  `Snapshot` lee `trm` y sin la tabla falla entero.
- Los términos de Alpaca limitan los datos a uso personal y prohíben entregarlos por MCP
  (`.scratch/inversiones/issues/01-probar-alpaca.md`). Ninguna tool del MCP los expone; la lectura por
  MCP (ticket 08) tiene que resolverlo.
