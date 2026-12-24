# 05: Widget Stats

**What to build:** widget Stats en Glance, medium y large: barras de los últimos 14 días + cumplimiento (`dailyCompliance`, `readStats`). Mismo estado "abrí la app". Tap abre `/`. Extiende el Resumen de widget componiendo `derive.ts`.

## Diseño ("Bloque pulido", base común en 04)

Capturas: `../widgets-pulido-oscuro.png` y `../widgets-pulido-claro.png`.

- Medium: "14 días" a la izquierda, `met/total hoy` a la derecha (verde si está completo). Abajo, 14 barras a todo el ancho y alto: separación 4, radio 6, altura = `progress` con piso de 12%.
- Color de barra, igual que el header de Hoy: verde si cumplió todos los diarios (hoy incluido); hoy incompleto `#c9cacc` / `#2b2c2f`; el resto, color secundario al 55%.
- Large: lo mismo, más una fila abajo con tres números de 36: días completos (`n/14`), promedio de `progress` y `progress` de hoy. Los tres se calculan en `summary.ts`, no en Kotlin.
- Sin hábitos: "Sin hábitos".
- Si se confirma el límite de 10 hijos por `Row`, las barras van en dos grupos de 7.

**Blocked by:** 04

**Status:** ready-for-agent

- [x] Test de `buildWidgetSummary` con la parte de stats: 14 días, coherente con el header de Hoy. — MET `src/core/widget/summary.test.ts:1`
- [ ] Medium y large, claro y oscuro. — PARTIAL `android/app/src/main/java/app/octa/mobile/widget/StatsWidget.kt:1` (compila; falta verificar en dispositivo real)
- [x] Cambiar algo en la app actualiza el widget al instante. — MET `android/app/src/main/java/app/octa/mobile/WidgetBridgePlugin.kt:34`
- [ ] Medium y large coinciden con la sección Diseño; el color de cada barra coincide con el header de Hoy. — PARTIAL `android/app/src/main/java/app/octa/mobile/widget/StatsWidget.kt:1` (2×7 barras para límite Glance y colores iguales al header de Hoy; falta verificación visual en dispositivo real)

## Comments

2026-12-22: Implementado en `feat/mobile-native` (`f7a50bd`, null-check cleanup en `249755d`). Queda abierto hasta verificar visualmente en el Galaxy A37.
