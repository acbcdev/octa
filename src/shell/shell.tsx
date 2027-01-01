import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react"
import { useLocation, useMatch, useNavigate } from "react-router-dom"
import { useHotkeys } from "react-hotkeys-hook"
import { PanelLeft } from "lucide-react"
import { CommandPalette, type PaletteOverlay } from "@/shell/command-palette"
import { Cheatsheet } from "@/shell/cheatsheet"
import { Logo, Sidebar } from "@/shell/sidebar"
import { MobileBar, MobileDock } from "@/shell/mobile-chrome"
import { notebookJumps, useSidebarNotebookGroups } from "@/shell/sidebar-groups"
import { ShellRoutes } from "@/shell/shell-routes"
import { SidebarProvider, SidebarTrigger } from "@/core/ui/sidebar"
import { Toaster } from "@/core/ui/sonner"
import { TooltipProvider } from "@/core/ui/tooltip"
import { minimizeNativeApp, onNativeBack } from "@/core/native/shell"
import { closeTopOverlay } from "@/core/lib/overlay-stack"
import { forceLoading } from "@/core/lib/sample"
import { LoadError } from "@/core/components/load-error"
import { useNotebooks } from "@/notebooks/notebooks.api"
import { store } from "@/core/store"
import type { AuthUser } from "@/core/store/types"
import { useSafeHotkeys } from "@/core/hooks/use-safe-hotkeys"
import { useLatest } from "@/core/hooks/use-latest"
import { useFocusMode } from "@/core/hooks/use-focus-mode"
import { useSidebarCollapsed } from "@/core/hooks/use-sidebar-collapsed"
import { sidebarVars, useSidebarPrefs } from "@/core/hooks/use-sidebar-prefs"
import { useTheme } from "@/core/hooks/use-theme"
import "@/core/hooks/use-radius"
import { HabitsDialog } from "@/habits/habits-dialog"
import { HabitTimerHost } from "@/habits/habit-timer"
import { HabitZoomHost } from "@/habits/habit-zoom"
import { HabitOverlayContext } from "@/habits/habit-overlay-context"
import { MarketSync } from "@/investments/market.api"
import { AgentSurface } from "@/agent/agent-ui"
import { useAgentUi } from "@/agent/agent-ui-context"
import { AgentSidebar } from "@/agent/agent-sidebar"
import { isInvestmentsPath, route, ROUTES } from "@/routes"

const Settings = lazy(() => import("@/settings/settings").then((m) => ({ default: m.Settings })))

type Overlay = "palette" | PaletteOverlay | { kind: "habit-zoom"; habitId: string } | null

// Shell del diseño: sidebar + main scrolleable + overlays (⌘K, ⌘/). En focus mode (⌘⇧F)
// desaparece todo el chrome y queda sola la nota.
export function Shell({ user }: { user: AuthUser }) {
  // Un solo modal a la vez. El Agente NO entra: es un panel persistente que convive con los modales
  // (⌘K o Ajustes con el panel abierto no lo cierran).
  const [overlay, setOverlay] = useState<Overlay>(
    // Un enlace del modo de prueba puede abrir un overlay directo (`&open=settings`).
    () => (import.meta.env.DEV && globalThis.octa?.overlay) || null,
  )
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
  const snapshot = useNotebooks()
  const { data: notebooks = [], isLoading: notebooksLoading } = snapshot
  // Every screen derives from one snapshot: without it they would show endless skeletons or "does
  // not exist". One check here covers them all.
  const loadFailed =
    snapshot.data === undefined && (snapshot.isError || snapshot.fetchStatus === "paused")
  const inChat = !!useMatch(ROUTES.chat)
  const notebookId = useMatch(ROUTES.notebookWildcard)?.params.id

  const toggleOverlay = (o: NonNullable<Overlay>) => setOverlay((cur) => (cur === o ? null : o))
  const { setOpen: setAgentOpen } = useAgentUi()
  const scroller = useRef<HTMLElement>(null)
  const [collapsed, setCollapsed] = useSidebarCollapsed()
  const [prefs] = useSidebarPrefs()
  const [dark] = useTheme()

  // Un módulo, un seam: URL ?focus=1, Fullscreen API y Esc viven adentro. Shell sólo lee `focus`
  // y reparte enter()/exit() a las pantallas.
  const { focus, enter, exit } = useFocusMode()

  useShellHotkeys(toggleOverlay)
  useNativeBackNavigation(focus, exit)

  // G luego 1..9 salta a un notebook del sidebar, en el mismo orden que se ve ahí.
  const jumps = notebookJumps(useSidebarNotebookGroups(notebooks).flatMap((g) => g.notebooks))
  const showAgentSidebar = !focus && !notebookId && !inChat
  // Colapsado a íconos el sidebar sigue en pantalla: no hace falta el trigger flotante.
  const collapsedDesktop = collapsed && !focus && prefs.closed === "hidden"
  const inset = prefs.style === "inset" && !focus

  return (
    <SidebarProvider
      open={!collapsed}
      onOpenChange={(open) => setCollapsed(!open)}
      className="h-dvh min-h-0 overflow-hidden"
      style={sidebarVars(prefs) as React.CSSProperties}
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
        className={`relative min-w-0 flex-1 overflow-y-auto ${inset ? `bg-background md:my-2 md:mr-2 md:rounded-xl md:shadow-sm ${collapsedDesktop ? "md:ml-2" : ""}` : ""} ${collapsedDesktop ? "md:px-11" : ""} ${focus ? "[--sticky-top:calc(0.5rem+env(safe-area-inset-top))] max-md:pt-safe-0 max-md:pb-safe-0" : "[--sticky-top:calc(var(--spacing-bar)+0.5rem)] max-md:pb-dock"} ${inChat ? "flex flex-col" : ""}`}
      >
        {/* Mobile: MobileBar (sticky, en flujo: no pisa el h1 porque ocupa su propio alto) es el
          acceso al Sidebar. Desktop colapsado (offcanvas): el trigger de acá, fixed en la esquina
          (el contenido está centrado con max-w, así que no empuja la pantalla al colapsar). */}
        {!focus && (
          <MobileBar
            scroller={scroller}
            home={pathname === ROUTES.home}
            onHabits={() => setOverlay("habits-list")}
            onNewHabit={() => setOverlay("habits-new")}
            onNewNotebook={() => navigate(route.home({ newNotebook: true }))}
          />
        )}
        <CollapsedSidebarTrigger focus={focus} collapsed={collapsedDesktop} />
        {loadFailed ? (
          <LoadError onRetry={() => void snapshot.refetch()} />
        ) : (
          <ShellRoutes pathname={pathname} focus={focus} onExitFocus={exit} />
        )}
      </main>

      {/* En notebooks el Agente es una pestaña del sidebar del índice (ver Notebook). */}
      {showAgentSidebar && <AgentSidebar />}

      {!focus && (
        <MobileDock
          scroller={scroller}
          home={pathname === ROUTES.home}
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
      {/* Con un dialog abierto la página no recibe clicks; la acción de un toast, sí. */}
      <Toaster
        theme={dark ? "dark" : "light"}
        className="pointer-events-auto"
        mobileOffset={{ bottom: "var(--spacing-dock)" }}
      />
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
      if (path !== ROUTES.home) {
        const idx = (window.history.state as { idx?: number } | null)?.idx ?? 0
        if (idx > 0) nav(-1)
        else nav(ROUTES.home, { replace: true })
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
  useSafeHotkeys("g>h", () => navigate(ROUTES.home), {
    sequenceTimeoutMs: 900,
    preventDefault: true,
  })
  useSafeHotkeys("g>i", () => navigate(ROUTES.investments), {
    sequenceTimeoutMs: 900,
    preventDefault: true,
  })
  // Con E y no con otra G: dos letras iguales seguidas se confunden con un doble toque.
  useSafeHotkeys("g>e", () => navigate(ROUTES.expenses), {
    sequenceTimeoutMs: 900,
    preventDefault: true,
  })
  // En el home la N la maneja la lista embebida (abre el form sin navegar); en Inversiones, agrega
  // un Activo, y en Gastos, un Movimiento.
  useSafeHotkeys("n", () => navigate(route.home({ newNotebook: true })), {
    enabled:
      pathname !== ROUTES.home && pathname !== ROUTES.expenses && !isInvestmentsPath(pathname),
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
function NotebookHotkey({ n, id }: { n: number; id: string }) {
  const navigate = useNavigate()
  useSafeHotkeys(`g>${n}`, () => navigate(route.notebook(id)), {
    sequenceTimeoutMs: 900,
    preventDefault: true,
  })
  return null
}
