import { Sparkles } from "lucide-react"
import { LazyAgentPanel } from "@/agent/agent-sidebar"
import { useAgentUi } from "@/agent/agent-ui"
import { useOverlayBackHandler } from "@/core/lib/overlay-stack"
import { cn } from "@/core/lib/utils"

// Agente dentro de NoteDialog: card flotante sobre la nota (el modal deja inerte el sidebar).
// Minimizada queda un lanzador: círculo en desktop, solapa pegada al borde en mobile (Drawer).
// `data-vaul-no-drag`: scrollear el chat no debe arrastrar el Drawer.
export function AgentDialogCard() {
  const { minimized, expanded, toggleMinimize } = useAgentUi()
  useOverlayBackHandler(!minimized, toggleMinimize)
  if (minimized)
    return (
      // Desktop: invisible hasta pasar el mouse por la esquina (zona de 64px); mobile no tiene hover.
      <div className="group absolute right-0 bottom-24 h-12 w-9 md:bottom-0 md:h-16 md:w-16">
        <button
          aria-label="Abrir Agente"
          title="Abrir Agente"
          onClick={toggleMinimize}
          className="absolute right-0 flex h-12 w-9 animate-in items-center justify-center rounded-l-xl border border-r-0 bg-popover shadow-lg duration-150 ease-out fade-in-0 active:scale-95 md:right-4 md:bottom-4 md:size-11 md:rounded-full md:border md:opacity-0 md:shadow-xl md:transition-opacity md:group-hover:opacity-100 md:focus-visible:opacity-100"
        >
          <Sparkles className="size-4 md:size-5" />
        </button>
      </div>
    )
  return (
    <aside
      aria-label="Agente"
      data-vaul-no-drag
      className={cn(
        "absolute inset-x-3 bottom-[calc(0.75rem+env(safe-area-inset-bottom))] z-20 flex origin-bottom-right animate-in flex-col overflow-hidden rounded-xl border bg-popover shadow-2xl transition-[width,height] duration-200 ease-out fade-in-0 zoom-in-95 md:inset-x-auto md:right-4 md:bottom-4",
        expanded
          ? "h-[calc(100%-1.5rem)] md:h-[calc(100%-2rem)] md:w-[36rem]"
          : "h-[70%] md:h-[34rem] md:max-h-[calc(100%-2rem)] md:w-[24rem]",
      )}
    >
      <LazyAgentPanel />
    </aside>
  )
}
