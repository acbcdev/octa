import { Button } from "@/core/ui/button"
import { cn } from "@/core/lib/utils"
import type { StudyProps } from "@/flashcards/flashcards-study"

const FACE =
  "absolute inset-0 flex flex-col overflow-y-auto rounded-2xl p-7 shadow-hero ring-1 ring-foreground/8 backface-hidden md:p-9"

const FRAME = (
  <span
    aria-hidden
    className="pointer-events-none absolute inset-3 rounded-xl border border-foreground/12"
  />
)

// Carta: una sola, en el aire, que se da vuelta.
export function StudyCard({
  turn,
  question,
  answer,
  revealed,
  known,
  left,
  main,
  onReveal,
  onGrade,
}: StudyProps) {
  // Como en un naipe: cuál es, en dos esquinas opuestas.
  const corner = (place: string) => (
    <span aria-hidden={place.includes("bottom")} className={cn("mono-dim absolute", place)}>
      {known + 1}/{known + left}
    </span>
  )
  return (
    <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-7 px-6 pb-8">
      <div
        key={turn}
        className="study-deal aspect-3/4 max-h-130 min-h-0 w-full max-w-90 flex-1 perspective-distant"
      >
        <div
          className={cn(
            "relative size-full transition-transform duration-500 ease-[cubic-bezier(0.2,0.8,0.2,1)] transform-3d motion-reduce:transition-none",
            revealed && "rotate-y-180",
          )}
        >
          <div aria-hidden={revealed} className={cn(FACE, "bg-hero")}>
            {corner("top-6 left-6")}
            {corner("right-6 bottom-6 rotate-180")}
            {FRAME}
            <p className="m-auto text-center text-3xl leading-tight font-medium text-balance wrap-anywhere">
              {question}
            </p>
            {!revealed && (
              <button
                type="button"
                tabIndex={-1}
                aria-hidden
                onClick={onReveal}
                className="absolute inset-0 cursor-pointer"
              />
            )}
          </div>
          <div className={cn(FACE, "rotate-y-180 bg-hero")}>
            {FRAME}
            {revealed && (
              <>
                <p aria-hidden className="text-center text-sm text-muted-foreground wrap-anywhere">
                  {question}
                </p>
                <div
                  aria-live="polite"
                  className="m-auto py-4 text-center text-xl leading-relaxed text-pretty wrap-anywhere whitespace-pre-line"
                >
                  {answer}
                </div>
              </>
            )}
          </div>
        </div>
      </div>
      <div className="flex w-full max-w-90 gap-2">
        {revealed ? (
          <>
            <Button
              variant="secondary"
              size="xl"
              onClick={() => onGrade(false)}
              className="flex-1 px-3"
            >
              No la sabía
            </Button>
            <Button ref={main} size="xl" onClick={() => onGrade(true)} className="flex-1 px-3">
              La sabía
            </Button>
          </>
        ) : (
          <Button ref={main} size="xl" onClick={onReveal} className="flex-1">
            Ver respuesta
          </Button>
        )}
      </div>
    </div>
  )
}
