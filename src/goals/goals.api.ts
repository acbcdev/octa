import { toast } from "sonner"
import { todayKey } from "@/core/lib/day"
import { useSnapshot, useSnapshotMutation } from "@/core/lib/snapshot"
import { store } from "@/core/store"
import type { GoalInput, GoalLogInput } from "@/core/store/types"
import type { Goal } from "@/core/types/database"
import { goalEntries } from "@/goals/goals"

export function useGoals() {
  return useSnapshot((snap) => goalEntries(snap, todayKey()))
}

// El id lo elige el cliente: lo que se ve al instante y la fila guardada son la misma.
type NewGoal = Required<GoalInput>

export function useSaveGoal() {
  return useSnapshotMutation(
    ({ create, ...goal }: ({ create: false } & GoalInput) | ({ create: true } & NewGoal)) =>
      store.save("goals", goal, { create }),
    {
      sow: (snap, { create, ...goal }) => {
        if (!snap) return snap
        if (!create)
          return {
            ...snap,
            goals: snap.goals.map((g) => (g.id === goal.id ? { ...g, ...goal } : g)),
          }
        const row: Goal = {
          ...(goal as NewGoal),
          user_id: "",
          deleted_at: null,
          created_at: new Date().toISOString(),
        }
        return { ...snap, goals: [...snap.goals, row] }
      },
    },
  )
}

export function useDeleteGoal() {
  return useSnapshotMutation((id: string) => store.softDelete("goals", id), {
    sow: (snap, id) => snap && { ...snap, goals: snap.goals.filter((g) => g.id !== id) },
  })
}

export function useAddProgress() {
  return useSnapshotMutation(
    (row: Required<GoalLogInput>) => store.save("goal_log", row, { create: true }),
    {
      sow: (snap, row) =>
        snap && {
          ...snap,
          goalLog: [
            ...snap.goalLog,
            { ...row, user_id: "", deleted_at: null, created_at: new Date().toISOString() },
          ],
        },
    },
  )
}

export function useDeleteProgress() {
  return useSnapshotMutation((id: string) => store.softDelete("goal_log", id), {
    sow: (snap, id) => snap && { ...snap, goalLog: snap.goalLog.filter((r) => r.id !== id) },
  })
}

// Sumar uno con un toque, con salida por si fue sin querer.
export function useAddOne() {
  const add = useAddProgress()
  const remove = useDeleteProgress()
  return (goal: Goal) => {
    const id = crypto.randomUUID()
    add.mutate(
      { id, goal_id: goal.id, day: todayKey(), amount: 1 },
      {
        onSuccess: () =>
          toast.success(`+1 en ${goal.name}`, {
            action: { label: "Deshacer", onClick: () => remove.mutate(id) },
          }),
      },
    )
  }
}
