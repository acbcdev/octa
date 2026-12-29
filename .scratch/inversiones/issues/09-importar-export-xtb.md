# 09: Importar el export de XTB desde octa

Status: ready-for-agent
Blocked by: 03, 04

El usuario sube en Inversiones el archivo de transacciones que exporta XTB, revisa las filas y las
guarda, sin pasar por un LLM. Usa las reglas de `src/investments/import.ts` y la función SQL
`import_operations` (migración 0019). El MCP sigue para screenshots y otros brokers.

Antes: `docs/design-system.md` y `docs/ui-principles.md`.

## Acceptance

- [ ] Se elige un export de XTB en Inversiones y se ven sus Operaciones antes de guardar.
- [ ] Nada se guarda hasta que el usuario confirma.
- [ ] Test con un export anonimizado: compras, ventas, dividendos y comisiones salen con el día, la cantidad, el precio y la moneda del archivo.
- [ ] Test: la retención de un dividendo se guarda como su comisión, y un dividendo sin retención también se importa.
- [ ] Test: una orden ejecutada en partes suma la cantidad total.
- [ ] Las filas del archivo que no se importan (depósitos, ETFs, CFDs, otros mercados) se muestran con el motivo.
- [ ] Test: importar dos veces el mismo archivo no crea nada la segunda vez, y la pantalla lo dice.
- [ ] Test: la misma Operación importada por el archivo y por el MCP tiene la misma clave de Importación.
- [ ] Un archivo que no es un export de XTB muestra un error y no guarda nada.
- [ ] Sin Tasa de compra en la fila, se usa la TRM de ese día.

## Formato del export (visto en uno real, 2026-12-28)

- Un `.xlsx` con tres hojas: `Closed Positions`, `Cash Operations` y `Open Positions`. **Alcanza con
  `Cash Operations`**: sus compras menos sus ventas dieron exactamente las posiciones abiertas.
- `Cash Operations`: 4 filas de metadatos, encabezado en la fila 5 (`Type`, `Instrument`, `Ticker`,
  `Category`, `Time`, `Amount`, `ID`, `Comment`, `Product`, `Position ID`) y una fila final `Total`.
  `Time` es una fecha serial de Excel en UTC.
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
