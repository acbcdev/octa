import { lazy, Suspense, useState } from "react"
import {
  DRAWER_TALL,
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerTitle,
} from "@/core/ui/drawer"
import { useIsMobile } from "@/core/hooks/use-mobile"
import { useOverlayBackHandler } from "@/core/lib/overlay-stack"
import { Sidebar, SidebarProvider } from "@/core/ui/sidebar"
import { PanelRight } from "lucide-react"
import { Button } from "@/core/ui/button"
import { useAgentUi } from "@/agent/agent-ui"

// Lazy: el AI SDK y el chat bajan recién la primera vez que se abre el Agente (ADR 0027).
const AgentPanel = lazy(() => import("@/agent/agent-panel"))

export function LazyAgentPanel() {
  return (
    <Suspense fallback={null}>
      <AgentPanel />
    </Suspense>
  )
}

const MIN_W = 256
const MAX_W = 640
const clamp = (n: number) => Math.min(MAX_W, Math.max(MIN_W, n))

// Ancho redimensionable (px) persistido en localStorage; el borde izquierdo es el handle.
export function useSidebarWidth(key: string, initial: number) {
  const [width, setWidth] = useState(() => clamp(Number(localStorage.getItem(key)) || initial))
  const [dragging, setDragging] = useState(false)
  const handlers = {
    onPointerDown: (e: React.PointerEvent) => {
      e.currentTarget.setPointerCapture(e.pointerId)
      setDragging(true)
    },
    onPointerMove: (e: React.PointerEvent) => {
      if (dragging) setWidth(clamp(window.innerWidth - e.clientX))
    },
    onPointerUp: () => {
      setDragging(false)
      localStorage.setItem(key, String(width))
    },
  }
  const resizeHandle = (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label="Redimensionar panel"
      {...handlers}
      className="absolute inset-y-0 left-0 z-20 w-1 cursor-col-resize touch-none hover:bg-border active:bg-border"
    />
  )
  return { width, dragging, resizeHandle }
}

// Sidebar derecho del Agente fuera de notebooks. SidebarProvider anidado con `contents`: el
// `sidebar-gap` pasa a ser hijo flex del provider de la app y empuja `<main>`. ⌘⌥B abre/cierra.
export function AgentSidebar() {
  const { open, setOpen } = useAgentUi()
  const isMobile = useIsMobile()
  const { width, dragging, resizeHandle } = useSidebarWidth("agent-sidebar-width", 384)
  useOverlayBackHandler(!isMobile && open, () => setOpen(false))
  // Fuera de notebooks no hay pestañas: solo Agente.
  if (isMobile)
    return (
      <Drawer open={open} onOpenChange={setOpen}>
        <DrawerContent className={DRAWER_TALL}>
          <DrawerTitle className="sr-only">Agente</DrawerTitle>
          <DrawerDescription className="sr-only">Chat con el Agente</DrawerDescription>
          {open && <LazyAgentPanel />}
        </DrawerContent>
      </Drawer>
    )
  return (
    <SidebarProvider
      alt
      open={open}
      onOpenChange={setOpen}
      // Durante el drag se apaga la transición de width (si no, el panel va 200ms atrás del mouse).
      className={dragging ? "contents **:transition-none!" : "contents"}
      style={{ "--sidebar-width": `${width}px` } as React.CSSProperties}
    >
      {!open && (
        <Button
          variant="ghost"
          size="icon-lg"
          aria-label="Abrir Agente"
          className="fixed top-4 right-4 z-10"
          onClick={() => setOpen(true)}
        >
          <PanelRight className="size-5" />
        </Button>
      )}
      <Sidebar side="right" collapsible="offcanvas" aria-label="Agente">
        {resizeHandle}
        {open && <LazyAgentPanel />}
      </Sidebar>
    </SidebarProvider>
  )
}

// Vista grande del mismo hilo: `/chat/:id`.
export function ChatRoute() {
  return (
    <div className="flex h-[calc(100dvh-3.5rem-env(safe-area-inset-top)-4rem-env(safe-area-inset-bottom))] flex-col md:h-dvh">
      <LazyAgentPanel />
    </div>
  )
}
