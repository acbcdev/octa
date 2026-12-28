# Routes — octa

Fuente de verdad del routing. Si agregás o cambiás una ruta, actualizá acá y en `src/app.tsx`.

## Stack
`react-router-dom` + `BrowserRouter` (`src/main.tsx`). Rutas definidas en `src/app.tsx` (`App` y `ShellRoutes`).

## Puertas fuera del Shell

| Path | Component | Archivo | Notas |
|---|---|---|---|
| `/login` | `<Login />` | `src/auth/login.tsx` | Puerta de auth (OTP 8 dígitos, lazy). Sin sesión todo redirige a `/login?next=<ruta>`. En modo local no se muestra |
| `/oauth/consent` | `<OAuthConsent />` | `src/auth/oauth-consent.tsx` | Consentimiento OAuth 2.1 para clientes del MCP remoto (lazy, ADR 0030) |

## Rutas del Shell

| Path | Component | Archivo | Notas |
|---|---|---|---|
| `/` | `<Review />` | `src/review/review.tsx` | **Hoy**: header (racha + cumplimiento diario), tira de hábitos, sección de Inversiones (`src/investments/today.tsx`), card de Repaso one-by-one y lista de notebooks (`?new=1` abre creación) |
| `/notebook/:id` | `<Notebook />` | `src/notebooks/notebook.tsx` | Notebook + índice de notas + pestaña del Agente (lazy) |
| `/notebook/:id/:noteId` | `<Notebook />` | `src/notebooks/notebook.tsx` | Misma pantalla con nota abierta (`?focus=1` entra en focus mode) |
| `/note/:id` | `<Note />` | `src/notes/note.tsx` | Solo notas sin notebook (`notebook_id` null, lazy). Con notebook, usar `/notebook/:id/:noteId` |
| `/chat/:id` | `<ChatRoute />` | `src/agent/agent-sidebar.tsx` | Hilo del Agente con URL propia |
| `/inversiones` | `<Investments />` | `src/investments/investments.tsx` | **Inversiones** (lazy, ADR 0032): lista de Activos y, al lado, el detalle de "Todo". Si no caben juntos (mobile, ventana angosta, panel del Agente), van por separado. En modo local solo avisa que requiere cuenta |
| `/inversiones/:assetId` | `<Investments />` | `src/investments/investments.tsx` | Misma pantalla con un Activo abierto (`todo` = el portafolio entero) |

Shell (`src/app.tsx` + `src/shell/`): sidebar (`Sidebar`) + `main` scrolleable + `AgentSidebar` (cuando no estás en focus, notebook ni `/chat/:id`) + `MobileBar`/`MobileDock` en móvil. En Android nativo envuelve con `NativeShell` (`src/shell/native-shell.tsx`).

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
2. Actualizar esta tabla, `src/app.tsx` y `CONTEXT.md` si cambia el modelo de pantallas.
3. Registrar la `Route` en `ShellRoutes` (`src/app.tsx`) y su acceso en `command-palette.tsx` / `sidebar.tsx` si corresponde.
