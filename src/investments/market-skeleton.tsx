// La carga de Mercado: la misma forma y las mismas medidas que lo que llega (market-view.tsx), para
// que nada se mueva al aparecer.
import type { ReactNode } from "react"
import { cn } from "@/core/lib/utils"
import type { MarketGroup } from "@/core/store/types"
import { Skeleton } from "@/core/ui/skeleton"
import { GREED, INDICATORS } from "@/investments/indicators"

// Un renglón de texto (`h-lh`, su alto de línea) con bloques en vez de letras.
function Line({ className, children }: { className: string; children: ReactNode }) {
  return <div className={cn("flex items-center justify-between gap-3", className)}>{children}</div>
}

// Un gráfico: los números del eje con su línea, y abajo las fechas.
function Plot({ className }: { className: string }) {
  return (
    <div className={cn("flex flex-col justify-between", className)}>
      {[0, 1, 2].map((i) => (
        <div key={i} className="flex items-center gap-3">
          <Skeleton className="h-2.5 w-9" />
          <div className="h-px flex-1 bg-border" />
        </div>
      ))}
      <div className="flex justify-between pl-12">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-2.5 w-9" />
        ))}
      </div>
    </div>
  )
}

export function MarketSkeleton({ group }: { group: MarketGroup }) {
  const greed = group === "crypto"
  return (
    <div aria-hidden className="pt-4">
      <Line className="h-lh">
        <Skeleton className="h-4 w-28" />
        <Skeleton className="h-3 w-24" />
      </Line>
      {greed && (
        <>
          <Skeleton className="mt-4 h-3 w-full rounded-xs" />
          <Line className="mt-2 h-4">
            <Skeleton className="h-2.5 w-10" />
            <Skeleton className="h-2.5 w-12" />
          </Line>
        </>
      )}
      <Plot className="mt-3 h-44" />
      <Line className="mt-5 h-lh">
        <Skeleton className="h-3 w-40" />
      </Line>
      {greed ? (
        <div className="mt-3 flex flex-col gap-2">
          {GREED.map(([, title]) => (
            <Line key={title} className="h-lh">
              <Skeleton className="h-3 w-24" />
              <Skeleton className="h-1.5 flex-1 rounded-xs" />
              <Skeleton className="h-3 w-6" />
            </Line>
          ))}
        </div>
      ) : (
        <Plot className="mt-1 h-28" />
      )}
      <Line
        className={cn(
          "mt-6 h-[calc(1lh+4px)] justify-end pb-1",
          group === "sectors" && "max-md:h-12",
        )}
      >
        <Skeleton className="h-3 w-16" />
        <Skeleton className="ml-4 h-3 w-12" />
      </Line>
      <div className="flex flex-col gap-1">
        {INDICATORS[group].map(({ id, name }) => (
          <div key={id} className="h-14 py-2">
            <Line className="h-5">
              <Skeleton className="h-3.5" style={{ width: name.length * 7 }} />
              {group !== "sectors" && <Skeleton className="ml-auto h-3 w-16" />}
              <Line className="w-39 shrink-0 justify-end gap-7">
                <Skeleton className="h-3 w-11" />
                <Skeleton className="h-3 w-11" />
              </Line>
            </Line>
            <Line className="mt-1 h-4">
              <Skeleton className="h-2.5 w-24" />
              <Skeleton className="h-1.5 w-39 rounded-xs" />
            </Line>
          </div>
        ))}
      </div>
      <Line className="mt-6 h-lh">
        <Skeleton className="h-4 w-24" />
      </Line>
      <Plot className="mt-3 h-60" />
    </div>
  )
}
