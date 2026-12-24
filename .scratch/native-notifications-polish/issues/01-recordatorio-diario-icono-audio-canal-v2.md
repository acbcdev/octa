# 01: Recordatorio diario con ícono monocromo, audio propio, canal v2 e inexactitud explícita

**What to build:** el **Recordatorio diario** en Android suena con un tono breve y sobrio propio de Octa y todas las notificaciones locales muestran el ícono monocromo vectorial de Octa en la barra de estado. Al actualizar sobre un APK previo, el canal migra automáticamente a v2 con el sonido propio y limpia el canal v1 heredado para no quedar congelado en el tono genérico del sistema. Los avisos del **Recordatorio diario** se programan siempre como inexactos para que la sincronización en segundo plano nunca saque al usuario hacia los ajustes de Android.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] Existe un audio `.wav` breve y sobrio (~0.5 s) generado de forma determinista y empaquetado como recurso `raw` de Android para el **Recordatorio diario**.
- [ ] Existe un drawable vectorial monocromo de la marca de Octa (solo blanco/alfa sobre fondo transparente) configurado como `smallIcon` por defecto del plugin de notificaciones locales.
- [ ] El canal del **Recordatorio diario** se crea con identificador v2 y referencia al audio propio, y se borra de forma segura el canal v1 heredado si existe (tolerando errores o métodos ausentes en APKs viejos).
- [ ] Test: la sincronización del **Recordatorio diario** crea el canal v2 con el sonido propio, programa cada notificación planificada usando exactamente ese mismo identificador de canal y con exactitud desactivada (`isExactNotification: false`), reemplaza sin duplicar, cancela todo al apagar el switch y es no-op en web sin cargar el plugin.
- [ ] Test: las reglas puras de planificación del **Recordatorio diario** se preservan intactas (solo hábitos `good` diarios incluida la **Meta de lectura**, omisión de hoy cuando todo está cumplido, 7 días hacia adelante y mensajes rotativos en voseo).
- [ ] Verificación en dispositivo real (Galaxy A37 5G): el **Recordatorio diario** suena con el tono propio con la app cerrada y muestra el ícono monocromo de Octa en la barra de estado; actualizar sobre un APK previo adopta el sonido sin borrar datos.
