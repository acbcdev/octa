# Architecture Review 4 — Deepening Pass

Status: ready-for-agent

## Problem Statement

Después de la consolidación de `architecture-review-3`, ocho áreas activas de **octa** todavía arrastran módulos superficiales, fugas a través de seams y duplicación que generan bugs vivos, deriva de UI y tests frágiles:

- **Workspace de Notebook y mutaciones de Note:** la pantalla de Notebook y el índice de notas saltean el módulo de Notes para llamar directo al `Store` y escribir en la cache de consultas, mutan un ref `visibleIds` del padre desde un efecto hijo para que `alt+j`/`alt+k` recorran solo las notas filtradas, fuerzan el remontaje del `Borrador de nota` mediante un contador `editorKey` (duplicando el mecanismo de refresco externo ya existente en el borrador), importan un hook de sugerencias desde una tarjeta de edición no relacionada y mantienen un módulo de controles de panel de un solo llamador.
- **Imágenes del Editor y lightbox:** cada otro overlay del Editor (`Outline`, controles de tabla, overlays de bloque, hover de enlaces, `Bubble de formato`) vive autocontenido detrás del seam `{ editor, host }`, pero imágenes fuga la extensión `ResizableImage`, seis hooks/refs de estado del lightbox y dos listeners de click duplicados dentro del módulo principal del Editor, además de repartir la lógica en cinco archivos periféricos y dejar el path de subida sin tests.
- **Registros divergentes de tipos de bloque del Editor:** `Bubble de formato`, `Handle de bloque` (y su barra/sheet táctil) y `Menú slash` mantienen tres listas paralelas de tipos de bloque más un cuarto mapa de etiquetas. Ya divergieron en producción: `Lista numerada` falta en `Handle de bloque`, `Desplegable` y `Callout` faltan en los menús de conversión y las etiquetas no coinciden (`"Texto normal"` vs `"Párrafo"`, `"Encabezado 1"` vs `"Heading 1"`, `"Lista con viñetas"` vs `"Lista"`).
- **Zoom fullscreen de Habit y dueño del overlay:** tres superficies de Habit (tarjeta, fila de lista y mini-cronómetro) duplican el estado local del zoom y pasan seis props idénticas a `HabitZoom` (que hoy tiene cero tests), `HabitTileActions` actúa como pass-through de ocho props entre tarjeta y lista, y la tira de hábitos monta un segundo `HabitsDialog` local que viola la invariante del Shell de mantener un solo modal abierto a la vez.
- **Persistencia del editor de Skill atrapada en JSX:** la pantalla de configuración de Skills concentra en el cuerpo del componente una cola serializada de guardado (`chain` ref), un mapa de ids de cliente, desenvoltura de errores de base de datos, invalidación de cache y transiciones de override/restauración de Skills integrados (ADR 0028), además de duplicar `focusPrompt`, pasar una prop muerta `leading` y dejar cuatro módulos hermanos sin tests directos.
- **Exportación de datos e inspector de almacenamiento sin tests ni contención:** la página de exportación orquesta `store.snapshot()`, hidratación concurrente de notas y armado del JSON directamente en un click handler donde `try/finally` solo envuelve el disparo de descarga: si falla cualquier lectura de nota, la UI queda trabada en estado ocupado para siempre sin aviso de error. En paralelo, el inspector de almacenamiento hardcodea prefijos internos de `localStorage` pertenecientes a otros cuatro módulos.
- **Hilo de Chat del Agente y filtro de modelos de Proveedor:** el panel del Agente mezcla orquestación de superficie con renderizado de turnos y rebota entre seis módulos diminutos de un solo llamador (12–60 líneas), mientras que el selector de modelos de Proveedor extrae un helper puro de filtrado únicamente para testearlo y deja sin cobertura su navegación por teclado, selección múltiple y alta de modelos personalizados.
- **Interfaz sobredimensionada del Cronómetro y global mutable:** nueve de los quince exports del módulo de Cronómetro no tienen ningún llamador en producción y existen solo para tests internos; además, una bandera mutable a nivel de módulo (`handledStartedAt`) coordina el toggle con el host global, comprometiendo el aislamiento entre tests e instancias de `TimerEffects`.

## Solution

Profundizar estas ocho áreas para concentrar cada responsabilidad en un módulo profundo con interfaz estrecha, cerrar los bypasses de seams, corregir los bugs y derivas vivos y mover los tests al seam más alto disponible:

1. **Profundizar el workspace de Notebook y las mutaciones de Note** absorbiendo el renombrado, la creación de nota fantasma con sembrado de cache y la sincronización con el `Borrador de nota` en el módulo de Notes, moviendo sugerencias de campos al módulo de Notebooks, plegando el módulo de controles de un solo llamador y unificando el filtrado y navegación `alt+j`/`alt+k` en un solo seam.
2. **Consolidar imágenes y lightbox del Editor** en un único módulo profundo de imágenes detrás de tres símbolos públicos (`EditorImage`, `ImageLightbox` sobre `{ editor, host }` y `uploadNoteImageWithToast`), eliminando las ~100 líneas fugadas y el click listener duplicado del Editor.
3. **Unificar los tipos de bloque del Editor** en un registro canónico único del que proyectan `Bubble de formato`, `Handle de bloque` (escritorio y táctil) y `Menú slash`, eliminando la deriva de etiquetas y tipos disponibles.
4. **Elevar el zoom fullscreen de Habit a un host único** por `habitId` (simétrico a `HabitTimerHost`), consolidar las acciones compartidas entre tarjeta y lista y enrutar la apertura de `HabitsDialog` al overlay único del Shell.
5. **Extraer el controlador de persistencia del editor de Skill** fuera del JSX hacia un módulo profundo sobre el seam `Store.skills` (preservando ADR 0028), limpiando `focusPrompt` duplicado y props muertas.
6. **Extraer un módulo profundo de backup e inspección de almacenamiento** que reciba `Store` y `Storage`, corrija el bloqueo permanente ante errores de exportación y centralice la contabilidad de bytes.
7. **Colapsar las seis hojas de turno del Chat del Agente** en un módulo cohesivo de hilo de Chat e incorporar el filtro de modelos dentro del selector de modelos del Proveedor para testearlo a través de su interfaz real.
8. **Achicar la interfaz pública del Cronómetro** de 15 a 6 exports, eliminar el estado global mutable `handledStartedAt` mediante distinción explícita entre cancelación local y externa, y reemplazar los tests de helpers privados por tests en el seam `HabitTimerHost` + `TimerEffects`.

## User Stories

### 1. Workspace de Notebook y mutaciones de Note

1. Como usuario, quiero renombrar una Note desde el índice del Notebook y que la Note abierta en el editor actualice su título sin perder foco, scroll ni estado interno por un remontaje forzado, para editar sin interrupciones.
2. Como usuario, quiero empezar a escribir en un Notebook vacío (nota fantasma) y que la Note se cree y aparezca inmediatamente en el `Borrador de nota` sin parpadeos ni lecturas redundantes, para tomar notas con velocidad.
3. Como usuario, quiero filtrar el índice de notas de un Notebook y navegar con `alt+j` / `alt+k` recorriendo únicamente las notas visibles filtradas, para moverme rápido con teclado.
4. Como usuario, quiero que las sugerencias de `area` y `source` en el encabezado del Notebook reflejen los valores ya usados en mis Notebooks de forma consistente con la tarjeta de edición, para no reescribir categorías.
5. Como mantenedor, quiero que ni la pantalla de Notebook ni el índice de notas importen el `Store` ni la cache de consultas directamente, para que toda mutación de Note y sembrado de cache respeten ADR 0008 y ADR 0021 desde un único módulo.
6. Como mantenedor, quiero eliminar el ref `visibleIds` mutado desde un efecto hijo y el módulo de controles de panel de un solo llamador, para que el flujo de datos del workspace sea unidireccional y local.

### 2. Imágenes del Editor y lightbox

7. Como usuario, quiero hacer click en cualquier imagen dentro de una Note para abrir el lightbox con navegación entre imágenes, zoom, copia y descarga, para inspeccionar imágenes cómodamente.
8. Como usuario, quiero presionar `Escape` con el lightbox abierto para cerrar solo el lightbox sin quitar el foco ni disparar otros cierres en cascada, para mantener una precedencia de teclado predecible.
9. Como usuario, quiero pegar una imagen desde el portapapeles o insertarla desde el `Menú slash` con feedback claro de error si falla la subida, para adjuntar capturas sin fricción.
10. Como usuario, quiero redimensionar imágenes arrastrando su manija y que el tamaño se conserve en el documento de la Note, para ajustar la lectura visual.
11. Como mantenedor, quiero que imágenes y lightbox del Editor vivan en un solo módulo profundo con el mismo seam `{ editor, host }` que el resto de overlays del Editor, para retirar ~100 líneas de fontanería del archivo principal del Editor.
12. Como mantenedor, quiero un único listener delegado para abrir el lightbox y tests directos sobre la subida de imágenes con toast, para eliminar caminos duplicados y huecos de cobertura.

### 3. Registro único de tipos de bloque del Editor

13. Como usuario, quiero poder convertir un bloque a `Lista numerada`, `Desplegable` o `Callout` de manera consistente desde `Handle de bloque`, `Bubble de formato` y `Menú slash`, para no toparme con opciones faltantes según el menú que abra.
14. Como usuario, quiero ver las mismas etiquetas en español para cada tipo de bloque en `Bubble de formato`, `Handle de bloque` (escritorio y táctil) y `Menú slash`, para tener un lenguaje coherente en todo el editor.
15. Como usuario, quiero que las inserciones exclusivas del `Menú slash` (divisor, tabla, imagen) y el manejo de ecuación inline en `Bubble de formato` sigan funcionando exactamente igual, para no perder atajos existentes.
16. Como mantenedor, quiero que exista una única fuente de verdad para descriptores, conversiones y etiquetas de bloques, para que agregar o renombrar un bloque requiera tocar un solo lugar y no cuatro.

### 4. Zoom fullscreen de Habit y dueño único del overlay

17. Como usuario, quiero abrir el modo fullscreen (`HabitZoom`) de cualquier Habit desde la tarjeta, la vista de lista o el mini-cronómetro del sidebar y ver el progreso y reloj en vivo, para enfocarme en un hábito sin distracciones.
18. Como usuario, quiero que el modo fullscreen gestione la entrada/salida de pantalla completa y el bloqueo de pantalla activa (Wake Lock) limpiamente al cerrar o salir con `Escape`, para evitar estados colgados.
19. Como usuario, quiero abrir "Todos" o "Nuevo" desde la tira de hábitos respetando la regla de un solo modal abierto a la vez en toda la app, para evitar overlays superpuestos.
20. Como mantenedor, quiero que `HabitZoom` viva detrás de un host único invocable por `habitId`, para eliminar tres copias de estado local y el pasaje de seis props repetidas.
21. Como mantenedor, quiero consolidar la presentación y acciones compartidas entre tarjeta y fila de lista de Habit y eliminar el pass-through de ocho props, para reducir duplicación y mejorar la localidad.

### 5. Editor de Skill y persistencia

22. Como usuario, quiero editar el nombre, descripción y prompt de un `Skill` con autoguardado confiable sin perder cambios cuando escribo rápido o cambio de Skill, para personalizar el `Agente` con seguridad.
23. Como usuario, quiero sobrescribir un `Skill` integrado y poder restaurarlo a su versión de fábrica cuando quiera, para experimentar con prompts sin miedo a romper los predefinidos.
24. Como usuario, quiero que los errores de guardado al persistir un `Skill` se muestren claramente en vez de fallar en silencio, para saber si un cambio no se guardó.
25. Como usuario, quiero que el foco automático al prompt y el cierre con `Escape` dentro del editor de Skills funcionen sin comportamientos duplicados, para navegar con teclado de forma fluida.
26. Como mantenedor, quiero la cola serializada de guardado, el seguimiento de ids y las transiciones builtin/restaurar encapsulados en un módulo profundo fuera del JSX, para testear todo el ciclo de vida de ADR 0028 directamente contra `localStore`.

### 6. Exportación de datos e inspector de almacenamiento

27. Como usuario, quiero exportar un respaldo JSON completo de mis Notebooks, Notes (con contenido), `read_log`, Habits y `habit_log` viendo el avance de descarga, para tener copia local de mis datos.
28. Como usuario, quiero que si falla la descarga de alguna Note durante la exportación aparezca un mensaje de error claro y el botón vuelva a estar disponible para reintentar, para no quedar trabado en "Exportando…".
29. Como usuario, quiero consultar el uso de almacenamiento del navegador desglosado por categoría de forma precisa en Ajustes, para entender cuánto espacio ocupa la app.
30. Como mantenedor, quiero toda la orquestación de exportación y contabilidad de `localStorage` en un módulo profundo sin dependencias de DOM, para testear progreso, errores parciales y cálculo de bytes directamente.

### 7. Hilo de Chat del Agente y modelos de Proveedor

31. Como usuario, quiero que los mensajes del usuario, bloques de razonamiento, llamadas a herramientas, errores y botones de feedback/deshacer en un `Chat` del `Agente` se comporten exactamente igual tras la consolidación, para mantener una experiencia estable.
32. Como usuario, quiero filtrar modelos del `Proveedor`, navegar la lista con flechas del teclado, alternar la selección masiva y agregar un identificador de modelo manual con `Enter`, para configurar cualquier modelo rápido desde el teclado.
33. Como mantenedor, quiero que el renderizado de turnos del `Chat` y sus seis módulos hoja de un solo llamador vivan consolidados en un único módulo de hilo de Chat, para entender o modificar un turno sin saltar entre siete archivos.
34. Como mantenedor, quiero eliminar el archivo auxiliar de filtrado de modelos extraído solo para tests y probar el selector de modelos completo a través de su interfaz pública, para cubrir la lógica real de interacción.

### 8. Interfaz del Cronómetro y global de módulo

35. Como usuario, quiero iniciar, pausar, cambiar de hábito y completar automáticamente un `Cronómetro` (incluyendo sincronización entre pestañas) sin que se disparen ni se pierdan cancelaciones de la `Alarma del Cronómetro`, para confiar en el conteo de tiempo.
36. Como mantenedor, quiero que el módulo del `Cronómetro` exporte únicamente los seis símbolos que realmente cruzan su seam hacia la app y mantenga privados los helpers de cálculo, para que su interfaz refleje su superficie real de uso.
37. Como mantenedor, quiero eliminar la variable global mutable `handledStartedAt` del módulo de Cronómetro y reemplazarla por una distinción explícita entre cancelación local y evento externo de storage, para garantizar aislamiento entre tests y múltiples adapters de `TimerEffects` (ADR 0029).

## Implementation Decisions

### 1. Workspace de Notebook y mutaciones de Note
- Agregar en el módulo de API de Notes las mutaciones encapsuladas para renombrar una Note (lectura/escritura atómica + notificación de escritura externa hacia el `Borrador de nota`) y para crear una nota fantasma con título inicial y sembrado inmediato de cache (ADR 0008).
- Eliminar el contador `editorKey` en la pantalla de Notebook y apoyarse en el seam existente de refresco externo del `Borrador de nota` (ADR 0015 y ADR 0021).
- Mover `useNotebookFieldSuggestions` al módulo de API de Notebooks para cortar la importación cruzada entre dos módulos de UI.
- Unificar el estado de búsqueda/filtrado de notas y el recorrido `alt+j`/`alt+k` en un único seam de workspace del Notebook, eliminando la mutación del ref `visibleIds` desde el efecto de `NoteIndex`.
- Plegar el módulo `PanelControls` (un solo llamador) dentro del chrome lateral de escritorio de la pantalla de Notebook.

### 2. Módulo consolidado de imágenes del Editor
- Agrupar bajo un único sub-módulo de imágenes del Editor (siguiendo la estructura de los módulos profundos de bloques e íconos) la extensión Tiptap `EditorImage` (con `ImageView` y drag-resize internos), el overlay autocontenido `ImageLightbox` y el helper compartido `uploadNoteImageWithToast`.
- La interfaz de `ImageLightbox` acepta `{ editor, host }` igual que el resto de overlays del Editor, gestiona internamente su estado de apertura/índice/lista de imágenes, registra un único listener delegado de click sobre `host` (eliminando el duplicado entre `handleClickOn` y el listener DOM) y expone una verificación ligera de estado abierto para preservar intacta la cadena explícita de precedencia de `Escape` del Editor.
- Mantener `uploadNoteImageWithToast` como único punto compartido entre el pegado de portapapeles del Editor y el `Menú slash`.

### 3. Registro canónico de tipos de bloque del Editor
- Crear un único módulo descriptor de tipos de bloque dentro del paquete de bloques del Editor que centralice para cada tipo su identificador, etiqueta en español, palabras clave de búsqueda, ícono, predicado `isActive`, guarda `can` y comando de conversión Tiptap.
- Derivar el mapa de etiquetas (`blockLabel`) directamente desde ese registro, eliminando el cuarto mapa duplicado.
- Proyectar `Bubble de formato` (conservando su caso especial de ecuación inline sobre texto seleccionado), `Handle de bloque` (incluyendo la barra y sheet táctil) y `Menú slash` (anteponiendo el borrado del rango `/...` y agregando los ítems de solo inserción como divisor, tabla e imagen) desde la misma lista canónica.
- Resolver la deriva actual incorporando `Lista numerada` y alineando etiquetas y disponibilidad de `Desplegable` y `Callout` conforme a `CONTEXT.md` y ADR 0019.

### 4. Host único de zoom fullscreen de Habit y overlay de Shell
- Elevar `HabitZoom` a un controlador/host único a nivel de Shell (análogo a `HabitTimerHost`), con una función de apertura por `habitId` para que tarjeta, fila de lista y mini-cronómetro eliminen sus copias locales de estado y el pasaje de seis props.
- El host de zoom deriva en vivo los datos del hábito, el total y el estado del cronómetro desde los seams existentes de Hábitos y gestiona `Fullscreen` y `WakeLock` en un solo lugar.
- Consolidar la lógica compartida de presentación y acciones entre tarjeta y fila de lista de Habit, absorbiendo el módulo pass-through de ocho props (`HabitTileActions`) para que ambas vistas sean variantes de layout sobre un mismo núcleo.
- Enrutar los disparadores "Todos" y "Nuevo" de la tira de hábitos al overlay único `HabitsDialog` montado en el Shell, eliminando el montaje duplicado.

### 5. Controlador de persistencia del editor de Skill
- Extraer un módulo controlador `useSkillEditor` que encapsule la cola serializada de guardado, el mapa de ids de cliente, la traducción de errores de persistencia, la invalidación de cache y las transiciones entre Skill integrado, override personalizado y restauración de fábrica sobre el seam `Store.skills` (respetando exactamente el contrato de ADR 0028).
- Mantener la UI de configuración de Skills (`SkillsSettings`, `SkillNote`, `SkillIndex`) como presentación delgada sobre ese controlador; eliminar la prop muerta `leading` y el doble enganche de `focusPrompt` (absorbiendo el micro-módulo de 14 líneas).
- Reutilizar la detección estándar de overlays abiertos para `Escape` en lugar de duplicar selectores DOM de popovers/menús.

### 6. Módulo profundo de backup e inspección de almacenamiento
- Extraer un módulo independiente de UI para backup e inspección de almacenamiento con dos operaciones principales: generación de respaldo JSON completo (recibiendo `Store` y callback de progreso, con hidratación concurrente de notas y manejo de errores garantizado) e inspección de uso de `Storage` por categorías (recibiendo `Storage`).
- En la UI de exportación, envolver toda la operación async en `try/catch/finally` para restaurar siempre el estado de reposo y mostrar un toast de error si falla la lectura del snapshot o de cualquier nota.
- Centralizar las reglas de clasificación de claves de almacenamiento en el módulo de inspección (referenciando las constantes de clave donde existan para evitar deriva silenciosa), manteniendo ADR 0011 y ADR 0018.

### 7. Módulo de hilo de Chat del Agente y selector de modelos de Proveedor
- Extraer un módulo cohesivo de hilo de Chat que absorba el renderizado de turnos (`Thread`, `TurnFeedback`, `LiveResponse`, `UndoTurn`) junto con los seis módulos hoja de un solo llamador (`describe-error`, `tool-results`, `user-message`, `error-line`, `reasoning-block`, `tool-block`), dejando el panel del Agente enfocado en la orquestación de sesión y superficie y preservando el seam lazy de ADR 0027.
- Incorporar la lógica de filtrado de modelos dentro del módulo del selector de modelos de Proveedor y eliminar el archivo auxiliar de un solo llamador.

### 8. Estrechamiento de la interfaz del Cronómetro
- Reducir la interfaz exportada del módulo del Cronómetro a los seis símbolos usados por la app (`HabitTimerHost`, `useHabitTimer`, `formatClock`, `TimerEffects`, `TimerEffectsContext` y `webTimerEffects`), privatizando los nueve helpers internos de cálculo y lectura.
- Reemplazar la variable global de módulo `handledStartedAt` por una señal explícita que distinga una cancelación disparada en la misma pestaña (toggle o auto-finish) de una cancelación recibida vía `StorageEvent` desde otra pestaña, garantizando que `TimerEffects.onCancel` no se duplique ni dependa de estado global compartido (ADR 0029).

## Testing Decisions

### Qué constituye un buen test
- Los tests ejercitan exclusivamente comportamiento observable a través del seam público más alto posible (`Store` con `localStore`, instancias reales de Tiptap/`Editor`, `HabitTimerHost` + `TimerEffects`, o la interfaz pública del módulo), nunca detalles privados ni helpers internos re-exportados solo para testear.
- Cuando un módulo se profundiza o absorbe helpers previamente testeados por separado, se **reemplazan** los tests de helpers privados por tests de comportamiento en la interfaz resultante (no se apilan capas redundantes).
- Cuando dos superficies deben coincidir (por ejemplo, etiquetas/conversiones entre `Bubble de formato`, `Handle de bloque` y `Menú slash`, o apertura de `HabitZoom` desde tarjeta, lista y mini-cronómetro), esa paridad lleva un test dedicado.

### Módulos a testear y seams
- **Notebook workspace y Notes:** tests de integración a través de `renderApp` + `localStore` cubriendo renombrado de la Note activa sin remontaje, creación de nota fantasma con sembrado de cache, filtrado + navegación `alt+j`/`alt+k` y sugerencias de campos en encabezado y tarjeta.
- **Imágenes del Editor y lightbox:** tests sobre `Editor` real cubriendo click único para abrir lightbox, `Escape` con precedencia intacta, redimensionado y un test nuevo para `uploadNoteImageWithToast` contra un adapter de `Store` (éxito y fallo con toast).
- **Registro de tipos de bloque:** tests contra una instancia real de Tiptap verificando que `Bubble de formato`, `Handle de bloque` y `Menú slash` proyectan del mismo registro, comparten etiquetas canónicas y ejecutan las conversiones esperadas (incluyendo `Lista numerada`, `Desplegable` y `Callout`).
- **HabitZoom y overlay único:** tests de integración vía `renderApp` + `localStore` abriendo `HabitZoom` desde tarjeta, lista y mini-cronómetro (mockeando únicamente `Fullscreen` y `WakeLock` en el borde DOM) y verificando que "Todos"/"Nuevo" abren el único `HabitsDialog` del Shell.
- **Editor de Skill:** tests sobre `useSkillEditor` contra `localStore` y un adapter fake de `Store.skills` cubriendo serialización de guardados concurrentes, asignación de id al crear, override de Skill integrado, restauración de fábrica y reporte de errores.
- **Backup e inspección de almacenamiento:** tests directos sobre el módulo de backup/inspección contra `localStore` (y un adapter de `Store` que falla en una nota) + `Storage` cubriendo progreso, integridad JSON, conteo por categoría y un test en `ExportPage` verificando que ante error el botón se desbloquea y muestra error.
- **Hilo de Chat y modelos de Proveedor:** tests de regresión sobre el hilo de Chat consolidado y tests nuevos en la interfaz de `ProviderModels` cubriendo filtrado, navegación por flechas, selección masiva indeterminada y creación de modelo manual con `Enter`.
- **Cronómetro:** tests en el seam `HabitTimerHost` + `useHabitTimer` + `TimerEffects` cubriendo avance, pausa, auto-finish, cambio de hábito, sincronización por `StorageEvent` y ausencia de doble `onCancel`, reemplazando los tests de helpers privados.

### Arte previo en el codebase
- Tests de integración con `renderApp` y `localStore` ya usados en las suites de Notebooks, Habits, Settings y CommandPalette.
- Tests de precedencia de `Escape` y lightbox sobre Tiptap real en las suites del Editor.
- Tests del seam `TimerEffects` en la suite de Cronómetro de Hábitos.
- Tests de arquitectura que validan restricciones de importación y seams globales.

## Out of Scope

- Cambios de esquema en Supabase o nuevas migraciones SQL (el schema en `CONTEXT.md` permanece congelado).
- Rediseños visuales, nuevos tipos de bloque no existentes o nuevas funcionalidades fuera de los ocho candidatos de profundización.
- Refactorización del gráfico de contribución de hábitos (`HabitGraph`) y la unificación del `Sidebar` de escritorio con `MobileDrawer` (quedan fuera de este pase para mantener el alcance acotado y enfocado).
- Limpieza de archivos no trackeados fuera de los módulos tocados (p. ej. copias temporales antiguas en el árbol de trabajo).

## Further Notes

- Todos los cambios respetan las decisiones cerradas en `CONTEXT.md` y los ADRs vigentes (en particular ADR 0008, ADR 0011, ADR 0015, ADR 0018, ADR 0019, ADR 0021, ADR 0023, ADR 0027, ADR 0028 y ADR 0029).
- Como en `architecture-review-3`, cada candidato puede descomponerse en un ticket independiente bajo `.scratch/architecture-review-4/issues/` con checkboxes verificables contra su propio diff antes de marcarse como `resolved`.

## Critique

Verdict: **REVISE**

1. **[high] Correctness / Risk** — `issues/01-notebook-workspace-seam.md` ("usando el mecanismo de escritura externa… sin remontar el editor") vs `src/notes/notes.api.ts:95-113`, `src/notes/note-body.tsx:125-129`, `src/core/lib/snapshot.ts:28-33` — `onExternalWrite` bumps `rev` (still remounting `<Editor key={`${note.id}:${rev}`} />`), runs `clearTimeout(timer.current)` (silently dropping unsaved <800 ms body edits), overwrites `content` from a stale `store.note()` read on rename, and broadcasts globally to all open drafts (e.g. `NoteDialog`) → Use partial `store.save("notes", { id, title })` plus a targeted `(noteId, title)` sync event that updates only `title`/`latest.current.title` without clearing body timers or bumping `rev`, and add a <800 ms edit+rename integration test.
2. **[high] Correctness / Simplicity / Risk** — `issues/03-unified-block-type-registry.md` vs `CONTEXT.md`, `src/core/components/bubble-menu.tsx:134-151`, `src/core/components/blocks/block-menu.tsx:96-128`, `src/core/components/slash-menu.tsx:96-130`, `src/core/components/desplegable.ts:22-26` — Unifying all 3 surfaces into one descriptor ignores incompatible semantics (`Ecuación` is `inlineMath` vs empty `blockMath` vs node-replacing `blockMath`; `Callout` has 3 kinds in Slash vs 1 in BlockMenu; `rangeOf(t)` fails on containers; `wrapIn(callout)` nests callouts; `setDesplegable` returns `void` and clicks DOM at cursor) and contradicts `CONTEXT.md` ("Bubble de formato: Solo formato inline") → Reconcile `CONTEXT.md` + define canonical Spanish labels, scope the shared registry to convertible blocks + label map while keeping `SlashMenu` keywords/3 Callout kinds/insert-only items and per-surface `Ecuación` local, and require target-aware `can(editor, target)` and unwrap-safe commands.
3. **[high] Risk / Correctness** — `issues/05-skill-editor-persistence-module.md` ("reutiliza la lógica estándar de overlays abiertos") vs `src/core/lib/hooks/use-safe-hotkeys.ts:4-16`, `src/agent/skills-settings.tsx:99-107` — The only shared helper `isOverlayOpen()` checks `[role="dialog"][data-state="open"]` (always `true` inside Settings `<Dialog>`, so `Escape` will close the whole Settings dialog instead of exiting fullscreen Skill editor) and omits `[role="menu"],[role="listbox"]` → Explicitly forbid `isOverlayOpen()`, keep/extract a floating-menu selector helper (`[data-slot="popover-content"],[role="menu"],[role="listbox"]`), and test `SkillsSettings` mounted inside a real `<Dialog>`.
4. **[high] Correctness / Risk** — `issues/05-skill-editor-persistence-module.md` ("se elimina la prop muerta `leading`") vs `src/agent/skills-settings.tsx:144-160`, `src/agent/skill-note.tsx:104-109` — `leading={<span />}` is not dead: it suppresses the `Skill · …` eyebrow fallback behind the `position: absolute` `Ajustes` button and keeps `SkillMenu` right-aligned via `justify-between` → Drop the "dead prop" claim; either keep `leading` or specify removing the eyebrow fallback and switching `justify-between` to `justify-end` in `SkillNote`.
5. **[high] Correctness / Risk** — All 8 issues (`Blocked by: None`) vs `issues/06-data-backup-storage-module.md`, `issues/08-habit-timer-narrow-interface.md`, `src/habits/habit-timer.ts:21`, `src/core/components/slash-menu.tsx`, `src/habits/habit-tiles-timer.test.tsx` — Issue 06 asks to import shared storage key constants while Issue 08 privatizes `TIMER_KEY` (compile break), and parallel agents will collide on `slash-menu.tsx` (02 ↔ 03) and `habit-tiles-timer.test.tsx` (04 ↔ 08) → Add `Blocked by` sequencing (`02 → 03`, `04 ↔ 08`) and resolve `TIMER_KEY` (keep exported, move to a shared keys file, or keep `bita-timer` as a prefix rule in `inspectStorage`).
6. **[high] Simplicity / Risk** — `issues/04-habit-zoom-host-and-overlay.md` vs `src/habits/habit-tiles.tsx`, `src/habits/habit-list.tsx`, `src/habits/habit-tile-actions.tsx:13-101`, `src/app.tsx:188-265` — `HabitTileActions` is a real shared 3-control bar + `HabitDots` (not a pass-through), merging 452-line `HabitTile` with 119-line `HabitListRow` creates a ~550-line conditional god-file, and mounting `HabitZoomHost` outside `ShellOverlay` breaks the single-modal Shell invariant (`⌘K`/`⌘,` open over `HabitZoom`) → Keep `HabitTile`, `HabitListRow`, and `HabitTileActions` separate (narrowing props), and host `HabitZoom` inside `ShellOverlay`'s exclusive overlay union.
7. **[medium] Simplicity** — `issues/05-skill-editor-persistence-module.md` & `issues/06-data-backup-storage-module.md` vs `src/agent/skills-settings.tsx` (178 lines, already tested standalone in `src/agent/skills-settings.test.tsx:19-27`) & `src/settings/data.tsx` (220 lines; 32 lines of single-caller logic) — Extracting new modules/hooks for small single-caller files adds churn for a 5-line `try/catch` bugfix and localized cleanups → Co-locate `exportBackup`/`inspectStorage` in `src/settings/data.tsx` and consider keeping Skill persistence in `skills-settings.tsx` unless a second caller is planned.
8. **[medium] Correctness / Risk** — `issues/04-habit-zoom-host-and-overlay.md` & `spec.md` ("`HabitZoom` (que hoy tiene cero tests)") vs `src/habits/habit-zoom.tsx:32-43`, `src/core/lib/hooks/use-focus-mode.ts:27-33`, `src/habits/habit-tiles-timer.test.tsx:335-375` — `HabitZoom` already has tests, leaks `WakeLockSentinel` if closed before `request("screen")` resolves, clobbers Focus Mode (`?focus=1`) via unconditional `document.exitFullscreen()`, lacks a deleted-habit guard, and moving it to `Shell` breaks standalone `<HabitTiles />` tests → Fix the baseline claim, require a `cancelled` WakeLock guard, track whether zoom entered fullscreen before exiting, auto-close if the habit disappears, and plan standalone test updates.
9. **[medium] Correctness** — `issues/01-notebook-workspace-seam.md` vs `src/notebooks/notebook.tsx:147-160`, `src/notebooks/note-index.tsx:141`, `src/notebooks/notebook-create-note.test.tsx:9` — Passing only an initial title to ghost creation drops mid-INSERT keystrokes, `const first = !ghost.current` allows duplicate notes on clear+retype, `note-index.tsx:141` still calls `store.note()` directly, and dropping the `SELECT_MS = 1000` test loses the ADR 0008 guard → Require an `inFlight` ref + latest-title buffer seeding both `["note", id]` and `snap.notes`, route `note-index.tsx:141` through Notes API, and retain a slow-SELECT ADR 0008 test.
10. **[medium] Correctness / Risk** — `issues/08-habit-timer-narrow-interface.md` vs `src/habits/habit-timer.ts:71,183-196`, `src/habits/habit-timer.test.ts:92-96` — `StorageEvent`-only cancel misses `e.key === null` (`localStorage.clear()`), risks spurious `onCancel()` on cross-tab start while idle, and rewriting 96 lines of fast pure unit tests (including public `webTimerEffects.onFinish`) through React hosts adds DOM churn → Guard on `(e.key === TIMER_KEY || e.key === null)` with a previously-active timer, add tests for `key === null`, cross-tab start while idle, and dual `HabitTimerHost` instances, and preserve `habit-timer.test.ts` + `webTimerEffects.onFinish` coverage.
11. **[medium] Correctness / Risk** — `issues/02-editor-images-module.md` vs `src/core/components/editor.tsx:305,384`, `src/core/components/upload-note-image.ts:7` — 3-export limit conflicts with exposing an Escape open-check (and a module-global boolean would leak across dual `Editor` instances), `uploadNoteImageWithToast` has no `Store` param for adapter testing, and 4 existing unit test files import symbols being privatized → Specify stateless `[data-slot="lightbox-content"][data-state="open"]` check (no module global), specify `store` injection for `uploadNoteImageWithToast`, and list retiring/migrating the 4 impacted test files.
12. **[medium] Correctness / Risk** — `issues/06-data-backup-storage-module.md` ("recuperación de error parcial") vs `src/settings/data.tsx:100,167-200` — "recuperación de error parcial" can be misread as emitting a truncated JSON backup, progress `n` is never reset to `[0, 0]` on error/retry, `storage.key(i)!` can be `null`, and no checkbox locks the backup JSON top-level schema → Clarify `exportBackup` aborts/rejects on any error (never downloads partial JSON), reset `n` to `[0, 0]` on start/finally, guard `storage.key(i) === null`, and assert exact top-level JSON keys.
13. **[medium] Correctness** — `issues/05-skill-editor-persistence-module.md` vs `src/agent/skill-note.tsx:94-101`, `src/agent/skills-settings.tsx:53,82,130,172` — Failed `store.skills.save` leaves footer status stuck on `"guardando…"`, `` `new-${Date.now()}` `` collides within 1 ms / fake timers, and `store.skills` is a module singleton with no injection seam → Track per-key save error state to clear `"guardando…"`, use `crypto.randomUUID()` (or counter), and accept optional `skillsStore?: Store["skills"]`.
14. **[low] Simplicity / Correctness** — `issues/01-notebook-workspace-seam.md` & `issues/07-agent-chat-thread-and-provider-models.md` vs `src/notebooks/panel-controls.tsx`, `src/agent/filter-models.ts`, `src/agent/provider-models.tsx:189,249` — Inlining 62-line `PanelControls` into 388-line `notebook.tsx` and 32-line `filter-models.ts` into 316-line `provider-models.tsx` adds file bloat without deepening seams; User Story 32 overstates `Enter` (only creates a custom ID when `shown.length === 0`) → Drop both inlinings, clarify `Enter` only triggers on zero matches, and list retiring the 4 impacted agent leaf test files.
