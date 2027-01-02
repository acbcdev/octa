import { useRef, useState } from "react"
import { Plus, Trash2 } from "lucide-react"
import { ConfirmDelete } from "@/core/components/confirm-delete"
import { LoadError } from "@/core/components/load-error"
import { docToMarkdown } from "@/core/lib/tiptap-markdown"
import type { NoteRef } from "@/core/store/types"
import { Button } from "@/core/ui/button"
import { Drialog, DrialogContent, DrialogTitle } from "@/core/ui/drialog"
import { Textarea } from "@/core/ui/textarea"
import { useDeleteCard, useSaveCard } from "@/flashcards/flashcards.api"
import { useNote } from "@/notes/notes.api"

// Todas las flashcards, y el alta o la edición de una en el mismo lugar.
export function FlashcardsDialog({
  cards,
  start,
  onClose,
}: {
  cards: NoteRef[]
  start: "list" | "new"
  onClose: () => void
}) {
  const [view, setView] = useState<"list" | "new" | NoteRef>(start)
  // Pedida desde la lista, vuelve a la lista.
  const back = () => (start === "list" ? setView("list") : onClose())
  return (
    <Drialog open onOpenChange={(next) => !next && onClose()}>
      <DrialogContent
        aria-describedby={undefined}
        showCloseButton={false}
        className="flex flex-col gap-0 p-0 max-md:max-h-[85dvh] md:max-h-[80vh] md:max-w-lg"
      >
        {view === "list" ? (
          <>
            <div className="flex items-center justify-between border-b p-4">
              <DrialogTitle className="text-lg font-semibold">Flashcards</DrialogTitle>
              <Button variant="secondary" onClick={() => setView("new")} className="max-md:h-10">
                <Plus />
                Nueva
              </Button>
            </div>
            {cards.length === 0 && (
              <p className="p-6 text-center text-sm text-muted-foreground">Sin flashcards.</p>
            )}
            <ul className="min-h-0 overflow-y-auto p-2">
              {cards.map((card) => (
                <li key={card.id}>
                  <button
                    type="button"
                    onClick={() => setView(card)}
                    className="w-full cursor-pointer rounded-lg px-3 py-2.5 text-left text-base wrap-anywhere outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset"
                  >
                    {card.title}
                  </button>
                </li>
              ))}
            </ul>
          </>
        ) : view === "new" ? (
          <>
            <DrialogTitle className="sr-only">Nueva flashcard</DrialogTitle>
            <CardForm onDone={back} />
          </>
        ) : (
          <>
            <DrialogTitle className="sr-only">Editar flashcard</DrialogTitle>
            <EditCard card={view} onDone={back} />
          </>
        )}
      </DrialogContent>
    </Drialog>
  )
}

function EditCard({ card, onDone }: { card: NoteRef; onDone: () => void }) {
  const { data: full, isError, refetch } = useNote(card.id)
  if (full)
    return (
      <CardForm
        initial={{ id: card.id, title: full.title, answer: docToMarkdown(full.content) }}
        onDone={onDone}
      />
    )
  return (
    <div className="min-h-64 p-6">{isError && <LoadError onRetry={() => void refetch()} />}</div>
  )
}

function CardForm({
  initial,
  onDone,
}: {
  initial?: { id: string; title: string; answer: string }
  onDone: () => void
}) {
  const save = useSaveCard()
  const del = useDeleteCard()
  const [title, setTitle] = useState(initial?.title ?? "")
  const [answer, setAnswer] = useState(initial?.answer ?? "")
  const [deleting, setDeleting] = useState(false)
  const question = useRef<HTMLTextAreaElement>(null)
  const ready = title.trim() !== "" && answer.trim() !== "" && !save.isPending

  // Se espera a que se guarde: si falla, lo escrito sigue acá. Un alta deja el form listo para otra.
  function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!ready) return
    save.mutate(
      { id: initial?.id, title: title.trim(), answer: answer.trim() },
      {
        onSuccess: () => {
          if (initial) return onDone()
          setTitle("")
          setAnswer("")
          question.current?.focus()
        },
      },
    )
  }

  return (
    <form
      onSubmit={submit}
      onKeyDown={(e) => {
        if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) e.currentTarget.requestSubmit()
      }}
      className="flex min-h-0 flex-col gap-4 overflow-y-auto p-6 max-md:p-4"
    >
      <Textarea
        ref={question}
        autoFocus
        aria-label="Pregunta"
        placeholder="Pregunta"
        readOnly={save.isPending}
        value={title}
        onChange={(e) => setTitle(e.target.value)}
      />
      <Textarea
        aria-label="Respuesta"
        placeholder="Respuesta"
        readOnly={save.isPending}
        value={answer}
        onChange={(e) => setAnswer(e.target.value)}
        className="min-h-32"
      />
      <div className="flex items-center justify-end gap-2">
        {initial && (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Borrar"
            title="Borrar"
            onClick={() => setDeleting(true)}
            className="mr-auto max-md:size-11"
          >
            <Trash2 />
          </Button>
        )}
        <Button type="button" variant="ghost" onClick={onDone} className="max-md:h-11">
          {initial ? "Cancelar" : "Listo"}
        </Button>
        <Button type="submit" disabled={!ready} className="max-md:h-11">
          {initial ? "Guardar" : "Crear"}
        </Button>
      </div>
      {initial && (
        <ConfirmDelete
          open={deleting}
          onOpenChange={setDeleting}
          what={initial.title}
          onConfirm={() => {
            del.mutate(initial.id)
            onDone()
          }}
        />
      )}
    </form>
  )
}
