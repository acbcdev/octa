import { useState } from "react"
import { CalendarDays, Check, ChevronLeft, Clock, Hash, Target, Trash2 } from "lucide-react"
import { Button } from "@/core/ui/button"
import { Input } from "@/core/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/core/ui/select"
import { cn } from "@/core/lib/utils"
import { IconPicker } from "@/core/components/icon"
import type { HabitLogRow } from "@/core/store/types"
import { displayTarget, fromDisplay, goalText } from "@/habits/habits"
import { useSaveHabit } from "@/habits/habits.api"
import type { Habit, HabitMetric, HabitPeriod } from "@/core/types/database"

import { HabitGraph } from "@/habits/habit-graph"

const METRIC: [HabitMetric, string][] = [
  ["check", "Hecho"],
  ["count", "Cantidad"],
  ["time", "Tiempo"],
]

const PERIOD: [HabitPeriod, string][] = [
  ["day", "cada día"],
  ["week", "por semana"],
  ["month", "por mes"],
]

// El ícono del pill cambia con la métrica: es lo único que distingue los tres pills de un vistazo
// cuando el texto ya scrolleó de la cabeza.
const METRIC_ICON: Record<HabitMetric, typeof Target> = {
  check: Check,
  count: Hash,
  time: Clock,
}

// "min" no pluraliza en español; "vez/veces" sí. En `check` la meta es 1 y el pill ni aparece.
const UNIT: Record<HabitMetric, [string, string]> = {
  check: ["vez", "vez"],
  count: ["vez", "veces"],
  time: ["min", "min"],
}

// El único hint que sobrevive, y sólo cuando aplica: un lun/mié/vie NO se marca en un calendario,
// se modela como cupo (ADR 0009). Sin esta línea el usuario busca dónde elegir los días.
const CUPO = "Es un cupo: no importa qué día lo hagas."

const PILL =
  "inline-flex h-8 items-center gap-1.5 rounded-pill border border-input pr-3 pl-2.5 text-sm text-fg-secondary"

// Pill con el Select de shadcn: el popover de Radix va en Portal, así que no se pelea con el IconPicker.
function SelectPill<T extends string>({
  icon: Icon,
  label,
  value,
  options,
  onChange,
}: {
  icon: typeof Target
  label: string
  value: T
  options: [T, string][]
  onChange: (v: T) => void
}) {
  return (
    <Select value={value} onValueChange={(v) => onChange(v as T)}>
      <SelectTrigger aria-label={label} className={cn(PILL, "w-fit py-0 hover:bg-accent")}>
        <Icon className="size-3.5 text-muted-foreground" aria-hidden />
        <SelectValue />
      </SelectTrigger>
      <SelectContent position="popper" align="start">
        {options.map(([v, text]) => (
          <SelectItem key={v} value={v}>
            {text}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

function initialHabitDraft(habit: Habit | null) {
  return {
    name: habit?.name ?? "",
    icon: habit?.icon ?? null,
    metric: habit?.metric ?? ("check" as HabitMetric),
    target: String(habit ? displayTarget(habit) : 1),
    period: habit?.period ?? ("day" as HabitPeriod),
  }
}

function draftChanged(
  habit: Habit | null,
  draft: ReturnType<typeof initialHabitDraft>,
  target: number,
) {
  return habit
    ? draft.name !== habit.name ||
        draft.icon !== habit.icon ||
        draft.metric !== habit.metric ||
        draft.period !== habit.period ||
        target !== habit.target
    : draft.name.trim() !== ""
}

// Dos bloques y la historia en el medio: el nombre como título y una tira de pills con el resto. Se
// probaron dos pasos (qué / cuánto), cards verticales con descripción y una grilla de propiedades
// con labels; las tres sobran — con tres propiedades el label es más largo que el valor.
export function HabitForm({
  habit,
  log,
  onBack,
  onCancelNew,
  onCreate,
  onCreateFailed,
  onArchive,
}: {
  habit: Habit | null
  log: HabitLogRow[]
  onBack: () => void
  onCancelNew: () => void
  onCreate: () => void
  onCreateFailed: () => void
  onArchive: (h: Habit) => void
}) {
  const save = useSaveHabit()
  const initial = initialHabitDraft(habit)
  const [draft, setDraft] = useState(initial)
  const set =
    <K extends keyof typeof draft>(k: K) =>
    (v: (typeof draft)[K]) =>
      setDraft((d) => ({ ...d, [k]: v }))
  const { name, icon, metric, target, period } = draft

  // En `check` la meta es 1 y no se pide: o lo hiciste o no. En el resto, piso 1 — una meta de 0 se
  // cumpliría sola todos los días.
  // Para time, el input es minutos pero se guarda en segundos (0011) — la view hace la conversión.
  const rawTarget = metric === "check" ? 1 : Math.max(1, Number(target) || 1)
  const goal = {
    kind: "good" as const,
    metric,
    period,
    target: fromDisplay(metric, rawTarget),
  }

  const dirty = draftChanged(habit, draft, goal.target)

  function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!dirty) return
    if (!habit) onCreate()
    save.mutate(
      {
        id: habit?.id,
        name,
        icon,
        // La app sólo sirve para SOSTENER hábitos, no para dejarlos: `Evitar` salió del form. La
        // columna sigue en la DB y `deriveHabit` sigue sabiendo puntuar un `bad` — los hábitos malos
        // que ya existan siguen andando, pero no se crean más desde acá.
        kind: habit?.kind ?? "good",
        metric,
        // Editar la meta no toca el log: cada fila lleva su target congelado (ADR 0009), así que
        // sólo el período actual se re-puntúa.
        target: goal.target,
        period,
        // `days` salió del form: no entraba en `met`, ni en la racha, ni en los 14 días (ADR 0009).
        // Un lun/mié/vie se modela como `3 por semana`. La columna sigue en la DB; el form la deja
        // en null.
        days: null,
      },
      { onError: onCreateFailed },
    )
  }

  return (
    <form onSubmit={submit} className="flex h-full flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto px-5 pt-4 pb-4 md:px-8 md:pt-7">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="-ml-2 mb-2 md:hidden"
          onClick={onBack}
        >
          <ChevronLeft />
          Hábitos
        </Button>
        {/* El nombre es el título, no un campo más: sin borde, sin label. El ícono va pegado a la
            izquierda como el emoji de una página. */}
        <div className="mb-4 flex items-center gap-2">
          <IconPicker
            icon={icon}
            onChange={set("icon")}
            className="rounded-lg border-0 bg-transparent hover:bg-accent dark:bg-transparent"
          />
          <Input
            id="habit-name"
            aria-label="Nombre"
            autoFocus={!habit}
            required
            autoComplete="off"
            value={name}
            onChange={(e) => set("name")(e.target.value)}
            placeholder="Nombre del hábito"
            className="h-auto rounded-none border-0 bg-transparent px-0 text-2xl font-semibold placeholder:text-muted-foreground/50 focus-visible:ring-0 dark:bg-transparent"
          />
          {/* Arriba y lejos de Cancelar/Guardar: es la acción destructiva, no va al lado de las seguras. */}
          {habit && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Eliminar hábito"
              className="text-muted-foreground hover:text-destructive"
              onClick={() => onArchive(habit)}
            >
              <Trash2 />
            </Button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <SelectPill
            icon={METRIC_ICON[metric]}
            label="Se mide en"
            value={metric}
            options={METRIC}
            onChange={set("metric")}
          />

          {/* En `check` la meta es 1 y no se elige: el pill directamente no existe. Acá el número se
              edita EN el pill — un popover para escribir un entero es un click de más. */}
          {metric !== "check" && (
            <div
              className={cn(
                PILL,
                "gap-1 focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50",
              )}
            >
              <Target className="size-3.5 text-muted-foreground" aria-hidden />
              <input
                id="habit-target"
                type="number"
                min={1}
                required
                value={target}
                onChange={(e) => set("target")(e.target.value)}
                aria-label={metric === "time" ? "Minutos" : "Veces"}
                className="w-9 bg-transparent text-center tabular-nums outline-none max-md:text-md [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
              />
              <span className="text-muted-foreground">
                {UNIT[metric][goal.target === 1 ? 0 : 1]}
              </span>
            </div>
          )}

          <SelectPill
            icon={CalendarDays}
            label="Frecuencia"
            value={period}
            options={PERIOD}
            onChange={set("period")}
          />
        </div>

        {period !== "day" && <p className="mt-3 text-xs text-muted-foreground">{CUPO}</p>}

        {/* La historia es la del hábito GUARDADO: un draft a medio editar no re-dibuja 26 semanas. */}
        {habit && <HabitGraph habit={habit} log={log} />}
      </div>

      <div className="flex items-center justify-end gap-2 border-t px-5 py-3 max-md:grid max-md:grid-cols-2">
        {/* La meta escrita, en vivo: es la misma línea que va a mostrar el tile. */}
        <span className="mono-dim mr-auto text-xs max-md:col-span-2">{goalText(goal)}</span>
        <Button
          type="button"
          variant="ghost"
          block
          // Sin cambios no hay draft que descartar; en el alta sí vuelve al anterior.
          disabled={!!habit && !dirty}
          onClick={() => (habit ? setDraft(initial) : onCancelNew())}
        >
          Cancelar
        </Button>
        <Button type="submit" block disabled={!dirty}>
          {habit ? "Guardar" : "Crear"}
        </Button>
      </div>
    </form>
  )
}
