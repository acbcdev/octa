import { Maximize2, Pause, Play, Plus, RotateCcw } from "lucide-react"
import { Button } from "@/core/ui/button"
import { HabitPanel, HabitPanelView } from "@/habits/habit-panel"
import { cellColor } from "@/habits/habits"
import { useHabitOverlay } from "@/habits/habit-overlay-context"
import { cn } from "@/core/lib/utils"
import type { HabitTileModel } from "@/habits/habit-tile-state"
import { meets, type DayCell, type HabitState } from "@/core/store/derive"
import type { Habit, HabitPeriod } from "@/core/types/database"

// Ancho ∝ período: cada celda es un período entero (ADR 0013), no un día.
const DOT_WIDTH: Record<HabitPeriod, string> = { day: "w-2", week: "w-5", month: "w-7" }

const DOT_NOUN: Record<HabitPeriod, string> = { day: "días", week: "semanas", month: "meses" }

// Dots 7d — proporcionales y monocromos (ADR 0023): tinta a pct sobre --track, cero = --track.
export function HabitDots({ h, dots }: { h: Habit; dots: DayCell[] }) {
  const met = dots.filter((d) => meets(h.kind, d.amount, d.target)).length
  return (
    <span
      role="img"
      aria-label={`${met} de ${dots.length} ${DOT_NOUN[h.period]} recientes cumplidos`}
      className="flex gap-1"
    >
      {dots.map((cell, idx) => (
        <i
          key={idx}
          style={{ backgroundColor: cellColor(h.kind, cell, idx === dots.length - 1) }}
          className={`h-2 ${DOT_WIDTH[h.period]} rounded-dot`}
        />
      ))}
    </span>
  )
}

export function HabitQuickButton({
  h,
  model,
  pending = false,
  onQuick,
}: {
  h: Habit
  model: HabitTileModel
  pending?: boolean
  onQuick: () => void
}) {
  const {
    run: { running },
    quickLabel,
    checked,
  } = model

  return (
    <Button
      type="button"
      size="icon-lg"
      onClick={onQuick}
      aria-label={quickLabel}
      aria-pressed={h.metric === "check" ? checked : undefined}
      // ghost traía dark:hover:bg-muted/50 y hover:text-foreground: el hover le pisaba el
      // color entero. Con default sólo queda hover:bg para pisar — el color nunca cambia.
      // Monocromo (ADR 0023): activo = primario sólido, reposo = chip neutro.
      className={cn(
        "relative shrink-0 max-md:size-11",
        running
          ? "bg-primary text-primary-foreground hover:bg-primary"
          : "bg-secondary text-secondary-foreground hover:bg-[color-mix(in_oklch,var(--secondary),var(--foreground)_8%)]",
        // Hint visual de guardado, NO guard duro: disabled bloquearía el tap siguiente y el
        // onMutate ya serializa los taps encolados (ui-principles 4).
        pending && "opacity-60",
      )}
    >
      {h.metric === "time" ? (
        running ? (
          <Pause className="size-3.5" fill="currentColor" strokeWidth={0} />
        ) : (
          <Play className="size-3.5" fill="currentColor" strokeWidth={0} />
        )
      ) : h.metric === "count" ? (
        <Plus className="size-3.5" strokeWidth={2.2} />
      ) : checked ? (
        // El hero ya marca cumplido: el botón dice lo que hace, deshacer (como el sidebar).
        <RotateCcw className="size-3.5" strokeWidth={2.2} />
      ) : (
        <span className="size-3.5 rounded-full border-2 border-current opacity-60" />
      )}
    </Button>
  )
}

// El panel corrige en la escala del hábito: un día en los diarios, el total del período en
// semana/mes (consolidado en una fila — nunca reparte en días, ADR 0009).
export function HabitTileActions({
  h,
  state,
  model,
  pending,
  onQuick,
  onWrite,
}: {
  h: Habit
  state: HabitState
  model: HabitTileModel
  pending: boolean
  onQuick: () => void
  onWrite?: (dayIndex: number, valueStorage: number) => void
}) {
  const { openZoom } = useHabitOverlay()

  return (
    <span className="relative flex shrink-0 items-center gap-1.5">
      {/* Ampliar vive acá y no en el hero: el hero hace lo mismo en todo estado (acción rápida).
          Siempre en time, no sólo corriendo, para que el tile no cambie de ancho al arrancar. */}
      {h.metric === "time" && (
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          onClick={() => openZoom(h.id)}
          aria-label={`Ampliar ${h.name}`}
          className="relative opacity-100 transition-opacity focus-visible:opacity-100 max-md:size-11 md:opacity-0 md:group-hover:opacity-100"
        >
          <Maximize2 className="size-3.5 max-md:size-5" />
        </Button>
      )}
      {onWrite ? (
        <HabitPanelView habit={h} state={state} onWrite={onWrite} />
      ) : (
        <HabitPanel habit={h} state={state} />
      )}
      <HabitQuickButton h={h} model={model} pending={pending} onQuick={onQuick} />
    </span>
  )
}
