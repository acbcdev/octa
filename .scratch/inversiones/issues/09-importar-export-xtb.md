# 09: Importar el export de XTB desde octa

Status: needs-info
Blocked by: 03, 04

El usuario sube en Inversiones el archivo de transacciones que exporta XTB, revisa las filas y las
guarda, sin pasar por un LLM. Usa las reglas de `src/investments/import.ts` y la función SQL
`import_operations` (migración 0019). El MCP sigue para screenshots y otros brokers.

Antes: `docs/design-system.md` y `docs/ui-principles.md`.

## Acceptance

- [ ] Se elige un export de XTB en Inversiones y se ven sus Operaciones antes de guardar.
- [ ] Nada se guarda hasta que el usuario confirma.
- [ ] Test con un export anonimizado: compras, ventas, dividendos y comisiones salen con el día, la cantidad, el precio y la moneda del archivo.
- [ ] Las filas del archivo que no se importan (depósitos, ETFs, CFDs, otros mercados) se muestran con el motivo.
- [ ] Test: importar dos veces el mismo archivo no crea nada la segunda vez, y la pantalla lo dice.
- [ ] Test: la misma Operación importada por el archivo y por el MCP tiene la misma clave de Importación.
- [ ] Un archivo que no es un export de XTB muestra un error y no guarda nada.
- [ ] Sin Tasa de compra en la fila, se usa la TRM de ese día.

## Comments

- **Falta** un export real de XTB del usuario para conocer el formato (tipo de archivo, columnas, si
  distingue acciones de ETFs y CFDs, y cómo informa comisiones e impuestos). No va al repo: el fixture
  se hace anonimizado, con cantidades y montos inventados.
- Pedido por el usuario el 2026-12-28, después de cerrar la v1 del spec.
