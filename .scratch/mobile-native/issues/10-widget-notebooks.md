# 10: Widget Notebooks

**What to build:** widget Notebooks en Glance, medium y large: seguir donde estabas. Lista los notebooks `active` por `last_read` descendente (sin leer al final), con nombre y rondas, a partir de las filas de `notebooksPage`. Tap en uno abre `/notebook/:id`. No depende del día: nunca pasa a "abrí la app" por medianoche.

## Diseño ("Bloque pulido", base común en 04)

Capturas: `../widgets-pulido-oscuro.png` y `../widgets-pulido-claro.png`.

- Medium: 3 tiles en fila. Large: 6 tiles en grilla de 2×3. Separación 8, sin scroll.
- Tile: color de bloque, radio 18, padding 12. Ícono de 22 arriba; abajo, nombre de 13 medium en hasta 2 líneas y `n rondas` (`1 ronda`) de 11 en monospace secundario.
- Cada tile es su propia zona de tap a `/notebook/:id`.
- Vacío: "Sin notebooks activos". Sin ícono propio: BookOpen.
- No muestra fecha de lectura: este widget no caduca, y un "ayer" guardado quedaría viejo.

**Blocked by:** 04

**Status:** ready-for-agent

- [x] Test de `buildWidgetSummary` con la parte de notebooks: orden, solo `active`, sin notebooks. — MET `src/core/widget/summary.test.ts:1`
- [ ] Medium y large, claro y oscuro; nombres largos se cortan bien. — PARTIAL `android/app/src/main/java/app/octa/mobile/widget/NotebooksWidget.kt:1` (compila; falta verificar en dispositivo real y rasterización de íconos en `sync.tsx`)
- [ ] Tap abre ese notebook, con la app cerrada y con la app ya abierta. — PARTIAL `android/app/src/main/java/app/octa/mobile/MainActivity.java:1` (deep links `octa://app/notebook/<id>` cableados para cold y warm start; falta verificar en dispositivo real)
- [x] Al día siguiente sin abrir la app sigue mostrando la lista. — MET `android/app/src/main/java/app/octa/mobile/widget/NotebooksWidget.kt:1` (no llama `isStale` ni expone `last_read`)
- [ ] Medium y large coinciden con la sección Diseño. — PARTIAL `android/app/src/main/java/app/octa/mobile/widget/NotebooksWidget.kt:1` (falta verificación visual en dispositivo real)

## Comments

2026-12-22: Implementado en `feat/mobile-native` (`fba41eb`). Queda abierto por: (1) rasterización de íconos en uso en `src/core/widget/sync.tsx` (hoy fallback a `ic_widget_book_open`), y (2) verificación en dispositivo real.
