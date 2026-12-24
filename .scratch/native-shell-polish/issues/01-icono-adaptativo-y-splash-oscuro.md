# 01: Ícono adaptativo de Octa y Splash Screen oscuro sin flash blanco

**What to build:** el APK Android de Octa reemplaza por completo la identidad genérica de Capacitor: el launcher y la lista de apps recientes muestran el ícono adaptativo de Octa (pulpo claro `#f0f0f0` centrado en la safe zone sobre fondo oscuro `#131315`, con capa `monochrome` para themed icons de Android 13+/One UI) y al abrir la app aparece un Splash Screen Android 12+ oscuro (`#131315`) con la marca de Octa, manteniendo un fondo de ventana oscuro hasta el primer pintado del WebView para eliminar por completo el flash blanco inicial.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] Todos los recursos de ícono launcher (mipmaps en todas las densidades, variantes redondas y adaptive icon foreground/background) usan la marca de Octa (`#f0f0f0` sobre `#131315`) respetando la safe zone del 66% y sin dejar assets del logo de Capacitor.
- [ ] El adaptive icon declara la capa `monochrome` para soportar themed icons en Android 13+ / One UI.
- [ ] El Splash Screen Android 12+ está configurado vía `core-splashscreen` en la actividad principal con fondo `#131315` e ícono de Octa, y el tema post-splash define `windowBackground` fijo en `#131315` (sin variante clara por tema del sistema).
- [ ] El proyecto Android sincroniza y compila el APK de release (`minifyEnabled true`) sin errores ni warnings de recursos faltantes.
- [ ] Verificación en dispositivo real (Galaxy A37 5G): el ícono (normal y tematizado), la vista de apps recientes y la apertura en frío muestran la marca de Octa sobre oscuro sin ningún flash blanco previo a la interfaz.
