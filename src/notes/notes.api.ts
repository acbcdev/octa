import { useEffect, useRef, useState } from "react"
import { keepPreviousData, useIsMutating, useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { store } from "@/core/store"
import { notebookNotes, noteRefs } from "@/core/store/derive"
import { useLatest } from "@/core/hooks/use-latest"
import { onExternalWrite, useSnapshot, useSnapshotMutation } from "@/core/lib/snapshot"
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

// Borradores abiertos y autosaves en vuelo. Restaurar una versión los vacía antes: un guardado que
// llegara después pisaría lo restaurado.
type OpenDraft = { flush: () => void; replace: (noteId: string, content: TiptapDoc) => void }
const openDrafts = new Set<OpenDraft>()
const saving = new Set<Promise<unknown>>()
const restoreKey = (noteId: string | undefined) => ["restore-note-version", noteId]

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
    queryFn: () => store.note(id!),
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
      // El position sale del snapshot que ya está en cache; sin él, 0. Colisión de position =
      // orden ambiguo entre dos notas, no error (no hay unique constraint).
      const cached = snap ? notebookNotes(snap, notebookId) : []
      const position = Math.max(-1, ...cached.map((n) => n.position)) + 1
      return store.save("notes", {
        notebook_id: notebookId,
        position,
        content: EMPTY_DOC,
        ...(title !== undefined ? { title } : {}),
      })
    },
  )
}

export function useUpdateNote() {
  const qc = useQueryClient()
  return useSnapshotMutation(
    (input: { id: string; title: string; content: TiptapDoc }) => store.save("notes", input),
    {
      onSuccess: (_r, { id }) => qc.invalidateQueries({ queryKey: ["note", id] }),
    },
  )
}

// Renombra una nota sin releer su contenido (escritura parcial) y sincroniza el título en el
// borrador abierto de esa nota sin remontar el Editor ni descartar tipeo pendiente del cuerpo.
export function useRenameNote() {
  const qc = useQueryClient()
  return useSnapshotMutation(
    ({ id, title }: { id: string; title: string }) => store.save("notes", { id, title }),
    {
      sow: (snap, { id, title }) => {
        if (!snap) return snap
        return {
          ...snap,
          notes: snap.notes.map((n) => (n.id === id ? { ...n, title } : n)),
        }
      },
      onSuccess: (_r, { id, title }) => {
        notifyNoteTitle(id, title)
        qc.setQueryData<Note>(["note", id], (prev) => (prev ? { ...prev, title } : prev))
        qc.invalidateQueries({ queryKey: ["note", id] })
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
  const { data: note, isLoading } = useNote(id)
  const update = useUpdateNote()
  const qc = useQueryClient()
  // Sube con cada escritura externa: NoteBody lo usa en la key para remontar el Editor.
  const [rev, setRev] = useState(0)
  const [title, setTitle] = useState("")
  const [savedAt, setSavedAt] = useState<string | null>(null)
  // Mientras se restaura, la nota no se puede tocar (NoteBody la deja `inert`).
  const restoring = useIsMutating({ mutationKey: restoreKey(id) }) > 0
  // La nota cuyo último autosave falló: su texto todavía no está en el server.
  const failed = useRef<string>(undefined)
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
    return onExternalWrite(async () => {
      clearTimeout(timer.current)
      timer.current = undefined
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
    if (timer.current === undefined && (!noteId || failed.current !== noteId)) return
    clearTimeout(timer.current)
    timer.current = undefined
    const t = latest.current.title
    if (!noteId) return
    failed.current = undefined
    const save = update.mutateAsync({ id: noteId, title: t, content: doc.current })
    saving.add(save)
    save
      .then(() => setSavedAt(new Date().toLocaleTimeString()))
      // El error ya lo muestra el MutationCache.
      .catch(() => {
        failed.current = noteId
      })
      .finally(() => saving.delete(save))
  }

  // Muestra lo restaurado: el Editor sólo lee `content` al montar, así que remonta.
  function replace(noteId: string, content: TiptapDoc) {
    if (latest.current.id !== noteId) return
    clearTimeout(timer.current)
    timer.current = undefined
    doc.current = content
    setRev((r) => r + 1)
  }

  useEffect(() => {
    const draft = { flush, replace }
    openDrafts.add(draft)
    return () => void openDrafts.delete(draft)
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- leen solo refs: valen las del montaje.
  }, [])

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
    title,
    savedAt,
    rev,
    restoring,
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

// Sólo se piden con el menú de la nota abierto. staleTime 0: el MCP las escribe desde afuera.
export function useNoteVersions(noteId: string, enabled: boolean) {
  return useQuery({
    queryKey: ["note-versions", noteId],
    enabled,
    staleTime: 0,
    queryFn: () => store.noteVersions(noteId),
  })
}

export function useRestoreNoteVersion(noteId: string) {
  const qc = useQueryClient()
  return useSnapshotMutation(
    async (versionId: string) => {
      for (const draft of openDrafts) draft.flush()
      // Rechaza si algún guardado falla: entonces no se restaura.
      await Promise.all(saving)
      const content = await store.restoreNoteVersion(versionId)
      const queryKey = ["note", noteId]
      // El refetch del autosave que se acaba de esperar traería el cuerpo anterior.
      await qc.cancelQueries({ queryKey })
      qc.setQueryData<Note>(queryKey, (prev) => prev && { ...prev, content })
      for (const draft of openDrafts) draft.replace(noteId, content)
      // Sólo si no había cuerpo en cache (se estaba cargando): releer uno que sí hay podría
      // resolver antes del remontaje y mostrar lo viejo.
      if (!qc.getQueryData(queryKey)) void qc.invalidateQueries({ queryKey })
      qc.removeQueries({ queryKey: ["note-versions", noteId] })
    },
    { mutationKey: restoreKey(noteId) },
  )
}

// Soft delete (ADR 0002). Nunca DELETE.
export function useDeleteNote() {
  return useSnapshotMutation((id: string) => store.softDelete("notes", id), {
    onSuccess: () => toast.success("Nota borrada"),
  })
}
