# 01: Recordatorio diario con ícono monocromo, audio propio, canal v2 e inexactitud explícita

**What to build:** el **Recordatorio diario** en Android suena con un tono breve y sobrio propio de Octa y todas las notificaciones locales muestran el ícono monocromo vectorial de Octa en la barra de estado. Al actualizar sobre un APK previo, el canal migra automáticamente a v2 con el sonido propio y limpia el canal v1 heredado para no quedar congelado en el tono genérico del sistema. Los avisos del **Recordatorio diario** se programan siempre como inexactos para que la sincronización en segundo plano nunca saque al usuario hacia los ajustes de Android.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [x] Existe un audio `.wav` breve y sobrio (~0.5 s) generado de forma determinista y empaquetado como recurso `raw` de Android para el **Recordatorio diario**. — MET `android/app/src/main/res/raw/octa_reminder.wav`
- [x] Existe un drawable vectorial monocromo de la marca de Octa (solo blanco/alfa sobre fondo transparente) configurado como `smallIcon` por defecto del plugin de notificaciones locales. — MET `android/app/src/main/res/drawable/ic_stat_octa.xml`, `capacitor.config.ts:13-17`
- [x] El canal del **Recordatorio diario** se crea con identificador v2 y referencia al audio propio, y se borra de forma segura el canal v1 heredado si existe (tolerando errores o métodos ausentes en APKs viejos). — MET `src/core/notifications/reminder-plan.ts:20-23`, `src/core/notifications/reminder-scheduler.ts:51-67`
- [x] Test: la sincronización del **Recordatorio diario** crea el canal v2 con el sonido propio, programa cada notificación planificada usando exactamente ese mismo identificador de canal y con exactitud desactivada (`isExactNotification: false`), reemplaza sin duplicar, cancela todo al apagar el switch y es no-op en web sin cargar el plugin. — MET `src/core/notifications/reminder-scheduler.test.ts:51-159`
- [x] Test: las reglas puras de planificación del **Recordatorio diario** se preservan intactas (solo hábitos `good` diarios incluida la **Meta de lectura**, omisión de hoy cuando todo está cumplido, 7 días hacia adelante y mensajes rotativos en voseo). — MET `src/core/notifications/reminder-plan.test.ts:34-136`
- [ ] Verificación en dispositivo real (Galaxy A37 5G): el **Recordatorio diario** suena con el tono propio con la app cerrada y muestra el ícono monocromo de Octa en la barra de estado; actualizar sobre un APK previo adopta el sonido sin borrar datos.

## Comments

- Todos los checkboxes de código y tests están `MET` en `feat/native-notifications-polish` (commit `48a5001`, merge `650f076`). El ticket queda abierto hasta completar la verificación en dispositivo real (Galaxy A37 5G) y correr `cap sync` al armar el APK.
- Nota menor del Spec review: `octa_reminder.wav` fue generado con un script determinista en `bun`, pero el script generador no quedó commiteado en el repo.
