# 02: Puerto de shell nativo, sincronización de barras del sistema y safe-area sin doble padding

**What to build:** las capacidades nativas del shell se concentran detrás de un módulo frontera mínimo que carga plugins de Capacitor solo por importación diferida en nativo y degrada a no-op en web o en APKs viejos. El tema claro/oscuro de Octa sincroniza automáticamente tanto la barra de estado superior como la barra de navegación/gestos inferior al arrancar la app, al alternar el tema y ante cambios externos en almacenamiento. Además, la configuración de `SystemBars` y edge-to-edge en Android queda alineada con un único responsable de insets para evitar saltos iniciales o doble padding en la barra mobile y el dock inferior al abrir o cerrar el teclado táctil.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] Existe un módulo frontera de shell nativo detrás de la guarda de plataforma que expone la sincronización de estilo de barras del sistema usando carga diferida, sin importar plugins nativos en web y tolerando errores o métodos ausentes en APKs anteriores.
- [ ] La sincronización de tema solicita el estilo correspondiente para **ambas** barras del sistema (sin restringir solo a la barra de estado) al montar/arrancar, al alternar claro/oscuro y ante eventos de `storage`, manteniendo `<meta name="theme-color">` intacto para web/PWA.
- [ ] La configuración nativa declara `initialViewportFitValueHint: "cover"` y deja un único responsable de edge-to-edge / `WindowInsets` sin doble padding con las áreas seguras CSS.
- [ ] Test: el puerto de shell nativo es no-op en web sin cargar plugins, y en nativo tolera excepciones o métodos ausentes sin lanzar errores.
- [ ] Test: el manejo de tema aplica el estilo correcto de barras del sistema al arrancar y al alternar entre oscuro y claro en nativo, y no invoca el puerto nativo en web.
- [ ] Verificación en dispositivo real (Galaxy A37 5G): íconos claros en tema oscuro y oscuros en tema claro en ambas barras desde el arranque y al hacer toggle, y safe-area exacta (sin solapamiento ni espacio duplicado) en barra superior y dock inferior con teclado abierto y cerrado.
