import { useSnapshot, useSnapshotMutation } from "@/core/lib/snapshot"
import { store } from "@/core/store"
import type { SavedItem } from "@/core/types/database"

// Cuántos se ven en Hoy antes de "Ver más": dos filas de tres.
export const SAVED_SHOWN = 6

export function useSaved() {
  return useSnapshot(({ saved }) => ({
    pending: saved
      .filter((i) => !i.seen_at)
      .toSorted((a, b) => b.created_at.localeCompare(a.created_at)),
    seen: saved.filter((i) => i.seen_at).toSorted((a, b) => b.seen_at!.localeCompare(a.seen_at!)),
  }))
}

// El id lo elige el cliente: la tarjeta optimista y la fila guardada son la misma.
export function useAddSaved() {
  return useSnapshotMutation(
    (item: { id: string; text: string; image: string | null }) =>
      store.save("saved_items", item, { create: true }),
    {
      sow: (snap, item) => {
        if (!snap) return snap
        const row: SavedItem = {
          ...item,
          user_id: "",
          seen_at: null,
          deleted_at: null,
          created_at: new Date().toISOString(),
        }
        return { ...snap, saved: [...snap.saved, row] }
      },
    },
  )
}

export function useSetSeen() {
  return useSnapshotMutation(
    (change: { id: string; seen_at: string | null }) => store.save("saved_items", change),
    {
      sow: (snap, change) =>
        snap && {
          ...snap,
          saved: snap.saved.map((i) => (i.id === change.id ? { ...i, ...change } : i)),
        },
    },
  )
}

export function useDeleteSaved() {
  return useSnapshotMutation((id: string) => store.softDelete("saved_items", id), {
    sow: (snap, id) => snap && { ...snap, saved: snap.saved.filter((i) => i.id !== id) },
  })
}
