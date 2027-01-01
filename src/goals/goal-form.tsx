import { useState } from "react"
import { todayKey } from "@/core/lib/day"
import { useSnapshot } from "@/core/lib/snapshot"
import { cn } from "@/core/lib/utils"
import type { Goal, Habit } from "@/core/types/database"
import { Button } from "@/core/ui/button"
import { Field, FieldLabel } from "@/core/ui/field"
import { Input } from "@/core/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/core/ui/select"
import { ToggleGroup, ToggleGroupItem } from "@/core/ui/toggle-group"
import { useSaveGoal } from "@/goals/goals.api"
import { currencies, isMoney } from "@/goals/goals"

export const CONTROL = "h-9 max-md:h-11"
// En pantalla táctil todo el campo abre el calendario; con el ícono, el año se corta.
export const DATE = cn(
  CONTROL,
  "font-mono text-sm max-md:[&::-webkit-calendar-picker-indicator]:hidden",
)

type Source = "habit" | "money" | "count"
const SOURCES: Record<Source, string> = { habit: "Hábito", money: "Ahorro", count: "Número" }

// Lo que suma cada hábito, dicho en la etiqueta del campo.
const targetLabel = (source: Source, habit: Habit | undefined, unit: string) =>
  unit === "time"
    ? "Horas"
    : source === "money"
      ? "Monto"
      : habit?.tracks
        ? "Notas"
        : source === "habit"
          ? "Veces"
          : "Cantidad"

const sourceOf = (goal: Goal): Source =>
  goal.habit_id ? "habit" : isMoney(goal.unit) ? "money" : "count"

// Sólo los hábitos que se sostienen: sumar recaídas no es una meta.
function useLinkable() {
  return useSnapshot((snap) =>
    snap.habits
      .filter((h) => h.kind === "good")
      .toSorted((a, b) => a.created_at.localeCompare(b.created_at)),
  )
}

// Alta y edición. Al editar no se cambia de dónde sale el avance: lo ya registrado quedaría en otra unidad.
export function GoalForm({ goal, onClose }: { goal: Goal | null; onClose: () => void }) {
  const { data: habits = [] } = useLinkable()
  const save = useSaveGoal()
  const today = todayKey()
  const year = today.slice(0, 4)
  const [form, setForm] = useState(() => ({
    name: goal?.name ?? "",
    source: goal ? sourceOf(goal) : habits.length > 0 ? ("habit" as Source) : ("money" as Source),
    habit: goal?.habit_id ?? habits[0]?.id ?? "",
    currency: goal && isMoney(goal.unit) ? goal.unit : currencies()[0],
    target: goal ? String(goal.unit === "time" ? goal.target / 3600 : goal.target) : "",
    // null = el que corresponde a la fuente, hasta que se elija otro.
    start: goal?.start_day ?? null,
    end: goal?.end_day ?? `${year}-12-31`,
  }))
  const set = (patch: Partial<typeof form>) => setForm((f) => ({ ...f, ...patch }))
  const habit = habits.find((h) => h.id === form.habit)
  const unit =
    goal?.unit ??
    (form.source === "money"
      ? form.currency
      : form.source === "habit" && habit?.metric === "time"
        ? "time"
        : "count")
  // Un hábito ya trae lo registrado en el año; lo cargado a mano empieza hoy.
  const start = form.start ?? (form.source === "habit" ? `${year}-01-01` : today)
  const target = Number(form.target) * (unit === "time" ? 3600 : 1)

  function submit(e: React.FormEvent) {
    e.preventDefault()
    const name = form.name.trim()
    if (!name) return
    const values = { name, target, start_day: start, end_day: form.end }
    save.mutate(
      goal
        ? { create: false, id: goal.id, ...values }
        : {
            create: true,
            id: crypto.randomUUID(),
            ...values,
            unit,
            habit_id: form.source === "habit" ? form.habit : null,
          },
    )
    onClose()
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-5 p-6 max-md:p-4">
      <Input
        aria-label="Nombre"
        placeholder="Nombre de la meta"
        autoFocus
        required
        autoComplete="off"
        value={form.name}
        onChange={(e) => set({ name: e.target.value })}
        className="h-auto rounded-none border-0 bg-transparent px-0 pr-8 text-xl font-semibold placeholder:text-muted-foreground/50 focus-visible:ring-0 max-md:text-xl dark:bg-transparent"
      />
      {!goal && (
        <ToggleGroup
          type="single"
          aria-label="Se mide con"
          value={form.source}
          onValueChange={(v) => v && set({ source: v as Source })}
          className="max-md:h-11"
        >
          {(Object.keys(SOURCES) as Source[])
            .filter((s) => s !== "habit" || habits.length > 0)
            .map((s) => (
              <ToggleGroupItem key={s} value={s} className="max-md:h-9">
                {SOURCES[s]}
              </ToggleGroupItem>
            ))}
        </ToggleGroup>
      )}
      <div className="grid grid-cols-2 gap-4 max-md:gap-3">
        {!goal && form.source === "habit" && (
          <Choice
            id="goal-habit"
            label="Hábito"
            value={form.habit}
            options={habits.map((h) => [h.id, h.name])}
            onChange={(v) => set({ habit: v })}
          />
        )}
        <Field className={cn("gap-1", (goal !== null || form.source === "count") && "col-span-2")}>
          <FieldLabel htmlFor="goal-target">{targetLabel(form.source, habit, unit)}</FieldLabel>
          <Input
            id="goal-target"
            type="number"
            inputMode="decimal"
            step="any"
            min={0.01}
            required
            value={form.target}
            onChange={(e) => set({ target: e.target.value })}
            className={cn(CONTROL, "font-mono text-sm")}
          />
        </Field>
        {!goal && form.source === "money" && (
          <Choice
            id="goal-currency"
            label="Moneda"
            value={form.currency}
            options={currencies().map((c) => [c, c])}
            onChange={(v) => set({ currency: v })}
          />
        )}
        <Field className="gap-1">
          <FieldLabel htmlFor="goal-start">Desde</FieldLabel>
          <Input
            id="goal-start"
            type="date"
            required
            max={form.end}
            value={start}
            onChange={(e) => set({ start: e.target.value })}
            className={DATE}
          />
        </Field>
        <Field className="gap-1">
          <FieldLabel htmlFor="goal-end">Hasta</FieldLabel>
          <Input
            id="goal-end"
            type="date"
            required
            min={start}
            value={form.end}
            onChange={(e) => set({ end: e.target.value })}
            className={DATE}
          />
        </Field>
      </div>
      <div className="flex justify-end gap-2 max-md:grid max-md:grid-cols-2">
        <Button type="button" variant="ghost" block onClick={onClose}>
          Cancelar
        </Button>
        <Button type="submit" block>
          {goal ? "Guardar" : "Crear"}
        </Button>
      </div>
    </form>
  )
}

function Choice({
  id,
  label,
  value,
  options,
  onChange,
}: {
  id: string
  label: string
  value: string
  options: [string, string][]
  onChange: (value: string) => void
}) {
  return (
    <Field className="min-w-0 gap-1">
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger
          id={id}
          className="min-w-0 data-[size=default]:h-9 max-md:data-[size=default]:h-11"
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent position="popper">
          {options.map(([v, text]) => (
            <SelectItem key={v} value={v}>
              {text}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </Field>
  )
}
