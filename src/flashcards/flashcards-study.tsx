import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode, type Ref } from "react"
import { GalleryVerticalEnd, Maximize, RectangleVertical, XIcon } from "lucide-react"
import { LoadError } from "@/core/components/load-error"
import { ViewPill } from "@/core/components/view-pill"
import { useLocalStorage, type Codec } from "@/core/hooks/use-stored"
import { docToPlainText } from "@/core/lib/tiptap-markdown"
import { cn } from "@/core/lib/utils"
import type { NoteRef } from "@/core/store/types"
import { Button } from "@/core/ui/button"
import { Dialog, DialogClose, DialogContent, DialogTitle } from "@/core/ui/dialog"
import { Skeleton } from "@/core/ui/skeleton"
import { useGradeCard } from "@/flashcards/flashcards.api"
import { StudyCard } from "@/flashcards/study-card"
import { StudyDeck } from "@/flashcards/study-deck"
import { StudyFocus } from "@/flashcards/study-focus"
import { useNote } from "@/notes/notes.api"

// Lo que recibe cada estilo: dibuja la tarjeta y sus botones, nada más.
export type StudyProps = {
  // Cambia con cada tarjeta: la siguiente entra de cero.
  turn: string
  question: string
  // Sin texto mientras carga o si falla.
  answer: ReactNode
  revealed: boolean
  known: number // las que ya se supieron en esta vuelta
  left: number // las que faltan, con la actual
  // El botón principal del momento: tiene el foco, así Enter o Espacio siguen.
  main: Ref<HTMLButtonElement>
  onReveal: () => void
  onGrade: (known: boolean) => void
}

const STYLES = { carta: StudyCard, mazo: StudyDeck, foco: StudyFocus }
type Style = keyof typeof STYLES
const ICONS: Record<Style, ReactNode> = {
  carta: <RectangleVertical />,
  mazo: <GalleryVerticalEnd />,
  foco: <Maximize />,
}
const isStyle = (raw: string | null): raw is Style => raw !== null && Object.hasOwn(STYLES, raw)
const styleCodec: Codec<Style> = {
  parse: (raw) => (isStyle(raw) ? raw : "carta"),
  serialize: (style) => style,
}

// Responder las que tocan hoy, a pantalla completa. Al terminar se cierra solo.
export function FlashcardsStudy({
  due,
  onClose,
}: {
  due: (NoteRef & { times: number })[]
  onClose: () => void
}) {
  const [style, setStyle] = useLocalStorage("octa:flashcard-style", styleCodec)
  const [known, setKnown] = useState(0)
  const [revealedTurn, setRevealedTurn] = useState("")
  const grade = useGradeCard()
  const main = useRef<HTMLButtonElement>(null)
  const card = due[0]
  const { data: full, isError, refetch } = useNote(card?.id)
  useNote(due[1]?.id)
  // Con `times`, la única que queda y no se supo vuelve tapada.
  const turn = card ? `${card.id}:${card.times}` : ""
  const revealed = revealedTurn === turn

  useEffect(() => {
    if (!card) onClose()
  }, [card, onClose])
  useEffect(() => main.current?.focus({ preventScroll: true }), [turn, revealed, style])

  if (!card) return null

  function answer(ok: boolean) {
    if (ok) setKnown((n) => n + 1)
    grade.mutate({
      note_id: card.id,
      grade: ok ? "correcto" : "incorrecto",
      read_at: new Date().toISOString(),
    })
  }

  function onKeyDown(e: KeyboardEvent) {
    // Las flechas mueven el foco adentro del selector de estilo.
    if (e.repeat || (e.target as Element).closest("[role=group]")) return
    if (!revealed && e.key.toLowerCase() === "f") setRevealedTurn(turn)
    else if (revealed && e.key === "ArrowRight") answer(true)
    else if (revealed && e.key === "ArrowLeft") answer(false)
    else return
    e.preventDefault()
  }

  const View = STYLES[style]
  return (
    <Dialog open onOpenChange={(next) => !next && onClose()}>
      <DialogContent
        aria-describedby={undefined}
        showCloseButton={false}
        onKeyDown={onKeyDown}
        className={cn(
          "pt-safe-0 pb-safe-0 inset-0 flex h-dvh max-h-none max-w-none translate-x-0 translate-y-0 flex-col gap-0 overflow-hidden rounded-none p-0 ring-0 sm:max-w-none",
          style === "foco" ? "bg-background" : "bg-background/85 backdrop-blur-md",
        )}
      >
        <DialogTitle className="sr-only">Flashcards</DialogTitle>
        <div className="relative z-10 flex items-center justify-between p-3 md:p-4">
          <ViewPill value={style} onChange={setStyle} options={ICONS} />
          <DialogClose asChild>
            <Button variant="ghost" size="icon-lg" aria-label="Cerrar">
              <XIcon />
            </Button>
          </DialogClose>
        </div>
        <View
          key={style}
          turn={turn}
          question={card.title}
          answer={
            full ? (
              docToPlainText(full.content)
            ) : isError ? (
              <LoadError onRetry={() => void refetch()} />
            ) : (
              <Skeleton className="h-5 w-40" />
            )
          }
          revealed={revealed}
          known={known}
          left={due.length}
          main={main}
          onReveal={() => setRevealedTurn(turn)}
          onGrade={answer}
        />
      </DialogContent>
    </Dialog>
  )
}
