import { useState, type PointerEvent, type ReactNode } from "react"
import { Check, X } from "lucide-react"
import { cn } from "@/core/lib/utils"
import { Button } from "@/core/ui/button"
import type { StudyProps } from "@/flashcards/flashcards-study"

const THROW = 110 // px: más lejos que esto, soltarla la responde
const SHEET = "absolute inset-0 rounded-2xl shadow-hero ring-1 ring-foreground/15"
// Las de abajo asoman torcidas, como una pila de verdad.
const UNDER = { 1: "translate-y-3 rotate-2 bg-card", 2: "translate-y-5 -rotate-3 bg-background" }

// Mazo: la pila de las que faltan. La respuesta se abre en la misma tarjeta, y se tira a un lado.
export function StudyDeck({
  turn,
  question,
  answer,
  revealed,
  left,
  main,
  onReveal,
  onGrade,
}: StudyProps) {
  const [drag, setDrag] = useState<{ from: number; x: number } | null>(null)
  // La que se acaba de responder termina de irse mientras la siguiente ya está lista.
  const [gone, setGone] = useState<{ turn: string; face: ReactNode; x: number; to: 1 | -1 }>()
  const x = drag?.x ?? 0
  const side = x > THROW ? 1 : x < -THROW ? -1 : 0

  const face = (
    <div className="flex size-full flex-col overflow-y-auto p-7 text-left md:p-9">
      <p className="text-2xl leading-tight font-medium text-pretty wrap-anywhere md:text-3xl">
        {question}
      </p>
      {revealed && (
        <div
          aria-live="polite"
          className="note-in mt-6 border-t border-dashed border-foreground/20 pt-6 text-lg leading-relaxed wrap-anywhere whitespace-pre-line text-fg-secondary"
        >
          {answer}
        </div>
      )}
    </div>
  )

  function grade(known: boolean) {
    setGone({ turn, face, x, to: known ? 1 : -1 })
    setDrag(null)
    onGrade(known)
  }

  const drop = () => (side ? grade(side > 0) : setDrag(null))
  const move = (e: PointerEvent) => drag && setDrag({ ...drag, x: e.clientX - drag.from })

  return (
    <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-12 px-6 pb-8">
      <div className="relative max-h-100 min-h-0 w-full max-w-130 flex-1">
        {([2, 1] as const).map(
          (depth) =>
            left > depth && <div key={depth} aria-hidden className={cn(SHEET, UNDER[depth])} />,
        )}
        <div
          key={turn}
          onPointerDown={(e) => {
            if (!revealed || e.button !== 0) return
            e.currentTarget.setPointerCapture(e.pointerId)
            setDrag({ from: e.clientX, x: 0 })
          }}
          onPointerMove={move}
          onPointerUp={drop}
          onPointerCancel={() => setDrag(null)}
          className={cn(
            SHEET,
            "study-rise touch-pan-y bg-hero",
            revealed && "cursor-grab select-none active:cursor-grabbing",
            !drag && "transition-transform duration-200",
          )}
          style={{ transform: `translateX(${x}px) rotate(${x / 28}deg)` }}
        >
          {face}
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
        {gone && (
          <div
            key={`gone:${gone.turn}`}
            aria-hidden
            onAnimationEnd={(e) => e.target === e.currentTarget && setGone(undefined)}
            className={cn(SHEET, "study-throw pointer-events-none bg-hero")}
            style={{ "--from": `${gone.x}px`, "--to": gone.to } as React.CSSProperties}
          >
            {gone.face}
          </div>
        )}
      </div>
      {revealed ? (
        <div className="flex gap-6">
          <Button
            variant="secondary"
            aria-label="No la sabía"
            title="No la sabía"
            onClick={() => grade(false)}
            className={cn("size-16 [&_svg]:size-6", side < 0 && "scale-115 bg-track")}
          >
            <X />
          </Button>
          <Button
            ref={main}
            aria-label="La sabía"
            title="La sabía"
            onClick={() => grade(true)}
            className={cn("size-16 [&_svg]:size-6", side > 0 && "scale-115")}
          >
            <Check />
          </Button>
        </div>
      ) : (
        <Button
          ref={main}
          variant="secondary"
          size="xl"
          onClick={onReveal}
          className="h-16 min-w-38"
        >
          Ver respuesta
        </Button>
      )}
    </div>
  )
}
