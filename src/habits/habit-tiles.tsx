import { useCallback, useMemo, useState, type ReactNode } from "react"
import {
  Check,
  Circle,
  Flame,
  LayoutGrid,
  List,
  Pause,
  Plus,
  Settings2,
  Target,
} from "lucide-react"
import { Button } from "@/core/ui/button"
import { ViewPill } from "@/core/components/view-pill"
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/core/ui/empty"
import { HabitDots, HabitTileActions } from "@/habits/habit-tile-actions"
import { habitTileState, type HabitTileModel } from "@/habits/habit-tile-state"
import { ItemIcon, parseIcon, stripIconTint } from "@/core/components/icon"
import { todayKey, useToday } from "@/core/lib/day"
import { HabitsSkeleton } from "@/core/components/skeletons"
import { forceLoading, useSaveSample } from "@/core/lib/sample"
import { cn } from "@/core/lib/utils"
import { useSafeHotkeys } from "@/core/lib/hooks/use-safe-hotkeys"
import { deriveHabit, parseDay, type DayCell, type HabitState } from "@/core/store/derive"
import { displayAmount, goalText, streakText } from "@/habits/habits"
import { useHabitLog, useHabits, useSetDay } from "@/habits/habits.api"
import { HabitsDialog } from "@/habits/habits-dialog"
import { useHabitTimer } from "@/habits/habit-timer"
import { HabitZoom } from "@/habits/habit-zoom"
import { HabitFold } from "@/habits/habit-fold"
import { HabitListRow } from "@/habits/habit-list"
import { LINGER, useHabitLinger } from "@/habits/use-habit-linger"
import type { Habit, HabitMetric } from "@/core/types/database"

// La tira de hábitos de la pantalla Hoy. Sin pantalla nueva (ui-principles): vive entre el card de
// repaso y la lista de Notebooks, que es donde el usuario ya entra 2–3 veces por día.

type Entry = { h: Habit; state: HabitState }

export function HabitTiles() {
  const { data: habits = [] } = useHabits()
  const { data: log = [], isSuccess: logReady } = useHabitLog()
  const setDay = useSetDay()
  const [open, setOpen] = useState<"list" | "new" | null>(null)
  // Sin persistir, igual que el toggle de Notebooks.
  const [view, setView] = useState<"tarjetas" | "lista">("tarjetas")

  const day = useToday()
  const entries = useMemo(
    () => habits.map((h): Entry => ({ h, state: deriveHabit(h, log, parseDay(day)) })),
    [habits, log, day],
  )

  const { runningId, shown, clock, toggle } = useHabitTimer()
  const { lingering, leaving, arrived } = useHabitLinger(entries)

  // La acción rápida del cuerpo del tile, que es la misma que dispara el chord h>N.
  const quick = useCallback(
    (e: Entry) => {
      if (e.h.metric === "time") return toggle(e.h)
      const today = e.state.today
      // check = toggle (set absoluto 0/1); count = +1 relativo: el onMutate lo aplica sobre el
      // cache más fresco, así dos taps rápidos antes del repaint suman 2 aunque `today` (de la
      // render) esté viejo. Un solo mecanismo de escritura, no dos.
      if (e.h.metric === "check") {
        setDay.mutate({ habit: e.h, day: todayKey(), value: today ? 0 : 1 })
      } else {
        setDay.mutate({ habit: e.h, day: todayKey(), delta: 1 })
      }
    },
    [toggle, setDay],
  )

  useSaveSample(logReady, { habits: entries.length })

  // Sin el log no se dibuja nada. El +1 y el toggle se calculan sobre lo de hoy y el target
  // congelado sale de ese mismo cache: con el log a medio cargar, un click escribiría `amount: 1`
  // sobre la fila real del día y le pisaría el target. Mostrar 0/3 mientras carga tampoco sirve.
  if (!logReady || forceLoading()) return <HabitsSkeleton />

  const met = entries.filter((e) => e.state.met).length
  // Pendientes primero en las dos vistas: lo que falta queda en las 2 filas visibles del plegado.
  // toSorted es estable → dentro de cada grupo sigue created_at. Los atajos h>N NO siguen este
  // orden (van por created_at, abajo): el dígito de un hábito no cambia cuando lo cumplís.
  // Recién cumplido = todavía pendiente para el orden mientras dura su linger.
  const done = (e: Entry) => e.state.met && !lingering.has(e.h.id)
  const sorted = entries.toSorted((a, b) => Number(done(a)) - Number(done(b)))
  const props = (e: Entry) => ({
    e,
    total: runningId === e.h.id ? shown : e.state.total,
    running: runningId === e.h.id,
    clock: runningId === e.h.id ? clock : null,
    pending: setDay.isPending,
    onQuick: () => quick(e),
    lingering: lingering.has(e.h.id),
    leaving: leaving === e.h.id,
  })

  return (
    <div className="mb-8">
      {/* Misma cabecera que Notebooks — mismo `text-xl` + contador `mono-dim`. Antes la tira aparecía
          sin nombre entre el card de repaso y Notebooks, y la única acción era un botón primario que
          pesaba más que los hábitos: crear más competía con lo que ya tenías. */}
      <div data-section="habitos" className="mb-4 flex items-center gap-3">
        <h2 className="text-xl font-semibold tracking-tight">
          {/* El título + contador abren la misma lista que "Todos": área de click grande. */}
          <button
            type="button"
            onClick={() => setOpen("list")}
            className="group flex cursor-pointer items-baseline gap-3 rounded-md outline-none focus-visible:ring-3 focus-visible:ring-ring/50 max-md:flex-col max-md:items-start max-md:gap-0.5"
          >
            Hábitos
            {/* `met` es por PERÍODO, no por día (ADR 0009): un `3 por semana` cuenta como cumplido
                con la semana hecha. De ahí "cumplidos" y no "hoy". */}
            {entries.length > 0 && (
              <span className="mono-dim whitespace-nowrap transition-colors group-hover:text-foreground">
                {met}/{entries.length} cumplidos
              </span>
            )}
          </button>
        </h2>

        <div className="ml-auto flex items-center gap-3 max-md:gap-2">
          {entries.length > 0 && (
            <>
              <ViewPill
                value={view}
                onChange={setView}
                options={{ tarjetas: <LayoutGrid />, lista: <List /> }}
                className="max-md:hidden"
              />
              <Button
                variant="secondary"
                className="max-md:h-10 max-md:px-4"
                aria-label="Ver todos los hábitos"
                onClick={() => setOpen("list")}
              >
                <Settings2 />
                Todos
              </Button>
            </>
          )}
          <Button
            variant="secondary"
            onClick={() => setOpen("new")}
            aria-label="Nuevo hábito"
            className="max-md:h-10 max-md:px-4"
          >
            <Plus />
            Nuevo
          </Button>
        </div>
      </div>

      {/* Tarjetas: grid auto-fill 310px (3 por fila en desktop), plegado a 2 filas. Lista: el tile
          comprimido a una fila, 2 columnas — 8 hábitos entran sin plegar. */}
      {entries.length === 0 ? (
        <Empty className="hatch rounded-xl bg-card py-10 shadow-card">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Target />
            </EmptyMedia>
            <EmptyTitle>Sin hábitos.</EmptyTitle>
            <EmptyDescription>Creá uno con Nuevo.</EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : view === "lista" ? (
        <div className="grid gap-2 md:grid-cols-2">
          {sorted.map((e) => (
            <HabitListRow key={e.h.id} {...props(e)} />
          ))}
        </div>
      ) : (
        <HabitFold
          items={sorted}
          grid="grid grid-cols-[repeat(auto-fill,minmax(310px,1fr))] gap-3"
          arrived={arrived}
          render={(e) => <HabitTile key={e.h.id} {...props(e)} />}
        />
      )}

      {/* El dígito no se dibuja: mismo trato que g>1..9, que monta hotkeys invisibles y vive en el
          cheatsheet. La numeración es el orden de la tira (created_at), que nada reordena. */}
      {entries.slice(0, 9).map((e, i) => (
        <HabitHotkey key={e.h.id} n={i + 1} onHit={() => quick(e)} />
      ))}

      {/* Se monta abierto y se desmonta al cerrar: así el `+` entra derecho
          al form y "ver todos" a la lista, sin que el estado del anterior sobreviva. */}
      {open && <HabitsDialog startNew={open === "new"} onClose={() => setOpen(null)} />}
    </div>
  )
}

function HabitTile({
  e: { h, state },
  total,
  running,
  clock,
  pending,
  onQuick,
  lingering,
  leaving,
}: {
  e: Entry
  total: number
  running: boolean
  clock: string | null
  pending: boolean
  onQuick: () => void
  lingering: boolean
  leaving: boolean
}) {
  const model = habitTileState(h, total, running, clock)
  const { block, run: r } = model
  const { paused } = r
  // Glifo: 'lucide:Name' sin el tinte; null = fallback; undefined = imagen/emoji → sin glifo.
  const parsedIcon = parseIcon(h.icon)
  const glyph =
    parsedIcon.kind === "empty"
      ? null
      : parsedIcon.kind === "lucide"
        ? stripIconTint(h.icon)
        : undefined
  const [zoom, setZoom] = useState(false)
  // Estable: HabitZoom lo tiene de dep y el tile repinta cada segundo con el timer.
  const closeZoom = useCallback(() => setZoom(false), [])

  return (
    // Bloque que sube sobre hatch (spec, ADR 0023): vacío = hatch, progreso = bloque a pct.
    <div
      // data-habit = el FLIP de use-habit-linger lo desliza cuando cambia el orden.
      data-habit={h.id}
      className={cn(
        "group hatch relative flex min-h-35 flex-col justify-between gap-3 overflow-hidden rounded-xl bg-card p-4 shadow-card",
        leaving && "animate-out fill-mode-forwards fade-out zoom-out-95 duration-200 ease-out",
      )}
    >
      <span
        aria-hidden
        style={{ height: `${block}%` }}
        className={cn(
          "absolute inset-x-0 bottom-0 rounded-xl bg-habit-block transition-[height] duration-300 ease-out motion-reduce:transition-none",
          paused && "opacity-60",
        )}
      />
      {/* Linger: barrido verde de abajo arriba + barra que se vacía hasta que el tile se va. */}
      {lingering && (
        <>
          <span aria-hidden className="habit-sweep absolute inset-0 rounded-xl bg-signal/10" />
          <span
            aria-hidden
            className="absolute inset-x-4 bottom-2 h-0.5 overflow-hidden rounded-dot bg-signal/15"
          >
            <span
              className="habit-drain block h-full bg-signal"
              style={{ animationDuration: `${LINGER}ms` }}
            />
          </span>
        </>
      )}

      {/* Glifo (prototype habit-tint, "Puck grande"): el ícono a escala de cartel, tenue y mono — la
          identidad sale de la forma, no del color (ADR 0023). Sin tinte, y solo lucide: una foto o un
          emoji a 128px no se lee como marca de agua. */}
      {glyph !== undefined && (
        <span
          aria-hidden
          className="pointer-events-none absolute -right-6 -bottom-8 text-foreground/8"
        >
          <ItemIcon icon={glyph} fallback={Target} className="size-32" />
        </span>
      )}

      <div className="relative flex items-center gap-3">
        {/* Toda la fila es UNA zona de click (stretched button): ícono y nombre quedan debajo y el
            hit target es el ancho entero. Mouse-only — teclado y lector usan el botón de la derecha,
            que ya hace lo mismo; sin esto eran 3 tab stops con el mismo label. El panel (z encima)
            sigue abriendo lo suyo. */}
        <button
          type="button"
          tabIndex={-1}
          aria-hidden
          onClick={onQuick}
          className="absolute -inset-1.5 cursor-pointer rounded-lg"
        />
        <span
          className={cn(
            "flex size-11 shrink-0 items-center justify-center rounded-pill bg-muted text-foreground transition-colors",
            running && "text-signal",
          )}
        >
          {running ? (
            <Pause size={20} fill="currentColor" strokeWidth={0} />
          ) : (
            <ItemIcon icon={h.icon} fallback={Target} className="size-6" />
          )}
        </span>

        <HabitTileInfo h={h} total={total} model={model} />

        <HabitTileActions
          h={h}
          state={state}
          total={total}
          running={running}
          pending={pending}
          quickLabel={model.quickLabel}
          onQuick={onQuick}
          onZoom={() => setZoom(true)}
        />
      </div>

      <div className="relative flex flex-col gap-3">
        <HabitTileValue h={h} state={state} model={model} onHero={onQuick} celebrate={lingering} />
      </div>

      {zoom && (
        <HabitZoom h={h} total={total} r={r} block={block} onQuick={onQuick} onClose={closeZoom} />
      )}
    </div>
  )
}

// Etiqueta corta junto al nombre: dice en qué estado está, el número grande dice cuánto.
const STATUS_METRIC: Record<HabitMetric, (m: HabitTileModel) => ReactNode> = {
  check: (m) => (m.checked ? <Check size={14} strokeWidth={3} /> : "hoy"),
  count: (m) => `${m.valueText}${m.subText}`,
  time: (m) => `${m.valueText}${m.subText}`,
}

function StatusLabel({ h, total, model }: { h: Habit; total: number; model: HabitTileModel }) {
  const { tone, run: r } = model
  // Corriendo el dato pasa a reloj con punto que pulsa; pausado = punto fijo.
  if (r.running)
    return (
      <span className="inline-flex items-center gap-1.5 text-signal">
        <i aria-hidden className="size-1.5 animate-pulse rounded-dot bg-current" />
        {r.clock}
      </span>
    )
  // Pasarse gana a "pausado": un `bad` time sobre el techo también cumple paused (!met).
  if (tone === "over")
    return <span className="text-destructive">+{displayAmount(h, total - h.target)}</span>
  if (r.paused)
    return (
      <span className="inline-flex items-center gap-1.5">
        <i aria-hidden className="size-1.5 rounded-dot bg-current" />
        pausado
      </span>
    )
  if (tone === "clean") return <span className="text-signal">limpio</span>
  // Cumplido = check verde en count/time, junto a su fracción. En check el ✓ grande ya está en
  // el hero: acá va texto para no repetirlo.
  if (tone === "done")
    return h.metric === "check" ? (
      <span className="text-signal">hecho</span>
    ) : (
      <span className="inline-flex items-center gap-1 text-signal">
        <Check role="img" aria-label="cumplido" size={14} strokeWidth={3} />
        {STATUS_METRIC[h.metric](model)}
      </span>
    )
  return <span>{STATUS_METRIC[h.metric](model)}</span>
}

function HabitTileInfo({ h, total, model }: { h: Habit; total: number; model: HabitTileModel }) {
  return (
    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
      <span className="block truncate text-base font-medium">{h.name}</span>
      <span
        className={cn(
          "flex h-3.5 items-center font-mono text-xs leading-none tabular-nums",
          model.tone !== "over" && "text-muted-foreground",
        )}
      >
        <StatusLabel h={h} total={total} model={model} />
      </span>
    </span>
  )
}

function HabitTileValue({
  h,
  state,
  model,
  onHero,
  celebrate,
}: {
  h: Habit
  state: { streak: number; days: DayCell[] }
  model: HabitTileModel
  onHero: () => void
  celebrate?: boolean
}) {
  return (
    <>
      {/* text-stat: 40px, peso por tema (--stat-weight).
          El hero es zona de click en toda métrica (mouse-only, igual que la fila de arriba). */}
      <button
        type="button"
        tabIndex={-1}
        aria-hidden
        onClick={onHero}
        className={cn(
          "flex w-fit cursor-pointer items-baseline text-stat tabular-nums",
          model.toneClass,
        )}
      >
        {h.metric === "check" ? (
          model.checked ? (
            <Check className={cn("size-9.5", celebrate && "habit-draw")} strokeWidth={2.25} />
          ) : (
            <Circle className="size-9.5" strokeWidth={1.5} strokeDasharray="3 3" />
          )
        ) : (
          <>
            {model.valueText}
            {model.subText && (
              <small className="ml-0.5 text-sm font-normal tracking-normal text-muted-foreground">
                {model.subText}
              </small>
            )}
          </>
        )}
      </button>
      <span className="flex items-center justify-between gap-2 font-mono text-2xs leading-none text-muted-foreground">
        <span className="flex min-w-0 items-center gap-1.5">
          <span className="truncate">{goalText(h)}</span>
          {state.streak >= 2 && (
            <span className="inline-flex items-center gap-1 tabular-nums">
              <Flame size={10} />
              {streakText(h, state.streak)}
            </span>
          )}
        </span>
        {/* Placa: aísla los dots del hatch y del glifo (mismo tono que --track en dark). */}
        <span className="-mx-1.5 -my-1 rounded-pill bg-card/60 px-1.5 py-1">
          <HabitDots h={h} dots={state.days.slice(-7)} />
        </span>
      </span>
    </>
  )
}

// Un componente = un hook por dígito, no un solo useHotkeys con los 9: la lib comparte el buffer
// de secuencia entre los atajos de una misma llamada, así que "h>1","h>2",… se pisarían y sólo
// dispararía el primero (mismo motivo que NotebookHotkey en app.tsx).
function HabitHotkey({ n, onHit }: { n: number; onHit: () => void }) {
  useSafeHotkeys(`h>${n}`, onHit, { sequenceTimeoutMs: 900, preventDefault: true }, [onHit])
  return null
}
