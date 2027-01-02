import { lazy, Suspense, useEffect, useRef, useState, type KeyboardEvent } from "react"
import { GalleryVerticalEnd, Layers, Sparkles } from "lucide-react"
import { useSearchParams } from "react-router-dom"
import { useAgentUi } from "@/agent/agent-ui-context"
import { LoadError } from "@/core/components/load-error"
import { useSafeHotkeys } from "@/core/hooks/use-safe-hotkeys"
import { forceLoading, useSaveSample } from "@/core/lib/sample"
import { docToPlainText } from "@/core/lib/tiptap-markdown"
import { cn } from "@/core/lib/utils"
import type { NoteRef } from "@/core/store/types"
import { Button } from "@/core/ui/button"
import { Kbd } from "@/core/ui/kbd"
import { Skeleton } from "@/core/ui/skeleton"
import { useFlashcards, useGradeCard } from "@/flashcards/flashcards.api"
import { useNote } from "@/notes/notes.api"
import { FlashcardsSkeleton } from "@/shell/skeletons"

// Se baja recién al abrirlo: Hoy es la carga inicial.
const FlashcardsDialog = lazy(() =>
  import("@/flashcards/flashcards-dialog").then((m) => ({ default: m.FlashcardsDialog })),
)

// Las Flashcards dentro de la card de Repaso: una pregunta por vez, de las que tocan hoy.
export function Flashcards() {
  const { data } = useFlashcards()
  const { compose } = useAgentUi()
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
  const generate = () => compose("/flashcards ")
  const card = due[0]
  // Con `times`, la única que queda y no se supo vuelve tapada.
  const turn = card && `${card.id}:${card.times}`

  return (
    <section
      aria-label="Flashcards"
      // Enter y las flechas son de la card de Repaso: con el foco en esta sección, no.
      onKeyDown={(e) => {
        if (["ArrowLeft", "ArrowRight", "Enter"].includes(e.key)) e.stopPropagation()
      }}
      className="flex h-full flex-col p-5 @max-xs:p-4"
    >
      {/* Sin título: es parte de Repaso. Las escribe el Agente; a mano, desde "Todas". */}
      <div className="mb-4 flex min-h-8 items-center gap-2 text-muted-foreground">
        <Layers aria-hidden className="size-4" />
        {due.length > 0 && <span className="mono-dim">{due.length}</span>}
        <div className="ml-auto flex items-center gap-1">
          <Button
            variant="ghost"
            aria-label="Todas las flashcards"
            title="Todas"
            onClick={() => setOpen("list")}
            className="max-md:h-10 @max-xs:px-2"
          >
            <GalleryVerticalEnd className="@min-xs:hidden" />
            <span className="@max-xs:hidden">Todas</span>
          </Button>
          {all.length > 0 && (
            <Button
              variant="ghost"
              aria-label="Generar flashcards"
              title="Generar"
              onClick={generate}
              className="max-md:h-10 @max-xs:px-2"
            >
              <Sparkles />
              <span className="@max-xs:hidden">Generar</span>
            </Button>
          )}
        </div>
      </div>

      {card ? (
        <Question key={turn} card={card} answering={answering} />
      ) : (
        <div className="flex min-h-32 flex-1 flex-col items-center justify-center gap-4 text-center text-sm">
          <p>{all.length > 0 ? "Nada por repasar hoy." : "Sin flashcards."}</p>
          {all.length === 0 && (
            <Button onClick={generate} className="max-md:h-11 max-md:px-5">
              <Sparkles />
              Generar
            </Button>
          )}
        </div>
      )}

      {open && (
        <Suspense fallback={null}>
          <FlashcardsDialog cards={all} start={open} onClose={() => setOpen(null)} />
        </Suspense>
      )}
    </section>
  )
}

// El gris de los botones secundarios se pierde sobre el fondo de esta parte.
const RAISED = "bg-hero shadow-card"
// Una al lado de la otra, o apiladas si no entran.
const ANSWER = "@min-xs:flex-1 @max-xs:h-11 max-md:@max-xs:h-13"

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
    <div onKeyDown={onKeyDown} className="flex flex-1 flex-col">
      {/* Angosta, llena el alto de la fila y lo largo hace scroll adentro. */}
      <div className="note-in min-h-28 flex-1 @max-xs:min-h-44 @max-xs:basis-0 @max-xs:overflow-y-auto">
        <div className="relative flex min-h-full flex-col gap-3">
          <h3 className="text-2xl leading-tight text-pretty wrap-anywhere @max-xs:text-lg @max-xs:leading-snug">
            {card.title}
          </h3>
          {revealed ? (
            <div aria-live="polite">
              {full ? (
                <p className="text-base leading-relaxed wrap-anywhere whitespace-pre-line text-muted-foreground @max-xs:text-sm">
                  {docToPlainText(full.content)}
                </p>
              ) : isError ? (
                <LoadError onRetry={() => void refetch()} />
              ) : (
                <Skeleton className="h-4 w-2/3" />
              )}
            </div>
          ) : (
            // La tarjeta entera se da vuelta; con el teclado, el botón de abajo.
            <button
              type="button"
              tabIndex={-1}
              aria-hidden
              onClick={reveal}
              className="absolute inset-0 cursor-pointer"
            />
          )}
        </div>
      </div>
      <div className="mt-4 flex gap-2 @max-xs:flex-col-reverse">
        {revealed ? (
          <>
            <Button
              variant="secondary"
              size="xl"
              onClick={() => answer(false)}
              className={cn(ANSWER, RAISED)}
            >
              No la sabía
            </Button>
            <Button ref={main} size="xl" onClick={() => answer(true)} className={ANSWER}>
              La sabía
            </Button>
          </>
        ) : (
          <Button
            ref={main}
            variant="secondary"
            size="xl"
            onClick={reveal}
            className={cn(ANSWER, RAISED, "@max-xs:px-3")}
          >
            Ver respuesta
            <Kbd aria-hidden className="max-md:hidden">
              F
            </Kbd>
          </Button>
        )}
      </div>
    </div>
  )
}
