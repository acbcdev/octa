# Spec: Identidad nativa y shell Android

**Status:** ready-for-agent

## Problem Statement

Hoy el APK Android de Octa ya carga la app en producción y soporta OTP, notificaciones y widgets, pero al abrirlo y navegarlo todavía se percibe como una plantilla genérica de Capacitor:

- El ícono del launcher y el splash screen son el logo celeste por defecto de Capacitor sobre fondo blanco, lo que además produce un flash blanco antes de pintar el tema oscuro de Octa.
- Al alternar entre tema oscuro y tema claro dentro de la app, los íconos de la barra de estado de Android (hora, batería, señal) no se sincronizan de forma explícita con el tema activo.
- El gesto o botón Atrás de Android no entiende los overlays ni el historial de la SPA, por lo que puede cerrar la app de golpe en lugar de cerrar un diálogo/drawer abierto o volver a la pantalla anterior.
- Abrir la app sin conexión a internet muestra la pantalla gris genérica de error del WebView en vez de una pantalla offline propia de Octa con salida clara.
- Si el usuario toca un deep link de widget con la app ya en memoria (warm start) pero sin sesión iniciada, el evento de navegación se descarta porque el listener recién existe dentro del shell autenticado.

## Solution

Completar la capa de identidad y shell nativo Android para que el APK se comporte como una app propia de Octa:

- Ícono adaptativo y splash screen con la marca de Octa sobre fondo oscuro (`#131315`), sin flash blanco.
- Barra de estado siempre sincronizada con el tema claro/oscuro de la app vía el plugin nativo `SystemBars`.
- Gesto y botón Atrás de Android integrados con los overlays y el historial de rutas de Octa: primero cierra cualquier overlay o panel abierto, luego retrocede en el historial y solo minimiza o sale desde **Hoy** sin overlays.
- Pantalla offline local con estética oscura de Octa y botón "Reintentar" cuando no hay red al cargar producción.
- Manejo de deep links en el límite raíz de la app para que un tap en un widget en warm start sin sesión redirija a Login preservando el destino (`next`).

## User Stories

1. Como usuario de Android, quiero ver el ícono de Octa (y su variante adaptativa/redonda) en mi launcher y en la lista de apps recientes, para reconocer la app al instante en lugar del logo de Capacitor.
2. Como usuario de Android, quiero que al abrir la app aparezca un splash screen oscuro con la marca de Octa, para evitar un flash blanco brusco antes de que cargue la interfaz oscura.
3. Como usuario de Android, quiero que los íconos de la barra de estado sean claros cuando uso Octa en tema oscuro, para poder leer la hora y la batería sin perder contraste.
4. Como usuario de Android, quiero que los íconos de la barra de estado pasen a oscuros al cambiar Octa a tema claro, para que sigan siendo legibles sobre el fondo claro.
5. Como usuario de Android, quiero que la barra de estado refleje el tema guardado apenas arranca la app (sin esperar a que haga toggle), para que la primera vista ya sea consistente.
6. Como usuario de Android, quiero que si tengo abierta la paleta de comandos y hago el gesto Atrás, se cierre la paleta en vez de salir de la app, para navegar con el gesto habitual del sistema.
7. Como usuario de Android, quiero que si tengo abiertos los Ajustes, el diálogo de hábitos, el zoom de un hábito o la cheatsheet y hago el gesto Atrás, se cierre ese overlay en vez de salir de la app.
8. Como usuario de Android, quiero que si tengo abierto el menú lateral (sidebar) o el panel del **Agente** en mobile y hago el gesto Atrás, se cierre ese panel antes de cambiar de pantalla.
9. Como usuario de Android, quiero que si estoy en un **Notebook** o en una **Note** y hago el gesto Atrás sin overlays abiertos, vuelva a la pantalla anterior del historial, para moverme entre **Hoy**, **Notebooks** y **Nota** con una sola mano.
10. Como usuario de Android, quiero que si ya estoy en **Hoy** sin overlays ni paneles abiertos y hago el gesto Atrás, Android minimice o cierre la app normalmente, para nunca quedar atrapado dentro de la app.
11. Como usuario de Android, quiero que si estoy en modo foco (`?focus=1`) y hago el gesto Atrás, salga del modo foco o retroceda de forma predecible sin cerrar la app inesperadamente.
12. Como usuario de Android, quiero que el contenido superior (barra mobile) y el inferior (dock mobile) respeten exactamente una vez las áreas seguras de la cámara/barra de estado y barra de gestos, para que no haya ni solapamiento ni espacio duplicado.
13. Como usuario de Android, quiero que si abro la app sin conexión a internet vea una pantalla oscura de Octa indicando que no hay conexión y un botón "Reintentar", para no ver el error técnico del WebView.
14. Como usuario de Android, quiero que al recuperar señal y tocar "Reintentar" en la pantalla offline se recargue la app de producción normalmente, para retomar donde estaba sin matar el proceso.
15. Como usuario de Android, quiero que si toco un tile del widget de **Notebooks** con la app abierta en segundo plano pero deslogueada, me lleve a Login recordando ese notebook como destino, para entrar directo a esa nota tras ingresar el código OTP.
16. Como usuario de Android, quiero que si toco un tile del widget de **Notebooks** con sesión activa (en cold start o warm start), la app navegue directo a ese notebook sin recargar toda la sesión.
17. Como usuario web/desktop, quiero que la versión web siga sin descargar ni ejecutar código de plugins nativos de barra de estado o botón Atrás, para mantener el bundle liviano y sin errores fuera de Capacitor.
18. Como usuario con un APK más viejo corriendo una web recién desplegada, quiero que si falta algún método nativo nuevo la app degrade silenciosamente a no-op, para respetar la compatibilidad definida en ADR 0029.

## Implementation Decisions

- **Ícono y Splash Screen nativos:** reemplazar todos los recursos de ícono launcher (mipmaps en todas las densidades y adaptive icon) con fondo `#131315`, el pulpo de Octa en `#f0f0f0` centrado en la safe zone (66% de 108dp) y capa `monochrome` en `mipmap-anydpi-v26/ic_launcher.xml` para themed icons de Android 13+/One UI. Configurar el Splash Screen Android 12+ vía `androidx.core:core-splashscreen` (`SplashScreen.installSplashScreen(this)` en `MainActivity`) con fondo `#131315`, pulpo `#f0f0f0` y `postSplashScreenTheme` con `android:windowBackground` siempre en `#131315` (sin variante clara por tema del sistema, ya que el tema de Octa vive en `localStorage` y el default es oscuro) para garantizar cero flash blanco.
- **Puerto mínimo de shell nativo:** agrupar el acceso a capacidades nativas del shell detrás de un módulo único en la frontera de plataforma (junto a `isNative()`), cargando plugins exclusivamente mediante `import()` diferido cuando `isNative()` es verdadero y degradando a no-op en web o ante métodos ausentes en APKs anteriores.
  - Exponer sincronización de barras del sistema (`setSystemBarStyle(dark)`), llamando a `SystemBars.setStyle({ style })` sin filtrar `bar` para sincronizar **ambas** barras (barra de estado arriba y barra de navegación/gestos abajo) con el tema claro/oscuro activo.
  - Exponer suscripción al botón/gesto Atrás de Android (`onNativeBack(handler)`) y minimización (`minimizeNativeApp()`), conectadas a `@capacitor/app` (`App.addListener("backButton", ...)` + `App.minimizeApp()`), cargado por `import()` diferido detrás de `isNative()` sin puente Java custom ni reglas extra de ProGuard.
- **Sincronización de tema y barras del sistema:** extender el manejo de tema (`useTheme` y su inicialización en el arranque) para llamar a `setSystemBarStyle(dark)` tanto al montar como al alternar el tema (y ante cambios externos en `storage`), manteniendo `<meta name="theme-color">` para web/PWA.
- **Prioridad del botón Atrás en el shell (pila LIFO + foco + historial):** manejar el evento Atrás con precedencia explícita:
  1. Cerrar **cualquier** overlay abierto en orden LIFO — no solo los de `Shell` (`palette`, `cheat`, `settings`, `habits-list`, `habits-new`, `habit-zoom`), sino también overlays locales de pantallas (`NoteDialog` en Repaso, `Drawer` de "Notas y Agente" en Notebook, `AlertDialog`s de confirmación, `AgentDialogCard`), el Sidebar mobile (`Sheet`) y el panel del **Agente**.
  2. Si hay modo foco activo (`?focus=1`), salir del modo foco. Además, cambiar `enter()` y `exit()` en `useFocusMode` a `{ replace: true }` para que `?focus=1` no contamine el historial ni cree un bucle infinito al hacer Atrás por segunda vez.
  3. Si la ruta actual no es la raíz (`/` — **Hoy**): si existe historial interno (`window.history.state?.idx > 0`), retroceder (`navigate(-1)`); si no hay historial previo (`idx === 0`, p. ej. cold start desde un widget de Notebooks), navegar a `/` con `replace: true`.
  4. Estando en `/` (**Hoy**) sin overlays ni modo foco abiertos, minimizar la app (`App.minimizeApp()`) para preservar el WebView vivo (warm start rápido, comportamiento estándar de Android moderno).
- **Edge-to-edge y áreas seguras:** configurar `plugins.SystemBars.initialViewportFitValueHint = "cover"` en `capacitor.config.ts` y alinear `MainActivity` con el manejo de `WindowInsets` de `SystemBars` de Capacitor 9 como único responsable para evitar doble padding en la barra superior o en el dock inferior al abrir/cerrar el teclado táctil.
- **Pantalla offline local (`server.errorPath`):** configurar `server.errorPath = "offline.html"` en `capacitor.config.ts` apuntando a `public/offline.html`, una página HTML estática 100% autocontenida (fondo `#131315`, SVG inline del pulpo de Octa, sin assets externos, copy neutro en voseo que cubre tanto falta de red como errores HTTP 5xx, y botón `"Reintentar"` que navega explícitamente a la URL de producción configurada, ya que `location.reload()` recargaría `http://localhost/offline.html`). Agregar un script chico (ej. `scripts/prepare-android-offline.mjs`) que copia `public/offline.html` a `dist/offline.html` inyectando `CAPACITOR_SERVER_URL || "https://octa.acbc.dev/"`, ejecutado tanto en local como en `.github/workflows/release-android.yml` antes de `cap sync android` sin obligar a correr `pnpm build` en el workflow de release Android.
- **Deep links en el límite raíz de `App` (cold start + warm start):** elevar tanto el listener `octa:navigate` (warm start) como `consumePendingWidgetRoute()` (cold start) al nivel raíz de `App` (por encima del gate de sesión y tolerando eventos recibidos mientras `loading === true`):
  - Si no hay sesión activa, redirigir a `/login?next=<ruta>` para aterrizar directo en el destino tras ingresar el OTP en un solo salto (sin flash de **Hoy**).
  - Si hay sesión activa, cerrar cualquier overlay abierto y navegar directamente a la ruta solicitada.
- **Respeto a ADRs vigentes:** no reabrir ADR 0004 (la app sigue siendo online-only; la pantalla offline es solo un estado de error limpio con reintento) ni ADR 0029 (`server.url` a producción, lazy loading de plugins, compatibilidad hacia atrás con APKs viejos).

## Testing Decisions

- **Criterio de buen test:** probar únicamente comportamiento observable externo (cambios de ruta, cierre de overlays, llamadas al puerto nativo con el estilo esperado, redirección con `?next=`, y no-op en web), nunca detalles internos de Capacitor o de la implementación de `MainActivity`.
- **Módulos a testear:**
  - **Puerto de shell nativo:** verificar que en web no importa ni invoca plugins nativos, y que en nativo tolera errores o métodos ausentes sin lanzar excepciones.
  - **Sincronización de tema (`useTheme`):** verificar que al alternar entre oscuro y claro solicita el estilo correcto al puerto de barra de estado en nativo y no hace nada en web.
  - **Navegación Atrás en `Shell` y `useFocusMode`:** verificar la precedencia completa (con cualquier overlay abierto — incluyendo `NoteDialog`, `Drawer` de Notebook o overlays de `Shell` — lo cierra sin navegar; con `?focus=1` sale sin bucle de historial; con ruta hija y `idx > 0` retrocede con `navigate(-1)`; con ruta hija y `idx === 0` va a `/` con `replace: true`; en `/` sin overlays llama a `minimizeNativeApp()`).
  - **Deep links en `App`:** verificar que tanto `octa:navigate` (warm start) como `consumePendingWidgetRoute()` (cold start) sin usuario autenticado redirigen a `/login?next=<ruta>`, y con usuario autenticado cierran cualquier overlay abierto y navegan directamente a esa ruta.
- **Prior art en el codebase:** seguir el patrón de tests del puente de widgets (mockeando `isNative()` y el plugin nativo en la frontera) y los tests de redirección de login/OAuth consent ya presentes en el repo.
- **Verificación nativa / build:** `pnpm test`, `pnpm typecheck`, `pnpm lint`, `cap sync android`, compilación `assembleRelease` (con `minifyEnabled true`) y verificación visual/táctil en el Galaxy A37 5G (ícono, splash sin flash blanco, safe-area con teclado táctil, modo avión + "Reintentar").

## Out of Scope

- Soporte iOS (diferido por ADR 0029).
- Modo offline real, cache de notas o sincronización local (ADR 0004).
- Animaciones custom complejas en el splash screen.
- Selector de íconos alternativos de la app.
- Cambios a las notificaciones o a los widgets (cubiertos en sus specs propias).

## Further Notes

- Complementa el ticket 01 de `.scratch/mobile-native/` agregando la identidad visual del APK y el comportamiento de shell nativo que no estaban detallados en el spec inicial.
- Al compilar el APK de release (`minifyEnabled true`), verificar que R8/ProGuard conserve las clases/métodos del bridge nativo y cualquier callback registrado en `MainActivity`.
