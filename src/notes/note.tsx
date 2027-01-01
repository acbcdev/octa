import { useState } from "react"
import { useNavigate, useParams } from "react-router-dom"
import { useHotkeys } from "react-hotkeys-hook"
import { ArrowLeft } from "lucide-react"
import { NoteSkeleton } from "@/shell/skeletons"
import { LoadError } from "@/core/components/load-error"
import { NoteActions } from "@/notes/note-actions"
import { Button } from "@/core/ui/button"
import { Kbd } from "@/core/ui/kbd"
import { alt, mod } from "@/core/lib/utils"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/core/ui/tooltip"
import { useNotebooks } from "@/notebooks/notebooks.api"
import { ItemIcon } from "@/core/components/icon"
import { useNoteDraft } from "@/notes/notes.api"
import { NoteBody } from "@/notes/note-body"
import { shortDay } from "@/core/lib/day"
import { useSnapshot } from "@/core/lib/snapshot"
import { EMPTY_READ_STATS, readStats } from "@/core/store/derive"

// Editor de nota: usado standalone en /note/:id (notas sin notebook) y embebido en Notebook.tsx
// (notes/06, /notebook/:id/:noteId). F entra/sale de focus mode: se va todo el chrome (el
// sidebar de App y, si embedded, el aside del notebook) y la nota crece. Autosave debounced.
// embedded=true: sin botón Volver (el aside del notebook ya navega); el nombre del notebook sí va.
export function NoteEditor({
  id,
  focus,
  onToggleFocus,
  embedded = false,
  autoFocusTitle = false,
}: {
  id: string
  focus: boolean
  onToggleFocus: () => void
  embedded?: boolean
  autoFocusTitle?: boolean
}) {
  const draft = useNoteDraft(id)
  const { note, isLoading, loadFailed, retry, unsaved, title, savedAt, getDoc } = draft
  const { data: notebooks = [] } = useNotebooks()
  const { data: stats = EMPTY_READ_STATS } = useSnapshot((s) => readStats(s))
  const [confirming, setConfirming] = useState(false)
  // Global en esta vista: por default react-hotkeys-hook ignora teclas con foco en
  // input/textarea/contentEditable (para no interferir mientras escribís). Acá se fuerza para
  // Esc y mod+, porque el foco está siempre en el título o el editor. El `f` bare se retiró con
  // la regla v2 (ADR 0017): las letras escriben. Focus mode en ⌘⇧F, no ⌘F: ese es el find del
  // browser (ADR 0024).
  const globalScope = { enableOnFormTags: true, enableOnContentEditable: true }
  // Toggle (⌘⇧F entra y sale): el esc del fullscreen/chrome y el del editor lo maneja el hook
  // y su URL — ya no hay hotkey de escape propio acá.
  useHotkeys("mod+shift+f", onToggleFocus, { ...globalScope, preventDefault: true }, [
    onToggleFocus,
  ])

  if (isLoading) return <NoteSkeleton />
  if (loadFailed) return <LoadError onRetry={retry} />
  if (!note) return <p className="p-8 text-muted-foreground">Nota no encontrada.</p>

  const notebook = notebooks.find((c) => c.id === note.notebook_id)
  const reads = stats?.byNote.get(note.id)
  const count = reads?.count ?? 0

  return (
    <div
      className={`fade-in mx-auto flex min-h-full max-w-read flex-col px-4 sm:px-8 md:max-w-note lg:px-20 ${focus ? "py-16" : "pt-6 pb-16"} ${embedded && !focus ? "md:max-lg:pt-14" : ""}`}
    >
      {!focus && (
        <NoteHeader
          note={{ ...note, title }}
          content={getDoc}
          embedded={embedded}
          notebook={notebook}
          confirming={confirming}
          onConfirmingChange={setConfirming}
        />
      )}

      <NoteBody
        draft={draft}
        large={focus}
        autoFocusTitle={autoFocusTitle}
        touchBlocks
        caption={
          focus ? undefined : (
            <>
              {count === 0
                ? "Sin repasos"
                : `${count} ${count === 1 ? "repaso" : "repasos"} · último ${shortDay(reads?.last)}`}
              {savedAt && !unsaved && ` · guardado ${savedAt}`}
            </>
          )
        }
      />

      {!focus && (
        <p className="pt-10 text-center text-xs text-muted-foreground">
          <span className="max-md:hidden">
            <Kbd>{mod("Shift+F")}</Kbd> focus mode
            {embedded && (
              <>
                {" "}
                · <Kbd>{alt("J")}</Kbd>/<Kbd>{alt("K")}</Kbd> entre notas
              </>
            )}{" "}
            ·{" "}
          </span>
          autosave activado
        </p>
      )}
    </div>
  )
}

function NoteHeader({
  note,
  content,
  embedded,
  notebook,
  confirming,
  onConfirmingChange,
}: {
  note: React.ComponentProps<typeof NoteActions>["note"]
  content: React.ComponentProps<typeof NoteActions>["content"]
  embedded: boolean
  notebook?: { icon: string | null; name: string }
  confirming: boolean
  onConfirmingChange: (confirming: boolean) => void
}) {
  const navigate = useNavigate()
  const goBack = () => navigate(note.notebook_id ? `/notebook/${note.notebook_id}` : "/")
  return (
    <div className="mb-4 flex items-center gap-2.5">
      {!embedded && (
        <Tooltip>
          <TooltipTrigger asChild>
            <Button variant="ghost" size="icon-sm" onClick={goBack} aria-label="Volver">
              <ArrowLeft className="size-[15px]" />
            </Button>
          </TooltipTrigger>
          <TooltipContent>Volver</TooltipContent>
        </Tooltip>
      )}
      {/* También en embedded: acompaña al ⋯ (solo en la fila se veía huérfano). */}
      {/* Mismo patrón que el eyebrow de NoteDialog. */}
      <span className="eyebrow flex min-w-0 items-center gap-1.5">
        <ItemIcon icon={notebook?.icon ?? null} className="size-6" />
        <span className="truncate">{notebook?.name ?? "Sin notebook"}</span>
      </span>
      <div className="-mr-2 ml-auto flex shrink-0 items-center">
        <NoteActions
          note={note}
          content={content}
          hideNotebook={embedded}
          confirming={confirming}
          onConfirmingChange={onConfirmingChange}
          // embedded: vuelve al notebook (sin noteId) -> Notebook.tsx auto-selecciona la próxima
          // nota. standalone: al notebook si tenía uno, si no al home.
          onDeleted={goBack}
        />
      </div>
    </div>
  )
}

// Pantalla Nota standalone (screen 3): /note/:id, para notas sin notebook (note.notebook_id null).
// Con notebook, la ruta principal es /notebook/:id/:noteId (Notebook.tsx renderiza NoteEditor inline).
export function Note({ focus, onToggleFocus }: { focus: boolean; onToggleFocus: () => void }) {
  const { id } = useParams()
  if (!id) return null
  return <NoteEditor id={id} focus={focus} onToggleFocus={onToggleFocus} />
}
