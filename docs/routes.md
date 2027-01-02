# Routes — octa

Fuente de verdad del routing. Si agregás o cambiás una ruta, actualizá acá y en `src/routes.ts`.

## Stack
`react-router-dom` + `BrowserRouter` (`src/main.tsx`). Paths y builders definidos en `src/routes.ts`; gates fuera del Shell en `src/app.tsx` y rutas del Shell en `src/shell/shell-routes.tsx` (`ShellRoutes`).

## Puertas fuera del Shell

| Path | Component | Archivo | Notas |
|---|---|---|---|
| `/` (sin sesión, web) | `<Landing />` | `src/landing/landing.tsx` | Landing pública (lazy). Presenta la app y manda a `/login` o al modo local. Con sesión o en modo local, `/` renderiza `<Review />`. En Android nativo sin sesión va directo a `/login` |
| `/login` | `<Login />` | `src/auth/login.tsx` | Puerta de auth (OTP 8 dígitos, lazy). Rutas protegidas sin sesión redirigen a `/login?next=<ruta>`. En modo local no se muestra |
| `/oauth/consent` | `<OAuthConsent />` | `src/auth/oauth-consent.tsx` | Consentimiento OAuth 2.1 para clientes del MCP remoto (lazy, ADR 0030) |

## Rutas del Shell

| Path | Component | Archivo | Notas |
|---|---|---|---|
| `/` | `<Review />` | `src/review/review.tsx` | **Hoy**: header (racha + cumplimiento diario), tira de hábitos, Ver luego (`src/saved/saved.tsx`, `?save=1` enfoca su campo), Suscripciones y fechas (`src/due/due-section.tsx`, `?due=1` abre el alta), Metas (`src/goals/goals-today.tsx`, `?goal=new` abre el alta), sección de Inversiones (`src/investments/today.tsx`, `?asset=1` abre el alta del primer Activo), card de Repaso one-by-one con las Flashcards unidas (`src/flashcards/flashcards-section.tsx`, `?flashcard=new` abre el alta) y lista de notebooks (`?new=1` abre creación, `?arrange=1` organiza las secciones como widgets) |
| `/notebook/:id` | `<Notebook />` | `src/notebooks/notebook.tsx` | Notebook + índice de notas + pestaña del Agente (lazy) |
| `/notebook/:id/:noteId` | `<Notebook />` | `src/notebooks/notebook.tsx` | Misma pantalla con nota abierta (`?focus=1` entra en focus mode) |
| `/note/:id` | `<Note />` | `src/notes/note.tsx` | Solo notas sin notebook (`notebook_id` null, lazy). Con notebook, usar `/notebook/:id/:noteId` |
| `/chat/:id` | `<ChatRoute />` | `src/agent/agent-sidebar.tsx` | Hilo del Agente con URL propia |
| `/investments` | `<Investments />` | `src/investments/investments.tsx` | **Inversiones** (lazy, ADR 0032): lista de Activos y, al lado, el detalle de "Todo". Si no caben juntos (mobile, ventana angosta, panel del Agente), van por separado. En modo local solo avisa que requiere cuenta |
| `/investments/:assetId` | `<Investments />` | `src/investments/investments.tsx` | Misma pantalla con un Activo abierto (`todo` = el portafolio entero, `mercado` = el Mercado general) |
| `/expenses` | `<Expenses />` | `src/expenses/expenses.tsx` | **Gastos** (lazy, ADR 0034): total del mes, Cuentas y Movimientos |
| `/habits` | `<HabitsLink />` | `src/shell/shell-routes.tsx` | Destino de widgets Android: abre `HabitsDialog` sobre `/` y reemplaza a `/` |
| `*` | `<Navigate to="/" replace />` | `src/shell/shell-routes.tsx` | Cualquier ruta desconocida dentro del Shell redirige a `/` |

Shell (`src/shell/shell.tsx` + `src/shell/`): sidebar (`Sidebar`) + `main` scrolleable + `AgentSidebar` (cuando no estás en focus, notebook ni `/chat/:id`) + `MobileBar`/`MobileDock` en móvil. En Android nativo envuelve con `NativeShell` (`src/shell/native-shell.tsx`).

## Overlays y superficies (no son rutas)

| Feature | Dónde vive | Cómo se abre |
|---|---|---|
| Command Palette | `src/shell/command-palette.tsx` | `⌘K` o búsqueda en sidebar / dock |
| Cheatsheet de atajos | `src/shell/cheatsheet.tsx` | `⌘/` |
| Ajustes | `src/settings/settings.tsx` | `⌘,`, ⌘K o menú de cuenta (`Drialog`, lazy) |
| Hábitos — tira, zoom y CRUD | `src/habits/habit-tiles.tsx`, `habit-zoom.tsx`, `habits-dialog.tsx` | Tiles en Hoy, `Dropover` / zoom y `HabitsDialog` |
| Agente (panel lateral) | `src/agent/agent-sidebar.tsx` | Panel persistente que convive con modales; en `/notebook/:id` es pestaña del índice |

## Regla para agregar una ruta
1. Revisar contra `docs/ui-principles.md` y `CONTEXT.md` — ¿por qué no puede ser un overlay (`Drialog` / `Dropover`)?
2. Actualizar esta tabla, `src/routes.ts` y `CONTEXT.md` si cambia el modelo de pantallas.
3. Registrar la `Route` en `ShellRoutes` (`src/shell/shell-routes.tsx`) y su acceso en `command-palette.tsx` / `sidebar.tsx` si corresponde.
