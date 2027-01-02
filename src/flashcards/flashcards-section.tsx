import { lazy, Suspense, useCallback, useEffect, useState } from "react"
import { GalleryVerticalEnd, Layers, Sparkles } from "lucide-react"
import { useSearchParams } from "react-router-dom"
import { useAgentUi } from "@/agent/agent-ui-context"
import { useSafeHotkeys } from "@/core/hooks/use-safe-hotkeys"
import { forceLoading, useSaveSample } from "@/core/lib/sample"
import { Button } from "@/core/ui/button"
import { Kbd } from "@/core/ui/kbd"
import { useFlashcards } from "@/flashcards/flashcards.api"
import { useNote } from "@/notes/notes.api"
import { FlashcardsSkeleton } from "@/shell/skeletons"

// Se bajan recién al abrirlos: Hoy es la carga inicial.
const FlashcardsStudy = lazy(() =>
  import("@/flashcards/flashcards-study").then((m) => ({ default: m.FlashcardsStudy })),
)
const FlashcardsDialog = lazy(() =>
  import("@/flashcards/flashcards-dialog").then((m) => ({ default: m.FlashcardsDialog })),
)

// Las Flashcards dentro de la card de Repaso: la primera que toca hoy. Se responden en el diálogo.
export function Flashcards() {
  const { data } = useFlashcards()
  const { compose } = useAgentUi()
  const [params, setParams] = useSearchParams()
  const [open, setOpen] = useState<"list" | "new" | "study" | null>(null)
  const close = useCallback(() => setOpen(null), [])
  const study = () => setOpen("study")
  const card = data?.due[0]
  useSafeHotkeys("f", study, { preventDefault: true, enabled: !!card })
  useSaveSample(!!data, { flashcards: data?.all.length ?? 0 })

  // `?flashcard=new`: el alta pedida desde la paleta, en cualquier pantalla.
  const asked = params.has("flashcard")
  useEffect(() => {
    if (!asked) return
    setOpen("new")
    setParams({}, { replace: true })
  }, [asked, setParams])

  // La respuesta se pide por adelantado: en el diálogo sale al instante.
  useNote(card?.id)
  if (!data || forceLoading()) return <FlashcardsSkeleton />
  const { all, due } = data
  const generate = () => compose("/flashcards ")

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
        <div className="relative flex flex-1 flex-col">
          {/* Angosta, llena el alto de la fila y lo largo hace scroll adentro. */}
          <div className="min-h-28 flex-1 @max-xs:min-h-44 @max-xs:basis-0 @max-xs:overflow-y-auto">
            <h3 className="text-2xl leading-tight text-pretty wrap-anywhere @max-xs:text-lg @max-xs:leading-snug">
              {card.title}
            </h3>
          </div>
          {/* `after`: la parte entera abre el diálogo. */}
          <Button
            variant="secondary"
            size="xl"
            onClick={study}
            className="mt-4 bg-hero shadow-card after:absolute after:inset-0 @max-xs:h-11 @max-xs:px-3 max-md:@max-xs:h-13"
          >
            Repasar
            <Kbd aria-hidden className="max-md:hidden">
              F
            </Kbd>
          </Button>
        </div>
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

      {open === "study" && (
        <Suspense fallback={null}>
          <FlashcardsStudy due={due} onClose={close} />
        </Suspense>
      )}
      {(open === "list" || open === "new") && (
        <Suspense fallback={null}>
          <FlashcardsDialog cards={all} start={open} onClose={close} />
        </Suspense>
      )}
    </section>
  )
}
