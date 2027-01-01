import { useSnapshot, useSnapshotMutation } from "@/core/lib/snapshot"
import { store } from "@/core/store"
import type { DueItemInput } from "@/core/store/types"
import { monthlyCost, upcoming } from "@/due/due"

// Cuántas filas se ven en Hoy antes de "Ver más".
export const DUE_SHOWN = 5

export function useDue() {
  return useSnapshot(({ due }) => ({ rows: upcoming(due), monthly: monthlyCost(due) }))
}

export type DueDraft = Required<DueItemInput>

// El id lo elige el cliente: la fila optimista y la guardada son la misma.
export function useSaveDue() {
  return useSnapshotMutation(
    ({ create, ...item }: DueDraft & { create: boolean }) =>
      store.save("due_items", item, { create }),
    {
      sow: (snap, { create, ...item }) =>
        snap && {
          ...snap,
          due: create
            ? [
                ...snap.due,
                { ...item, user_id: "", deleted_at: null, created_at: new Date().toISOString() },
              ]
            : snap.due.map((d) => (d.id === item.id ? { ...d, ...item } : d)),
        },
    },
  )
}

export function useDeleteDue() {
  return useSnapshotMutation((id: string) => store.softDelete("due_items", id), {
    sow: (snap, id) => snap && { ...snap, due: snap.due.filter((d) => d.id !== id) },
  })
}
