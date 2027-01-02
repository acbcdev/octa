import type { ReactNode, Ref } from "react"
import { cn } from "@/core/lib/utils"
import { Card } from "@/core/ui/card"

// Repaso: una sola card con dos partes, la nota (3/4) y las Flashcards (1/4, un tono más abajo y con una línea).
// Si no entran lado a lado, las Flashcards quedan abajo, siempre unidas.
export function ReviewCard({
  ref,
  empty,
  children,
  flashcards,
}: {
  ref?: Ref<HTMLDivElement>
  empty?: boolean
  children: ReactNode
  flashcards: ReactNode
}) {
  return (
    <Card
      ref={ref}
      className={cn(
        "mb-8 grid grid-cols-1 gap-0 overflow-hidden rounded-2xl py-0 @min-[800px]:grid-cols-4",
        // La card que importa (ADR 0023): --hero sube por luminancia en dark y por sombra en light.
        // Vacío no es "la card que importa": baja a hatch ("lo que falta"), igual que los tiles.
        empty ? "bg-card shadow-card" : "bg-hero shadow-hero",
      )}
    >
      {/* `relative`: el target de abrir la nota es un overlay sobre esta parte entera. */}
      <div
        className={cn(
          "@container relative flex flex-col justify-center py-5 @min-[800px]:col-span-3",
          empty && "hatch",
        )}
      >
        {children}
      </div>
      <div className="@container border-t bg-background @min-[800px]:border-t-0 @min-[800px]:border-l dark:bg-card">
        {flashcards}
      </div>
    </Card>
  )
}
