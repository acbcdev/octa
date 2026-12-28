# 03: Importar Operaciones por MCP

Status: ready-for-agent
Blocked by: 02

Una tool que recibe un lote de Operaciones. `validation.ts` hoy no valida arrays ni objetos anidados.

## Acceptance

- [ ] Importar un lote crea los Activos que faltan y sus Operaciones.
- [ ] Test: importar dos veces el mismo lote no crea nada la segunda vez, y la respuesta lo dice.
- [ ] Test: dos compras idénticas el mismo día, dentro de un lote, crean dos Operaciones.
- [ ] Test: reimportar una Operación editada o borrada no la vuelve a crear.
- [ ] Un lote con una fila inválida no guarda ninguna y dice cuál falló.
- [ ] Sin Tasa de compra en la fila, se usa la TRM de ese día.
- [ ] Se rechazan ETFs, CFDs, símbolos que no son `.US` y monedas fuera del spec.
- [ ] Las instrucciones del MCP y `skills/octa-mcp/SKILL.md` exigen mostrar el lote completo y pedir confirmación antes de importar.
