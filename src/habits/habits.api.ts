import { store } from "@/core/store"
import { frozenTarget, parseDay, periodKey } from "@/core/store/derive"
import { useSnapshot, useSnapshotMutation } from "@/core/lib/snapshot"
import { toast } from "sonner"
import type { Habit } from "@/core/types/database"
import type { HabitDayInput, HabitInput, HabitLogRow } from "@/core/store/types"

// Hábitos vivos, en orden de creación. Ese orden es el de la tira y el del chord h>1..9: si algo
// lo reordenara, h>2 sería otro hábito según el día.
// El de lectura (`tracks`) no va: no se registra a mano, vive en el header de Hoy y en Ajustes.
export function useHabits() {
  return useSnapshot((snap) =>
    snap.habits
      .filter((h) => !h.tracks)
      .toSorted((a, b) => a.created_at.localeCompare(b.created_at)),
  )
}

export function useHabitLog() {
  return useSnapshot((snap) => snap.habitLog)
}

export type SetDayInput = {
  habit: Habit
  day: string
  value?: number
  delta?: number
  // `"day"` (default): escribe solo la fila de `day` (tile, cronómetro, diarios).
  // `"period"`: para `week`/`month`, opera sobre el TOTAL del período que contiene `day`
  // consolidando en `day` (`repDay`) y poniendo en 0 el resto de filas del período cuando
  // corresponde (ADR 0009), en una sola mutación atómica.
  scope?: "day" | "period"
}

const singleRow = (
  log: HabitLogRow[],
  habit: Habit,
  day: string,
  amount: number,
  prev?: HabitLogRow,
): HabitDayInput => ({
  habit_id: habit.id,
  day,
  amount: Math.max(0, amount),
  target: prev?.target ?? frozenTarget(log, habit.id, day, habit.target),
})

// Planificador puro de escrituras de `habit_log`. Devuelve el conjunto mínimo de filas a escribir
// preservando el `target` congelado de cada fila existente (ADR 0009).
export function planHabitLogWrite(log: HabitLogRow[], input: SetDayInput): HabitDayInput[] {
  const { habit, day, value, delta, scope = "day" } = input
  const prev = log.find((r) => r.habit_id === habit.id && r.day === day)

  if (scope !== "period" || habit.period === "day") {
    const amount = value !== undefined ? value : (prev?.amount ?? 0) + (delta ?? 0)
    return [singleRow(log, habit, day, amount, prev)]
  }

  const key = periodKey(parseDay(day), habit.period)
  const periodRows = log.filter(
    (r) => r.habit_id === habit.id && periodKey(parseDay(r.day), habit.period) === key,
  )
  const others = periodRows.filter((r) => r.day !== day && r.amount !== 0)

  const consolidate = (total: number): HabitDayInput[] => [
    ...others.map((r) => ({ habit_id: habit.id, day: r.day, amount: 0, target: r.target })),
    singleRow(log, habit, day, total, prev),
  ]

  if (value !== undefined) return consolidate(value)

  const d = delta ?? 0
  const repAmount = prev?.amount ?? 0
  if (d >= 0 || repAmount + d >= 0) {
    return [singleRow(log, habit, day, repAmount + d, prev)]
  }

  // Delta negativo que `repDay` solo no puede absorber: descuenta del total del período
  // consolidando el remanente en `repDay` y poniendo en 0 el resto de filas del período.
  const periodTotal = periodRows.reduce((sum, r) => sum + r.amount, 0)
  return consolidate(periodTotal + d)
}

function applyHabitLogWrite(log: HabitLogRow[], writes: HabitLogRow[]): HabitLogRow[] {
  const byKey = new Map(writes.map((r) => [`${r.habit_id}:${r.day}`, r]))
  const next = log.map((r) => {
    const k = `${r.habit_id}:${r.day}`
    const updated = byKey.get(k)
    if (!updated) return r
    byKey.delete(k)
    return updated
  })
  for (const r of byKey.values()) next.push(r)
  return next
}

// Puente entre `sow` (onMutate, síncrono sobre cache fresco) y `mutationFn`: evita recalcular el
// delta dos veces (mutate → sow → fn) cuando un solo `scope: "period"` escribe varias filas.
const plannedWrites = new WeakMap<SetDayInput, HabitDayInput[][]>()

// El ÚNICO camino de escritura del log: se escriben las filas planificadas sobre `(habit_id, day)`.
// El +1 del tile, el toggle de un check, el panel (día y período) y la pausa del cronómetro pasan
// todos por acá. `value = 0` deja la fila en cero: no se borra nada.
// `sow` lee el cache más fresco en el instante del mutate, así dos taps rápidos suman 2 y un
// fallo en cualquier fila de un período revierte todo el snapshot en un solo rollback (ADR 0008).
export function useSetDay() {
  return useSnapshotMutation(
    async (input: SetDayInput, snap) => {
      const queue = plannedWrites.get(input)
      const rows = queue?.shift() ?? planHabitLogWrite(snap?.habitLog ?? [], input)
      for (const r of rows) await store.save("habit_log", r)
    },
    {
      sow: (snap, input) => {
        if (!snap) return snap
        const rows = planHabitLogWrite(snap.habitLog, input)
        const queue = plannedWrites.get(input) ?? []
        queue.push(rows)
        plannedWrites.set(input, queue)
        return { ...snap, habitLog: applyHabitLogWrite(snap.habitLog, rows) }
      },
    },
  )
}

// Alta y edición en la misma mutation: el form del dialog es el mismo con y sin `id`.
// Editar target/period/metric NO toca el log — las rachas viejas quedan intactas porque cada fila
// lleva su target congelado (ADR 0009).
export function useSaveHabit() {
  return useSnapshotMutation((input: HabitInput) => store.save("habits", input))
}

// Archivar = soft delete. NUNCA DELETE (CONTEXT.md): el habit_log queda intacto.
export function useArchiveHabit() {
  return useSnapshotMutation((id: string) => store.softDelete("habits", id), {
    onSuccess: () => toast.success("Hábito archivado"),
  })
}
