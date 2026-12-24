# 02: Puerto de shell nativo, sincronización de barras del sistema y safe-area sin doble padding

**What to build:** las capacidades nativas del shell se concentran detrás de un módulo frontera mínimo que carga plugins de Capacitor solo por importación diferida en nativo y degrada a no-op en web o en APKs viejos. El tema claro/oscuro de Octa sincroniza automáticamente tanto la barra de estado superior como la barra de navegación/gestos inferior al arrancar la app, al alternar el tema y ante cambios externos en almacenamiento. Además, la configuración de `SystemBars` y edge-to-edge en Android queda alineada con un único responsable de insets para evitar saltos iniciales o doble padding en la barra mobile y el dock inferior al abrir o cerrar el teclado táctil.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [x] Existe un módulo frontera de shell nativo detrás de la guarda de plataforma que expone la sincronización de estilo de barras del sistema usando carga diferida, sin importar plugins nativos en web y tolerando errores o métodos ausentes en APKs anteriores. — MET src/core/lib/native-shell.ts:5-16
- [x] La sincronización de tema solicita el estilo correspondiente para **ambas** barras del sistema (sin restringir solo a la barra de estado) al montar/arrancar, al alternar claro/oscuro y ante eventos de `storage`, manteniendo `<meta name="theme-color">` intacto para web/PWA. — MET src/core/lib/native-shell.ts:10-12, src/core/lib/hooks/use-theme.ts:27-59
- [x] La configuración nativa declara `initialViewportFitValueHint: "cover"` y deja un único responsable de edge-to-edge / `WindowInsets` sin doble padding con las áreas seguras CSS. — MET capacitor.config.ts:15-20, android/app/src/main/java/app/octa/mobile/MainActivity.java:17-21
- [x] Test: el puerto de shell nativo es no-op en web sin cargar plugins, y en nativo tolera excepciones o métodos ausentes sin lanzar errores. — MET src/core/lib/native-shell.test.ts:29-75
- [x] Test: el manejo de tema aplica el estilo correcto de barras del sistema al arrancar y al alternar entre oscuro y claro en nativo, y no invoca el puerto nativo en web. — MET src/core/lib/hooks/use-theme.test.tsx:108-177
- [ ] Verificación en dispositivo real (Galaxy A37 5G): íconos claros en tema oscuro y oscuros en tema claro en ambas barras desde el arranque y al hacer toggle, y safe-area exacta (sin solapamiento ni espacio duplicado) en barra superior y dock inferior con teclado abierto y cerrado.

## Comments

- `PARTIAL` — Todos los checkboxes de código y tests están `MET` (`pnpm vitest run` verde). Queda pendiente únicamente la verificación en dispositivo real (Galaxy A37 5G). Ticket permanece abierto.
