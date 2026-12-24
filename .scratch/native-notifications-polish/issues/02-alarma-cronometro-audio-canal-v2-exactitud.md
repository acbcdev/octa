# 02: Alarma del Cronómetro con audio propio, canal v2 y exactitud condicional

**What to build:** la **Alarma del Cronómetro** en Android suena con un tono distintivo de unos segundos (~2.5–3 s), claramente diferente del **Recordatorio diario**, migrando el canal a v2 con limpieza del canal v1 heredado para adoptar el sonido al actualizar el APK. Además, la frontera nativa de notificaciones expone la consulta y apertura segura del permiso de alarmas exactas de Android 12+; al iniciar un **Cronómetro**, la alarma se programa exacta solo cuando el permiso ya está concedido y degrada a inexacta cuando está denegado o no disponible, para que dar play nunca saque al usuario de Octa ni crashee el flujo.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] Existe un audio `.wav` distintivo de ~2.5–3 s (melodía clara repetida 2–3 veces, distinto al del **Recordatorio diario**) generado de forma determinista y empaquetado como recurso `raw` de Android para la **Alarma del Cronómetro**.
- [ ] El módulo de notificaciones expone detrás de la guarda nativa una consulta del permiso de alarmas exactas (`"granted" | "denied" | "unavailable"`) y una operación segura para abrir la pantalla del sistema correspondiente; en web, en APKs sin soporte o ante fallo degradan a `"unavailable"` / no-op sin lanzar excepciones.
- [ ] El canal de la **Alarma del Cronómetro** se crea con identificador v2 y referencia al audio propio, y se limpia de forma segura el canal v1 heredado si existe.
- [ ] Test: al iniciar un **Cronómetro** en nativo se crea el canal v2 con su sonido, se cancela cualquier alarma previa, se programa en el `deadline` usando exactamente ese mismo identificador de canal con `isExactNotification: true` cuando el permiso está `"granted"` y `isExactNotification: false` cuando está `"denied"` o `"unavailable"`, y los rangos de IDs con el **Recordatorio diario** siguen disjuntos.
- [ ] Test: iniciar/pausar/terminar el **Cronómetro** tolera rechazos o métodos ausentes del plugin sin romper la sesión; en web los efectos del cronómetro mantienen exactamente su comportamiento previo sin cargar plugins nativos.
- [ ] Verificación en dispositivo real (Galaxy A37 5G): la **Alarma del Cronómetro** suena una sola vez con su tono distintivo al cumplirse el `deadline` con la pantalla bloqueada (y abrir la app tarde solo acredita el tiempo y muestra el toast sin repetir sonido), tanto con ahorro de batería de Samsung como con el permiso de alarmas exactas concedido.
