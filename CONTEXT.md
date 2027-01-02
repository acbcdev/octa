# CONTEXT — octa

**Second brain** personal: el usuario toma notas en notebooks (cursos, libros, escritura propia —
antes en Notion) y necesita trackear progreso, repasar a diario y sentir la interfaz **rápida**
(shortcuts, poco mouse). **Hoy un solo usuario**; la dirección es abrirlo a otros algún día, sin
construir nada para eso hasta que exista un segundo usuario real (grill web-metrics, 2026-10-25).

Este archivo es la fuente de verdad del dominio. Los agentes deben usar **este vocabulario**
(no sinónimos) en títulos de issues, tests, nombres de módulos y refactors.

## Problema que resuelve

Notion sirve para **escribir**, pero no para:

- Trackear cuándo empezó un notebook, cuánto tardó, cuál está pausado/abandonado.
- Contar repasos por nota (hoy se lleva a mano).
- Tener una cola de "qué leo hoy" (hábito: 2–3 notas/día).
- Sentirse rápido — Notion es mucho mouse, pocos shortcuts.

## Escala (define las decisiones técnicas)

- **59 notebooks × ~25 notas ≈ 1.500 notas.** Crecimiento lento: una nota por clase.
- **Los datos son CHICOS.** Sin FTS, sin scoring, sin índices exóticos. Cualquier propuesta que
  asuma volumen grande está mal calibrada para este proyecto.

## Stack (cerrado)

Vite + React + **Tiptap** (editor WYSIWYG, licencia MIT) + **Supabase** (Postgres + Auth + RLS)
→ SPA instalable (manifest, sin service worker: ADR 0031) en **Cloudflare Workers** (solo assets), empaquetada con **Capacitor** para Android (ADR 0029). Hosting y DB $0; el **Agente** BYOK corre 100% en el browser y llama directo al **Proveedor** del usuario con su key (en `localStorage`), sin pagar tokens. La Edge Function `generate-flashcards` se borró junto con las flashcards (2026-11-17), ver `docs/adr/0027-agente-byok-en-el-cliente.md`. Dos excepciones server-side en Supabase Edge Functions: el **MCP remoto** con OAuth 2.1 nativo (ADR 0030) y `market`, que trae precios y resultados de empresas (ADR 0033).

Terceros que reciben datos: **Sentry**, solo errores (sin Replay, sin PII), y **Cloudflare Web
Analytics** (vitals, sin cookies, vía snippet JS). Analytics de uso (PostHog o similar) recién con un segundo
usuario real.

Al agregar un Activo, **Yahoo Finance** recibe lo que se escribe en el buscador (desde la función `market`, sin
datos del usuario) y **Parqet** sirve los logos directo al navegador: ve la IP y los símbolos que se muestran.

Nivel medio (ver `docs/adr/0005-frontend-stack.md`):

- **Routing:** React Router · **Data/estado servidor:** TanStack Query · **Styling:** Tailwind +
  Radix vía **shadcn/ui** · **Manifest:** `public/manifest.webmanifest` · **Testing:** Vitest · **pm:** pnpm.
- **Acceso a datos:** el seam **`Store`** (`src/core/store/`) — seis métodos: `snapshot`, `note`,
  `save`, `softDelete`, `uploadCourseIcon`. Dos adapters detrás:
  `supabaseStore` (default, `supabase-js` + tipos generados) y `localStore` (todo en el
  navegador). Ninguna pantalla importa `supabase-js`. **Sin ORM** (ADR 0006) — `Store` no genera
  SQL ni mapea entidades. Ver ADR 0011.
- **Derivación:** funciones puras sobre el `Snapshot`, compartidas por los dos adapters:
  `src/core/store/derive.ts`, las de Inversiones (Posición, ganancia, portafolio) en
  `src/investments/` y las de Gastos (saldo, total del mes) en `src/expenses/`. Las pantallas no piden tablas: piden hechos derivados.
- **Tokens + "monocromo + una señal"** (ADR 0023), sin Storybook. Las guías visuales viven en `docs/ui-principles.md`
  (keyboard-first, nota grande, chrome mínimo).

Notas de licencia/tier:

- **Supabase free tier:** 500MB DB (sobra 100× para ~1.500 notas markdown), 50k MAU. Se pausa a
  los 7 días sin actividad — no-issue en una app de uso diario.
- **Tiptap:** el editor es MIT y gratis para siempre. Tiptap Cloud (colaboración, comentarios, AI,
  hosting) es lo pago — **nada de eso se usa acá**.

## Glosario

| Término | Definición |
| --- | --- |
| **Notebook** | El contenedor de notas (ex-**Course**, ADR 0014): un curso, un libro, un cuaderno de escritura — lo que venga. La diferencia vive en `area` (texto libre), **no** hay campo `kind`. Tiene `status` (`active` / `paused` / `done`), `started_at`, `finished_at`. No decir "curso" para el contenedor. |
| **Note** | Una nota dentro de un notebook. `content` es el documento Tiptap. `position` la ordena. |
| **Borrador de nota** | El estado local de edición de una nota: título + doc Tiptap, con autosave debounced de 800 ms. **Un solo módulo**: `useNoteDraft` (`src/notes/notes.api.ts`) sirve a la pantalla Nota y al dialog de Repaso — el draft local es la autoridad y el reset keyea al `id` de la nota (ADR 0015). El título es siempre editable en ambas superficies. La vista de edición (título + editor + paste) es un solo componente, `NoteBody`; las superficies solo ponen el chrome. No decir "autosave del diálogo" como cosa separada: es el mismo Borrador (ADR 0021). |
| **read_log** | Registro histórico de cada repaso: una fila `(note_id, read_at)` por lectura. **Nunca se borra.** |
| **Progreso derivado** | `notas leídas / total del notebook`. No se guarda: sale de `COUNT(*)` sobre `read_log`. |
| **read_count** | Cuántas veces se repasó una nota. Derivado de `read_log`. |
| **Racha / leídas hoy** | `leídas hoy` = repasos de hoy en `read_log`. **Meta de lectura** = un hábito `good count/day` con `tracks = 'reads'` (migración 0014, uno por usuario): sus filas NO van a `habit_log`, se derivan de `read_log` (un día = notas leídas), así entra en el Cumplimiento diario y la racha 🔥 es la del hábito — un día cuenta sólo si llegó a la meta. Target vivo (cambiarla re-puntúa días viejos, aceptado). No aparece en la tira de hábitos; se configura en Ajustes, y sin meta Hoy la pide (onboarding). |
| **Cola de repaso** | `derive.reviewQueue(snapshot)` — **todas** las notas vivas de notebooks vivos, las más viejas primero, `nulls first` (nunca-leídas primero, por `created_at`). El `status` del notebook **no** filtra: `active`, `paused` y `done` entran igual. Una nota sin notebook (`notebook_id` null) **no** entra. Devuelve **refs sin `content`**: el cuerpo lo pide Repaso con `store.note(id)`, de a una. La cola se **congela** completa en el cliente al montar —marcar leído invalida el snapshot, y sin congelarlo se reordenaría abajo del usuario—; salir y volver a Repaso deriva una nueva. `←`/`→` se mueven adentro de la cola congelada sin pegarle al store. Su recorrido y freeze los **ownéa la Sesión de repaso** (`src/review/review-session.ts`). La RPC `review_queue()` sigue en la DB **sin llamador** (ADR 0011). |
| **Sesión de repaso** | La máquina que **recorre** la Cola de repaso dentro de la pantalla Repaso, una nota a la vez y sin tope (Cola one-by-one, ADR 0025). Estado efímero: ítem actual, posición `i / vistas` (vacía mientras sólo se vio una), `marked` (ya calificada), queue congelada, `index` y el máximo alcanzado (`vistas = max + 1`; `←` no lo achica, el prefetch no cuenta). Vive en `src/review/review-session.ts` como deep module; hook `useReviewSession` que wirea `Snapshot`, `store.save` y el prefetch de la siguiente con `useNote`. Expone `item · position · done · marked · revealed · reads · reveal() · mark(grade?) · advance(grade?) · next() · prev()` — `advance` es marcar-leído-y-siguiente en una operación (ADR 0020). `done` sólo cuando se agota la cola congelada: fin "Repasaste todo", sin "Cargar más". `dialogOpen`/`confirmingDelete` **no** son sesión: quedan en el render (ADR 0020). |
| **Cola one-by-one** | Construido (grill 2026-10-16, ADR 0025), reemplaza al batch de 3: la Sesión congela **toda** la Cola de repaso al entrar y la recorre una nota a la vez, **sin tope y sin pantalla de "batch terminado"** — el usuario corta cuando quiere; la pantalla de fin sólo aparece si se agotan todas las notas. Cada nota se pide de a una con su contenido; la card pinta título y extracto desde la nota completa, juntos, y mientras la nueva no llega queda la card anterior entera . Prefetch de **una** adelante. Posición `i / vistas`, oculta mientras sólo se vio una; `←` vuelve a las anteriores (desde cache). Orden: el mismo de la Cola de repaso, **sin intercalado** de notebooks. Descartado: la RPC `review_queue(exclude_notebook_id, exclude_note_ids)` — el orden ya se deriva del Snapshot en el cliente. `DAILY_GOAL` sigue como métrica, no corta el flujo. |
| **Presupuesto de llamadas** | Toda la app se sirve de **una** lectura: `store.snapshot()`. Repaso suma **una por nota servida** (`store.note(id)`), con la siguiente pedida por adelantado (prefetch de una). `←` no llama: la nota ya está en cache; `→` usa la precargada. Marcar leído escribe en `read_log` e invalida el snapshot — la cola no se reordena porque está congelada, no porque no se refetchee. |
| **% de retención** | `correctos / autoevaluaciones` del notebook, derivado de `read_log.grade` — no se guarda (ADR 0003). Ya no se muestra: el sidebar del notebook (rediseño "Octa") muestra `% repasado`. `retention()` de `derive.ts` queda disponible. |
| **Soft delete** | Borrado lógico vía `deleted_at`. La app **nunca** hace `DELETE`. Toda query filtra `deleted_at is null`. |
| **flag `imported`** | Marca notas/notebooks migrados de Notion cuyas fechas son estimadas (`created_time` como aprox. de `started_at`). |
| **Habit** | Un hábito. `kind` good/bad, `metric` check/count/time, y `target` + `period` = la frecuencia ("3 por semana"). `days` es aparte. |
| **Agente** | El chat AI que opera la app entera: razona y ejecuta operaciones sobre cualquier módulo (notebooks, notas, hábitos, y los que vengan). Lo que escribe queda como **Borrador del Agente** hasta que el usuario lo acepta, según el **nivel de aprobación** (Preguntar siempre, por defecto / Omitir aprobaciones); lo aplicado se puede **deshacer dentro de la sesión** (recargar lo pierde). No decir "sidebar AI": eso es una superficie, no la feature. |
| **Resumen de widget** | JSON de solo lectura que la app deriva del `Snapshot` (`buildWidgetSummary`, compone `derive.ts`) y deja en storage compartido para los widgets nativos, uno por módulo (Hábitos, Stats, Repaso, Notebooks). Lleva su `day`: si no es hoy, los widgets con números del día muestran "abrí la app"; Notebooks no depende del día y sigue mostrando lo último. No es el `Snapshot` del Store ni fuente de verdad (ADR 0029). |
| **Borrador del Agente** | Un cambio que el **Agente** propuso y todavía no se aplicó: vive solo en memoria sobre los datos y se ve marcado como borrador. Aceptarlo lo escribe; descartarlo lo borra. Recargar lo pierde. |
| **Propuesta** | Todo lo que el **Agente** cambia en un turno, como una sola unidad: se aprueba o se descarta entera y, ya aplicada, se deshace entera (de a una, la última primero). Sus cambios son los **Borradores del Agente** hasta que se aprueba. Enviar otro mensaje, cambiar de Chat o recargar sin aprobar la descarta. |
| **Nivel de aprobación** | Cuánto pregunta el **Agente** antes de aplicar: *Preguntar siempre* (todo es Borrador del Agente) u *Omitir aprobaciones* (aplica directo, salvo los borrados: siempre piden). |
| **Acción AI** | Operación AI puntual **sin conversación** sobre lo seleccionado (explicar, resumir). One-shot, no ejecuta operaciones sobre los datos. Comparte el núcleo AI con el Agente pero no es el Agente. La primera son las **Habilidades** inline (menú del bloque): sobre uno o varios bloques de texto, el usuario elige un preset (mejorar redacción, revisar, acortar, traducir) y la IA devuelve una propuesta que se ve en el lugar como diff y solo se escribe al aceptarla. El prompt libre no es una Acción AI: es el **Agente**. |
| **Proveedor** | El servicio de modelos que el usuario configura para el Agente y las Acciones AI: Anthropic, OpenAI, un modelo local, etc., con **su propia** key y el modelo elegido (estilo Zed). La app no trae proveedor propio ni paga tokens. |
| **Chat** | Un hilo de conversación con el **Agente**. Se guarda solo en este dispositivo (no sigue al usuario como los datos) y conserva los mensajes, no el undo ni la **Propuesta** pendiente. Tiene su propia URL. Cambiar de modelo conserva el hilo actual. |
| **Skill** | Instrucción con nombre (nombre, descripción, prompt) que el usuario invoca en el composer del **Agente** con `/nombre`. Viene con unos por defecto; el usuario los edita y crea los suyos en los ajustes de AI. No es una **Acción AI** (esa no tiene conversación) ni una nota. |
| **MCP remoto** | Endpoint HTTP externo (Streamable HTTP) de octa para clientes MCP (Claude Code, Claude Desktop, Cursor, etc.), autenticado con OAuth 2.1 de Supabase + RLS. Reemplazó al script `stdio` local y no usa `service_role`. Ver ADR 0030. |
| **Agent Skill externo** | Archivo `SKILL.md` versionado bajo `skills/` en el repo (separado de `.agents/skills/` que es tooling local gitignored) para guiar a agentes/clientes externos que usan el **MCP remoto** (p. ej. exigir confirmación antes de escribir). No es un **Skill** del chat (tabla `skills`, ADR 0028) ni una **Acción AI**. |
| **habit_log** | Una fila por hábito **por día**, con `amount` (cuánto) y `target` (la meta que regía ese día). Registrar es un **upsert**, no un insert. |
| **`target` congelado** | La meta guardada en la fila del log. Es lo que hace que cambiar la meta no reescriba las rachas viejas (ADR 0009). |
| **`days` (hábito)** | Los días en que se _planea_ hacerlo (`{1,3,5}`). **Plan, no regla**: no entra en ningún cálculo ni decide cuándo suena el Recordatorio diario, y el form siempre lo guarda `null`. Un hábito de días fijos se modela como cupo (`count 3/week`). |
| **Cumplimiento** | Un hábito `good` cumple al llegar al target (piso); uno `bad`, mientras no lo pase (techo). |
| **Cumplimiento diario** | Las barras del header de Hoy (14 días). Por día, sobre los hábitos vivos ese día (`created_at <= día`): **altura** = promedio ponderado de progreso — `good` aporta `min(acumulado / esperado, 1)` (en `day` esperado = target; en semana/mes, el ritmo `target × fracción del período transcurrida`), `bad` binario con `meets()`; peso `day 1 · week 0.5 · month 0.25` (ADR 0026). Target congelado de la fila más nueva del período, si no la meta viva. **Verde** solo si todos los `period:day` cumplieron. Derivado, no se guarda. Un hábito borrado sale del Snapshot y re-calcula su historia (aceptado). Incluye la Meta de lectura. |
| **Racha de hábito** | Períodos consecutivos cumplidos, **estricta**: un período cerrado parcial rompe; sólo el período en curso de un `good` no corta. No confundir con la racha de `read_log`, que son días con repaso. |
| **Serie de hábito** | La muestra de celdas que `deriveHabit` deriva, **en el período del hábito** (`SERIES`: 7 días / 5 semanas / 4 meses, ADR 0013). Alimenta los dots del tile y el panel de hover. No confundir con la Historia de hábito. La DB sigue guardando por día (ADR 0009): agregar por período es derivación, no almacenamiento. |
| **Historia de hábito** | Las celdas de las **53 semanas que terminan hoy**, en el período del hábito (`habitHistory`): días desde el lunes de hace 52 semanas, 53 semanas, o los meses que toca ese rango. Misma regla de target que la Serie (cerrada = congelado, actual = meta viva) y cada celda sabe si es anterior a `created_at`. Alimenta el contribution graph del HabitsDialog, que lo muestra por año (53 semanas cubren siempre desde el 1 de enero). Derivado, no se guarda. |
| **Cronómetro (Timer)** | El contador hacia arriba de los hábitos `time`. Estado efímero en `localStorage` (`{ habitId, startedAt, startedDay }`), **no dato de negocio**: el dato entra en `habit_log` al pausar. Un solo timer global a la vez; dar play en otro hábito pausa el anterior primero. El auto-finish corta al cruzar el `target` del período de `startedDay` (sólo `good`; un `bad` nunca se auto-corta). |
| **Alarma del Cronómetro** | El aviso local agendado **fuera del browser** (Capacitor, ADR 0029) para el instante en que un Cronómetro llega a su meta, así llega con la app cerrada. **Por device**, como el Cronómetro: play en el celu no pisa ni dispara la del desktop. Nace al dar play (sólo `good` por debajo de la meta, mismas guardas que el auto-finish), muere al pausar, terminar o cambiar de hábito. No es dato de negocio. No decir "push del timer" ni "notificación agendada". |
| **Notificación del Cronómetro** | La notificación fija (solo APK) que muestra el reloj mientras un Cronómetro corre, en cualquier hábito `time`, `good` o `bad`. Tiene **Pausar** y **Reanudar**: pausada desde ahí sigue visible hasta medianoche; pausar en la app la quita. Silenciosa; no confundir con la Alarma del Cronómetro, que suena al llegar a la meta. |
| **Recordatorio diario** | El aviso local, uno por día y a una hora global **por device**, de que queda algún hábito `good` de `period:day` sin cumplir (incluida la Meta de lectura). Los `bad`, semanales y mensuales no cuentan. Apagado por default. No confundir con `days` ni con la Alarma del Cronómetro (ADR 0029). |
| **Día de atribución (`startedDay`)** | El día LOCAL en que un Cronómetro **arrancó** (`dayKey(new Date(startedAt))`), congelado al `startTimer`. TODO el `elapsed` se acredita a ese día — pausar 00:19 tras arrancar 23:59 escribe en el día de ayer. Nunca se parte a medianoche, sin cap de 24h. La base del upsert es la fila de `startedDay` y el auto-finish se evalúa contra el período que lo contiene. |
| **Store** | El seam de datos (`src/core/store/`). Seis métodos, no uno por query: el adapter trae filas y las escribe, nada más. Decir **Store** y **adapter**, no "repositorio", "servicio" ni "cliente". |
| **Snapshot** | Lo que devuelve `store.snapshot()`: todas las filas VIVAS de sus tablas, con las notas **sin `content`**. Es la única query de lectura de la app — todo lo demás es un `select` sobre esto. |
| **Derivación** | Las funciones puras (`derive.ts`; las de Inversiones en `src/investments/`) que convierten un `Snapshot` en hechos del dominio (cola de repaso, página de notebooks, retención, racha, Posición). Las comparten los dos adapters: una regla, un lugar. |
| **Modo local** | El adapter que corre entero en el navegador (`localStorage`), sin cuenta y sin red. **Excluyente**, no offline-first: o Supabase o local, nunca los dos, sin sync (ADR 0011). |
| **Outline** | El rail de headings al margen derecho de una nota: ticks siempre visibles + panel de títulos al hover, marca la sección actual y salta al click. No decir "TOC", "índice" ni "minimapa". Vive en el `Editor`, así aparece en las 3 superficies que renderizan una nota (Nota standalone, Nota en curso, dialog de Repaso). Ver `docs/adr/0007-outline-desde-el-dom.md`. |
| **Menú slash** | El menú `/` del editor: elegir tipo de bloque escribiendo (`/h1`, `/tabla`…). Trigger al inicio de bloque o tras espacio; transformaciones convierten el bloque entero, inserciones parten en el cursor. Lógica de detección = `@tiptap/suggestion`; UI = `cmdk` en portal. Ver `.scratch/editor-notion-ux/spec.md` (borrado, en git `0bff194`) (historia 2). |
| **Bubble de formato** | El menú que aparece al seleccionar texto en el editor: una fila única con Habilidades (sobre selección dentro de un solo bloque), selector de conversión de bloque (proyectado desde el registro canónico de tipos de bloque compartido con `Handle de bloque` y `Menú slash`, más ecuación inline sobre el texto seleccionado) y controles de formato inline — bold, italic, strike, code, color, highlight, limpiar. Color y highlight son marks oficiales con Paleta fija de 8. Ver `.scratch/editor-notion-ux/spec.md` (borrado, en git `0bff194`) (historia 4) y ADR 0019 para el teclado. |
| **Handle de bloque** | El `+ ⋮⋮` que aparece a la izquierda del bloque hovered en el editor, en todos los niveles (ítems de lista incluidos). **Visibilidad (v2):** aparece si hovereás el bloque O el gutter a su altura (mapeo por Y), no se esconde al cruzar el gutter como hoy. `+` = línea vacía debajo (en touch, además abre el Menú slash: sin teclado a mano, ahorra tipear `/`); `⋮⋮` = drag (reordenar, con línea guía) o click → menú de bloque (Convertir a / Duplicar / Eliminar). **Selección de bloque (grill 2026-11-05):** conjunto de bloques enteros marcados con halo gris redondeado, un rect separado por bloque (nunca azul, ADR 0023). Click en `⋮⋮` selecciona el bloque y abre su menú (sobre un bloque fuera del conjunto reemplaza; dentro del conjunto lo conserva); `Mod+click` **agrega** el bloque al conjunto (no contiguo); Shift+click extiende un rango contiguo; un drag de texto que sale de su bloque se convierte en Selección de bloque (vuelve a texto si regresa al bloque de origen; no aplica dentro de tablas); el **Marquee** (rectángulo arrastrado desde zona sin texto) selecciona los bloques top-level que toca. Drag del `⋮⋮` arrastra el bloque o rango contiguo. Backspace/Delete borra, Cmd+D duplica, Cmd+C/X copia/corta bloques enteros (incluidos no contiguos), el menú opera sobre el conjunto completo (`Convertir a` deshabilitado con >1 bloque), escribir no hace nada, Esc la limpia (el siguiente Esc saca el foco); muere con un click normal en el editor. Todo el módulo vive consolidado en `src/core/editor/blocks/` (estado único en ProseMirror). En tablas hay handles equivalentes por fila (`⋮⋮`) y columna (`▾`) con su menú. Ver `.scratch/editor-notion-ux/spec.md` (borrado, en git `0bff194`) (historias 5 y 6). |
| **Desplegable** | Bloque con un título siempre visible y un cuerpo que se pliega. Plegado/abierto es estado de **vista**, no del documento: no se guarda, toda nota abre con sus desplegables cerrados. Se crea con `> ` + espacio o `/desplegable` (la cita queda solo por `/cita`). No decir "toggle" ni "acordeón". |
| **Callout** | Bloque destacado para una nota al margen, en tres tipos — nota, aviso, tip — que se distinguen **solo por el ícono** lucide (`Info` / `TriangleAlert` / `Lightbulb`, nunca emoji): sin color propio, fondo gris suave (ADR 0023). No es una cita: cita = texto de otro; callout = comentario propio. |
| **Ecuación** | LaTeX renderizado en la nota, inline (dentro de una línea) o en bloque (línea propia). Se escribe LaTeX, no hay editor visual. También cubre sub/superíndices (`H_2O`, `x^2`): no existen como formato aparte. |
| **Widget de Hoy** | Una sección de Hoy (Repaso, Hábitos, Ver luego, Suscripciones y fechas, Metas, Inversiones, Notebooks) que el usuario ordena, pone a medio ancho o quita con "Organizar" (`/?arrange=1`). El orden se guarda solo en este dispositivo (`src/review/home-layout.ts`). Sin ningún dato no se dibuja: se empieza desde la fila al comienzo de Hoy (`src/review/add-sections.tsx`). Repaso no se agrega: aparece con la primera nota de un notebook. Una sección nueva de Hoy se agrega como widget. No confundir con los widgets nativos de Android (**Resumen de widget**). |
| **Flashcard** | Una pregunta con su respuesta, en la misma card de Repaso (un cuarto, sin título propio). La genera el Agente, en la app o por MCP, desde una nota; también se escribe a mano desde "Todas". Es una fila de `notes` con `kind = 'flashcard'` (título = pregunta, contenido = respuesta, ADR 0010), pero no es una nota: no entra en la Cola de repaso, ni en un Notebook, ni suma a la Meta de lectura. Se responde en un diálogo a pantalla completa, con tres estilos (*carta*, *mazo*, *foco*): *La sabía* / *No la sabía* (`read_log.grade`). Sabida, vuelve en 1, 3, 7, 14, 30 y 60 días según cuántas veces seguidas se supo; fallada, vuelve el mismo día, al final. Cuándo vuelve se deriva (`src/flashcards/flashcards.ts`). |
| **Ver luego** | La sección de Hoy donde el usuario guarda algo para no olvidarlo: un link, un texto o una imagen. Cada cosa es un **Guardado**, *pendiente* hasta que lo marca como *visto*; los vistos no se borran. No es una nota: no entra en la Cola de repaso ni en un Notebook. Un link solo se abre en su sitio; un texto o una imagen, enteros en octa. No decir "bookmark" ni "favorito". |
| **Suscripciones y fechas** | La sección de Hoy con lo próximo que se cobra o vence. Una **Suscripción** es un cobro que se repite solo: su próximo cobro se deriva de un día de cobro y su frecuencia, y pasa solo al siguiente. Una **Fecha** (documento, seguro, garantía) no se repite: pasada, queda *vencida* hasta que el usuario le ponga el día nuevo. El total al mes va por moneda, sin convertir. No registra pagos: eso no es una Suscripción. |
| **Aviso** | La notificación local de una Suscripción o Fecha, a las 9:00, los días antes que eligió el usuario. Sólo llega con la app de Android, que la programa al abrirse. No confundir con el Recordatorio diario (hábitos). |
| **Meta** | Un objetivo con fecha ("200 veces al gimnasio este año"), en la sección Metas de Hoy. Su avance sale de una de tres fuentes, que no cambia después de crearla: un **Hábito** `good` (suma lo que registró entre las dos fechas, aunque después se elimine; el de lectura suma los repasos y, si se elimina, vuelve a 0), un **Ahorro** en una moneda, o un **Número**. Ahorro y Número suman **Avances** cargados a mano; un retiro es un Avance negativo. El avance se deriva, no se guarda. No confundir con la meta (`target`) de un hábito ni con la Meta de lectura, que son por período y no terminan. Pasada su fecha va a *Pasadas*. |
| **Ritmo parejo** | Por dónde iría una Meta si avanzara lo mismo cada día, sin contar hoy. Es la marca sobre la barra; lo que falta para alcanzarla es "para ir al día". |
| **Inversiones (en construcción)** | El módulo que registra lo que el usuario invirtió y compara empresas por métricas. Registra y organiza: no ejecuta órdenes, no se conecta a brokers y no calcula impuestos. Fuera: ETFs, negocios privados, CFDs y futuros. Construido: la pantalla de portafolio, las Operaciones a mano, la Importación, los precios con la TRM vigente, el Valor razonable y el Chequeo Graham; falta la comparación. Ver ADR 0032 y `.scratch/inversiones/spec.md` (borrado, en git `2fa9b33`). |
| **Activo** | Una acción de EE. UU. o una crypto spot que el usuario sigue, **la tenga o no**. Tenerla se deriva de sus Operaciones; no existe una watchlist aparte. |
| **Operación** | Un hecho sobre un Activo: compra, venta o dividendo, con fecha, monto y moneda original (compra y venta llevan además cantidad y precio). No decir "transacción" ni "trade". |
| **Posición** | Cuánto tiene hoy el usuario de un Activo y a qué costo. Derivada de las Operaciones, no se guarda ni se edita. |
| **Importación** | Pasar Operaciones de un broker a octa: el usuario sube en Inversiones el archivo que exporta su broker (`.csv` o `.xlsx`), o un cliente del **MCP remoto** lee un archivo o screenshot de cualquier broker. En los dos casos el usuario confirma antes de guardar. Repetirla no duplica Operaciones, tampoco entre un camino y el otro. No decir "sincronización": no hay conexión con el broker. |
| **Broker** | Dónde está cada Operación: sale del prefijo de su clave de Importación; sin clave es "A mano". Inversiones reparte el total por broker y filtra la lista. Una venta descuenta primero de su broker y lo que no le alcanza (o toda, si se cargó a mano) del que compró primero. El efectivo no se reparte. |
| **Tasa de compra** | A cuántos COP le salió cada dólar al usuario en una Operación. La fijan los depósitos (TRM oficial de su día, editable): una Operación en dólares usa el promedio ponderado de los depósitos hechos hasta ese día. Sin depósitos, o en COP, vale la de la propia Operación. Separa la ganancia del Activo (USD) de la que vino del dólar (COP); la pantalla las llama "Por el precio" y "Por el dólar". |
| **Chequeo Graham** | Cinco condiciones sí/no sobre una empresa: ganancias positivas 10 años seguidos, ganancias que crecieron al menos un tercio en 10 años, activos corrientes ≥ 2× pasivos corrientes, dividendos pagados 10 años seguidos, y P/E × P/B ≤ 22,5. Complementa la valoración; no es una señal de compra ni un puntaje de calidad. |
| **Valor razonable** | Estimación de cuánto vale una acción según **su propia historia**: promedio de dos métodos (ganancias y caja libre por acción, promedio de 3 años × el múltiplo mediano sobre esa misma base), siempre con ambos números a la vista. Bancos y aseguradoras usan solo ganancias; con pérdidas es "no calculable"; crypto no tiene. Es una referencia, no una señal de compra. |
| **Mercado general** | La sección de Inversiones que dice cómo está el mercado, sin atarla al país del usuario. Tres vistas: *General* (S&P 500, Nasdaq, Nikkei 225, oro, petróleo, VIX, tasa del bono de EE. UU. a 10 años y dólar contra una canasta de monedas, no la TRM), *Sectores* (los de la bolsa de EE. UU., más autos, semiconductores y cripto, ordenados por lo que subieron) y *Cripto* (miedo y codicia, Bitcoin, Ethereum y Solana). Un rango (1, 3 o 6 meses, 1 o 5 años) vale para toda la sección. No son Activos: no se compran ni se siguen. Bolsas, sectores y criptos dicen *Cerca del máximo*, *Corrección* (10% o más bajo el máximo del último año) o *Mercado bajista* (20% o más); el VIX, *Calma*, *Tensión* (desde 20) o *Miedo* (desde 30); la codicia, las cinco clases de Alternative.me. Es una referencia, no una señal de compra. |
| **Gastos** | El módulo de plata de todos los días (`src/expenses/`, ADR 0034): Cuentas y Movimientos, con el total del mes por categoría. Cada moneda se suma aparte, sin convertir. No lleva cobros recurrentes ni presupuestos, y no se cruza con Inversiones. |
| **Cuenta** | De dónde sale o a dónde entra la plata: un banco, el efectivo, una tarjeta de crédito (saldo inicial negativo = se debe). Su saldo se deriva: inicial + Movimientos, uno por moneda. Borrarla no borra sus Movimientos. |
| **Movimiento** | Un `gasto`, un `ingreso` o una `transferencia` entre dos Cuentas, en su día. Una transferencia no cuenta como gasto. La Cuenta puede faltar en los otros dos. |
| **Captura de Google Wallet** | El APK guarda las notificaciones de pago de Google Wallet y octa las vuelve Movimientos al abrirse. La clave (`capture_key`) evita repetirlas, aun si el Movimiento se borró. Un pago rechazado no entra; un reembolso es un ingreso. |
| **Margen de seguridad** | Distancia entre el precio y el Valor razonable. Da la etiqueta: *Barata* (precio 20% o más por debajo), *Justa*, *Cara* (20% o más por encima). Si los dos métodos darían etiquetas distintas no hay ninguna: se ve la de cada método. |
| **Riesgo** | Números de un Activo para comparar, sin límites ni etiquetas: *peso* (parte del valor del portafolio, sin el efectivo, igual que en Hoy), *mayor caída* (del máximo al cierre más bajo que le siguió, por cierres diarios desde 2016 o desde que cotiza), *deuda de largo plazo* en años de caja libre (promedio de 3 años; no en bancos ni aseguradoras) y *acciones en circulación* contra las de hace 5 años. Crypto tiene sólo los dos primeros. |
| **Paleta fija (8)** | Los únicos 8 colores del editor — gris, marrón, naranja, amarillo, verde, azul, violeta, rojo — para texto (Color mark) y fondo (Highlight mark). Sin hex picker ni colores custom: los popovers ofrecen las 8 fichas + "Quitar". Como Notion. |
| **Tono (NO construido)** | Un preset fijo con prompt a medida que reescribe el **cuerpo** de la nota con AI (nunca el título). Seis presets cerrados para el MVP; tonos propios guardados quedan para después. Flujo agent-style: draft → markdown → diff rojo/verde → aceptar todo o nada → el editor autosavea como siempre. El split-button vive en el header de la pantalla Nota, no en Repaso (sólo lectura) ni dentro del editor (sin toolbar, ADR 0017). Supabase-only. Resuelto como idea en `.scratch/note-tones/spec.md` (borrado, en git `0bff194`) (2026-09-23), sin spec de implementación. |

## Schema (frozen)

```sql
notebooks(id, user_id, name, status, started_at, finished_at, icon, source, area, deleted_at, created_at)
  -- ex-courses (ADR 0014): un curso, un libro, un cuaderno de escritura — sin campo kind.
  -- status: 'active' | 'paused' | 'done'
  -- icon: 'lucide:<Nombre>' (preset) o URL pública del bucket 'course-icons'. Nullable.
  -- source: dónde se estudió (ej. 'Platzi', 'web.dev'). Texto libre, sin enum. Nullable.
  -- area: tema/categoría del notebook ('Libros', 'Programación'…). Texto libre single-value
  --   (no tags), sin enum. Nullable.
  --   source/area no tienen tabla propia: el FieldPill del form (src/core/ui/field-pill.tsx)
  --   sugiere valores ya usados, calculados en cliente desde useNotebooks() — no hay CRUD de
  --   categorías.
notes(id, user_id, notebook_id, title, content, kind, position, imported, deleted_at, created_at)
  -- content: documento Tiptap. notebook_id uuid references notebooks(id) on delete set null
  -- kind: 'note' | 'flashcard'. En una flashcard, title = pregunta y content = respuesta (ADR 0010).
read_log(id, user_id, note_id, read_at, grade)
  -- grade: 'correcto' | 'parcial' | 'incorrecto'. Solo se completa si la nota es kind 'flashcard'.

habits(id, user_id, name, icon, kind, metric, target, period, days, deleted_at, created_at)
  -- kind: 'good' (piso) | 'bad' (techo) · metric: 'check' | 'count' | 'time' ('time' = minutos)
  -- target + period ('day'|'week'|'month') = la frecuencia. icon: igual que courses.icon.
  -- days: smallint[] 0=dom … 6=sáb. RECORDATORIO, no regla: no entra en ningún cálculo.
habit_log(id, user_id, habit_id, day, amount, target)
  -- day date (fecha LOCAL, no UTC) · unique (habit_id, day) → registrar es un upsert
  -- target: la meta vigente ese día. Congela el pct. Sin deleted_at: desmarcar es amount = 0.
  -- habit_id uuid references habits(id) on delete set null

saved_items(id, user_id, text, image, seen_at, deleted_at, created_at)
  -- Guardado de Ver luego. Siempre hay text o image (URL del bucket 'notes-images').
  -- seen_at: null = pendiente. Los clientes OAuth no tienen acceso.

due_items(id, user_id, name, day, cycle, amount, currency, remind_days, deleted_at, created_at)
  -- cycle: 'week' | 'month' | 'quarter' | 'semester' | 'year' = Suscripción, con amount y currency; null = Fecha.
  -- day: un día de cobro cualquiera, o el día en que vence. Los clientes OAuth no tienen acceso.

goals(id, user_id, name, target, unit, habit_id, start_day, end_day, deleted_at, created_at)
  -- Meta. unit: 'count' | 'time' (segundos) | moneda ISO. habit_id: el avance sale del log de ese hábito.
goal_log(id, user_id, goal_id, day, amount, deleted_at, created_at)
  -- Avance a mano; negativo = retiro. Los clientes OAuth no tienen acceso a ninguna de las dos.

assets(id, user_id, symbol, name, kind, price, price_currency, price_source, price_at, splits, company, deleted_at, created_at)
  -- Activo. kind: 'stock' | 'crypto'. De price a company: un cliente OAuth no los puede escribir, ni cambiar symbol o kind.
operations(id, user_id, asset_id, type, day, quantity, price, amount, currency, fee, rate, reason, import_key, deleted_at, created_at)
  -- Operación. type: 'buy' | 'sell' (quantity + price) | 'dividend' (amount).
  -- rate: Tasa de compra · import_key: clave de Importación, unique por usuario incluso borrada.

accounts(id, user_id, name, currency, initial, cards, deleted_at, created_at)
  -- Cuenta. initial: Saldo inicial · cards: últimos 4 dígitos de las tarjetas que pagan desde acá.
movements(id, user_id, type, day, amount, currency, account_id, to_account_id, to_amount, to_currency, category, description, card, capture_key, deleted_at, created_at)
  -- Movimiento. type: 'expense' | 'income' | 'transfer' (to_*: la Cuenta que recibe).
  -- category: texto libre, sin tabla propia · capture_key: notificación de origen, unique por usuario incluso borrada.
```

- RLS en todas las tablas: `auth.uid() = user_id`.
- Todo derivado, nada denormalizado. Ver `docs/adr/0003-derive-everything-from-read-log.md`.
- **`read_log` y `habit_log` NO son la misma forma, a propósito.** `read_log` sigue append-only,
  sin `target` y sin `deleted_at`: un repaso es un hecho absoluto. Un hábito es un hecho medido
  contra una meta editable, y por eso lleva una fila por día con la meta congelada. El porqué y las
  alternativas descartadas están en `docs/adr/0009-habit-log-por-dia-y-target-congelado.md` — no
  "unificarlas".

## Las 5 pantallas

1. **Hoy** — la que abre 2–3×/día (`G H`): header (racha, meta del día), tiles de hábito, **Ver luego**,
   **Suscripciones y fechas**, **Metas**, la sección
   de Inversiones (sólo con cuenta) y
   **Repaso** (la card que recorre la Sesión de repaso). Cada sección es un **Widget de Hoy**. No decir "pantalla Repaso": Repaso es la
   card/sesión dentro de Hoy. La cola trae **una** nota a la vez, sin tope (Cola one-by-one, ver Glosario). La meta del día no corta el flujo; el fin "Repasaste todo" sólo aparece si se agotan todas las notas.
   - **Nota:** `Enter` abre el dialog; marcar leído (insert en `read_log`) vive ahí, gateado a haber
     scrolleado hasta el final — desde la card se ven 3 líneas, marcar sin leer es basura en el log.
     `⌘/Ctrl+Enter` va directo a la vista expandida.
   - `J`/`K` = atrás / siguiente sin contar, moviéndose por la cola congelada
     (sin pegarle al store).
2. **Notebooks** — lista con estado, progreso derivado, fechas. La pantalla del notebook tiene el % de
   retención.
3. **Nota** — editor Tiptap.
4. **Inversiones** (`/investments`, ADR 0032) — los Activos con su cantidad, costo promedio y
   ganancia, y al lado el detalle con sus gráficos y sus Operaciones. El gráfico de "Todo" es el
   **costo** en el tiempo con el valor de hoy: octa no guarda precios pasados, así que no dibuja el
   valor de otros días. `N` agrega un Activo. Requiere cuenta.
5. **Gastos** (`/expenses`, ADR 0034) — el total del mes por categoría, las Cuentas con su saldo y los
   Movimientos por día. `N` agrega un Movimiento; `←`/`→` cambian de mes. Anda en modo local.

El límite sigue vigente para cualquier otra feature.

**Auth:** OTP de 8 dígitos por email (`signInWithOtp` + `verifyOtp`, sin magic link — ADR 0029). En **modo local** no hay auth: el Login
no se ve y `store.auth.getUser()` resuelve con el usuario del navegador. La app nunca ve el
`Session` de `supabase-js` — el seam devuelve `AuthUser` (`{ email }`), ADR 0011. Para clientes
externos, `/oauth/consent` actúa como puerta de autorización OAuth 2.1 (igual que `/login`, no es
una pantalla de uso diario; ADR 0030).

**Ajustes:** un `Drialog` (no una ruta — no reabre el límite de pantallas), con tema, modo de
almacenamiento y (cuando se implemente ADR 0030) revocación de clientes del **MCP remoto**. Se abre
con `⌘,`, desde ⌘K o desde el menú de cuenta del sidebar.
La página **Sidebar** elige su estilo, ancho, alto de filas y cómo se colapsa, y qué **accesos** (Nuevo
notebook, Buscar, Chat, Inversiones) y **listas** (Fijado, Activos, Recientes, Chats) muestra y en qué
orden. Se guarda por dispositivo; un módulo nuevo suma su id en `use-sidebar-prefs.ts`.

## Fuera del MVP (decisión explícita, no olvido)

stats y gráficos · búsqueda · tags · offline-first · sync engine.

**Metas salió de esta lista (2027-01-01).** Se había descartado hasta que el loop diario anduviera; ese
gate se levantó el 2026-09-23 y el usuario las pidió. Van como sección de Hoy, sin pantalla propia.

**Regla general (grilling 2026-07-28):** la misma lógica aplica a
toda feature nueva que pida pantalla propia. El gate — "hasta que el loop diario
esté en uso real" — **se levantó (2026-09-23)**: el usuario confirma que repasa la cola casi todos
los días. Lo que reabre con uso real confirmado: tonos de nota vía AI, themes (multi-preset). El
sidebar AI sigue con SU blocker propio (chrome mínimo + sin caso de uso) — ese nunca dependió del
gate, y el gate tampoco lo levanta.

**Pregunta abierta #5: RESUELTA (2026-09-23).** Repaso casi todos los días, respuesta directa del
usuario. Ya no condiciona nada: lo que quedaba gateado por (b) queda libre de ese gate.

**Settings y la abstracción DB→localStorage salieron de esa lista (2026-08-25).** El gate era
doble: (a) "no hay beneficiario real" y (b) "el loop diario todavía no está en uso real
confirmado". **(a) se resolvió; (b) se saltó por decisión consciente del usuario** — mismo
precedente que hábitos y que el spec de flashcards. La pregunta abierta #5 se **respondió
después (2026-09-23)**: uso diario real confirmado.

Lo que resolvió (a): dejaron de ser generalización especulativa y pasaron a tener beneficiarios
concretos. El seam `Store` borró seis fakes de `supabase-js` de la suite de tests,
hizo testeable sin Postgres lógica que antes no lo era (+25 tests), y arregló que `git clone &&
pnpm dev` sin env no arrancara. Settings dejó de ser "una pantalla por si acaso" cuando apareció
el primer ajuste que necesitaba un hogar — el modo de almacenamiento — y no es pantalla: es un
dialog. El detalle y por qué esto **no** contradice ADR 0001/0004/0006 está en
`docs/adr/0011-store-adapter-supabase-o-localstorage.md`.

**Course → Notebook (2026-08-xx).** El contenedor deja de llamarse "curso": un notebook puede
ser un curso, un libro (resumen por sesión de lectura) o un cuaderno de escritura — **todo
repasa igual**, sin comportamiento nuevo ni campo `kind` (la diferencia vive en `area`). Fue
decisión consciente del usuario por `/grill-with-docs`, mismo precedente que settings y hábitos:
no es feature nueva, es vocabulario. Renombre completo de una vez — schema, código, UI, glosario
(ADR 0014). Los términos "curso" anteriores de este archivo refieren a notebooks.

**Hábitos salió de esa lista (2026-08-20).** Estaba gateado por ser "el mismo territorio que
`goals`", y no lo es: `goals` eran metas de estudio derivables de `read_log` y miradas 1×/semana;
hábitos es una entidad con log propio, tocada a diario, que incluye hábitos **malos** — algo que
ningún derivado de `read_log` puede expresar. El otro gate (loop diario sin uso real confirmado)
sigue sin resolverse: se saltó por **decisión consciente del usuario**, mismo precedente que dejó
escrito el spec de flashcards. `goals` sigue descartado.

**La AI ya entró, pero solo por una puerta (2026-07-30).** Flashcards generadas con Claude desde la
Edge Function `generate-flashcards` — eso tumbó el blocker de arquitectura que gateaba _todo_ el
batch AI: hay dónde poner la key y dónde correr las llamadas (Supabase Edge Functions), y el gasto
por token se aceptó a sabiendas. Lo que **sigue gateado no es la infra, es el chrome**: el "sidebar
de integración AI" choca con `ui-principles.md` #3 (chrome mínimo) y sigue sin caso. Los tonos de nota vía AI ya no necesitan
decisión de arquitectura — viven en Nota, una pantalla que ya existe, y reusan la Edge Function: quedan
como feature a specificar, no como gate. Ver `docs/adr/0010-flashcards-como-notas-y-edge-function.md`.

**Themes — no MVP, feature a futuro, dirección ya resuelta si se retoma:** multi-theme estilo
preset de editor de código (tipo OneDark/Dracula — un set fijo de colores por preset, no
color-picker custom). Vive en un **Settings dialog** (`Dialog` de Radix vía shadcn, ADR 0005), no
ruta nueva — no reabre el límite de pantallas de `ui-principles.md` porque es overlay, no pantalla
persistente. **El Settings dialog ya existe** (`src/settings/settings.tsx`, 2026-08-25): cuando se
retomen los themes, el hogar está y es ahí. Hoy sigue el toggle claro/oscuro, que vive en Ajustes
y en el menú de cuenta del sidebar.

## Seguridad

- La `anon key` va en `.env` (es pública por diseño, protegida por RLS).
- La `service_role key` **nunca** en el cliente ni en el repo.
- `.gitignore` con `.env` desde el primer commit.

## Decisiones

Las grandes están en `docs/adr/`. El resto (Editor.js, CodeMirror, Electron, Obsidian plugin,
VPS, SQLite/Dexie local) fueron descartadas y no se reabren sin razón nueva — el porqué vive en
los specs de cada feature bajo `.scratch/`.
