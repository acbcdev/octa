# 05: Precios actuales y TRM

Status: resolved
Blocked by: 01, 02, 04

## Acceptance

- [x] ADR nuevo para la Edge Function `market`, que enmienda el ADR 0030. — MET docs/adr/0033-edge-function-market.md:1
  - ADR nuevo — MET docs/adr/0033-edge-function-market.md:1
  - Enmienda el 0030 — MET docs/adr/0033-edge-function-market.md:3, docs/adr/0030-mcp-remoto-oauth-supabase.md:5
- [x] La función exige un JWT válido, no usa `service_role`, y la key de precios vive solo como secreto del servidor. — MET supabase/functions/market/handler.ts:96
  - Exige un JWT válido — MET supabase/functions/market/handler.ts:96, supabase/functions/_shared/auth.ts:23, supabase/functions/market/market.test.ts:179
  - No usa `service_role` (anon key y el JWT del usuario) — MET supabase/functions/market/supabase.ts:13, supabase/functions/market/supabase.ts:15
  - La key vive solo como secreto del servidor — MET supabase/functions/market/index.ts:20, supabase/functions/market/index.ts:21, supabase/functions/market/market.test.ts:210
- [x] Trae precio de acciones, precio de crypto, splits y TRM vigente, cada uno con fuente y hora. — MET supabase/functions/market/handler.ts:51
  - Precio de acciones, con fuente y hora — MET supabase/functions/market/sources.ts:99, supabase/functions/market/sources.ts:113, supabase/functions/market/market.test.ts:188
  - Precio de crypto, con fuente y hora — MET supabase/functions/market/sources.ts:121, supabase/functions/market/sources.ts:132, supabase/functions/market/market.test.ts:230
  - Splits, con la fuente y la hora del precio (se escriben juntos) — MET supabase/functions/market/sources.ts:114, supabase/functions/market/handler.ts:55, supabase/functions/market/market.test.ts:188
  - TRM vigente, con fuente y hora — MET supabase/functions/market/handler.ts:63, supabase/functions/market/market.test.ts:188
- [x] Al abrir octa actualiza lo que tenga más de 15 minutos; el botón actualiza siempre. — MET src/shell/shell.tsx:157
  - Al abrir octa — MET src/shell/shell.tsx:157, src/investments/market.api.ts:25, src/shell/investments-nav.test.tsx:74
  - Lo que tenga más de 15 minutos — MET supabase/functions/market/handler.ts:43, supabase/functions/market/market.test.ts:249
  - El botón actualiza siempre — MET src/investments/investments.tsx:91, src/investments/market.api.ts:33, supabase/functions/market/market.test.ts:249, src/investments/market.test.tsx:92
- [x] Test: si la fuente falla, queda el precio anterior con su hora y el usuario ve el error. — MET src/investments/market.test.tsx:126
  - Queda el precio anterior con su hora — MET supabase/functions/market/market.test.ts:268, src/investments/market.test.tsx:137, src/investments/market.test.tsx:139
  - El usuario ve el error — MET src/investments/market.test.tsx:134, src/investments/market.test.tsx:149
- [x] El portafolio muestra valor y ganancia en USD y COP, y cuánto vino del dólar. — MET src/investments/investments.api.ts:13
  - Valor en USD y COP — MET src/investments/detail.tsx:90, src/investments/market.test.tsx:63
  - Ganancia en USD y COP — MET src/investments/detail.tsx:96, src/investments/overview.tsx:131, src/investments/market.test.tsx:64
  - Cuánto vino del dólar — MET src/investments/detail.tsx:100, src/investments/market.test.tsx:66
- [x] Test: el total del portafolio es la suma de sus filas. — MET src/investments/market.test.tsx:45
  - Filas y total en pantalla — MET src/investments/market.test.tsx:57, src/investments/market.test.tsx:59
  - La regla en el dominio — MET src/investments/portfolio.test.ts:62

## Comments

- La key de Alpaca se guarda como secreto de Supabase con los nombres `ALPACA_KEY_ID` y
  `ALPACA_SECRET_KEY` (`.scratch/inversiones/wizard.sh`). Los términos están en el ticket 01.
- **Orden de despliegue:** 1) aplicar la migración 0020 (`pnpm exec supabase db push`), 2)
  `pnpm market:deploy`, 3) publicar la app. El `Snapshot` lee `trm`: sin la tabla la app falla entera.
- **Sin probar contra producción.** Nunca se llamó a Alpaca: las respuestas falsas salen de su
  documentación. Tampoco se probó la función desplegada ni las policies vía PostgREST (la migración se
  probó en un Postgres descartable con `supabase/tests/0020_market.test.sql`, que no corre en CI). Al
  desplegar, revisar: que una acción traiga precio; que una con splits (AAPL) los guarde en
  `assets.splits`; que una crypto responda desde la región de Supabase; y la diferencia contra XTB con
  el mercado abierto.
- Binance (`data-api.binance.vision`) se probó sin key desde una máquina local: forma de la respuesta
  y símbolo inválido.
- Los splits se piden desde 1990, así que incluyen todos los de 2016 en adelante (ticket 06) y los
  necesarios para compras anteriores. No se verificó hasta qué año llega Alpaca. Los splits anteriores
  a una Operación no cambian su Posición (`src/investments/position.test.ts:79`).
- La "hora" de un precio es la de la consulta, no la de la última transacción: en fin de semana se ve
  la hora de hoy con el cierre del viernes. Alpaca gratis usa sólo el feed IEX.
- La cabecera muestra la hora del dato más viejo entre los precios y la TRM. Un Activo que siempre
  falle (símbolo mal escrito) sale en el aviso cada vez, y no hay forma de borrarlo desde la app.
- Verificado en Chrome headless (1280 y 375 px) contra un servidor local con la función real, base
  falsa y precios inventados: abrir Hoy la llama con `force: false` y el botón con `force: true`.
