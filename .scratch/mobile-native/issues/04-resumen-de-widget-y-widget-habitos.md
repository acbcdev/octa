# 04: Resumen de widget + `WidgetBridge` + widget Hábitos

**What to build:** el tracer bullet de widgets de punta a punta. `buildWidgetSummary(snapshot, now)` es pura, solo compone `derive.ts` e incluye su `day`. Un plugin Capacitor propio `WidgetBridge.setSummary(json)` lo guarda en SharedPreferences y recarga los widgets. La app lo llama al cambiar datos relevantes y al volver a primer plano. Widget Hábitos con Glance responsive. Small: `3/5` = `dailyCompliance(...).at(-1)` (`met/total`, solo hábitos `day`). Medium y large: lista vía `deriveHabit`. Si el `day` no es hoy, "abrí la app". Solo lectura; tap abre `/`.

**Nota:** nadie avisa al widget que cambió el día: necesita un refresco periódico nativo (mínimo de Android con `updatePeriodMillis`: 30 min) que compare `day` con hoy.

## Diseño (prototipo "Bloque pulido", elegido 2026-12-22)

Capturas: `../widgets-pulido-oscuro.png` y `../widgets-pulido-claro.png`. Medidas en dp, tomadas sobre una home aproximada de 384×832 y grilla 4×6: ajustar en el A37 real.

**Base común a los 4 widgets** (05, 06 y 10 la reusan)

- Idea: el widget es la barra de progreso. Vacío = hatch, progreso = bloque que lo llena.
- Card: `#1b1b1d` / `#ffffff` (oscuro / claro), radio 26, padding 16 (8 si adentro hay tiles).
- Bloque: `#35353b` / `#e2e2dc`, radio 22. Color solo de widget: el `--habit-block` de la app casi no se ve sobre la card.
- Hatch diagonal a 135° cada 9: `#222225` de 2 / `#f0f0ec` de 1.5. Como drawable en mosaico.
- Texto `#f2f2f2` / `#111113`, secundario `#8a8c90` / `#5c5e63`, verde `#35c26b` / `#15803d`, rojo `#f07a70` / `#c2362b`. Rojo y verde nunca rellenan un bloque (las barras de Stats sí, ver 05).
- Fuente de sistema, números chicos en monospace. Número grande de 56, peso light en oscuro y regular en claro; baja a 38 si `n` + meta suman más de 4 cifras. La meta va a 0.45 del tamaño, en secundario.
- Ícono de fondo al 7% de opacidad, recortado por la esquina inferior derecha: 88 en small (offset -18), 128 en medium y large (offset -22 / -26).
- "Abrí la app" y vacío: card con hatch, ícono de fondo y el texto abajo a la izquierda, 17 medium.
- Sin animaciones.

**Hábitos**

- Small: título arriba, `met/total` abajo a la izquierda, bloque de abajo hacia arriba a `met/total`. Todo cumplido = número verde. Ícono de fondo: Target.
- Medium: 5 columnas (radio 18, separación 8), pendientes primero. Cada una: ícono de 22 arriba, bloque a su `pct`, valor, nombre de 11 en hasta 2 líneas. Si `total/target` pasa de 7 caracteres, mostrar el porcentaje.
- Large: todos los hábitos en filas de 46 como mínimo (radio 18, separación 6), pendientes primero, con el bloque de izquierda a derecha a su `pct`. Ícono, nombre en 1 línea, valor. Las filas llenan el alto; si no entran, scroll.
- Valor: check verde si cumplió, `limpio` verde en un `bad` en cero, `+n` rojo sin bloque si se pasó, `hoy` en un check pendiente, y si no `total/target` (en large, con `min` / `sem` / `mes`).

**A resolver al implementar**

- El Resumen necesita el `icon` de cada hábito. Puede ser lucide, emoji o imagen: los presets de `preset-icons.ts` son unos 989, demasiados para mantenerlos como drawables. Propuesta: que la app rasterice solo los íconos en uso y los mande por el puente; Target cuando no se pueda dibujar. Lo mismo vale para Notebooks (10).
- Verificar en Glance: límite de hijos por `Row`/`Column` (10, a confirmar) y que la fuente light de sistema funcione.

**Seam:** `buildWidgetSummary`. El widget y el puente se verifican en dispositivo.

**Blocked by:** 01

**Status:** ready-for-agent

- [x] Test de `buildWidgetSummary`: caso normal, sin hábitos, hábito sin datos, cambio de día. — MET `src/core/widget/summary.test.ts:1`
- [x] Test: `met/total` coincide con `dailyCompliance`; semanales y mensuales están en la lista pero no en el número. — MET `src/core/widget/summary.test.ts:1`
- [x] Marcar un hábito en la app actualiza el widget al instante; volver a primer plano también. — MET `src/core/widget/sync.tsx:1`
- [ ] Al día siguiente sin abrir la app, el widget pasa a "abrí la app" en el primer refresco periódico tras la medianoche. — PARTIAL `android/app/src/main/res/xml/habits_widget_info.xml:1` (configurado `updatePeriodMillis="1800000"` y `WidgetStore.isStale`; falta verificar en dispositivo real)
- [ ] Small, medium y large, claro y oscuro; sin Resumen guardado también dice "abrí la app". — PARTIAL `android/app/src/main/java/app/octa/mobile/widget/HabitsWidget.kt:1` (compila; falta verificar visualmente en dispositivo real)
- [x] La web nunca carga el puente; una web nueva sobre un APK sin puente no crashea. — MET `src/core/widget/bridge.test.ts:1`
- [ ] Small, medium y large coinciden con la sección Diseño, incluidos los estados cumplido, pasado, vacío y "abrí la app". — PARTIAL `android/app/src/main/java/app/octa/mobile/widget/HabitsWidget.kt:1` (corregido 5 columnas en Medium, filas expandibles en Large y eliminado glifo `✓` en `249755d`; falta verificación visual en dispositivo real y rasterización de íconos en `sync.tsx`)

## Comments

2026-12-22: Implementado en `feat/mobile-native` (`393431a`, fixes de review en `249755d`). Queda abierto por: (1) rasterización de íconos en uso en `src/core/widget/sync.tsx` (hoy Kotlin usa fallback `ic_widget_target`), y (2) verificación visual y de rollover en dispositivo real.
