import { useEffect, useRef, useState } from "react"
import {
  keepPreviousData,
  onlineManager,
  useMutationState,
  useQuery,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query"
import { toast } from "sonner"
import { store } from "@/core/store"
import { nextNotePosition, notebookNotes, noteRefs } from "@/core/store/derive"
import { useEventListener } from "@/core/hooks/use-event-listener"
import { useLatest } from "@/core/hooks/use-latest"
import {
  onExternalWrite,
  reconcileSnapshot,
  SNAPSHOT_KEY,
  useSnapshot,
  useSnapshotMutation,
} from "@/core/lib/snapshot"
import type { Snapshot } from "@/core/store/types"
import type { Note, TiptapDoc } from "@/core/types/database"

const EMPTY_DOC: TiptapDoc = { type: "doc", content: [] }

// Sincronización dirigida de título (renombre desde el índice del Notebook): actualiza sólo el
// título del borrador abierto de esa nota sin desmontar el Editor ni cancelar el autosave del
// cuerpo (a diferencia de onExternalWrite, que remonta tras escrituras del Agente).
const NOTE_TITLE_EVENT = "octa:note-title"
function notifyNoteTitle(id: string, title: string) {
  window.dispatchEvent(new CustomEvent(NOTE_TITLE_EVENT, { detail: { id, title } }))
}
function onNoteTitle(fn: (detail: { id: string; title: string }) => void) {
  const handler = (e: Event) => fn((e as CustomEvent<{ id: string; title: string }>).detail)
  window.addEventListener(NOTE_TITLE_EVENT, handler)
  return () => window.removeEventListener(NOTE_TITLE_EVENT, handler)
}

export type { NoteRef } from "@/core/store/types"

// Lectura puntual del cuerpo de una nota (p. ej. copiar/exportar desde el índice sin montar editor).
export function readNoteContent(id: string): Promise<TiptapDoc> {
  return store.note(id).then((full) => full.content)
}

// Notas vivas de un notebook, en orden de position. Son refs (sin `content`): la lista muestra
// títulos, y el cuerpo lo trae `useNote` sólo de la nota abierta.
export function useNotes(notebookId: string) {
  return useSnapshot((snap) => notebookNotes(snap, notebookId))
}

// Índice de todas las notas para la command palette y el "últ. repaso" por notebook.
export function useAllNoteRefs() {
  return useSnapshot(noteRefs)
}

// La única lectura que NO sale del snapshot: el documento Tiptap de una nota. Se pide por id y se
// cachea aparte, así abrir una nota no arrastra el content de las otras 1.499.
// keepPrevious: mientras llega la nueva queda la anterior (la card de Repaso, ADR 0025).
export function useNote(id: string | undefined, { keepPrevious = false } = {}) {
  return useQuery({
    queryKey: ["note", id],
    enabled: !!id,
    queryFn: async () => {
      const full = await store.note(id!)
      // Text the server has not confirmed yet wins over what it returns.
      const draft = pending.get(id!)
      const title = draft?.title ?? renaming.get(id!) ?? full.title
      return { ...full, title, content: draft?.content ?? full.content }
    },
    placeholderData: keepPrevious ? keepPreviousData : undefined,
  })
}

// Crea nota al final del notebook (position = max+1) y devuelve la fila entera para navegar al editor
// sin volver a pedirla — un solo roundtrip en todo el flujo (ADR 0008). Sembrar `['note', id]` y el
// ref en el snapshot lo hace `useSnapshotMutation`: el cache no es decisión de esta mutation.
export function useCreateNote() {
  return useSnapshotMutation(
    async (input: string | { notebookId: string; title?: string }, snap): Promise<Note> => {
      const notebookId = typeof input === "string" ? input : input.notebookId
      const title = typeof input === "string" ? undefined : input.title
      // El position sale del snapshot que ya está en cache; sin él, 0.
      return store.save("notes", {
        notebook_id: notebookId,
        position: nextNotePosition(snap, notebookId),
        content: EMPTY_DOC,
        ...(title !== undefined ? { title } : {}),
      })
    },
  )
}

type NoteSave = { id: string; title: string; content: TiptapDoc }

// Latest text of each note that the server has not confirmed. It outlives the editor, so switching
// notes while a save is failing does not drop the edit.
const pending = new Map<string, NoteSave>()
const NOTE_SAVE = "note-save"

// Requests that write one note go out one at a time: two in flight can land in the other order, and
// the older title or body would win (docs/tla/NoteDraft.tla).
const writing = new Map<string, Promise<unknown>>()
function inTurn<T>(id: string, write: () => Promise<T>): Promise<T> {
  const before = writing.get(id)
  const run = before ? before.then(write, write) : write()
  const done = () => {
    if (writing.get(id) === run) writing.delete(id)
  }
  writing.set(id, run)
  run.then(done, done)
  return run
}

// A read sent before a write answers with the old text, and invalidating alone does not stop it once
// the note is closed.
function rereadNote(qc: QueryClient, id: string) {
  qc.cancelQueries({ queryKey: ["note", id] })
  qc.invalidateQueries({ queryKey: ["note", id] })
}

// Autosave that keeps retrying until the server confirms. Saves of one note run in order (scope)
// and a save replaced by newer text does nothing. Resolves to whether this text was written.
function saveNote(qc: QueryClient, input: NoteSave) {
  pending.set(input.id, input)
  const isLatest = () => pending.get(input.id) === input
  return qc
    .getMutationCache()
    .build<boolean, Error, NoteSave, unknown>(qc, {
      mutationKey: [NOTE_SAVE, input.id],
      scope: { id: `${NOTE_SAVE}:${input.id}` },
      mutationFn: () =>
        inTurn(input.id, async () => {
          if (!isLatest()) return false
          await store.save("notes", input)
          return true
        }),
      retry: (failures) => {
        if (failures === 0)
          toast.error("No se guardó la nota. Se reintenta sola; no cierres Octa.", {
            id: NOTE_SAVE,
          })
        return true
      },
      retryDelay: (failures) => Math.min(1000 * 2 ** failures, 15_000),
      // Reopening the note before the server answers must show this text.
      onMutate: () => {
        qc.setQueryData<Note>(["note", input.id], (prev) =>
          prev ? { ...prev, title: input.title, content: input.content } : prev,
        )
      },
      onSuccess: (written) => {
        if (!written || !isLatest()) return
        pending.delete(input.id)
        toast.dismiss(NOTE_SAVE)
        rereadNote(qc, input.id)
        reconcileSnapshot(qc)
      },
    })
    .execute(input)
}

// True while a save of this note is failing or waiting for the network.
function useUnsavedNote(id: string | undefined) {
  return useMutationState({
    filters: { mutationKey: [NOTE_SAVE, id], status: "pending" },
    select: (m) => m.state.failureCount > 0 || (m.state.isPaused && !onlineManager.isOnline()),
  }).some(Boolean)
}

// Titles on their way to the server: a note opened meanwhile must start from the new one.
const renaming = new Map<string, string>()

function retitle(qc: QueryClient, id: string, title: string) {
  const draft = pending.get(id)
  if (draft) draft.title = title
  qc.setQueryData<Note>(["note", id], (prev) => (prev ? { ...prev, title } : prev))
  notifyNoteTitle(id, title)
}

// Renombra una nota sin releer su contenido (escritura parcial) y sincroniza el título en el
// borrador abierto de esa nota sin remontar el Editor ni descartar tipeo pendiente del cuerpo.
export function useRenameNote() {
  const qc = useQueryClient()
  return useSnapshotMutation(
    ({ id, title }: { id: string; title: string }) =>
      inTurn(id, () => store.save("notes", { id, title })),
    {
      // Now and not on success: a save queued or typed meanwhile must not put the old title back.
      onStart: ({ id, title }) => {
        renaming.set(id, title)
        retitle(qc, id, title)
      },
      onError: (_e, { id, title }) => {
        if (renaming.get(id) === title) renaming.delete(id)
        // The snapshot is already back to the title the server has.
        const old = qc.getQueryData<Snapshot>(SNAPSHOT_KEY)?.notes.find((n) => n.id === id)
        if (old) retitle(qc, id, old.title)
      },
      sow: (snap, { id, title }) => {
        if (!snap) return snap
        return {
          ...snap,
          notes: snap.notes.map((n) => (n.id === id ? { ...n, title } : n)),
        }
      },
      onSuccess: (_r, { id, title }) => {
        if (renaming.get(id) === title) renaming.delete(id)
        rereadNote(qc, id)
      },
    },
  )
}

// Nota fantasma de un notebook vacío: el primer keystroke dispara el alta y el tipeo posterior
// mientras vuela el INSERT se acumula en `latestTitle`. Al resolver, se siembra el título final
// en `["note", id]` y en el snapshot (ADR 0008) sin duplicar notas si el usuario borra y reescribe.
export function useGhostNote(notebookId: string, onCreated: (noteId: string) => void) {
  const createNote = useCreateNote()
  const renameNote = useRenameNote()
  const qc = useQueryClient()
  const inFlight = useRef(false)
  const latestTitle = useRef("")

  return (value: string) => {
    latestTitle.current = value
    if (inFlight.current) return
    inFlight.current = true
    createNote.mutate(
      { notebookId, title: value },
      {
        onSuccess: (note) => {
          const finalTitle = latestTitle.current
          inFlight.current = false
          latestTitle.current = ""
          if (finalTitle !== note.title) {
            qc.setQueryData<Note>(["note", note.id], { ...note, title: finalTitle })
            renameNote.mutate({ id: note.id, title: finalTitle })
          }
          onCreated(note.id)
        },
        onError: () => {
          inFlight.current = false
        },
      },
    )
  }
}

// ponytail: reorder (drag/up-down) no implementado. position se setea al crear (append al final).
// Agregar move-up/down si el orden manual se vuelve necesario — hoy el append alcanza.

// Borrador editable de una nota: título + doc + autosave debounced. Lo comparten la pantalla Nota,
// el panel de Notebook y el diálogo de Repaso (ADR 0021) — sin botón guardar (keyboard-first).
// `open`: el hook guarda lo pendiente en el flanco true→false (cierre programático incluido).
export function useNoteDraft(id: string | undefined, open = true) {
  const { data: note, isLoading, error, fetchStatus, refetch } = useNote(id)
  const unsaved = useUnsavedNote(id)
  const qc = useQueryClient()
  // A missing row is an answer, not a failed load (PostgREST `.single()` and the local store).
  const notFound =
    !!error &&
    ((error as { code?: string }).code === "PGRST116" || error.message === "Nota no encontrada")
  const loadFailed = !note && !notFound && (!!error || fetchStatus === "paused")
  // Sube con cada escritura externa: NoteBody lo usa en la key para remontar el Editor.
  const [rev, setRev] = useState(0)
  const [title, setTitle] = useState("")
  const [savedAt, setSavedAt] = useState<string | null>(null)
  const doc = useRef<TiptapDoc>(EMPTY_DOC)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const latest = useLatest({ id, title })

  // Reset del draft SOLO al abrir otra nota: keyea al id (ADR 0015), no a la identidad del
  // objeto de la query. Con [note], el refetch del autosave (onSuccess invalida ["note", id])
  // volvía a pisar el tipeo en curso y borraba el "Guardado HH:MM" recién puesto.
  // oxlint-disable react-hooks/exhaustive-deps -- keyea a note?.id por ADR 0015: el draft local
  // es la autoridad dentro de la nota; el server no re-sincroniza post-refetch.
  useEffect(() => {
    if (!note) return
    setTitle(note.title)
    doc.current = note.content
    setSavedAt(null)
  }, [note?.id])
  // oxlint-enable react-hooks/exhaustive-deps

  // Renombre externo de ESTA nota (índice del Notebook): sincroniza sólo el título sin remontar
  // el Editor ni cancelar el timer de autosave del cuerpo.
  useEffect(() => {
    if (!id) return
    return onNoteTitle(({ id: targetId, title: nextTitle }) => {
      if (targetId !== id) return
      setTitle(nextTitle)
      latest.current.title = nextTitle
    })
  }, [id, latest])

  // Escritura del Agente (aprobar/deshacer): descarta el draft y relee. fetchQuery espera el
  // dato fresco antes de remontar el Editor, que solo lee `content` al montar.
  useEffect(() => {
    if (!id) return
    return onExternalWrite(async (noteIds) => {
      if (!noteIds.includes(id)) return
      clearTimeout(timer.current)
      timer.current = undefined
      pending.delete(id)
      const fresh = await qc.fetchQuery({
        queryKey: ["note", id],
        queryFn: () => store.note(id),
        staleTime: 0,
      })
      if (!fresh) return
      setTitle(fresh.title)
      latest.current.title = fresh.title
      doc.current = fresh.content
      setRev((r) => r + 1)
    })
  }, [id, qc, latest])

  // Guarda lo pendiente (y solo eso). flush() guarda la nota del commit actual; flushFor(id), la de
  // un id dado (el saliente, desde el cleanup de abajo).
  function flush() {
    flushFor(latest.current.id)
  }
  function flushFor(noteId: string | undefined) {
    if (timer.current === undefined) return
    clearTimeout(timer.current)
    timer.current = undefined
    const t = latest.current.title
    if (!noteId) return
    saveNote(qc, { id: noteId, title: t, content: doc.current }).then((written) => {
      if (written && latest.current.id === noteId) setSavedAt(new Date().toLocaleTimeString())
    })
  }

  // The tab can be discarded while hidden, and a reload can cut the request short.
  useEventListener(document, "visibilitychange", () => {
    if (document.visibilityState === "hidden") flush()
  })
  useEventListener(window, "pagehide", flush)
  useEventListener(window, "beforeunload", (e) => {
    if (timer.current === undefined) return
    e.preventDefault()
    flush()
  })

  // Cambiar de nota o desmontar con tipeo pendiente: el cleanup corre ANTES de que `doc` pase a
  // la nota nueva, así guarda el draft saliente. `latest` (layout effect) ya apunta al id nuevo
  // cuando corre este cleanup: el id saliente llega por la closure del effect. El título NO: acá
  // `latest.current.title` sigue siendo el SALIENTE, porque el reset (setTitle del effect de
  // arriba) corre en un effect pasivo DESPUÉS de todos los cleanups. Si ese reset pasara a ser
  // síncrono, este flush guardaría el título de la nota nueva sobre la vieja.
  // oxlint-disable-next-line react-hooks/exhaustive-deps -- flushFor lee solo refs; keyea a [id].
  useEffect(() => () => flushFor(id), [id])

  // Flanco true→false de `open` (o desmontaje): el cleanup solo existe mientras estuvo abierto.
  // oxlint-disable-next-line react-hooks/exhaustive-deps -- flush lee solo refs.
  useEffect(() => (open ? flush : undefined), [open])

  function schedule() {
    clearTimeout(timer.current)
    timer.current = setTimeout(flush, 800)
  }

  return {
    note,
    isLoading,
    loadFailed,
    retry: () => void refetch(),
    unsaved,
    title,
    savedAt,
    rev,
    flush,
    onTitleChange: (t: string) => {
      setTitle(t)
      latest.current.title = t
      schedule()
    },
    onDocChange: (d: TiptapDoc) => {
      doc.current = d
      schedule()
    },
    // El doc en vivo, no el de la query: entre keystroke y autosave (800ms) `note.content`
    // está atrasado. Lo consume NoteActions para copiar/exportar markdown.
    getDoc: () => doc.current,
  }
}

// Soft delete (ADR 0002). Nunca DELETE.
export function useDeleteNote() {
  return useSnapshotMutation((id: string) => store.softDelete("notes", id), {
    onSuccess: () => toast.success("Nota borrada"),
  })
}
