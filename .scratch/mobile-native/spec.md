# Mobile nativo: Capacitor, notificaciones, widgets (Android)

Grill 2026-11-26, revisado 2026-12-21. Fuente de verdad: `docs/adr/0029-capacitor-y-resumen-de-widget.md`.
Vocabulario (`CONTEXT.md`): **Resumen de widget**, **Alarma del Cronómetro**, **Recordatorio diario**.

## Objetivo
Android (Galaxy A37 5G, hoy usa la PWA) con notificaciones con la app cerrada, sonido y 4 widgets, sin reescribir la SPA.

## Decisiones
- Capacitor con `server.url` a producción: la UI se actualiza con cada deploy; APK nuevo solo si cambia algo nativo. Una web nueva sobre un APK viejo no crashea (plugin ausente = no-op).
- Plugins con `import()` tras `Capacitor.isNativePlatform()`.
- Login por OTP de 6 dígitos, también en web; se borra la rama de link. El contrato `auth` del Store **cambia**: `signIn(email)` manda el código y un método nuevo lo verifica. `next` (OAuth consent) ya no viaja por mail: se navega al verificar.
- Alarma del Cronómetro: adapter nativo de `TimerEffects` (`src/habits/habit-timer.ts`). Notificación con sonido propio, una vez. Si abrís tarde se acredita todo lo transcurrido (sin cambio) y se ve solo el toast, sin segundo sonido.
- Recordatorio diario: apagado por default, switch + hora (sugerida 20:00) en Ajustes. Suena si queda algún hábito `good` `day` sin cumplir (incluye Meta de lectura). Sin filtro por `days`. 7 días por adelantado, cuerpo genérico rotativo.
- `buildWidgetSummary(snapshot, now)` en `src/core/widget/summary.ts`: pura, compone `derive.ts`, sin matemática nueva. Puente `WidgetBridge.setSummary(json)` en otro archivo.
- Widgets (Glance responsive), solo lectura, claro y oscuro:
  - Hábitos: small (`3/5` = `dailyCompliance(...).at(-1)`), medium y large (lista, `deriveHabit`). Tap → `/`.
  - Stats: medium, large. Barras 14 días + cumplimiento. Tap → `/`.
  - Repaso: small, medium. `leídas hoy / meta` + racha. Tap → `/`.
  - Notebooks: medium, large. Los `active` por `last_read` descendente, con sus rondas (`notebooksPage`). Tap → `/notebook/:id`.
- Hábitos, Stats y Repaso dicen "abrí la app" si el `day` no es hoy. Notebooks no.
- Refresco: al cambiar algo en la app y al volver a primer plano.
- Se usa con cuenta de Supabase, no en modo local. Al instalar el APK se borra la PWA (re-login y re-pegar key BYOK).

## Fuera de alcance
iOS, fetch nativo desde el widget, check de hábito desde el widget, push remoto, selector de sonido, alarma tipo despertador, offline (ADR 0004), hora por hábito, segundo aviso diario, "racha en peligro", cuenta viva del timer en el lock screen.

## Orden
01 Capacitor + OTP · 02 Recordatorio · 03 Alarma · 04 Puente + widget Hábitos · 05 Stats · 06 Repaso · 10 Notebooks · 09 Background Runner (solo si duele) · 07 y 08 iOS: `wontfix`
