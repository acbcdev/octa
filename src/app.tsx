import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react"
import { Navigate, Route, Routes, useLocation, useMatch, useNavigate } from "react-router-dom"
import { useHotkeys } from "react-hotkeys-hook"
import {
  Bot,
  Command,
  LogOut,
  Maximize2,
  Moon,
  PanelLeft,
  Plus,
  Settings as SettingsIcon,
  StickyNote,
  Sun,
  Target,
} from "lucide-react"
import { CommandPalette, type Action } from "@/core/components/command-palette"
import { Cheatsheet } from "@/core/components/cheatsheet"
import { Logo, Sidebar } from "@/core/components/sidebar"
import { MobileBar, MobileDock } from "@/core/components/mobile-chrome"
import { notebookJumps, sidebarNotebookGroups } from "@/core/components/sidebar-groups"
import { SidebarProvider, SidebarTrigger } from "@/core/ui/sidebar"
import { Toaster } from "@/core/ui/sonner"
import { TooltipProvider } from "@/core/ui/tooltip"
import { NotebookIcon } from "@/notebooks/notebook-icon"
import { forceLoading } from "@/core/lib/sample"
import { useNotebooks } from "@/notebooks/notebooks.api"
import { usePinnedNotebookIds } from "@/notebooks/pinned-notebooks"
import { useAllNoteRefs, useCreateNote } from "@/notes/notes.api"
import { store } from "@/core/store"
import type { AuthUser } from "@/core/store/types"
import { mod } from "@/core/lib/utils"
import { useSafeHotkeys } from "@/core/lib/hooks/use-safe-hotkeys"
import { useFocusMode } from "@/core/lib/hooks/use-focus-mode"
import { useSidebarCollapsed } from "@/core/lib/hooks/use-sidebar-collapsed"
import { useTheme } from "@/core/lib/hooks/use-theme"
import { NoteSkeleton } from "@/core/components/skeletons"
import { ErrorBoundary } from "@/core/components/error-boundary"
import { Review } from "@/review/review"
import { HabitsDialog } from "@/habits/habits-dialog"
import { HabitTimerHost } from "@/habits/habit-timer"
import { AgentUiContext, useDialogState, type AgentUi } from "@/agent/agent-ui"
import type { Picked } from "@/agent/attachments"
import { AgentHost, AgentSidebar, ChatRoute } from "@/agent/agent-sidebar"
import { returnTo } from "@/login/return-to"

// Code splitting por ruta: tiptap/lowlight (el grueso del bundle) solo baja al abrir un notebook/nota.
// Review es la home → eager. Named exports → el .then adapta a { default }.
const Notebook = lazy(() => import("@/notebooks/notebook").then((m) => ({ default: m.Notebook })))
const Note = lazy(() => import("@/notes/note").then((m) => ({ default: m.Note })))
// Login también: quien ya tiene sesión nunca lo baja.
const Login = lazy(() => import("@/login/login").then((m) => ({ default: m.Login })))
const Settings = lazy(() => import("@/settings/settings").then((m) => ({ default: m.Settings })))

type Overlay = "palette" | "cheat" | "settings" | "habits-list" | "habits-new" | null

export function App() {
  const [user, setUser] = useState<AuthUser | null>(null)
  const [loading, setLoading] = useState(true)
  const { pathname, search } = useLocation()

  // El seam de auth es del Store, no de Supabase: en modo local `getUser()` resuelve enseguida con
  // el usuario del navegador y nunca se ve el Login.
  useEffect(() => {
    store.auth.getUser().then((u) => {
      setUser(u)
      setLoading(false)
    })
    return store.auth.onChange(setUser)
  }, [])

  if (loading) return null
  // /login es la puerta: sin sesión todo cae ahí con ?next=<adónde iba>; con sesión, /login
  // devuelve a ese destino. Así el deep link sobrevive al login.
  const onLogin = pathname === "/login"
  if (!user) {
    if (!onLogin)
      return <Navigate to={`/login?next=${encodeURIComponent(pathname + search)}`} replace />
    return (
      <Suspense fallback={null}>
        <Login />
      </Suspense>
    )
  }
  if (onLogin) {
    return <Navigate to={returnTo(search)} replace />
  }
  return <Shell user={user} />
}

// Shell del diseño: sidebar + main scrolleable + overlays (⌘K, ⌘/). En focus mode (⌘⇧F)
// desaparece todo el chrome y queda sola la nota.
function Shell({ user }: { user: AuthUser }) {
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const { data: notebooks = [], isLoading: notebooksLoading } = useNotebooks()
  const pinnedIds = usePinnedNotebookIds()
  const { inChat, notebookId, noteOpen } = useShellRoute()

  // Un solo modal a la vez. El Agente NO entra: es un panel persistente que convive con los modales
  // (⌘K o Ajustes con el panel abierto no lo cierran).
  const [overlay, setOverlay] = useState<Overlay>(null)
  const toggleOverlay = (o: NonNullable<Overlay>) => setOverlay((cur) => (cur === o ? null : o))
  const { agentUi, toggleAgent } = useShellAgent(setOverlay)
  const { open: agentOpen, setOpen: setAgentOpen } = agentUi
  const scroller = useRef<HTMLElement>(null)
  const [collapsed, setCollapsed] = useSidebarCollapsed()
  const [dark, toggleTheme] = useTheme()

  // Un módulo, un seam: URL ?focus=1, Fullscreen API y Esc viven adentro. Shell sólo lee `focus`
  // y reparte enter()/exit() a las pantallas.
  const { focus, enter, exit } = useFocusMode()

  useShellHotkeys(toggleOverlay, toggleAgent)

  // G luego 1..9 salta a un notebook del sidebar, en el mismo orden que se ve ahí.
  const { pinned, active, recent } = sidebarNotebookGroups(notebooks, pinnedIds)
  const jumps = notebookJumps([...pinned, ...active, ...recent])
  const paletteActions = usePaletteActions({
    notebooks,
    jumps,
    notebookId,
    noteOpen,
    collapsed,
    dark,
    agentOpen,
    setOverlay,
    toggleTheme,
    enter,
    toggleAgent,
    setCollapsed,
  })
  const showAgentSidebar = !focus && !notebookId && !inChat
  const collapsedDesktop = collapsed && !focus

  return (
    // Un solo TooltipProvider para toda la app: los tooltips del sidebar y los de los botones de
    // icono de las pantallas cuelgan de acá.
    <TooltipProvider>
      <AgentUiContext.Provider value={agentUi}>
        <SidebarProvider
          open={!collapsed}
          onOpenChange={(open) => setCollapsed(!open)}
          className="h-dvh min-h-0 overflow-hidden"
          style={
            {
              "--sidebar-width": "clamp(13.5rem, 18vw, 260px)",
              "--sidebar-width-icon": "56px",
            } as React.CSSProperties
          }
        >
          {!focus && (
            <Sidebar
              notebooks={notebooks}
              loading={notebooksLoading || forceLoading()}
              email={user.email}
              onLogout={() => store.auth.signOut()}
              onSettings={() => setOverlay("settings")}
              onSearch={() => setOverlay("palette")}
            />
          )}
          <main
            ref={scroller}
            className={`relative min-w-0 flex-1 overflow-y-auto ${collapsedDesktop ? "md:px-11" : ""} ${focus ? "" : "max-md:pb-[calc(4rem+env(safe-area-inset-bottom))]"}`}
          >
            {/* Mobile: MobileBar (sticky, en flujo: no pisa el h1 porque ocupa su propio alto) es el
              acceso al Sidebar. Desktop colapsado (offcanvas): el trigger de acá, fixed en la esquina
              (el contenido está centrado con max-w, así que no empuja la pantalla al colapsar). */}
            {/* Logo en reposo, panel en hover/focus (estilo ChatGPT). */}
            {!focus && (
              <MobileBar
                scroller={scroller}
                home={pathname === "/"}
                onHabits={() => setOverlay("habits-list")}
                onNewHabit={() => setOverlay("habits-new")}
                onNewNotebook={() => navigate("/?new=1")}
              />
            )}
            <SidebarTrigger
              className={`group/trigger mt-4 ml-4 md:fixed md:top-4 md:left-4 md:z-10 md:m-0 ${focus ? "" : "max-md:hidden"} ${collapsedDesktop ? "" : "md:hidden"}`}
            >
              <Logo className="size-6 text-foreground group-hover/trigger:hidden group-focus-visible/trigger:hidden" />
              <PanelLeft className="hidden size-5 group-hover/trigger:block group-focus-visible/trigger:block" />
            </SidebarTrigger>
            <ShellRoutes pathname={pathname} focus={focus} onExitFocus={exit} />
          </main>

          {/* En notebooks el Agente es una pestaña del sidebar del índice (ver Notebook). */}
          {showAgentSidebar && <AgentSidebar />}

          {!focus && (
            <MobileDock
              scroller={scroller}
              home={pathname === "/"}
              onSearch={() => setOverlay("palette")}
              onAgent={notebookId ? undefined : () => setAgentOpen(true)}
            />
          )}
          <AgentHost />
          <HabitTimerHost />
          {jumps.map(([n, c]) => (
            <NotebookHotkey key={n} n={n} id={c.id} />
          ))}
          <ShellOverlay
            overlay={overlay}
            onClose={() => setOverlay(null)}
            paletteActions={paletteActions}
          />
          <Toaster
            theme={dark ? "dark" : "light"}
            mobileOffset={{ bottom: "calc(64px + env(safe-area-inset-bottom))" }}
          />
        </SidebarProvider>
      </AgentUiContext.Provider>
    </TooltipProvider>
  )
}

function useShellRoute() {
  // "Nueva nota" en la palette solo dentro de un notebook: ⌘N es del browser (ADR 0024).
  const notebookId = useMatch("/notebook/:id/*")?.params.id
  // Focus mode sólo existe con una nota abierta: en el home escondía el chrome sin salida.
  const inChat = !!useMatch("/chat/:id")
  const inNote = useMatch("/notebook/:id/:noteId")
  const inStandaloneNote = useMatch("/note/:id")
  const noteOpen = !!(inNote || inStandaloneNote)
  return { inChat, notebookId, noteOpen }
}

function useShellAgent(setOverlay: React.Dispatch<React.SetStateAction<Overlay>>) {
  const [agentOpen, setAgentOpen] = useState(false)
  const [pending, setPending] = useState<Picked[]>([])
  const {
    host: dialogHost,
    note: dialogNote,
    ui: dialogUi,
    setDialogHost,
    setDialogNote,
    setDialogUi,
  } = useDialogState()
  const agentUi = useMemo<AgentUi>(
    () => ({
      open: agentOpen,
      setOpen: setAgentOpen,
      openSettings: () => setOverlay("settings"),
      pending,
      clearPending: () => setPending([]),
      dialogNote,
      setDialogNote,
      ask: (p) => {
        setPending((l) => [...l, p])
        // ponytail: en dialog el sidebar se cierra (el panel único se muda al dialog); al cerrar
        // el dialog no se reabre solo — ⌘. lo recupera.
        if (dialogHost) {
          setAgentOpen(false)
          setDialogUi({ min: false })
        } else setAgentOpen(true)
      },
      setDialogHost,
      dialogHost,
      dialogUi,
      setDialogUi,
    }),
    [
      setOverlay,
      agentOpen,
      pending,
      dialogNote,
      setDialogNote,
      dialogHost,
      setDialogHost,
      dialogUi,
      setDialogUi,
    ],
  )
  return { agentUi, toggleAgent: () => setAgentOpen((open) => !open) }
}

function useShellHotkeys(
  toggleOverlay: (overlay: NonNullable<Overlay>) => void,
  toggleAgent: () => void,
) {
  const navigate = useNavigate()
  const { pathname } = useLocation()
  // Teclado global: ⌘K, ? y la secuencia G+H / G+C. Space/←/→ son de cada pantalla.
  // ⌘K funciona incluso dentro de inputs/contenteditable, el resto no (default de la lib).
  useHotkeys("mod+k", () => toggleOverlay("palette"), {
    enableOnFormTags: true,
    enableOnContentEditable: true,
    preventDefault: true,
  })
  // "slash", no "/": la lib matchea por tecla física (e.code), no por e.key.
  useHotkeys("mod+slash", () => toggleOverlay("cheat"), {
    enableOnFormTags: true,
    enableOnContentEditable: true,
    preventDefault: true,
  })
  // ⌘. abre/cierra el Agente (también dentro del editor).
  useHotkeys("mod+period", toggleAgent, {
    enableOnFormTags: true,
    enableOnContentEditable: true,
    preventDefault: true,
  })
  useHotkeys("g>h", () => navigate("/"), { sequenceTimeoutMs: 900, preventDefault: true })
  // En el home la N la maneja la lista embebida (abre el form sin navegar).
  useSafeHotkeys("n", () => navigate("/?new=1"), {
    enabled: pathname !== "/",
    preventDefault: true,
  })
  // ⌘, es la tecla de "preferencias" en macOS y la que todo el mundo prueba primero.
  useHotkeys("mod+comma", () => toggleOverlay("settings"), {
    enableOnFormTags: true,
    enableOnContentEditable: true,
    preventDefault: true,
  })
}

function ShellOverlay({
  overlay,
  onClose,
  paletteActions,
}: {
  overlay: Overlay
  onClose: () => void
  paletteActions: () => Action[]
}) {
  return (
    <>
      {overlay === "palette" && <CommandPalette onClose={onClose} actions={paletteActions()} />}
      {overlay === "cheat" && <Cheatsheet onClose={onClose} />}
      {overlay === "settings" && (
        <Suspense fallback={null}>
          <Settings onClose={onClose} />
        </Suspense>
      )}
      {(overlay === "habits-list" || overlay === "habits-new") && (
        <HabitsDialog startNew={overlay === "habits-new"} onClose={onClose} />
      )}
    </>
  )
}

type PaletteContext = {
  notebooks: NonNullable<ReturnType<typeof useNotebooks>["data"]>
  jumps: ReturnType<typeof notebookJumps>
  notebookId?: string
  noteOpen: boolean
  collapsed: boolean
  dark: boolean
  agentOpen: boolean
  setOverlay: (overlay: Overlay) => void
  toggleTheme: () => void
  enter: () => void
  toggleAgent: () => void
  setCollapsed: React.Dispatch<React.SetStateAction<boolean>>
}

function usePaletteActions({
  notebooks,
  jumps,
  notebookId,
  noteOpen,
  collapsed,
  dark,
  agentOpen,
  setOverlay,
  toggleTheme,
  enter,
  toggleAgent,
  setCollapsed,
}: PaletteContext) {
  const navigate = useNavigate()
  const createNote = useCreateNote()
  const { data: notes = [] } = useAllNoteRefs()
  // Se arma sólo cuando la palette abre — mapear ~1.500 notas en cada render no tiene sentido.
  return (): Action[] => {
    const notebookName = new Map(notebooks.map((c) => [c.id, c.name]))
    const jumpKey = new Map(jumps.map(([n, c]) => [c.id, `G ${n}`]))
    return [
      {
        group: "Acciones",
        label: "Nuevo notebook",
        kbd: "N",
        icon: <Plus />,
        run: () => navigate("/?new=1"),
      },
      {
        group: "Acciones",
        label: "Nuevo hábito",
        icon: <Target />,
        run: () => setOverlay("habits-new"),
      },
      {
        group: "Acciones",
        label: "Hábitos",
        hint: "gestionar",
        icon: <Target />,
        run: () => setOverlay("habits-list"),
      },
      ...(notebookId
        ? [
            {
              group: "Acciones",
              label: "Nueva nota",
              icon: <Plus />,
              run: () =>
                createNote.mutate(notebookId, {
                  onSuccess: (note) => navigate(`/notebook/${notebookId}/${note.id}`),
                }),
            },
          ]
        : []),
      ...notebooks.map((c) => ({
        group: "Notebooks",
        label: c.name,
        kbd: jumpKey.get(c.id),
        icon: <NotebookIcon icon={c.icon} />,
        run: () => navigate(`/notebook/${c.id}`),
      })),
      ...notes.map((n) => ({
        group: "Notas",
        label: n.title || "(sin título)",
        hint: n.notebook_id ? notebookName.get(n.notebook_id) : undefined,
        icon: <StickyNote />,
        run: () => navigate(n.notebook_id ? `/notebook/${n.notebook_id}/${n.id}` : `/note/${n.id}`),
      })),
      {
        group: "Vista",
        label: collapsed ? "Expandir sidebar" : "Colapsar sidebar",
        icon: <PanelLeft />,
        run: () => setCollapsed((c) => !c),
      },
      {
        group: "Vista",
        label: dark ? "Tema claro" : "Tema oscuro",
        icon: dark ? <Sun /> : <Moon />,
        run: toggleTheme,
      },
      ...(noteOpen
        ? [
            {
              group: "Vista",
              label: "Focus mode",
              kbd: mod("Shift+F"),
              icon: <Maximize2 />,
              run: () => enter(),
            },
          ]
        : []),
      {
        group: "Vista",
        label: agentOpen ? "Cerrar Agente" : "Abrir Agente",
        kbd: mod("."),
        icon: <Bot />,
        run: toggleAgent,
      },
      {
        group: "Vista",
        label: "Atajos de teclado",
        kbd: mod("/"),
        icon: <Command />,
        run: () => setOverlay("cheat"),
      },
      {
        group: "Vista",
        label: "Ajustes",
        kbd: mod(","),
        icon: <SettingsIcon />,
        run: () => setOverlay("settings"),
      },
      {
        group: "Cuenta",
        label: store.mode === "local" ? "Salir del modo local" : "Cerrar sesión",
        icon: <LogOut />,
        run: () => store.auth.signOut(),
      },
    ]
  }
}

// Un componente (= un hook) por dígito, no un solo useHotkeys con los 9: la lib comparte el
// buffer de secuencia entre todos los atajos de una misma llamada, así que "g>1","g>2",... se
// pisan entre sí y sólo llega a disparar el primero.
function ShellRoutes({
  pathname,
  focus,
  onExitFocus,
}: {
  pathname: string
  focus: boolean
  onExitFocus: () => void
}) {
  return (
    <>
      {/* ErrorBoundary por sección: un crash en Review/Notebook/Note no mata el sidebar.
      key con sólo los 2 primeros segmentos resetea al navegar a otra pantalla o notebook,
      pero NO al cambiar de nota dentro del notebook (/notebook/:id/:noteId) — con pathname
      completo el Notebook entero (lista de notas incluida) se remontaba en cada J/K. */}
      <ErrorBoundary key={pathname.split("/").slice(1, 3).join("/")}>
        <Suspense fallback={<NoteSkeleton />}>
          <Routes>
            <Route path="/" element={<Review />} />
            <Route
              path="/notebook/:id"
              element={<Notebook focus={focus} onToggleFocus={onExitFocus} />}
            />
            <Route
              path="/notebook/:id/:noteId"
              element={<Notebook focus={focus} onToggleFocus={onExitFocus} />}
            />
            {/* Solo para notas sin notebook (note.notebook_id null) — con notebook, la ruta principal
          es /notebook/:id/:noteId de arriba. */}
            <Route path="/note/:id" element={<Note focus={focus} onToggleFocus={onExitFocus} />} />
            <Route path="/chat/:id" element={<ChatRoute />} />
          </Routes>
        </Suspense>
      </ErrorBoundary>
    </>
  )
}

function NotebookHotkey({ n, id }: { n: number; id: string }) {
  const navigate = useNavigate()
  useHotkeys(`g>${n}`, () => navigate(`/notebook/${id}`), {
    sequenceTimeoutMs: 900,
    preventDefault: true,
  })
  return null
}
