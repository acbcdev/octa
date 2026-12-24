# Spec: Íconos reales y previews en widgets Android

**Status:** ready-for-agent

## Problem Statement

Los cuatro widgets Android en Glance (**Hábitos**, **Stats**, **Repaso** y **Notebooks**) ya están implementados y el almacenamiento nativo ya sabe leer un mapa de íconos desde el **Resumen de widget**, pero la sincronización desde la app todavía no rasteriza ni envía los íconos en uso. Como resultado, todos los hábitos aparecen con el ícono genérico de target y todos los notebooks con el ícono genérico de libro, dificultando distinguirlos de un vistazo en la pantalla de inicio. Además, ninguno de los cuatro widgets define un preview en su descriptor Android, por lo que en el selector de widgets del launcher se ven vacíos hasta soltarlos en la home.

## Solution

Rasterizar en el cliente solo los íconos que aparecen en el **Resumen de widget** actual (presets Lucide con y sin tinte, emojis e imágenes subidas), enviarlos deduplicados y en tamaño compacto a través de `WidgetBridge`, aplicar tintado dinámico claro/oscuro en Kotlin para los íconos Lucide sin tinte, y agregar previews fieles al diseño "Bloque pulido" para los cuatro widgets en el selector de Android.

## User Stories

1. Como usuario de Android, quiero ver el ícono real de cada **Habit** en los widgets Hábitos Medium y Large, para identificar cada hábito de un vistazo sin tener que leer el nombre completo.
2. Como usuario de Android, quiero ver el ícono real de cada **Notebook** activo en los widgets Notebooks Medium y Large, para reconocer rápido qué curso o libro quiero retomar.
3. Como usuario de Android, quiero que mis íconos Lucide sin tinte se vean claros sobre la card oscura en modo oscuro y oscuros sobre la card clara en modo claro, para que nunca queden invisibles al cambiar el tema del sistema.
4. Como usuario de Android, quiero que mis íconos Lucide con tinte elegido (rojo, naranja, verde, azul, etc.) conserven ese color en el widget, para mantener consistencia visual con la app.
5. Como usuario de Android, quiero que mis hábitos o notebooks con emoji muestren ese emoji centrado y nítido en el widget, para respetar la personalización que ya tengo en Octa.
6. Como usuario de Android, quiero que mis hábitos o notebooks con imagen subida (bucket de íconos o data URL) muestren esa imagen prolija y contenida dentro del espacio de ícono del widget.
7. Como usuario de Android, quiero que si una imagen remota falla al cargar (sin red, timeout o error CORS), solo ese ícono caiga al fallback por defecto (target en Hábitos, libro en Notebooks) sin impedir que se actualice el resto del **Resumen de widget**.
8. Como usuario de Android, quiero que si varios hábitos o notebooks comparten el mismo ícono, se rasterice y envíe una sola vez, para mantener el payload chico y rápido.
9. Como usuario de Android, quiero que al cambiar el ícono de un hábito o notebook en la app, el widget muestre el nuevo ícono inmediatamente al sincronizar el resumen.
10. Como usuario de Android, quiero que marcar o desmarcar un hábito no dispare re-descargas innecesarias de imágenes remotas cuyos íconos no cambiaron, para que la actualización del widget sea instantánea.
11. Como usuario de Android, quiero que el payload total guardado para los widgets permanezca liviano (bitmaps chicos y solo de ítems presentes en el resumen), para evitar problemas de rendimiento o límite de tamaño de `RemoteViews`/Binder en Android.
12. Como usuario de Android, quiero que al abrir el selector de widgets de Samsung One UI los cuatro widgets (Hábitos, Stats, Repaso y Notebooks) muestren una vista previa reconocible de su diseño "Bloque pulido", para saber cómo se ven antes de agregarlos a la pantalla de inicio.
13. Como usuario web/desktop, quiero que la app web nunca rasterice íconos para widgets ni cargue el puente `WidgetBridge`, para no desperdiciar CPU/red ni inflar el bundle web.
14. Como usuario con un APK anterior corriendo una web actualizada, quiero que el formato del mapa `icons` siga siendo compatible con la decodificación base64 existente, para que el APK viejo nunca crashee al recibir el resumen.

## Implementation Decisions

- **Separación estricta de responsabilidades (ADR 0029):** `buildWidgetSummary` se mantiene 100% pura y síncrona (solo compone `derive.ts`, sin DOM, canvas ni red). La recolección y rasterización de íconos vive en un módulo dedicado que `WidgetSync` invoca antes de llamar a `setWidgetSummary(summary, icons)`.
- **Recolección mínima y deduplicada:** extraer el conjunto único de valores `icon` no vacíos presentes únicamente en los ítems del resumen generado (`summary.habits.items` y los notebooks visibles en `summary.notebooks`), nunca los ~989 presets de Lucide ni ítems archivados/borrados.
- **Rasterización por tipo de ícono (reutilizando `parseIcon`):** generar bitmaps PNG pequeños y cuadrados (por ejemplo 48×48 o 64×64 px, codificados como base64 compacto) sobre fondo transparente:
  - **Lucide sin tinte (`lucide:<Nombre>`):** renderizar los trazos SVG en blanco puro (`#FFFFFF`) sobre fondo transparente. Así se manda un único bitmap por ícono y Kotlin lo tinta dinámicamente con el color de primer plano del tema activo del dispositivo (claro u oscuro).
  - **Lucide con tinte (`lucide:<Nombre>|<clase>`):** mapear el tinte del conjunto cerrado `ICON_TINTS` a su color hex correspondiente y renderizar los trazos con ese color; Kotlin lo dibuja tal cual sin re-tintarlo.
  - **Emoji:** dibujar el glifo centrado en canvas transparente; Kotlin lo dibuja tal cual.
  - **Imagen (`https://...` o `data:image/...`):** cargar con CORS anónimo y timeout corto, escalar aspect-fit/center-crop en el cuadrado pequeño y exportar a PNG. Ante cualquier error de carga o exportación (canvas tainted, offline, timeout), omitir esa clave sin fallar el resto del lote.
- **Caché en memoria de sesión:** memoizar por clave de ícono los resultados ya rasterizados durante la sesión del WebView para que mutaciones frecuentes del `Snapshot` (marcar hábitos, leer notas) no re-rastericen ni re-descarguen íconos sin cambios. Un fallo transitorio de red en una imagen no debe cachearse permanentemente si vuelve la red.
- **Contrato de datos compatible hacia atrás:** mantener `icons` en el JSON del puente como un mapa plano `Record<string, string>` (clave = string `icon` original del hábito/notebook, valor = base64 PNG). En Kotlin (`WidgetStore` / `WidgetTheme`), determinar si corresponde tintado dinámico inspeccionando la clave: solo claves `lucide:` sin separador de tinte `|` reciben tintado según `isDark`; cualquier otra clave (Lucide tintado, emoji, URL) se dibuja preservando sus colores originales. Si falta la clave o falla el decode, se usa el fallback existente (`ic_widget_target` en Hábitos, `ic_widget_book_open` en Notebooks).
- **Previews en el selector de widgets:** agregar recursos de preview (`previewLayout` o `previewImage` en recursos Android) acordes a la estética "Bloque pulido" y declararlos en los cuatro `appwidget-provider` XML (Hábitos, Stats, Repaso, Notebooks) para que el picker de Android muestre cada widget con identidad clara.
- **Sin lógica de dominio en Kotlin:** el lado nativo solo decodifica, tinta si corresponde y pinta el bitmap; toda la resolución de presets y reglas de formato vive en TypeScript.

## Testing Decisions

- **Criterio de buen test:** testear comportamiento observable en la frontera de recolección, clasificación, caché, degradación ante fallos y envío al puente `WidgetBridge`, evitando aserciones frágiles sobre píxeles internos de canvas.
- **Módulos a testear (reutilizando el seam existente de widgets + límite inyectable de rasterizado):**
  - **Recolector / rasterizador de íconos + `WidgetSync` + `setWidgetSummary`:**
    - Recolecta solo las claves únicas presentes en `habits.items` y `notebooks` del resumen, ignorando `null` y entradas vacías.
    - Clasifica correctamente Lucide sin tinte, Lucide con tinte, emoji e imagen vía `parseIcon`, pasando al rasterizador la intención correcta (blanco tintable vs color fijo vs emoji vs URL).
    - Deduplica claves compartidas entre hábitos y notebooks y reutiliza el caché en empujes sucesivos.
    - Si una imagen remota falla o expira por timeout, omite únicamente esa clave y entrega igualmente el `WidgetSummary` completo y el resto de los íconos a `WidgetBridge.setSummary`.
    - En web (`isNative() === false`), no rasteriza ni invoca `WidgetBridge`.
  - **Lado Kotlin:** test unitario sobre el criterio de tintado y decodificación de íconos en `WidgetStore` (clave `lucide:Book` → tintable; `lucide:Book|text-green-500`, emoji y URL → color preservado; clave ausente o base64 inválido → `null` para fallback) y verificación de compilación release con R8/ProGuard.
- **Prior art en el codebase:** seguir el patrón de `bridge.test.ts` (mock de `isNative()` y `registerPlugin`) e `icon-format.test.ts`.
- **Verificación en dispositivo real (Galaxy A37 5G):** confirmar visualmente hábitos y notebooks con los 4 tipos de ícono en modo claro y modo oscuro, y revisar los 4 previews en el selector de widgets de Samsung One UI.

## Out of Scope

- Empaquetar los ~989 íconos de Lucide como drawables vectoriales en Android.
- Acciones interactivas en los widgets (marcar hábitos desde la home).
- Refresco en background con `@capacitor/background-runner` (ticket 09 diferido).
- Previews o widgets en iOS (tickets 07 y 08 en `wontfix`).

## Further Notes

- Cierra el pendiente de código documentado en `.scratch/mobile-native/issues/04-resumen-de-widget-y-widget-habitos.md` y `.scratch/mobile-native/issues/10-widget-notebooks.md` (rasterización de íconos en uso).
- Respeta ADR 0029: el **Resumen de widget** sigue siendo un cache de solo lectura sin lógica de dominio duplicada en Kotlin.
