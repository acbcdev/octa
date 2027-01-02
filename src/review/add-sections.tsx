import { useEffect, useRef } from "react"
import { useSearchParams } from "react-router-dom"
import {
  BookOpen,
  Bookmark,
  CalendarClock,
  ChartNoAxesColumn,
  Flag,
  Plus,
  Target,
} from "lucide-react"
import { useSnapshot } from "@/core/lib/snapshot"
import { cn } from "@/core/lib/utils"
import { Button } from "@/core/ui/button"
import { useHabitOverlay } from "@/habits/habit-overlay-context"
import type { WidgetId } from "@/review/home-layout"
import { reducedMotion } from "@/review/widget-grid"

// Lo que se puede agregar desde Hoy. Repaso no está: aparece con la primera nota de un notebook.
// El notebook va primero por eso mismo.
const ADD = {
  notebooks: { label: "Notebook", icon: BookOpen, ask: { new: "1" } },
  habitos: { label: "Hábito", icon: Target, ask: null },
  metas: { label: "Meta", icon: Flag, ask: { goal: "new" } },
  guardados: { label: "Ver luego", icon: Bookmark, ask: { save: "1" } },
  fechas: { label: "Suscripción", icon: CalendarClock, ask: { due: "1" } },
  inversiones: { label: "Inversión", icon: ChartNoAxesColumn, ask: { asset: "1" } },
}

export type Addable = keyof typeof ADD

const ADDABLE = Object.keys(ADD) as Addable[]

// Las secciones sin ningún dato. undefined mientras carga.
export function useEmptySections() {
  return useSnapshot((s) => {
    const empty: Record<Addable, boolean> = {
      notebooks: s.notebooks.length === 0,
      // La meta de lectura es un hábito que no se ve en la tira.
      habitos: s.habits.every((h) => h.tracks),
      metas: s.goals.length === 0,
      guardados: s.saved.length === 0,
      fechas: s.due.length === 0,
      inversiones: s.assets.length === 0,
    }
    return ADDABLE.filter((id) => empty[id])
  }).data
}

// Una sección sin datos no se dibuja: este es el único lugar para empezarla. `first`: Hoy está vacío.
export function AddSections({ missing, first }: { missing: Addable[]; first: boolean }) {
  const [, setParams] = useSearchParams()
  const { openHabits } = useHabitOverlay()

  // Lo agregado puede aparecer fuera de la vista: la pantalla va hasta ahí.
  const added = useRef<WidgetId | null>(null)
  useEffect(() => {
    const id = added.current
    if (!id || missing.some((m) => m === id)) return
    added.current = null
    document
      .querySelector(`[data-widget="${id}"]`)
      ?.scrollIntoView?.({ block: "nearest", behavior: reducedMotion() ? "auto" : "smooth" })
  }, [missing])

  function add(id: Addable) {
    added.current = id
    const { ask } = ADD[id]
    if (ask) setParams(ask)
    else openHabits("new")
  }

  if (missing.length === 0) return null
  return (
    <div data-section={first ? "hoy" : undefined} className={first ? "pt-[16dvh]" : "mb-4"}>
      {first && <h1 className="mb-8 text-display max-md:text-2xl">¿Por dónde empezás?</h1>}
      {/* Arriba de las secciones ocupa una sola línea: en mobile se desliza. */}
      <ul
        className={cn(
          "-ml-4 flex flex-wrap gap-1",
          !first && "max-md:-mr-4 max-md:flex-nowrap max-md:overflow-x-auto max-md:scrollbar-none",
        )}
      >
        {missing.map((id) => {
          const Icon = first ? ADD[id].icon : Plus
          return (
            <li key={id} className="shrink-0">
              <Button
                variant="ghost"
                size="lg"
                onClick={() => add(id)}
                className={cn("max-md:h-11", first ? "text-base" : "text-muted-foreground")}
              >
                <Icon />
                {ADD[id].label}
              </Button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
