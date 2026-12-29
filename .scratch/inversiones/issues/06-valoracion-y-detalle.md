# 06: Valor razonable, Chequeo Graham y detalle del Activo

Status: resolved
Blocked by: 05

Un módulo profundo: entra un símbolo, salen datos anuales ya ajustados por split. Las etiquetas de
la SEC, los años fiscales y los splits quedan adentro.

## Acceptance

- [x] Test con datos reales de Apple guardados como fixture: la serie anual de ganancia por acción no tiene saltos por split. — MET supabase/functions/market/market.test.ts:316
  - Datos reales de Apple como fixture — MET supabase/functions/market/fixtures/aapl-companyfacts.json:1, supabase/functions/market/market.test.ts:4
  - La serie anual de ganancia por acción no salta — MET supabase/functions/market/market.test.ts:334, supabase/functions/market/market.test.ts:335, src/investments/valuation.ts:23
- [x] Test: los dos lados de cada método usan el promedio de 3 años. — MET src/investments/valuation.test.ts:8
- [x] Test: los límites de 0,8 y 1,2 dan *Barata* y *Cara*. — MET src/investments/valuation.test.ts:57
- [x] Test: promedio ≤ 0 o menos de 5 años da "no calculable". — MET src/investments/valuation.test.ts:18
  - Promedio ≤ 0 — MET src/investments/valuation.test.ts:30, src/investments/valuation.ts:117
  - Menos de 5 años — MET src/investments/valuation.test.ts:18, src/investments/valuation.ts:115
- [x] Un banco usa solo ganancias. Una empresa sin reporte 10-K muestra "sin datos". — MET src/investments/valuation-view.test.tsx:112
  - Banco, solo ganancias — MET src/investments/valuation.ts:196, src/investments/valuation.test.ts:46, src/investments/valuation-view.test.tsx:142
  - Sin 10-K, "sin datos" — MET supabase/functions/market/market.test.ts:405, src/investments/valuation-view.test.tsx:122
- [x] El detalle muestra ambos métodos, su promedio, el Margen de seguridad y el Chequeo Graham con las condiciones que fallan. — MET src/investments/valuation-view.test.tsx:45
  - Ambos métodos y su promedio — MET src/investments/valuation-view.tsx:87, src/investments/valuation-view.tsx:113, src/investments/valuation-view.test.tsx:54
  - Margen de seguridad — MET src/investments/valuation-view.tsx:109, src/investments/valuation-view.test.tsx:55
  - Chequeo Graham con las condiciones que fallan — MET src/investments/valuation-view.tsx:142, src/investments/valuation-view.test.tsx:63
- [x] Una crypto muestra Posición y Operaciones, sin valoración. — MET src/investments/valuation-view.test.tsx:101
  - Posición y Operaciones — MET src/investments/valuation-view.test.tsx:107
  - Sin valoración — MET src/investments/detail.tsx:63, src/investments/valuation-view.test.tsx:109
- [x] La etiqueta del portafolio y la del detalle son la misma (con test). — MET src/investments/valuation-view.test.tsx:77
  - La misma cuenta en la lista y el detalle — MET src/investments/valuation-view.tsx:57, src/investments/valuation-view.tsx:69

## Comments

- Diseño en el prototipo del ticket 04 (`valuation.tsx`): barra de tres zonas con marcador, los dos
  métodos y las cinco condiciones de Graham **con su número**, no sólo las que fallan (pedido del
  usuario, 2026-12-27). En la lista, la etiqueta lleva un mini indicador.
- **Defaults sin confirmar por el usuario:**
  - "Menos de 5 años de datos" son 5 años con dato (lectura literal), no 5 múltiplos (que pedirían 7).
  - El crecimiento y el P/E de Graham usan promedios de 3 años.
- **Otras decisiones tomadas al implementar, también sin confirmar:**
  - Si un método no es calculable y no es banco ni aseguradora, el Valor razonable tampoco: se ve el
    número del otro, pero no hay etiqueta. El prototipo promediaba lo que hubiera.
  - Cuentan como banco los SIC 6199 y 6211 (brokers, American Express); como aseguradora, 6300–6399
    (incluye UnitedHealth).
  - Si el promedio de ganancias de hace 10 años es ≤ 0, el crecimiento falla.
  - Los resultados de la empresa se piden cada 7 días, y el botón no los adelanta.
  - Un cambio de CIK no se une (MRVL queda desde FY2020).
  - El Margen de seguridad se lee "Precio X % por encima/debajo", como en el prototipo.
  - Sin dato que mostrar, la condición de Graham queda sólo con su ícono (p. ej. no paga dividendos).
- **Sin probar contra producción.** Nunca se llamó a la SEC ni a Alpaca desde la función: las
  respuestas falsas salen de la investigación (SEC) y de la prueba del ticket 01 (cierres). Tampoco se
  probó la lectura `company_at:company->>fetched_at` contra PostgREST. El Valor razonable de Apple con
  cierres reales no se comparó con la referencia del spec (≈ 242 y ≈ 231).
- **Despliegue:** 1) `pnpm exec supabase secrets set SEC_USER_AGENT="Nombre correo"` (lo elige el
  usuario), 2) `pnpm market:deploy`, 3) publicar la app. No hay migración nueva; la 0020 sigue siendo
  requisito. La primera llamada (y una por semana) trae las empresas de a una: los precios aparecen
  cuando termina todo.
- Un fallo al traer los resultados sale en el mismo aviso que los precios ("No se actualizó:
  resultados de Apple."), también en la sección de Hoy (ticket 07).
- **Para el ticket 08:** `company.years[].close` es dato de mercado de Alpaca, y el Margen de
  seguridad junto al Valor razonable permite recalcular el precio. Ver los términos en el ticket 01.
