# 04: Pantalla Inversiones con el portafolio

Status: ready-for-agent
Blocked by: 02

Antes: `docs/design-system.md` y `docs/ui-principles.md`.

## Acceptance

- [ ] Ruta propia, accesible desde el sidebar, ⌘K y la navegación móvil.
- [ ] Lista los Activos con cantidad, costo promedio y ganancia; los que el usuario no tiene se distinguen.
- [ ] Se puede agregar un Activo sin haberlo comprado.
- [ ] Se puede crear, editar y borrar una Operación, incluidas la Tasa de compra y la razón.
- [ ] Sin precio todavía, el valor y la ganancia aparecen vacíos, no en cero.
- [ ] En modo local, el sidebar muestra Inversiones con el badge "Requiere cuenta".
- [ ] `docs/routes.md`, `docs/ui-principles.md` y `CONTEXT.md` dejan de decir "solo 3 pantallas".

## Comments

- Diseño elegido (2026-12-27): variante **Al lado** de `prototypes/inversiones/`
  (`pnpm dev` → `/prototypes/inversiones/index.html?v=3`). Barras Activo/dólar a la izquierda,
  detalle siempre abierto a la derecha, "Todo" seleccionado por defecto; en mobile, lista y detalle por
  separado. No borrar `prototypes/inversiones/` al
  terminar: el prototipo del ticket 07 lo usa, y ese ticket borra los dos.
- El tooltip de cada fila va al costado y con `disableHoverableContent`: si no, tapa la fila vecina y
  se queda con los números de la anterior.
