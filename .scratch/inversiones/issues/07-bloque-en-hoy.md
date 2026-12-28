# 07: Sección de Inversiones en Hoy

Status: ready-for-agent
Blocked by: 04, 05

Antes: `docs/design-system.md` y `docs/ui-principles.md`.

## Acceptance

- [ ] Es una sección de Hoy entre Hábitos y Notebooks, con la misma cabecera que ellas: título y cantidad de Activos, que abren Inversiones, y botón "Todos".
- [ ] La cabecera muestra la hora de los precios y permite actualizarlos.
- [ ] Muestra ganancia total y valor total, en COP y USD, y la ganancia en porcentaje. El color sigue a la ganancia en COP; el USD va sin color.
- [ ] Desglosa la ganancia en COP en cuatro líneas: "Activo sin vender", "Dólar sin vender", "Vendido" y "Dividendos". Una línea en cero no aparece.
- [ ] Test: las líneas del desglose suman la ganancia total.
- [ ] Una barra monocroma reparte el valor total por Activo.
- [ ] Lista los 5 Activos de mayor valor con valor, ganancia y porcentaje del total; el resto va en una fila "N más" con su porcentaje. En mobile la fila no muestra el valor.
- [ ] Tocar un Activo abre su detalle en Inversiones.
- [ ] Test: ganancia, valor, "Vendido" y "Dividendos" coinciden con los de la pantalla Inversiones.
- [ ] Sin precios lista cantidad y costo promedio, sin totales ni barra, nunca en cero.
- [ ] Si la actualización falla, la cabecera muestra una alerta y la fecha de los últimos precios.
- [ ] Un Activo con historial incompleto queda fuera del total y se nombra al lado ("sin Alphabet").
- [ ] Mientras carga muestra un skeleton con la forma de la sección.
- [ ] No muestra el cambio del día.
- [ ] No aparece sin Operaciones ni en modo local.
- [ ] En mobile, la barra superior dice "Inversiones" al pasar por la sección (`mobile-section.ts` y `mobile-chrome.tsx`).

## Comments

- Diseño elegido (2026-12-27): variante **Cuenta** de `prototypes/hoy-inversiones/`
  (`pnpm dev` → `/prototypes/hoy-inversiones/index.html?v=2`; `↑/↓` estados, `M` mobile, `T` tema).
  Total y desglose a la izquierda, barra y lista a la derecha; en mobile, apilados.
- "Del activo" y "Del dólar" no se usan acá: en el portafolio esas etiquetas incluyen lo vendido y los
  dividendos, y mostrarían otro número con el mismo nombre.
- El prototipo importa datos y estilos de `prototypes/inversiones/`. Borrar los dos cuando esta sección
  esté lista.
