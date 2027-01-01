# ADR 0033 — Edge Function `market` para precios, y TRM directa

**Status:** Accepted (2026-12-28). Enmienda [ADR 0030](0030-mcp-remoto-oauth-supabase.md): el MCP
remoto deja de ser la única superficie server-side. Enmendado el 2026-12-28: la TRM ya no pasa por la
función ni tiene tabla.

Inversiones necesita datos externos: precio y splits de acciones (Alpaca) y precio de crypto
(Binance). La key de Alpaca no puede llegar al browser, así que los trae una **Supabase Edge
Function** (`supabase/functions/market`) que la app llama detrás del `Store`.

- **Sesión del usuario.** La función valida el Bearer JWT y lee y escribe con **ese** JWT, bajo RLS.
  Nunca usa `service_role`. Como `mcp`, se despliega con `verify_jwt = false` y valida adentro.
- **Secretos.** `ALPACA_KEY_ID` y `ALPACA_SECRET_KEY` viven sólo como secretos de Supabase.
- **Cuándo.** La app la llama al abrir y al volver pasados 15 minutos; la función pide sólo lo que
  tiene más de 15 minutos. El botón manda `force` y pide todo.
- **Si algo falla.** Se escribe sólo lo que llegó completo: el dato anterior queda con su hora y la
  respuesta nombra lo que faltó. El precio y los splits de una acción se escriben juntos o ninguno,
  porque un precio nuevo con splits viejos da un valor falso.
- **Dónde queda.** Precio, moneda, fuente y hora en `assets`; los splits comparten esa fuente y esa
  hora. La hora es la de la consulta: Binance no informa otra.
- **Splits.** Se guarda toda la historia desde 1990, no sólo desde la primera Operación: la
  valoración ajusta con ellos los resultados por acción desde 2016.
- **Clientes OAuth.** No escriben precios ni datos de empresa (trigger de 0018).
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
- **Mayor caída.** Con `{ drawdown: { symbol, kind } }` la función lee los cierres diarios del Activo desde 2016
  (Alpaca, ajustados por split; Binance, en páginas de 1.000) y devuelve sólo la caída. Se pide al abrir el
  Activo y no se guarda: así no hace falta otra columna.
- **Mercado general.** Con `{ series: "general" | "sectors" | "crypto" }` la función trae seis años de cierres
  de esa vista; cada una se pide al abrirla. No se guardan: son públicos y no son del usuario. Lo que falla no
  vuelve y la pantalla lo nombra. El dólar no es la TRM: la sección no se ata al país del usuario.
  - **FRED** (Reserva Federal de St. Louis: público, sin key, con un día o más de atraso): índices, petróleo
    WTI, VIX, bono a 10 años, dólar y los sectores, que son los índices Nasdaq US Benchmark.
  - **Binance:** Bitcoin, Ethereum, Solana y el oro, que es PAXG, un token canjeable por una onza. FRED no
    tiene el oro.
  - **Alternative.me:** el índice de miedo y codicia de cripto. Exige nombrar la fuente al lado del dato.
  - Descartado: Yahoo, que tiene todo junto pero sin contrato; los ETFs de Alpaca, que dan el precio del fondo
    y no el del índice; y el Fear & Greed de CNN, que no tiene API pública: para la bolsa está el VIX.

La **TRM** es pública, sin key y con CORS, así que la app y el MCP la leen directo con `trmOn(día)`
(`src/investments/trm.ts`):

- **Dos fuentes.** Primero datos.gov.co; si no responde o no tiene la fila,
  `trm-colombia.vercel.app`. Las dos dan la tasa de la Superfinanciera (coincidieron en 10 fechas). La
  segunda responde la última tasa cuando no hay una para el día: sólo vale si el día cae en su vigencia.
- **La última buena.** La app la guarda en `localStorage` con su día. Si fallan las dos fuentes usa ésa,
  dice de qué día es y muestra el error. Sin guardada, las cifras en COP quedan vacías.
- **El MCP** no guarda nada: si fallan las dos dice "sin dato".
- **Tasa de compra.** Nunca usa la guardada: es la del día de la Operación o un error.

## Considered Options

- **Pedir los precios desde el browser:** sirve para Binance, que es público y acepta CORS, pero no para
  Alpaca, ni para SEC EDGAR (ticket 06). Dos caminos para lo mismo.
- **Tarea programada en el servidor:** necesita `service_role` para escribir por el usuario y gasta
  consultas aunque nadie abra la app.
- **TRM en una tabla `trm`, escrita por `market`:** fue la primera decisión y nunca se aplicó. Dejaba la
  última TRM en todos los dispositivos, pero guardaba por usuario un dato público y, sin la migración,
  el `Snapshot` fallaba entero.

## Consecuencias

- Una función más para desplegar (`pnpm market:deploy`), después de aplicar la migración 0018.
- La TRM guardada es de cada navegador. Con las dos fuentes caídas, la app puede mostrar cifras en COP
  con la última tasa mientras el MCP dice "sin dato"; con la misma tasa, las cifras son iguales.
- La segunda fuente es un proyecto personal sin garantías: por eso va segunda y se valida su vigencia.
- Los términos de Alpaca limitan los datos a uso personal y prohíben entregarlos por MCP. Ninguna tool
  del MCP los expone. La lectura por MCP se cerró el 2026-12-31 con ese alcance reducido; siguen saliendo
  la etiqueta y cada condición de Graham, que dependen del precio. El recorte no cubre PostgREST: con el
  token OAuth de un cliente se pueden leer `assets.price` y `assets.company`. Fuente:
  [Market Data Services User Agreement](https://files.alpaca.markets/disclosures/library/Alpaca+-+Market+Data+-+Master+Services+Agreement.pdf),
  actualizado 2026-10-19, leído el 2026-12-28:
  - §6(b): un individuo usa los datos sólo para fines personales y no comerciales, sin redistribuirlos.
    Mostrarlos a otros usuarios de octa es redistribuir; el registro está cerrado en producción.
  - §1: el uso por un "AI Tool" es *Non-Display Use* y el servidor MCP está nombrado ("Machine Context
    Interface"). "Market Data" incluye los derivados que permitan recalcular el precio.
  - §9(i): prohíbe poner Market Data en un servidor MCP, o en una AI Tool que la retenga o entrene,
    salvo que los Product T&Cs o un Order Form lo permitan. Guardarla en la DB no la saca de "Market
    Data".
  - Sin revisar: los términos por producto (NYSE, Nasdaq).
