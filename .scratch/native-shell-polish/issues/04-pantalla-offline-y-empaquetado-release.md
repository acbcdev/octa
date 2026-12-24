# 04: Pantalla offline autocontenida y empaquetado en release Android

**What to build:** abrir el APK sin conexión (o ante un error HTTP 5xx del servidor) muestra una pantalla oscura propia de Octa en lugar del error genérico del WebView, con la marca del pulpo embebida inline, mensaje claro en voseo y un botón `"Reintentar"` que recarga explícitamente la URL de producción configurada. Un script liviano prepara esa página offline con la URL de producción antes de sincronizar Android, reutilizado tanto en desarrollo local como en el workflow de release Android sin obligar a correr un build web completo.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] Existe una página HTML offline 100% autocontenida (fondo `#131315`, SVG inline de Octa, cero assets o fuentes externas, copy neutro en voseo que cubre falta de red y errores del servidor) cuyo botón `"Reintentar"` navega explícitamente a la URL de producción configurada (no a `location.reload()`).
- [ ] La configuración de Capacitor define `server.errorPath` apuntando a esa página offline.
- [ ] Existe un script liviano que copia la página offline al directorio de salida inyectando `CAPACITOR_SERVER_URL` (con fallback a la URL de producción por defecto) antes de `cap sync android`, y el workflow de release Android lo ejecuta antes de sincronizar sin requerir un build web completo ni secretos web.
- [ ] Test: el script de preparación produce el HTML final con la URL de producción por defecto cuando no hay variable de entorno y respeta un `CAPACITOR_SERVER_URL` personalizado, manteniendo coincidencia con la URL configurada en Capacitor.
- [ ] Verificación en dispositivo real (Galaxy A37 5G): abrir el APK en modo avión muestra la pantalla oscura de Octa y, al reconectar y tocar `"Reintentar"`, carga producción sin matar la app.
