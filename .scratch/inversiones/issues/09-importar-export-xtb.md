# 09: Importar el export de XTB desde octa

Status: resolved
Blocked by: 03, 04

El usuario sube en Inversiones el archivo de transacciones que exporta XTB, revisa las filas y las
guarda, sin pasar por un LLM. Usa las reglas de `src/investments/import.ts` y la función SQL
`import_operations` (migración 0019). El MCP sigue para screenshots y otros brokers.

Antes: `docs/design-system.md` y `docs/ui-principles.md`.

## Acceptance

- [x] Se elige un export de XTB en Inversiones y se ven sus Operaciones antes de guardar. — MET src/investments/import-file.tsx:103, src/investments/import-file.test.tsx:107
- [x] Nada se guarda hasta que el usuario confirma. — MET src/investments/import-file.tsx:112, src/investments/import-file.test.tsx:107, src/investments/import-file.test.tsx:131
- [x] Test con un export anonimizado: compras, ventas, dividendos y comisiones salen con el día, la cantidad, el precio y la moneda del archivo. — MET src/investments/xtb.test.ts:31, src/investments/xtb.test.ts:48, src/test/xtb.ts:34
- [x] Test: la retención de un dividendo se guarda como su comisión, y un dividendo sin retención también se importa. — MET src/investments/xtb.ts:157, src/investments/xtb.test.ts:48
- [x] Test: una orden ejecutada en partes suma la cantidad total. — MET src/investments/xtb.ts:40, src/investments/xtb.test.ts:108
- [x] Las filas del archivo que no se importan (depósitos, ETFs, CFDs, otros mercados) se muestran con el motivo. — MET src/investments/import-file.test.tsx:139, src/investments/xtb.test.ts:122
- [x] Test: importar dos veces el mismo archivo no crea nada la segunda vez, y la pantalla lo dice. — MET src/investments/import-file.test.tsx:150
- [x] Test: la misma Operación importada por el archivo y por el MCP tiene la misma clave de Importación. — MET src/investments/investments.api.ts:109, src/investments/xtb.test.ts:184
- [x] Un archivo que no es un export de XTB muestra un error y no guarda nada. — MET src/investments/xtb.ts:87, src/investments/xtb.test.ts:153, src/investments/import-file.test.tsx:199
- [x] Sin Tasa de compra en la fila, se usa la TRM de ese día. — MET src/investments/investments.api.ts:109, src/investments/import.ts:154, src/investments/import-file.test.tsx:107

## Formato del export (visto en uno real, 2026-12-28)

- Un `.xlsx` con tres hojas: `Closed Positions`, `Cash Operations` y `Open Positions`. **Alcanza con
  `Cash Operations`**: sus compras menos sus ventas dieron exactamente las posiciones abiertas.
- `Cash Operations`: 4 filas de metadatos, encabezado en la fila 5 (`Type`, `Instrument`, `Ticker`,
  `Category`, `Time`, `Amount`, `ID`, `Comment`, `Product`, `Position ID`) y una fila final `Total`.
  `Time` es una fecha serial de Excel en UTC.
- La moneda de la cuenta está en `Open Positions`: cerca del principio hay un resumen con encabezado
  `Product`, `Metric`, `Amount`, `Currency` y filas como `Open position value`.
- `Type`: `Stock purchase`, `Stocks/ETF sale`, `Dividend`, `Withholding tax`, `Deposit`.
- Cantidad y precio salen sólo de `Comment`: `OPEN BUY ABC.US 0.25 @ 100.00` o `OPEN BUY 0.25 @ 100.00`,
  y `CLOSE BUY …` en una venta. En `1/1.45 @ 100.00` la fila ejecutó 1 de 1,45: la cantidad es la
  **primera**.
- `Category` dice `STOCK`. No se vio un ETF ni un CFD: lo que no sea `STOCK` no se importa y se muestra.
- `Withholding tax` es una fila aparte de su `Dividend`, con el mismo `Ticker` y casi la misma hora
  (difiere en milisegundos). Va como comisión del dividendo, así la ganancia queda neta. Hay
  dividendos sin retención.
- El export trae número de cuenta y datos de pago en `Comment` de los depósitos: no se muestran ni se
  guardan.
- Sin ver: comisiones, splits, cuentas en otra moneda y otros idiomas de XTB.

## Comments

- Pedido por el usuario el 2026-12-28, después de cerrar la v1 del spec. El fixture se arma
  anonimizado, con cantidades y montos inventados.
- El `.xlsx` se lee con `DecompressionStream` y `DOMParser`, sin dependencia: 2,3 KB gzip que se
  descargan al elegir un archivo. Tope de 20 MB, comprimido o no, y se rechaza un XML con DTD.
- Una orden ejecutada en partes son varias Operaciones, una por fila: cada parte tiene su precio, y es
  lo que un cliente del MCP lee del mismo archivo. La Posición las suma.
- El día es el del archivo, en UTC.
- Una cuenta que no está en USD se rechaza por la moneda del resumen de `Open Positions`. Si falta ese
  resumen, se rechaza cuando el monto de una compra o venta no da cantidad × precio.
- Una retención positiva (devolución) o sin su dividendo se muestra como no importada.
- Probado con el export real el 2026-12-28, en local y en Chrome con un store de prueba: salieron
  todas las compras, ventas, dividendos y retenciones, y sólo los depósitos quedaron afuera.
- Pantalla vista en Chrome a 1280 y 375 px. A 375 los tres controles del encabezado no entraban en una
  línea: la hora de los precios pasó abajo del título.
- Sin probar contra Supabase; la migración 0019 ya está aplicada.
- El ticket 10 reemplazó la pantalla (`import-file.tsx`) y sumó archivos de otros brokers; la evidencia
  de arriba apunta al código nuevo.
