import { useState, type KeyboardEvent } from "react"
import { Link } from "react-router-dom"
import { useSize } from "@/core/hooks/use-size"
import { cn } from "@/core/lib/utils"
import { AssetLogo } from "@/investments/asset-logo"
import { useCurrency } from "@/investments/currency"
import { money, percent, share, signed, tone } from "@/investments/format"
import { FOCUS } from "@/investments/overview"
import type { Row } from "@/investments/today"
import { route, ROUTES } from "@/routes"

const SORTS = [
  ["value", "Valor"],
  ["gain", "Ganancia"],
  ["need", "Recuperar"],
] as const
type Sort = (typeof SORTS)[number][0]

const PILL = cn(
  "h-6 rounded-pill px-2.5 text-xs text-muted-foreground hover:bg-muted active:bg-track",
  FOCUS,
)

// En Hoy ←, → y Enter son de Repaso: con el foco en un control de la sección son del control.
export function keepKeys(e: KeyboardEvent) {
  if (["ArrowLeft", "ArrowRight", "Enter"].includes(e.key)) e.stopPropagation()
}

// Dos filas de Activos. El orden decide cuáles entran.
export function TodayList({ rows }: { rows: Row[] }) {
  const [first] = useCurrency()
  const [sort, setSort] = useState<Sort>("value")
  const [ref, size] = useSize<HTMLUListElement>()
  const columns = !size || size.w >= 680 ? 4 : size.w >= 480 ? 3 : 2
  const sorted = rows.toSorted((a, b) => {
    if (sort !== "need") return b[sort] - a[sort]
    // Primero el más cerca de recuperar su costo; sin nada que recuperar, al final.
    return (a.need || Infinity) - (b.need || Infinity)
  })
  const shown = sorted.slice(0, columns * 2)
  const rest = sorted.length - shown.length

  return (
    <div className="flex h-full flex-col gap-2">
      <div className="flex items-center gap-1">
        <div role="group" aria-label="Ordenar" className="flex gap-1" onKeyDown={keepKeys}>
          {SORTS.map(([key, title]) => (
            <button
              key={key}
              type="button"
              aria-pressed={sort === key}
              onClick={() => setSort(key)}
              className={cn(
                PILL,
                "cursor-pointer aria-pressed:bg-muted aria-pressed:text-foreground",
              )}
            >
              {title}
            </button>
          ))}
        </div>
        {rest > 0 && (
          <Link to={ROUTES.investments} className={cn(PILL, "ml-auto flex items-center")}>
            +{rest} más
          </Link>
        )}
      </div>
      <ul
        ref={ref}
        className="grid min-h-0 flex-1 grid-rows-2 gap-2"
        style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
      >
        {shown.map(({ asset, value, gain, pct, weight, need }) => (
          <li key={asset.id} className="min-h-0 min-w-0">
            <Link
              to={route.investments(asset.id)}
              className={cn(
                "flex h-full flex-col justify-between overflow-hidden rounded-lg bg-muted px-3 py-2 hover:bg-track",
                FOCUS,
              )}
            >
              <span className="flex min-w-0 items-center gap-2">
                <AssetLogo symbol={asset.symbol} kind={asset.kind} className="size-6 text-2xs" />
                <span className="min-w-0 flex-1 truncate text-sm font-medium" title={asset.name}>
                  {columns > 2 ? asset.name : asset.symbol}
                </span>
                <span className="mono-dim text-2xs">{share(weight, 100)}</span>
              </span>
              <span className="min-w-0 font-mono tabular-nums">
                <span
                  className={cn(
                    "block truncate font-medium",
                    money(value, first).length > 10 ? "text-sm" : "text-base",
                  )}
                >
                  {money(value, first)}
                </span>
                {/* El porcentaje va primero: un monto largo se corta, el porcentaje no. */}
                <span
                  className={cn("block truncate text-xs", tone(gain))}
                  title={signed(gain, first)}
                >
                  {pct !== null && <span className="mr-2">{percent(pct, 100)}</span>}
                  {signed(gain, first)}
                </span>
                {/* La línea se reserva aunque no falte nada: las cards quedan parejas. */}
                <span className="block h-4 truncate text-xs text-muted-foreground">
                  {need > 0 && (
                    <>
                      sube <span className="text-foreground">{percent(need, 100)}</span>
                    </>
                  )}
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  )
}
