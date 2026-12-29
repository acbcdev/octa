# 04: Pantalla Inversiones con el portafolio

Status: resolved
Blocked by: 02

Antes: `docs/design-system.md` y `docs/ui-principles.md`.

## Acceptance

- [x] Ruta propia, accesible desde el sidebar, ⌘K y la navegación móvil. — MET src/shell/shell-routes.tsx:47
  - Sidebar: src/shell/sidebar.tsx:199, test src/shell/investments-nav.test.tsx:54
  - ⌘K: src/shell/command-palette.tsx:130, test src/shell/investments-nav.test.tsx:100
  - Navegación móvil: src/shell/mobile-drawer.tsx:104, test src/shell/investments-nav.test.tsx:129
- [x] Lista los Activos con cantidad, costo promedio y ganancia; los que el usuario no tiene se distinguen. — MET src/investments/overview.tsx:217
  - Cantidad y costo promedio: src/investments/overview.tsx:217, src/investments/format.ts:46, test src/investments/investments.test.tsx:38
  - Ganancia: src/investments/overview.tsx:240, test src/investments/investments.test.tsx:54
  - Vendido y "Sin comprar": src/investments/overview.tsx:218, src/investments/overview.tsx:99, test src/investments/investments.test.tsx:54
- [x] La fila y el detalle de un Activo muestran las mismas cifras. — MET src/investments/investments.test.tsx:71
  - Cantidad y costo promedio salen de la misma función: src/investments/overview.tsx:184, src/investments/detail.tsx:34
- [x] Se puede agregar un Activo sin haberlo comprado. — MET src/investments/add-asset.tsx:51, src/investments/investments.test.tsx:108
- [x] El alta manual guarda el mismo símbolo que la Importación (acciones sin `.US`, crypto la moneda sola). — MET src/investments/import.ts:67, src/investments/add-asset.tsx:45, src/investments/investments.test.tsx:540
  - Acciones sin `.US`, con el test del acuerdo contra `importTool`: src/investments/investments.test.tsx:540
  - Crypto, la moneda sola: src/investments/investments.test.tsx:540, src/investments/investments.test.tsx:595
  - Escribir un Activo importado lo abre en vez de duplicarlo: src/investments/investments.test.tsx:560
  - Lo que la Importación rechaza tampoco entra a mano: src/investments/investments.test.tsx:570
- [x] Se puede crear, editar y borrar una Operación, incluidas la Tasa de compra y la razón. — MET src/investments/operations.tsx:151
  - Crear: src/investments/operations.tsx:54, test src/investments/investments.test.tsx:162
  - Editar: src/investments/operations.tsx:78, test src/investments/investments.test.tsx:312
  - Borrar (lógico, con confirmación): src/investments/operations.tsx:72, test src/investments/investments.test.tsx:365
  - Tasa de compra (TRM del día, editable): src/investments/operations.tsx:141, src/investments/operations.tsx:253, test src/investments/investments.test.tsx:200
  - Razón: src/investments/operations.tsx:258, test src/investments/investments.test.tsx:312
- [x] Sin precio todavía, el valor y la ganancia aparecen vacíos, no en cero. — MET src/investments/detail.tsx:144
  - Total sin precio es `null`, no cero: src/investments/portfolio.ts:67, test src/investments/portfolio.test.ts:30
  - Celda vacía en pantalla: src/investments/detail.tsx:144, test src/investments/investments.test.tsx:38
- [x] En modo local, el sidebar muestra Inversiones con el badge "Requiere cuenta". — MET src/shell/sidebar.tsx:202, src/shell/investments-local.test.tsx:13
- [x] `docs/routes.md`, `docs/ui-principles.md` y `CONTEXT.md` dejan de decir "solo 3 pantallas". — MET docs/routes.md:25
  - docs/routes.md:25
  - docs/ui-principles.md:69
  - CONTEXT.md:168

## Comments

- Diseño elegido (2026-12-27): variante **Al lado** de `prototypes/inversiones/`
  (`pnpm dev` → `/prototypes/inversiones/index.html?v=3`). Barras Activo/dólar a la izquierda,
  detalle siempre abierto a la derecha, "Todo" seleccionado por defecto; en mobile, lista y detalle por
  separado. No borrar `prototypes/inversiones/` al
  terminar: el prototipo del ticket 07 lo usa, y ese ticket borra los dos.
- El tooltip de cada fila va al costado y con `disableHoverableContent`: si no, tapa la fila vecina y
  se queda con los números de la anterior.
- Por debajo de 672 px de ancho útil (mobile, tablet, panel del Agente abierto) la lista y el detalle
  van por separado: se mide la pantalla, no la ventana, porque el panel es ajustable.
- `useInvestments` pasa TRM `null` y todavía no hay precios: la ganancia de lo que se tiene queda
  vacía hasta el ticket 05, que tiene que pasar la TRM del día a `portfolio()`. Mostrar precio, TRM y
  su hora también es de 05.
- No hay forma de editar ni borrar un Activo desde la app (ningún ticket lo pide): un símbolo mal
  escrito queda en la lista.
- Verificado en Chrome con un Store falso (y el modo local en la app real), nunca contra el proyecto
  Supabase.
