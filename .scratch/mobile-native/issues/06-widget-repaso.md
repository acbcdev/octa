# 06: Widget Repaso

**What to build:** widget Repaso en Glance, small y medium: `leídas hoy / meta` + racha (`readStats`, `readGoal`). Sin Meta de lectura: solo leídas hoy. Mismo estado "abrí la app". Tap abre `/`.

## Diseño ("Bloque pulido", base común en 04)

Capturas: `../widgets-pulido-oscuro.png` y `../widgets-pulido-claro.png`.

- Small: "Repaso" arriba a la izquierda, racha arriba a la derecha (llama verde si es mayor a 0, y número). `leídas/meta` abajo a la izquierda, bloque de abajo hacia arriba a `leídas/meta`.
- Medium: "Leídas hoy" y racha arriba, número de 72 abajo a la izquierda, bloque de izquierda a derecha.
- Meta cumplida: bloque lleno y número verde. El bloque topa en 100%.
- Sin meta: solo las leídas, sin bloque ni racha.
- Ícono de fondo: BookOpen.

**Blocked by:** 04

**Status:** ready-for-agent

- [x] Test de `buildWidgetSummary` con la parte de repaso: con meta y sin meta. — MET `src/core/widget/summary.test.ts:1`
- [ ] Small y medium, claro y oscuro. — PARTIAL `android/app/src/main/java/app/octa/mobile/widget/ReviewWidget.kt:1` (compila; falta verificar en dispositivo real)
- [x] Marcar una nota leída en la app actualiza el widget al instante. — MET `android/app/src/main/java/app/octa/mobile/WidgetBridgePlugin.kt:34`
- [ ] Small y medium coinciden con la sección Diseño, con meta, sin meta y con la meta cumplida. — PARTIAL `android/app/src/main/java/app/octa/mobile/widget/ReviewWidget.kt:1` (falta verificación visual en dispositivo real)

## Comments

2026-12-22: Implementado en `feat/mobile-native` (`1b9daa6`, null-check cleanup en `249755d`). Queda abierto hasta verificar visualmente en el Galaxy A37.
