# 05: Precios actuales y TRM

Status: resolved
Blocked by: 01, 02, 04

## Acceptance

- [x] ADR nuevo para la Edge Function `market`, que enmienda el ADR 0030. — MET docs/adr/0033-edge-function-market.md:1
  - ADR nuevo — MET docs/adr/0033-edge-function-market.md:1
  - Enmienda el 0030 — MET docs/adr/0033-edge-function-market.md:3, docs/adr/0030-mcp-remoto-oauth-supabase.md:5
- [x] La función exige un JWT válido, no usa `service_role`, y la key de precios vive solo como secreto del servidor. — MET supabase/functions/market/handler.ts:85
  - Exige un JWT válido — MET supabase/functions/market/handler.ts:85, supabase/functions/_shared/auth.ts:23, supabase/functions/market/market.test.ts:171
  - No usa `service_role` (anon key y el JWT del usuario) — MET supabase/functions/market/supabase.ts:12, supabase/functions/market/supabase.ts:14
  - La key vive solo como secreto del servidor — MET supabase/functions/market/index.ts:19, supabase/functions/market/index.ts:20, supabase/functions/market/market.test.ts:200
- [x] Trae precio de acciones, precio de crypto, splits y TRM vigente, cada uno con fuente y hora (la TRM, con fuente y día). — MET supabase/functions/market/handler.ts:48
  - Precio de acciones, con fuente y hora — MET supabase/functions/market/sources.ts:99, supabase/functions/market/sources.ts:113, supabase/functions/market/market.test.ts:180
  - Precio de crypto, con fuente y hora — MET supabase/functions/market/sources.ts:121, supabase/functions/market/sources.ts:132, supabase/functions/market/market.test.ts:220
  - Splits, con la fuente y la hora del precio (se escriben juntos) — MET supabase/functions/market/sources.ts:114, supabase/functions/market/handler.ts:52, supabase/functions/market/market.test.ts:180
  - TRM vigente, con fuente y día; no pasa por `market` — MET src/investments/trm.ts:59, src/investments/detail.tsx:68, src/investments/market.test.tsx:125
- [x] Al abrir octa actualiza lo que tenga más de 15 minutos; el botón actualiza siempre. — MET src/shell/shell.tsx:157
  - Al abrir octa — MET src/shell/shell.tsx:157, src/investments/market.api.ts:62, src/shell/investments-nav.test.tsx:77
  - Lo que tenga más de 15 minutos — MET supabase/functions/market/handler.ts:40, supabase/functions/market/market.test.ts:239
  - El botón actualiza siempre — MET src/investments/investments.tsx:92, src/investments/market.api.ts:71, supabase/functions/market/market.test.ts:239, src/investments/market.test.tsx:101
- [x] Test: si la fuente falla, queda el precio anterior con su hora y el usuario ve el error. — MET src/investments/market.test.tsx:141
  - Queda el precio anterior con su hora — MET supabase/functions/market/market.test.ts:251, src/investments/market.test.tsx:152, src/investments/market.test.tsx:154
  - El usuario ve el error — MET src/investments/market.test.tsx:149, src/investments/market.test.tsx:164
- [x] El portafolio muestra valor y ganancia en USD y COP, y cuánto vino del dólar. — MET src/investments/investments.api.ts:15
  - Valor en USD y COP — MET src/investments/detail.tsx:101, src/investments/market.test.tsx:73
  - Ganancia en USD y COP — MET src/investments/detail.tsx:107, src/investments/overview.tsx:131, src/investments/market.test.tsx:74
  - Cuánto vino del dólar — MET src/investments/detail.tsx:111, src/investments/market.test.tsx:76
- [x] Test: el total del portafolio es la suma de sus filas. — MET src/investments/market.test.tsx:55
  - Filas y total en pantalla — MET src/investments/market.test.tsx:67, src/investments/market.test.tsx:69
  - La regla en el dominio — MET src/investments/portfolio.test.ts:62
- [x] La TRM se lee directo: primero datos.gov.co y, si falla, trm-colombia.vercel.app. — MET src/investments/trm.ts:42
  - Sin red, con error o sin la fila, usa la segunda — MET src/investments/trm.test.ts:32
  - Los dos pedidos tienen un límite de tiempo — MET src/investments/trm.ts:10, src/investments/trm.test.ts:43
  - La segunda no vale para un día fuera de su vigencia — MET src/investments/trm.ts:34, src/investments/trm.test.ts:54
- [x] Si fallan las dos, la app usa la última guardada, con su día y el error. — MET src/investments/market.test.tsx:183
  - Guarda la última buena con su día — MET src/investments/market.api.ts:25
  - Muestra el día en el detalle y en la cabecera — MET src/investments/detail.tsx:70, src/investments/format.ts:77, src/investments/market.test.tsx:196
  - Muestra el error como el de un precio, en Inversiones y en Hoy — MET src/investments/market.api.ts:76, src/investments/market.test.tsx:194, src/investments/today.test.tsx:341
  - Sin guardada, las cifras en COP quedan vacías, nunca en cero — MET src/investments/market.test.tsx:215
  - El botón también la actualiza — MET src/investments/market.api.ts:72, src/investments/market.test.tsx:105
  - La app abre igual — MET src/shell/investments-nav.test.tsx:89
- [x] El MCP la lee igual y, si fallan las dos, dice "sin dato". — MET src/investments/investments.tools.ts:124, supabase/functions/mcp/mcp.test.ts:818
- [x] La Tasa de compra nunca usa la guardada. — MET src/investments/investments.api.ts:50
  - En el formulario — MET src/investments/market.test.tsx:204
  - En la importación de XTB — MET src/investments/investments.api.ts:112, src/investments/import-xtb.test.tsx:144
- [x] Test: con la misma tasa, las cifras de la app y del MCP coinciden. — MET src/investments/investments.tools.test.tsx:59

## Comments

- **Cambio (2026-12-28): sin tabla `trm`.** El usuario pidió borrarla y leer la TRM directo, con una
  segunda fuente y la última guardada. La migración 0020 nunca se aplicó en remoto, así que se borró
  el archivo. Motivo y alternativas en docs/adr/0033-edge-function-market.md.
- Sin TRM ni guardada también quedan vacíos el valor y la ganancia en USD, no sólo en COP: la regla de
  `position()` (ticket 02) los trata juntos.
- La TRM se verificó en Chrome headless (1280 y 375 px) con un Store falso: normal, primera fuente
  caída, y las dos caídas con y sin guardada. Las dos fuentes reales respondieron desde el navegador.
- La TRM se pide sólo si hay Operaciones, y una vez por día: la de un día no cambia. El botón la pide
  siempre.
- La key de Alpaca se guarda como secreto de Supabase con los nombres `ALPACA_KEY_ID` y
  `ALPACA_SECRET_KEY` (`.scratch/inversiones/wizard.sh`). Los términos están en el ticket 01.
- **Orden de despliegue:** 1) `pnpm market:deploy` y `pnpm mcp:deploy`, 2) publicar la app. Necesita las
  migraciones 0018 y 0019, que según el ticket 09 ya están aplicadas; no hay ninguna nueva.
- **Sin probar contra producción.** Nunca se llamó a Alpaca: las respuestas falsas salen de su
  documentación. Tampoco se probó la función desplegada. Al desplegar, revisar:
  que una acción traiga precio; que una con splits (AAPL) los guarde en `assets.splits`; que una crypto
  responda desde la región de Supabase; y la diferencia contra XTB con el mercado abierto.
- Binance (`data-api.binance.vision`) se probó sin key desde una máquina local: forma de la respuesta
  y símbolo inválido.
- Los splits se piden desde 1990, así que incluyen todos los de 2016 en adelante (ticket 06) y los
  necesarios para compras anteriores. No se verificó hasta qué año llega Alpaca. Los splits anteriores
  a una Operación no cambian su Posición (`src/investments/position.test.ts:79`).
- La "hora" de un precio es la de la consulta, no la de la última transacción: en fin de semana se ve
  la hora de hoy con el cierre del viernes. Alpaca gratis usa sólo el feed IEX.
- La cabecera muestra la hora del precio más viejo, o el día de la TRM si es anterior. Un
  Activo que siempre falle (símbolo mal escrito) sale en el aviso cada vez, y no hay forma de borrarlo
  desde la app.
- Verificado en Chrome headless (1280 y 375 px) contra un servidor local con la función real, base
  falsa y precios inventados: abrir Hoy la llama con `force: false` y el botón con `force: true`.
