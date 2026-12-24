# 03: Gesto y botón Atrás de Android con pila LIFO de overlays, modo foco sin bucles e historial

**What to build:** el gesto y botón Atrás de Android se integran de forma predecible con toda la interfaz de Octa usando `@capacitor/app` cargado de forma diferida detrás del puerto de shell nativo. Al hacer Atrás, primero cierra cualquier overlay abierto en orden LIFO — incluidos los overlays de Shell (paleta, cheatsheet, Ajustes, diálogo y zoom de hábitos), overlays locales de pantallas (diálogo de nota en Repaso, drawer de notas/agente en **Notebooks**, confirmaciones), el sidebar mobile y el panel del **Agente** —; luego sale del modo foco sin contaminar el historial ni generar bucles; después retrocede en el historial interno o regresa a **Hoy** si la app se abrió en frío directo en una ruta hija (p. ej. desde un widget); y solo estando en **Hoy** sin overlays minimiza la app a segundo plano.

**Blocked by:** 02: Puerto de shell nativo, sincronización de barras del sistema y safe-area sin doble padding

**Status:** ready-for-agent

- [ ] `@capacitor/app` queda integrado únicamente a través del puerto de shell nativo mediante importación diferida detrás de la guarda nativa, degradando silenciosamente a no-op en web o en APKs anteriores.
- [ ] El modo foco reemplaza la entrada del historial al entrar y salir (`replace: true`) para que salir de foco con Atrás nunca vuelva a reingresar a `?focus=1` en el siguiente gesto Atrás.
- [ ] Test: con cualquier overlay abierto (overlays de Shell, diálogo de nota en Repaso, drawer de Notebook, confirmaciones, sidebar mobile o panel del **Agente**), el evento Atrás cierra el overlay superior en orden LIFO sin cambiar de ruta ni minimizar la app.
- [ ] Test: sin overlays abiertos y con modo foco activo, Atrás sale del modo foco; un segundo Atrás retrocede de pantalla sin volver a modo foco.
- [ ] Test: en una ruta hija sin overlays ni modo foco, Atrás navega hacia atrás cuando existe historial interno (`idx > 0`) y navega a **Hoy** (`/` con reemplazo) cuando no hay historial previo (`idx === 0`, cold start por deep link).
- [ ] Test: en **Hoy** (`/`) sin overlays ni modo foco, Atrás llama a minimizar la app nativa.
- [ ] Verificación en dispositivo real (Galaxy A37 5G): gesto Atrás en cada overlay, modo foco, navegación entre pantallas, apertura en frío desde widget y salida desde **Hoy**; build de release con `minifyEnabled true` sin problemas de ProGuard/R8.
