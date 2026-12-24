# 02: Recordatorio diario

**What to build:** una notificación local por día, a una hora global, con sonido propio en el canal "Recordatorios". En Ajustes hay un switch (apagado por default) y la hora (sugerida 20:00); el permiso se pide al prenderlo. Se programan 7 días al abrir la app y al cambiar hábitos o registros. Hoy se omite si no queda ningún hábito `good` de `period: day` sin cumplir (incluida la Meta de lectura); `bad`, semanales y mensuales no cuentan. No usa `habit.days`. Cuerpo genérico de un pool rotativo de ~7 mensajes en voseo.

**Seam:** `planNotifications(snapshot, settings, now)` pura, devuelve la lista a programar; el plugin es un wrapper sin test.

**Blocked by:** 01

**Status:** ready-for-agent

- [x] Test de `planNotifications`: apagado → nada; 7 días; sin hábitos `good` diarios → nada; hoy cumplido → se omite solo hoy; hora de hoy ya pasada → se omite hoy; rotación del pool. — MET `src/core/notifications/reminder-plan.test.ts:1`
- [x] Test: un `bad` pasado del techo o un semanal pendiente no hacen sonar el de hoy. — MET `src/core/notifications/reminder-plan.test.ts:1`
- [x] Reprogramar reemplaza lo anterior, sin duplicados; apagar el switch cancela todo. — MET `src/core/notifications/reminder-scheduler.ts:1`
- [x] Switch y hora guardados en `localStorage` y editables en Ajustes; permiso denegado se explica ahí. — MET `src/settings/habits.tsx:1`
- [x] Web: no-op, sin cargar el plugin ni mostrar el ajuste. — MET `src/core/notifications/reminder-sync.tsx:1`
- [ ] Humano, dispositivo real: suena con la app cerrada; cumplir todo en la app cancela la de hoy. — PENDING

## Comments

2026-12-22: Implementado en `feat/mobile-native` (`67fc534`). Queda abierto por: (1) falta archivo de audio propio en `android/app/src/main/res/raw/` y pasar `sound` al crear el canal `"reminders"`, y (2) verificación humana en dispositivo real.
