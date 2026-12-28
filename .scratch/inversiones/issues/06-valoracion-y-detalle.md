# 06: Valor razonable, Chequeo Graham y detalle del Activo

Status: ready-for-agent
Blocked by: 05

Un módulo profundo: entra un símbolo, salen datos anuales ya ajustados por split. Las etiquetas de
la SEC, los años fiscales y los splits quedan adentro.

## Acceptance

- [ ] Test con datos reales de Apple guardados como fixture: la serie anual de ganancia por acción no tiene saltos por split.
- [ ] Test: los dos lados de cada método usan el promedio de 3 años.
- [ ] Test: los límites de 0,8 y 1,2 dan *Barata* y *Cara*.
- [ ] Test: promedio ≤ 0 o menos de 5 años da "no calculable".
- [ ] Un banco usa solo ganancias. Una empresa sin reporte 10-K muestra "sin datos".
- [ ] El detalle muestra ambos métodos, su promedio, el Margen de seguridad y el Chequeo Graham con las condiciones que fallan.
- [ ] Una crypto muestra Posición y Operaciones, sin valoración.
- [ ] La etiqueta del portafolio y la del detalle son la misma (con test).

## Comments

- Diseño en el prototipo del ticket 04 (`valuation.tsx`): barra de tres zonas con marcador, los dos
  métodos y las cinco condiciones de Graham **con su número**, no sólo las que fallan (pedido del
  usuario, 2026-12-27). En la lista, la etiqueta lleva un mini indicador.
