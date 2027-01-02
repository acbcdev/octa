import { lazy, Suspense, useEffect, useId, useRef, useState, type KeyboardEvent } from "react"
import { Layers, Plus } from "lucide-react"
import { useSearchParams } from "react-router-dom"
import { LoadError } from "@/core/components/load-error"
import { SectionEmpty } from "@/core/components/section-empty"
import { useSafeHotkeys } from "@/core/hooks/use-safe-hotkeys"
import { forceLoading, useSaveSample } from "@/core/lib/sample"
import { docToPlainText } from "@/core/lib/tiptap-markdown"
import type { NoteRef } from "@/core/store/types"
import { Button } from "@/core/ui/button"
import { Card } from "@/core/ui/card"
import { Kbd } from "@/core/ui/kbd"
import { Skeleton } from "@/core/ui/skeleton"
import { useFlashcards, useGradeCard } from "@/flashcards/flashcards.api"
import { useNote } from "@/notes/notes.api"
import { FlashcardsSkeleton } from "@/shell/skeletons"

// Se baja recién al abrirlo: Hoy es la carga inicial.
const FlashcardsDialog = lazy(() =>
  import("@/flashcards/flashcards-dialog").then((m) => ({ default: m.FlashcardsDialog })),
)

// Flashcards en Hoy: una pregunta por vez, de las que tocan hoy.
export function Flashcards() {
  const headingId = useId()
  const { data } = useFlashcards()
  const [params, setParams] = useSearchParams()
  const [open, setOpen] = useState<"list" | "new" | null>(null)
  // Mientras se responde con el teclado, el foco pasa solo de una tarjeta a la siguiente.
  const answering = useRef(false)
  useSaveSample(!!data, { flashcards: data?.all.length ?? 0 })

  // `?flashcard=new`: el alta pedida desde la paleta, en cualquier pantalla.
  const asked = params.has("flashcard")
  useEffect(() => {
    if (!asked) return
    setOpen("new")
    setParams({}, { replace: true })
  }, [asked, setParams])

  // La siguiente se pide por adelantado, como en Repaso.
  useNote(data?.due[1]?.id)
  if (!data || forceLoading()) return <FlashcardsSkeleton />
  const { all, due } = data
  const card = due[0]
  // Con `times`, la única que queda y no se supo vuelve tapada.
  const turn = card && `${card.id}:${card.times}`

  return (
    <section
      aria-labelledby={headingId}
      // Enter y las flechas son de la card de Repaso: con el foco en esta sección, no.
      onKeyDown={(e) => {
        if (["ArrowLeft", "ArrowRight", "Enter"].includes(e.key)) e.stopPropagation()
      }}
      className="mb-8"
    >
      <div data-section="flashcards" className="mb-4 flex min-h-8 items-center gap-3">
        <h2 id={headingId} className="text-xl font-semibold tracking-tight">
          Flashcards
        </h2>
        {due.length > 0 && <span className="mono-dim">{due.length}</span>}
        <div className="ml-auto flex items-center gap-2">
          {all.length > 0 && (
            <Button variant="ghost" onClick={() => setOpen("list")} className="max-md:h-10">
              Todas
            </Button>
          )}
          <Button
            variant="secondary"
            aria-label="Nueva flashcard"
            onClick={() => setOpen("new")}
            className="max-md:h-10 max-md:px-4"
          >
            <Plus />
            Nueva
          </Button>
        </div>
      </div>

      {card ? (
        <Question key={turn} card={card} answering={answering} />
      ) : (
        <SectionEmpty
          icon={<Layers />}
          title={all.length > 0 ? "Nada por repasar hoy." : "Sin flashcards."}
        />
      )}

      {open && (
        <Suspense fallback={null}>
          <FlashcardsDialog cards={all} start={open} onClose={() => setOpen(null)} />
        </Suspense>
      )}
    </section>
  )
}

function Question({ card, answering }: { card: NoteRef; answering: React.RefObject<boolean> }) {
  const grade = useGradeCard()
  const { data: full, isError, refetch } = useNote(card.id)
  const [revealed, setRevealed] = useState(false)
  const main = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (answering.current) main.current?.focus({ preventScroll: true })
    answering.current = false
  }, [revealed, answering])

  function reveal() {
    answering.current = true
    setRevealed(true)
  }

  function answer(known: boolean) {
    answering.current = true
    grade.mutate({
      note_id: card.id,
      grade: known ? "correcto" : "incorrecto",
      read_at: new Date().toISOString(),
    })
  }

  useSafeHotkeys("f", reveal, { preventDefault: true, enabled: !revealed })

  function onKeyDown(e: KeyboardEvent) {
    if (!revealed || (e.key !== "ArrowLeft" && e.key !== "ArrowRight")) return
    e.preventDefault()
    answer(e.key === "ArrowRight")
  }

  return (
    <Card onKeyDown={onKeyDown} className="relative gap-0 rounded-2xl bg-hero p-5 shadow-hero">
      {!revealed && (
        // La tarjeta entera se da vuelta; con el teclado, el botón de abajo.
        <button
          type="button"
          tabIndex={-1}
          aria-hidden
          onClick={reveal}
          className="absolute inset-0 cursor-pointer"
        />
      )}
      {/* md: el alto de la card de Repaso, que va al lado. */}
      <div className="note-in flex min-h-28 flex-col gap-3 md:min-h-62.5">
        <h3 className="text-2xl leading-tight text-pretty wrap-anywhere">{card.title}</h3>
        {revealed && (
          <div aria-live="polite" className="max-h-80 overflow-y-auto">
            {full ? (
              <p className="text-base leading-relaxed wrap-anywhere whitespace-pre-line text-muted-foreground">
                {docToPlainText(full.content)}
              </p>
            ) : isError ? (
              <LoadError onRetry={() => void refetch()} />
            ) : (
              <Skeleton className="h-4 w-2/3" />
            )}
          </div>
        )}
      </div>
      <div className="relative mt-5 flex justify-end gap-2 border-t pt-5">
        {revealed ? (
          <>
            <Button variant="secondary" size="xl" onClick={() => answer(false)} className="flex-1">
              No la sabía
            </Button>
            <Button ref={main} size="xl" onClick={() => answer(true)} className="flex-1">
              La sabía
            </Button>
          </>
        ) : (
          <Button ref={main} variant="secondary" size="xl" onClick={reveal} className="flex-1">
            Ver respuesta
            <Kbd aria-hidden className="max-md:hidden">
              F
            </Kbd>
          </Button>
        )}
      </div>
    </Card>
  )
}
