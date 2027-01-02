import { cn } from "@/core/lib/utils"
import { Kbd } from "@/core/ui/kbd"
import type { StudyProps } from "@/flashcards/flashcards-study"

const ZONE =
  "flex h-24 flex-1 cursor-pointer items-center justify-center gap-3 text-lg font-medium outline-none transition-colors hover:bg-foreground/6 focus-visible:bg-foreground/6 md:h-28"

// Foco: sin tarjeta. La pregunta a toda la pantalla y el pie entero para responder.
export function StudyFocus({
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
  const key = (name: string) => (
    <Kbd aria-hidden className="max-md:hidden">
      {name}
    </Kbd>
  )
  return (
    <>
      {/* Un tramo por tarjeta: se llena con cada una que se sabe. */}
      <div aria-hidden className="absolute inset-x-0 top-0 flex gap-1">
        {Array.from({ length: known + left }, (_, i) => (
          <span
            key={i}
            className={cn("h-1 flex-1 transition-colors", i < known ? "bg-foreground" : "bg-track")}
          />
        ))}
      </div>
      <div className="flex min-h-0 flex-1 overflow-y-auto px-6 py-8 md:px-16">
        <div key={turn} className="note-in m-auto w-full max-w-4xl">
          <p
            className={cn(
              "text-pretty wrap-anywhere",
              revealed
                ? "text-lg text-muted-foreground md:text-xl"
                : "text-4xl leading-[1.08] font-medium tracking-tight md:text-7xl",
            )}
          >
            {question}
          </p>
          {revealed && (
            <div
              aria-live="polite"
              className="fade-in mt-5 text-3xl leading-tight tracking-tight text-pretty wrap-anywhere whitespace-pre-line md:text-5xl"
            >
              {answer}
            </div>
          )}
        </div>
      </div>
      <div className="flex shrink-0 divide-x border-t">
        {revealed ? (
          <>
            <button type="button" onClick={() => onGrade(false)} className={ZONE}>
              {key("←")}
              No la sabía
            </button>
            <button ref={main} type="button" onClick={() => onGrade(true)} className={ZONE}>
              La sabía
              {key("→")}
            </button>
          </>
        ) : (
          <button ref={main} type="button" onClick={onReveal} className={ZONE}>
            Ver respuesta
            {key("F")}
          </button>
        )}
      </div>
    </>
  )
}
