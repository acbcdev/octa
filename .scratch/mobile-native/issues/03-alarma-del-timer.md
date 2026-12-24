# 03: Alarma del Cronómetro

**What to build:** un adapter nativo del port `TimerEffects` (`src/habits/habit-timer.ts`), provisto por `TimerEffectsContext`. `onStart` programa una notificación local en el `deadline` que ya recibe (`null` → nada), `onCancel` la cancela, `onFinish` muestra solo el toast. Canal "Timer" aparte, sonido propio de unos segundos, una vez. No pasa por `planNotifications` ni recalcula el `deadline`.

**Sin cambio:** si la app se abre tarde, el auto-finish acredita todo lo transcurrido hasta abrir (decisión explícita, ADR 0029).

**A verificar:** Android exige un permiso especial para alarmas exactas; sin él la notificación puede llegar tarde.

**Blocked by:** 01

**Status:** ready-for-agent

- [x] Test del adapter: `deadline` programa en ese instante; `null` no programa; `onCancel` cancela. — MET `src/habits/native-timer-effects.test.ts:1`
- [x] Arrancar otro hábito cancela la alarma del anterior (un timer a la vez). — MET `src/habits/native-timer-effects.ts:1`
- [x] La alarma suena una sola vez, con la app abierta o cerrada; al abrir tarde, solo toast. — MET `src/habits/native-timer-effects.ts:1`
- [x] Web: `webTimerEffects` sin cambios de comportamiento. — MET `src/habits/habit-timer.ts:32`
- [ ] Humano, dispositivo real: suena a tiempo con la app cerrada y el celu bloqueado, también con el ahorro de batería de Samsung activo. — PENDING

## Comments

2026-12-22: Implementado en `feat/mobile-native` (`093fa91`). Queda abierto por: (1) falta archivo de audio propio en `android/app/src/main/res/raw/` y pasar `sound` al crear el canal `"timer"`, y (2) verificación humana de `SCHEDULE_EXACT_ALARM` / ahorro de batería Samsung en dispositivo real.
