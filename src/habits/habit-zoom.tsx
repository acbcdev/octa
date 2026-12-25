import { createContext, useContext, useEffect, useMemo, useRef, type MouseEvent } from "react"
import { Dialog } from "radix-ui"
import { Pause, Play } from "lucide-react"
import { useToday } from "@/core/lib/day"
import { useEventListener } from "@/core/hooks/use-event-listener"
import { useOverlayBackHandler } from "@/core/lib/overlay-stack"
import { cn } from "@/core/lib/utils"
import { deriveHabit, parseDay } from "@/core/store/derive"
import { displayAmount, displayTarget } from "@/habits/habits"
import { useHabitLog, useHabits } from "@/habits/habits.api"
import { habitTileState, type Run } from "@/habits/habit-tile-state"
import { useHabitTimer } from "@/habits/habit-timer"
import type { Habit } from "@/core/types/database"

// Seam de overlays de hábitos hacia ShellOverlay: una sola función para abrir HabitZoom por
// habitId y una para abrir el HabitsDialog único, respetando la invariante de un solo modal.
export type HabitOverlayActions = {
  openZoom: (habitId: string) => void
  openHabits: (mode: "list" | "new") => void
}

const noop = () => {}

export const HabitOverlayContext = createContext<HabitOverlayActions>({
  openZoom: noop,
  openHabits: noop,
})

export function useHabitOverlay() {
  return useContext(HabitOverlayContext)
}

// Host único del zoom fullscreen (montado en ShellOverlay, simétrico a HabitTimerHost).
// Deriva en vivo el hábito, su total y el reloj del Cronómetro; si el hábito se borra/archiva
// mientras el zoom está abierto, cierra limpio.
export function HabitZoomHost({ habitId, onClose }: { habitId: string; onClose: () => void }) {
  const { data: habits = [], isSuccess: habitsReady } = useHabits()
  const { data: log = [] } = useHabitLog()
  const day = useToday()
  const { runningId, shown, clock, toggle } = useHabitTimer()

  const h = useMemo(() => habits.find((x) => x.id === habitId), [habits, habitId])
  const state = useMemo(() => (h ? deriveHabit(h, log, parseDay(day)) : null), [h, log, day])

  useEffect(() => {
    if (habitsReady && !h) onClose()
  }, [habitsReady, h, onClose])

  if (!h || !state) return null

  const running = runningId === h.id
  const total = running ? shown : state.total
  const { block, run } = habitTileState(h, total, running, running ? clock : null)

  return (
    <HabitZoomDialog
      h={h}
      total={total}
      r={run}
      block={block}
      onQuick={() => toggle(h)}
      onClose={onClose}
    />
  )
}

// Modo ampliado del cronómetro: el tile llevado a pantalla completa, tipo protector de pantalla.
// Mismo lenguaje (ADR 0023): card + hatch y el bloque que sube con el progreso; nombre arriba a la
// izquierda y pausa arriba a la derecha, como en el tile. El número también pausa/reanuda; tocar
// el fondo (o Esc) cierra.
function HabitZoomDialog({
  h,
  total,
  r,
  block,
  onQuick,
  onClose,
}: {
  h: Habit
  total: number
  r: Run
  block: number
  onQuick: () => void
  onClose: () => void
}) {
  // Fullscreen nativo + wake lock, mejor-effort (mismo criterio que use-focus-mode): el effect
  // corre dentro de la activación del click que abrió. iPhone no tiene requestFullscreen sobre
  // elementos — queda el overlay fixed.
  // Si ya había fullscreen activo (ej. Focus Mode ?focus=1), no lo pisamos ni lo salimos al cerrar.
  const requestedFullscreen = useRef(false)
  const enteredFullscreen = useRef(false)

  useEffect(() => {
    let cancelled = false
    let lock: WakeLockSentinel | undefined

    if (!document.fullscreenElement) {
      const req = document.documentElement.requestFullscreen?.()
      if (req) {
        requestedFullscreen.current = true
        req
          .then(() => {
            if (cancelled) {
              if (document.fullscreenElement) void document.exitFullscreen?.()
            } else {
              enteredFullscreen.current = true
            }
          })
          .catch(() => {
            requestedFullscreen.current = false
          })
      }
    }

    navigator.wakeLock
      ?.request("screen")
      .then((l) => {
        if (cancelled) void l.release()
        else lock = l
      })
      .catch(() => {})

    return () => {
      cancelled = true
      if (enteredFullscreen.current && document.fullscreenElement) {
        void document.exitFullscreen?.()
      }
      requestedFullscreen.current = false
      enteredFullscreen.current = false
      void lock?.release()
    }
  }, [])

  // Esc del browser sale del fullscreen → cerramos (solo si este zoom entró en fullscreen).
  useEventListener(document, "fullscreenchange", () => {
    if (document.fullscreenElement) {
      if (requestedFullscreen.current) enteredFullscreen.current = true
    } else if (enteredFullscreen.current) {
      enteredFullscreen.current = false
      onClose()
    }
  })

  useOverlayBackHandler(true, onClose)

  const toggle = (e: MouseEvent) => {
    e.stopPropagation()
    onQuick()
  }

  return (
    <Dialog.Root open onOpenChange={(o) => !o && onClose()}>
      <Dialog.Portal>
        <Dialog.Content
          aria-describedby={undefined}
          onClick={onClose}
          className="hatch fixed inset-0 z-50 flex cursor-pointer items-center justify-center bg-card outline-none"
        >
          <span
            aria-hidden
            style={{ height: `${block}%` }}
            className={cn(
              "absolute inset-x-0 bottom-0 bg-habit-block transition-[height] duration-1000 ease-linear",
              r.paused && "opacity-60",
            )}
          />

          {/* Corriendo = verde que pulsa; pausado = gris + la palabra, mismo trato que el tile. */}
          <Dialog.Title
            className={cn(
              "absolute top-[calc(2rem+env(safe-area-inset-top))] left-[calc(2rem+env(safe-area-inset-left))] flex items-center gap-2 font-mono text-sm",
              r.running ? "text-signal" : "text-muted-foreground",
            )}
          >
            <i
              aria-hidden
              className={cn("size-2 rounded-dot bg-current", r.running && "animate-pulse")}
            />
            {h.name}
            {!r.running && <span>· pausado</span>}
          </Dialog.Title>

          <button
            type="button"
            onClick={toggle}
            aria-label={r.running ? `Pausar ${h.name}` : `Reanudar ${h.name}`}
            className="absolute top-[calc(1.5rem+env(safe-area-inset-top))] right-[calc(1.5rem+env(safe-area-inset-right))] flex size-12 items-center justify-center rounded-pill bg-foreground text-background"
          >
            {r.running ? (
              <Pause size={18} fill="currentColor" strokeWidth={0} />
            ) : (
              <Play size={18} fill="currentColor" strokeWidth={0} />
            )}
          </button>

          {/* Mouse-only, igual que el hero del tile: teclado usa el botón de arriba. */}
          <button
            type="button"
            tabIndex={-1}
            aria-hidden
            onClick={toggle}
            className={cn(
              "relative flex items-baseline select-none text-[min(24vw,42vh)] leading-none font-normal tracking-tighter tabular-nums transition-colors dark:font-light",
              !r.running && "text-muted-foreground",
            )}
          >
            {r.clock ?? displayAmount(h, total)}
            <small className="ml-[0.15em] text-[0.12em] font-normal tracking-normal text-muted-foreground">
              /{displayTarget(h)} min
            </small>
          </button>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
