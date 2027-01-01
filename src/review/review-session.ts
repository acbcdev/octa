import { useCallback, useEffect, useState } from "react"
import { store } from "@/core/store"
import type { NoteRef } from "@/core/store/types"
import type { Note } from "@/core/types/database"
import { EMPTY_READ_STATS, readStats, reviewQueue } from "@/core/store/derive"
import { useSnapshot, useSnapshotMutation } from "@/core/lib/snapshot"
import { useNote } from "@/notes/notes.api"

export type ReviewCard = {
  readonly note: Note
  readonly position: string
  readonly isFirst: boolean
}

export type ReviewSession = {
  readonly item: NoteRef | null
  readonly card: ReviewCard | null
  readonly openNote: Note | undefined
  readonly isLoading: boolean
  // Set when the current note failed to load; calling it tries again.
  readonly retry: (() => void) | null
  readonly position: string // "i / vistas" | "" si vistas ≤ 1 o done
  readonly index: number
  readonly length: number
  readonly done: boolean
  readonly marked: boolean
  readonly reads: number // stats.byNote.get(item.id)?.count
  mark(): void // idempotente por markedIds interno
  next(): void
  prev(): void
  removeCurrent(): void
}

type QueueState = {
  readonly frozen: NoteRef[] | null
  readonly index: number
  readonly max: number
}

// Marcar leído: exactamente una fila en read_log. NUNCA se borra.
// `onError` va en las opciones del hook: los callbacks de `mutate()` sólo corren para la última
// llamada, y al avanzar puede haber varias marcas en vuelo.
function useMarkRead(onError: (noteId: string) => void) {
  return useSnapshotMutation(
    ({ noteId }: { noteId: string }) => store.save("read_log", { note_id: noteId }),
    { onError: (_error, { noteId }) => onError(noteId) },
  )
}

// Latch de tarjeta (ADR 0025): mientras la nueva nota no llega, la anterior ENTERA (título,
// extracto, notebook, posición, ←), sin skeleton. Sin anterior (primera carga) → null (skeleton).
// `lastCard` se ajusta durante el render (patrón React "estado de renders previos"), sin effect.
function useCardLatch(settled: ReviewCard | null, hasItem: boolean) {
  const [lastCard, setLastCard] = useState<ReviewCard | null>(settled)
  const card = hasItem ? (settled ?? lastCard) : null
  if (
    card?.note !== lastCard?.note ||
    card?.position !== lastCard?.position ||
    card?.isFirst !== lastCard?.isFirst
  ) {
    setLastCard(card)
  }
  return [card, setLastCard] as const
}

export function useReviewSession(): ReviewSession {
  // Cola de repaso: notas vivas de notebooks vivos, la más vieja primero, nunca-leídas antes que
  // todo. Devuelve refs (sin `content`, ADR 0025): el documento de la actual + prefetch de la
  // siguiente los pide esta sesión con `useNote`.
  const { data: derived = [], isLoading } = useSnapshot(reviewQueue)
  const { data: stats = EMPTY_READ_STATS } = useSnapshot((s) => readStats(s))

  // vistas = max + 1: con la cola congelada, el índice más alto alcanzado basta (ADR 0025).
  // Juntos con `frozen` para que next() y removeCurrent() actualicen todo en un mismo commit.
  const [{ frozen, index, max }, setQueue] = useState<QueueState>({
    frozen: null,
    index: 0,
    max: 0,
  })
  const [markedIds, setMarkedIds] = useState<ReadonlySet<string>>(() => new Set<string>())
  // Si la fila no entra a read_log, la nota vuelve a quedar por leer. El aviso lo da main.tsx.
  const markRead = useMarkRead((id) =>
    setMarkedIds((ids) => {
      const rest = new Set(ids)
      rest.delete(id)
      return rest
    }),
  )

  useEffect(() => {
    if (derived.length === 0) return
    setQueue((q) => (q.frozen === null ? { ...q, frozen: derived } : q))
  }, [derived])

  const queue = frozen ?? []
  const item = queue[index] ?? null
  const done = queue.length === 0 || index >= queue.length
  const position = done || max === 0 ? "" : `${index + 1} / ${max + 1}`
  const marked = !!item && markedIds.has(item.id)
  const reads = item ? (stats.byNote.get(item.id)?.count ?? 0) : 0

  // El snapshot trae las notas sin `content`: el documento de la que se está mirando se pide
  // aparte con keepPrevious, y sólo el siguiente se prefetchea (sin tocar vistas). El dialog sólo
  // usa la nota real (`openNote`), nunca el placeholder.
  const {
    data: full,
    isPlaceholderData,
    isError,
    refetch,
  } = useNote(item?.id, { keepPrevious: true })
  const retry = item && isError ? () => void refetch() : null
  useNote(queue[index + 1]?.id)
  const openNote = isPlaceholderData ? undefined : full

  const settled: ReviewCard | null =
    item && openNote
      ? {
          note: openNote,
          position,
          isFirst: index === 0,
        }
      : null
  const [card, setLastCard] = useCardLatch(settled, !!item)

  const mark = useCallback(() => {
    if (!item || marked) return
    markRead.mutate({ noteId: item.id })
    setMarkedIds((ids) => new Set(ids).add(item.id))
  }, [item, marked, markRead])

  const next = useCallback(() => {
    setQueue((q) => {
      const len = q.frozen?.length ?? 0
      const i = Math.min(q.index + 1, len)
      // El fin de cola (i = length) no es una nota vista.
      return { ...q, index: i, max: Math.max(q.max, Math.min(i, Math.max(0, len - 1))) }
    })
  }, [])

  const prev = useCallback(() => {
    setQueue((q) => ({ ...q, index: Math.max(q.index - 1, 0) }))
  }, [])

  const removeCurrent = useCallback(() => {
    setQueue((q) => {
      if (!q.frozen || q.index >= q.frozen.length) return q
      const nextFrozen = q.frozen.filter((_, i) => i !== q.index)
      const nextLen = nextFrozen.length
      const nextIndex = q.index
      const shrunkMax = Math.max(0, q.max - 1)
      const nextMax = nextIndex < nextLen ? Math.max(shrunkMax, nextIndex) : shrunkMax
      return { frozen: nextFrozen, index: nextIndex, max: nextMax }
    })
    setLastCard(null)
  }, [setLastCard])

  return {
    item,
    card,
    openNote,
    isLoading,
    retry,
    position,
    index,
    length: queue.length,
    done,
    marked,
    reads,
    mark,
    next,
    prev,
    removeCurrent,
  }
}
