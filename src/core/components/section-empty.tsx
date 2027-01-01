import type { ReactNode } from "react"
import { cn } from "@/core/lib/utils"
import { Empty, EmptyHeader, EmptyMedia, EmptyTitle } from "@/core/ui/empty"

// El hueco de una sección de Hoy sin datos. Hatch = "lo que falta", como los tiles de hábito. Sin
// botón propio: el alta ya está en la cabecera de la sección.
const SURFACE = "hatch rounded-xl bg-card shadow-card"

export function SectionEmpty({
  icon,
  title,
  className,
}: {
  icon: ReactNode
  title: string
  className?: string
}) {
  return (
    <Empty className={cn(SURFACE, "py-10", className)}>
      <EmptyHeader>
        <EmptyMedia variant="icon">{icon}</EmptyMedia>
        <EmptyTitle>{title}</EmptyTitle>
      </EmptyHeader>
    </Empty>
  )
}

// Mientras carga, la misma superficie y el mismo alto: al llegar sólo aparecen el ícono y el título.
export const SectionEmptySkeleton = ({ className }: { className?: string }) => (
  <div aria-hidden className={cn(SURFACE, "h-[148px]", className)} />
)
