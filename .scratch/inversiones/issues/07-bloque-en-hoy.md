# 07: Sección de Inversiones en Hoy

Status: resolved
Blocked by: 04, 05

Antes: `docs/design-system.md` y `docs/ui-principles.md`.

## Acceptance

- [x] Es una sección de Hoy entre Hábitos y Notebooks, con la misma cabecera que ellas: título y cantidad de Activos, que abren Inversiones, y botón "Todos". — MET src/review/review.tsx:208
  - Entre Hábitos y Notebooks — MET src/review/review.tsx:208, src/investments/today.test.tsx:383
  - Título y cantidad de Activos, que abren Inversiones — MET src/investments/today.tsx:54, src/investments/today.tsx:63, src/investments/today.test.tsx:39
  - Botón "Todos" — MET src/investments/today.tsx:91, src/investments/today.test.tsx:52
- [x] La cabecera muestra la hora de los precios y permite actualizarlos. — MET src/investments/today.tsx:88
  - La hora, con la misma regla que Inversiones — MET src/investments/today.tsx:88, src/investments/format.ts:70, src/investments/today.test.tsx:288
  - Permite actualizarlos — MET src/investments/today.tsx:75, src/investments/today.test.tsx:291
- [x] Muestra ganancia total y valor total, en COP y USD, y la ganancia en porcentaje. El color sigue a la ganancia en COP; el USD va sin color. — MET src/investments/today.tsx:120
  - Ganancia en COP y USD — MET src/investments/today.tsx:120, src/investments/today.tsx:124, src/investments/today.test.tsx:99
  - Valor en COP y USD — MET src/investments/today.tsx:144, src/investments/today.tsx:145, src/investments/today.test.tsx:109
  - Ganancia en porcentaje — MET src/investments/today.tsx:125, src/investments/today.test.tsx:108
  - El color sigue a la ganancia en COP; el USD sin color — MET src/investments/today.tsx:119, src/investments/today.test.tsx:112
- [x] Desglosa la ganancia en COP en cuatro líneas: "Activo sin vender", "Dólar sin vender", "Vendido" y "Dividendos". Una línea en cero no aparece. — MET src/investments/today.tsx:108
  - Cuatro líneas — MET src/investments/today.tsx:108, src/investments/today.test.tsx:133
  - Una línea en cero no aparece — MET src/investments/today.tsx:131, src/investments/today.test.tsx:138
- [x] Test: las líneas del desglose suman la ganancia total. — MET src/investments/today.test.tsx:127
- [x] Una barra monocroma reparte el valor total por Activo. — MET src/investments/today.tsx:172
  - Monocroma — MET src/investments/today.tsx:27, src/investments/today.test.tsx:231
  - Reparte el valor total por Activo — MET src/investments/today.tsx:177, src/investments/today.test.tsx:219
- [x] Lista los 5 Activos de mayor valor con valor, ganancia y porcentaje del total; el resto va en una fila "N más" con su porcentaje. En mobile la fila no muestra el valor. — MET src/investments/today.test.tsx:202
  - Los 5 de mayor valor — MET src/investments/today.tsx:160, src/investments/today.tsx:163, src/investments/today.test.tsx:206
  - Valor, ganancia y porcentaje — MET src/investments/today.tsx:227, src/investments/today.tsx:235, src/investments/today.tsx:237
  - El resto en "N más" con su porcentaje — MET src/investments/today.tsx:192, src/investments/today.tsx:193, src/investments/today.test.tsx:206
  - En mobile sin el valor — MET src/investments/today.tsx:226, src/investments/today.test.tsx:216
- [x] Tocar un Activo abre su detalle en Inversiones. — MET src/investments/today.tsx:219, src/investments/today.test.tsx:234
- [x] Test: ganancia, valor, "Vendido" y "Dividendos" coinciden con los de la pantalla Inversiones. — MET src/investments/today.test.tsx:151
- [x] Sin precios lista cantidad y costo promedio, sin totales ni barra, nunca en cero. — MET src/investments/today.test.tsx:249
  - Cantidad y costo promedio — MET src/investments/today.tsx:222, src/investments/today.test.tsx:257
  - Sin totales ni barra — MET src/investments/today.tsx:107, src/investments/today.tsx:171, src/investments/today.test.tsx:265
  - Nunca en cero — MET src/investments/today.test.tsx:267
- [x] Si la actualización falla, la cabecera muestra una alerta y la fecha de los últimos precios. — MET src/investments/today.test.tsx:296
  - Alerta — MET src/investments/today.tsx:69, src/investments/today.tsx:80, src/investments/today.test.tsx:313
  - Fecha de los últimos precios — MET src/investments/today.tsx:88, src/investments/format.ts:54, src/investments/today.test.tsx:316
- [x] Un Activo con historial incompleto queda fuera del total y se nombra al lado ("sin Alphabet"). — MET src/investments/today.test.tsx:338
  - Fuera del total — MET src/investments/portfolio.ts:50, src/investments/today.test.tsx:347
  - Se nombra al lado — MET src/investments/today.tsx:126, src/investments/today.test.tsx:346
- [x] Mientras carga muestra un skeleton con la forma de la sección. — MET src/shell/skeletons.tsx:168
  - La sección y el skeleton de Hoy — MET src/investments/today.tsx:43, src/shell/skeletons.tsx:311, src/shell/skeletons.tsx:349, src/investments/today.test.tsx:353
- [x] No muestra el cambio del día. — MET src/investments/today.test.tsx:394
- [x] No aparece sin Operaciones ni en modo local. — MET src/investments/today.tsx:35
  - Sin Operaciones — MET src/investments/today.tsx:44, src/investments/today.test.tsx:62
  - En modo local — MET src/investments/today.tsx:35, src/investments/today.test.tsx:68
- [x] En mobile, la barra superior dice "Inversiones" al pasar por la sección (`mobile-section.ts` y `mobile-chrome.tsx`). — MET src/shell/mobile-chrome.tsx:15
  - `mobile-section.ts` y `mobile-chrome.tsx` — MET src/shell/mobile-section.ts:1, src/shell/mobile-chrome.tsx:15
  - Al pasar por la sección — MET src/investments/today.tsx:52, src/shell/investments-nav.test.tsx:126

## Comments

- Diseño elegido (2026-12-27): variante **Cuenta** de `prototypes/hoy-inversiones/`
  (`pnpm dev` → `/prototypes/hoy-inversiones/index.html?v=2`; `↑/↓` estados, `M` mobile, `T` tema).
  Total y desglose a la izquierda, barra y lista a la derecha; en mobile, apilados.
- "Del activo" y "Del dólar" no se usan acá: en el portafolio esas etiquetas incluyen lo vendido y los
  dividendos, y mostrarían otro número con el mismo nombre.
- El prototipo importa datos y estilos de `prototypes/inversiones/`. Borrar los dos cuando esta sección
  esté lista.
- "N activos" cuenta los Activos con Operaciones, incluidos los ya vendidos; los seguidos sin comprar
  no. Es la cuenta del prototipo.
- Si la actualización falla, la cabecera muestra sólo la fecha ("24 dic"), como el prototipo: con fecha
  y hora el botón "Todos" se salía de la pantalla en 360 px.
- Sin precios, con más de 5 Activos hay una fila "N más" sin porcentaje. Con algunos precios y otros
  no, los que no tienen precio no se listan: se nombran junto al total ("sin …").
- En Hoy, `Enter` sobre un link no lo abre: lo toma el atajo de Repaso (`src/review/review.tsx`), que
  abre la nota. Ya pasaba con los links del sidebar; afecta también a los de esta sección. Queda sin
  resolver.
- Verificado en Chrome headless (1280, 1024 y 375 px, claro y oscuro) con la app real sobre un Store
  falso y precios inventados, nunca contra Supabase.
- Se borraron los dos prototipos. El diseño de `valuation.tsx` que cita el ticket 06 queda en
  `74ee95f:prototypes/inversiones/valuation.tsx`.
