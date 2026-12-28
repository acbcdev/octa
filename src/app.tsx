import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react"
import { Navigate, Route, Routes, useLocation, useMatch, useNavigate } from "react-router-dom"
import { useHotkeys } from "react-hotkeys-hook"
import { Loader2, PanelLeft } from "lucide-react"
import { CommandPalette, type PaletteOverlay } from "@/shell/command-palette"
import { Cheatsheet } from "@/shell/cheatsheet"
import { Logo, Sidebar } from "@/shell/sidebar"
import { MobileBar, MobileDock } from "@/shell/mobile-chrome"
import { notebookJumps, sidebarNotebookGroups } from "@/shell/sidebar-groups"
import { SidebarProvider, SidebarTrigger } from "@/core/ui/sidebar"
import { Toaster } from "@/core/ui/sonner"
import { TooltipProvider } from "@/core/ui/tooltip"
import { isNative } from "@/core/native/platform"
import { minimizeNativeApp, onNativeBack } from "@/core/native/shell"
import { closeAllOverlays, closeTopOverlay } from "@/core/lib/overlay-stack"
import { forceLoading } from "@/core/lib/sample"
import { consumePendingWidgetRoute } from "@/core/native/widget/bridge"
import { useNotebooks } from "@/notebooks/notebooks.api"
import { usePinnedNotebookIds } from "@/notebooks/pinned-notebooks"
import { store } from "@/core/store"
import type { AuthUser } from "@/core/store/types"
import { useSafeHotkeys } from "@/core/hooks/use-safe-hotkeys"
import { useLatest } from "@/core/hooks/use-latest"
import { useFocusMode } from "@/core/hooks/use-focus-mode"
import { useSidebarCollapsed } from "@/core/hooks/use-sidebar-collapsed"
import { useTheme } from "@/core/hooks/use-theme"
import "@/core/hooks/use-radius"
import { NoteSkeleton } from "@/shell/skeletons"
import { ErrorBoundary } from "@/core/components/error-boundary"
import { Review } from "@/review/review"
import { HabitsDialog } from "@/habits/habits-dialog"
import { HabitTimerHost } from "@/habits/habit-timer"
import { MarketSync } from "@/investments/market.api"
import { HabitZoomHost } from "@/habits/habit-zoom"
import { HabitOverlayContext, useHabitOverlay } from "@/habits/habit-overlay-context"
import { AgentSurface } from "@/agent/agent-ui"
import { useAgentUi } from "@/agent/agent-ui-context"
import { AgentSidebar, ChatRoute } from "@/agent/agent-sidebar"
import { returnTo } from "@/auth/return-to"

// Code splitting por ruta: tiptap/lowlight (el grueso del bundle) solo baja al abrir un notebook/nota.
// Review es la home → eager. Named exports → el .then adapta a { default }.
const Notebook = lazy(() => import("@/notebooks/notebook").then((m) => ({ default: m.Notebook })))
const Note = lazy(() => import("@/notes/note").then((m) => ({ default: m.Note })))
const Investments = lazy(() =>
  import("@/investments/investments").then((m) => ({ default: m.Investments })),
)
// Login también: quien ya tiene sesión nunca lo baja.
const Login = lazy(() => import("@/auth/login").then((m) => ({ default: m.Login })))
const OAuthConsent = lazy(() =>
  import("@/auth/oauth-consent").then((m) => ({ default: m.OAuthConsent })),
)
const Settings = lazy(() => import("@/settings/settings").then((m) => ({ default: m.Settings })))
// Solo Android: la web nunca descarga este chunk.
const NativeShell = lazy(() =>
  import("@/shell/native-shell").then((m) => ({ default: m.NativeShell })),
)

type Overlay = "palette" | PaletteOverlay | { kind: "habit-zoom"; habitId: string } | null

function isValidDeepLink(route: unknown): route is string {
  return typeof route === "string" && route.startsWith("/") && !route.startsWith("//")
}

export function App() {
  const [user, setUser] = useState<AuthUser | null>(null)
  const [loading, setLoading] = useState(true)
  const [pendingRoute, setPendingRoute] = useState<string | null>(null)
  const { pathname, search } = useLocation()
  const navigate = useNavigate()

  // El seam de auth es del Store, no de Supabase: en modo local `getUser()` resuelve enseguida con
  // el usuario del navegador y nunca se ve el Login.
  useEffect(() => {
    store.auth.getUser().then((u) => {
      setUser(u)
      setLoading(false)
    })
    return store.auth.onChange(setUser)
  }, [])

  // Deep links de widgets nativos (cold start + warm start): viven por encima del gate de auth
  // para que un tap sin sesión o mientras `loading` está activo preserve el destino en `?next=`.
  useEffect(() => {
    if (!isNative()) return
    let active = true

    void consumePendingWidgetRoute().then((route) => {
      if (active && isValidDeepLink(route)) {
        setPendingRoute(route)
      }
    })

    const onNavigate = (event: Event) => {
      const route = (event as CustomEvent<unknown>).detail
      if (isValidDeepLink(route)) {
        setPendingRoute(route)
      }
    }
    window.addEventListener("octa:navigate", onNavigate)

    return () => {
      active = false
      window.removeEventListener("octa:navigate", onNavigate)
    }
  }, [])

  const onLogin = pathname === "/login"

  useEffect(() => {
    if (loading || !pendingRoute) return
    if (!user) {
      const target = `/login?next=${encodeURIComponent(pendingRoute)}`
      if (pathname + search === target) {
        setPendingRoute(null)
      } else if (onLogin) {
        navigate(target, { replace: true })
      }
      return
    }
    setPendingRoute(null)
    closeAllOverlays()
    navigate(pendingRoute)
    // Con Hoy ya abierto y scrolleado, navegar a "/" no mueve nada: el widget de Repaso va al tope.
    if (pendingRoute === "/") document.querySelector("main")?.scrollTo?.({ top: 0 })
  }, [loading, user, pendingRoute, onLogin, pathname, search, navigate])

  if (loading) return null
  // /login es la puerta: sin sesión todo cae ahí con ?next=<adónde iba>; con sesión, /login
  // devuelve a ese destino. Así el deep link sobrevive al login.
  if (!user) {
    if (!onLogin) {
      const next = pendingRoute ?? pathname + search
      return <Navigate to={`/login?next=${encodeURIComponent(next)}`} replace />
    }
    return (
      <Suspense fallback={null}>
        <Login />
      </Suspense>
    )
  }
  if (onLogin) {
    return <Navigate to={returnTo(search)} replace />
  }
  if (pathname === "/oauth/consent") {
    return (
      <Suspense fallback={null}>
        <OAuthConsent />
      </Suspense>
    )
  }
  if (!isNative()) return <Shell user={user} />
  // La app espera al adapter: un play antes de que cargue no programaría la alarma nativa.
  return (
    <Suspense
      fallback={
        <div role="status" aria-label="Cargando" className="grid h-dvh place-items-center">
          <Loader2 className="size-5 animate-spin text-muted-foreground" />
        </div>
      }
    >
      <NativeShell>
        <Shell user={user} />
      </NativeShell>
    </Suspense>
  )
}

// Shell del diseño: sidebar + main scrolleable + overlays (⌘K, ⌘/). En focus mode (⌘⇧F)
// desaparece todo el chrome y queda sola la nota.
function Shell({ user }: { user: AuthUser }) {
  // Un solo modal a la vez. El Agente NO entra: es un panel persistente que convive con los modales
  // (⌘K o Ajustes con el panel abierto no lo cierran).
  const [overlay, setOverlay] = useState<Overlay>(null)
  const openSettings = useCallback(() => setOverlay("settings"), [])
  const openZoom = useCallback((habitId: string) => setOverlay({ kind: "habit-zoom", habitId }), [])
  const openHabits = useCallback(
    (mode: "list" | "new") => setOverlay(mode === "new" ? "habits-new" : "habits-list"),
    [],
  )
  const habitOverlay = useMemo(() => ({ openZoom, openHabits }), [openZoom, openHabits])

  return (
    // Un solo TooltipProvider para toda la app: los tooltips del sidebar y los de los botones de
    // icono de las pantallas cuelgan de acá.
    <TooltipProvider>
      <HabitOverlayContext.Provider value={habitOverlay}>
        <AgentSurface onOpenSettings={openSettings}>
          <ShellContent user={user} overlay={overlay} setOverlay={setOverlay} />
        </AgentSurface>
      </HabitOverlayContext.Provider>
    </TooltipProvider>
  )
}

function ShellContent({
  user,
  overlay,
  setOverlay,
}: {
  user: AuthUser
  overlay: Overlay
  setOverlay: React.Dispatch<React.SetStateAction<Overlay>>
}) {
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const { data: notebooks = [], isLoading: notebooksLoading } = useNotebooks()
  const pinnedIds = usePinnedNotebookIds()
  const inChat = !!useMatch("/chat/:id")
  const notebookId = useMatch("/notebook/:id/*")?.params.id

  const toggleOverlay = (o: NonNullable<Overlay>) => setOverlay((cur) => (cur === o ? null : o))
  const { setOpen: setAgentOpen } = useAgentUi()
  const scroller = useRef<HTMLElement>(null)
  const [collapsed, setCollapsed] = useSidebarCollapsed()
  const [dark] = useTheme()

  // Un módulo, un seam: URL ?focus=1, Fullscreen API y Esc viven adentro. Shell sólo lee `focus`
  // y reparte enter()/exit() a las pantallas.
  const { focus, enter, exit } = useFocusMode()

  useShellHotkeys(toggleOverlay)
  useNativeBackNavigation(focus, exit)

  // G luego 1..9 salta a un notebook del sidebar, en el mismo orden que se ve ahí.
  const { pinned, active, recent } = sidebarNotebookGroups(notebooks, pinnedIds)
  const jumps = notebookJumps([...pinned, ...active, ...recent])
  const showAgentSidebar = !focus && !notebookId && !inChat
  const collapsedDesktop = collapsed && !focus

  return (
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
        className={`relative min-w-0 flex-1 overflow-y-auto ${collapsedDesktop ? "md:px-11" : ""} ${focus ? "[--sticky-top:calc(0.5rem+env(safe-area-inset-top))] max-md:pt-safe-0 max-md:pb-safe-0" : "[--sticky-top:calc(var(--spacing-bar)+0.5rem)] max-md:pb-dock"} ${inChat ? "flex flex-col" : ""}`}
      >
        {/* Mobile: MobileBar (sticky, en flujo: no pisa el h1 porque ocupa su propio alto) es el
          acceso al Sidebar. Desktop colapsado (offcanvas): el trigger de acá, fixed en la esquina
          (el contenido está centrado con max-w, así que no empuja la pantalla al colapsar). */}
        {!focus && (
          <MobileBar
            scroller={scroller}
            home={pathname === "/"}
            onHabits={() => setOverlay("habits-list")}
            onNewHabit={() => setOverlay("habits-new")}
            onNewNotebook={() => navigate("/?new=1")}
          />
        )}
        <CollapsedSidebarTrigger focus={focus} collapsed={collapsedDesktop} />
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
      <HabitTimerHost />
      <MarketSync />
      {jumps.map(([n, c]) => (
        <NotebookHotkey key={n} n={n} id={c.id} />
      ))}
      <ShellOverlay
        overlay={overlay}
        onClose={() => setOverlay(null)}
        onOverlay={setOverlay}
        onEnterFocus={enter}
      />
      <Toaster theme={dark ? "dark" : "light"} mobileOffset={{ bottom: "var(--spacing-dock)" }} />
    </SidebarProvider>
  )
}

// Logo en reposo, panel en hover/focus (estilo ChatGPT).
function CollapsedSidebarTrigger({ focus, collapsed }: { focus: boolean; collapsed: boolean }) {
  return (
    <SidebarTrigger
      className={`group/trigger mt-4 ml-4 md:fixed md:top-4 md:left-4 md:z-10 md:m-0 ${focus ? "" : "max-md:hidden"} ${collapsed ? "" : "md:hidden"}`}
    >
      <Logo className="size-6 text-foreground group-hover/trigger:hidden group-focus-visible/trigger:hidden" />
      <PanelLeft className="hidden size-5 group-hover/trigger:block group-focus-visible/trigger:block" />
    </SidebarTrigger>
  )
}

function useNativeBackNavigation(focus: boolean, exitFocus: () => void) {
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const stateRef = useLatest({ focus, exitFocus, pathname, navigate })

  useEffect(() => {
    return onNativeBack(() => {
      if (closeTopOverlay()) return
      const {
        focus: inFocus,
        exitFocus: leaveFocus,
        pathname: path,
        navigate: nav,
      } = stateRef.current
      if (inFocus) {
        leaveFocus()
        return
      }
      if (path !== "/") {
        const idx = (window.history.state as { idx?: number } | null)?.idx ?? 0
        if (idx > 0) nav(-1)
        else nav("/", { replace: true })
        return
      }
      void minimizeNativeApp()
    })
  }, [stateRef])
}

function useShellHotkeys(toggleOverlay: (overlay: NonNullable<Overlay>) => void) {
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
  useSafeHotkeys("g>h", () => navigate("/"), { sequenceTimeoutMs: 900, preventDefault: true })
  // En el home la N la maneja la lista embebida (abre el form sin navegar); en Inversiones, agrega
  // un Activo.
  useSafeHotkeys("n", () => navigate("/?new=1"), {
    enabled: pathname !== "/" && !pathname.startsWith("/inversiones"),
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
  onOverlay,
  onEnterFocus,
}: {
  overlay: Overlay
  onClose: () => void
  onOverlay: (overlay: PaletteOverlay) => void
  onEnterFocus: () => void
}) {
  return (
    <>
      {overlay === "palette" && (
        <CommandPalette onClose={onClose} onOverlay={onOverlay} onEnterFocus={onEnterFocus} />
      )}
      {overlay === "cheat" && <Cheatsheet onClose={onClose} />}
      {overlay === "settings" && (
        <Suspense fallback={null}>
          <Settings onClose={onClose} />
        </Suspense>
      )}
      {(overlay === "habits-list" || overlay === "habits-new") && (
        <HabitsDialog startNew={overlay === "habits-new"} onClose={onClose} />
      )}
      {typeof overlay === "object" && overlay?.kind === "habit-zoom" && (
        <HabitZoomHost habitId={overlay.habitId} onClose={onClose} />
      )}
    </>
  )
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
      completo el Notebook entero (lista de notas incluida) se remontaba en cada J/K. En
      Inversiones el segundo segmento es la fila elegida: cuenta sólo el primero. */}
      <ErrorBoundary
        key={pathname
          .split("/")
          .slice(1, pathname.startsWith("/inversiones") ? 2 : 3)
          .join("/")}
      >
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
            {/* Suspense propio: el fallback común es el esqueleto de una nota. */}
            <Route
              path="/inversiones/:assetId?"
              element={
                <Suspense fallback={null}>
                  <Investments />
                </Suspense>
              }
            />
            <Route path="/habits" element={<HabitsLink />} />
          </Routes>
        </Suspense>
      </ErrorBoundary>
    </>
  )
}

// Destino de los widgets de Hábitos y Stats: el dialog sobre Hoy, no una pantalla (ui-principles).
function HabitsLink() {
  const { openHabits } = useHabitOverlay()
  useEffect(() => openHabits("list"), [openHabits])
  return <Navigate to="/" replace />
}

function NotebookHotkey({ n, id }: { n: number; id: string }) {
  const navigate = useNavigate()
  useSafeHotkeys(`g>${n}`, () => navigate(`/notebook/${id}`), {
    sequenceTimeoutMs: 900,
    preventDefault: true,
  })
  return null
}
