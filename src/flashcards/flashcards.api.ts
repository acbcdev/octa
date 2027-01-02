import { useQueryClient } from "@tanstack/react-query"
import { useSnapshot, useSnapshotMutation } from "@/core/lib/snapshot"
import { markdownToDoc } from "@/core/lib/tiptap-markdown"
import { store } from "@/core/store"
import type { Grade, Note } from "@/core/types/database"
import { flashcards } from "@/flashcards/flashcards"

export const useFlashcards = () => useSnapshot((snap) => flashcards(snap))

// Una fila en read_log, igual que leer una nota: nunca se borra.
export function useGradeCard() {
  return useSnapshotMutation(
    (row: { note_id: string; grade: Grade; read_at: string }) =>
      store.save("read_log", { note_id: row.note_id, grade: row.grade }),
    { sow: (snap, row) => snap && { ...snap, reads: [...snap.reads, row] } },
  )
}

// Sin `id` es un alta.
export function useSaveCard() {
  const qc = useQueryClient()
  return useSnapshotMutation(
    async ({ id, title, answer }: { id?: string; title: string; answer: string }) => {
      const values = { title, content: markdownToDoc(answer) }
      if (!id) return store.save("notes", { ...values, kind: "flashcard" })
      await store.save("notes", { id, ...values })
      qc.setQueryData<Note>(["note", id], (old) => old && { ...old, ...values })
    },
    {
      sow: (snap, { id, title }) =>
        snap &&
        (id
          ? { ...snap, notes: snap.notes.map((n) => (n.id === id ? { ...n, title } : n)) }
          : snap),
    },
  )
}

export function useDeleteCard() {
  return useSnapshotMutation((id: string) => store.softDelete("notes", id), {
    sow: (snap, id) => snap && { ...snap, notes: snap.notes.filter((n) => n.id !== id) },
  })
}
