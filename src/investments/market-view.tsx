import { useId, useMemo, useRef, useState } from "react"
import { ChevronRight, CircleAlert } from "lucide-react"
import { cn } from "@/core/lib/utils"
import type { MarketGroup } from "@/core/store/types"
import { Skeleton } from "@/core/ui/skeleton"
import { ToggleGroup, ToggleGroupItem } from "@/core/ui/toggle-group"
import { change, dayText, tone } from "@/investments/format"
import { RANGES, readAll, YEAR, type Range, type Reading } from "@/investments/indicators"
import {
  ChangeBar,
  CompareChart,
  DropChart,
  GreedDays,
  GreedScale,
  Sparkline,
  HistoryChart,
} from "@/investments/market-charts"
import { MarketSkeleton } from "@/investments/market-skeleton"
import { useMarketSeries } from "@/investments/market.api"

const FOCUS = "outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
// Nombre, valor, último día y el rango.
const COLUMNS = "grid grid-cols-[minmax(0,1fr)_auto_4.5rem_4.5rem] items-center gap-x-3"

const GROUPS: [MarketGroup, string][] = [
  ["general", "General"],
  ["sectors", "Sectores"],
  ["crypto", "Cripto"],
]
type Period = "change" | "rangeChange"

function useReadings(group: MarketGroup, range: Range = YEAR) {
  const { series, ...rest } = useMarketSeries(group)
  return { readings: useMemo(() => readAll(group, series, range), [group, series, range]), ...rest }
}

// El cambio lleva color sólo donde subir es ganar.
function Change({ reading, of }: { reading: Reading; of: Period }) {
  const n = reading[of]
  if (n === null) return null
  return <span className={cn(reading.risk && tone(n))}>{change(n, reading.points)}</span>
}

// La entrada de la lista: cómo cerró la bolsa y cuánto miedo hay.
export function MarketButton({
  active,
  compact,
  onSelect,
}: {
  active: boolean
  compact: boolean
  onSelect: () => void
}) {
  const { readings, isPending } = useReadings("general")
  const stocks = readings.find((r) => r.id === "sp500")
  const vix = readings.find((r) => r.id === "vix")
  return (
    <button
      type="button"
      aria-current={active || undefined}
      onClick={onSelect}
      className={cn(
        "-mx-3 mb-2 flex min-h-11 w-[calc(100%+1.5rem)] cursor-pointer items-center gap-3 rounded-xl px-4 py-2 text-left text-sm hover:bg-muted/60 active:bg-muted aria-[current=true]:bg-card aria-[current=true]:shadow-card",
        FOCUS,
      )}
    >
      <span className="mr-auto font-medium">Mercado</span>
      {isPending && (
        <>
          <Skeleton className="h-3 w-26" />
          <Skeleton className="h-3 w-10" />
        </>
      )}
      {stocks && (
        <span className="truncate text-muted-foreground">
          {stocks.name}{" "}
          <span className="font-mono">
            <Change reading={stocks} of="change" />
          </span>
        </span>
      )}
      {vix && <span className="text-muted-foreground">{vix.note}</span>}
      {!compact && <ChevronRight className="shrink-0 text-muted-foreground" />}
    </button>
  )
}

// Una vista por vez: los indicadores, y el gráfico del que se elija. El rango vale para todo.
export function Market() {
  const headingId = useId()
  const [group, setGroup] = useState<MarketGroup>("general")
  const [range, setRange] = useState<Range>(YEAR)

  return (
    <section aria-labelledby={headingId}>
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <h2 id={headingId} className="text-lg font-semibold tracking-tight">
          Mercado
        </h2>
        <ToggleGroup
          type="single"
          value={group}
          onValueChange={(next) => next && setGroup(next as MarketGroup)}
          aria-label="Vista"
          className="-mr-2.5 bg-transparent px-0 shadow-none ring-0"
        >
          {GROUPS.map(([key, title]) => (
            <ToggleGroupItem key={key} value={key}>
              {title}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </div>
      <ToggleGroup
        type="single"
        value={range.short}
        onValueChange={(next) => next && setRange(RANGES.find((r) => r.short === next)!)}
        aria-label="Rango"
        className="mt-3 -ml-2.5 bg-transparent px-0 shadow-none ring-0"
      >
        {RANGES.map(({ short, title }) => (
          <ToggleGroupItem key={short} value={short} aria-label={title} className="max-md:h-9">
            {short}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      <Group key={group} group={group} range={range} />
    </section>
  )
}

function Group({ group, range }: { group: MarketGroup; range: Range }) {
  const { readings, isPending, error } = useReadings(group, range)
  const [picked, setPicked] = useState<Reading["id"] | null>(null)
  const [sort, setSort] = useState<Period>("rangeChange")
  const periods: [Period, string][] = [
    ["change", "Último día"],
    ["rangeChange", range.title],
  ]
  const chart = useRef<HTMLDivElement>(null)
  // Los sectores se comparan entre sí: arriba el que más subió.
  const ranked = group === "sectors"
  const rows = ranked
    ? readings.toSorted((a, b) => (b[sort] ?? -Infinity) - (a[sort] ?? -Infinity))
    : readings
  const shown = rows.find((r) => r.id === picked) ?? rows[0]

  const pick = (id: Reading["id"]) => {
    setPicked(id)
    // Desde el final de una lista larga el gráfico queda afuera de la vista.
    chart.current?.scrollIntoView?.({ block: "nearest" })
  }

  return (
    <>
      {error && (
        <p role="alert" className="mt-4 flex items-start gap-2 text-sm">
          <CircleAlert className="mt-0.5 shrink-0 text-destructive" />
          {error}
        </p>
      )}
      {isPending && <MarketSkeleton group={group} />}
      {shown && (
        <>
          <div ref={chart} className="scroll-mt-6 pt-4">
            <p className="flex items-baseline justify-between gap-3">
              <span className="truncate font-medium">{shown.name}</span>
              {/* Los cierres llegan con atraso: la hora de la cabecera no es la suya. */}
              <span className="mono-dim shrink-0 text-sm">{dayText(shown.day)}</span>
            </p>
            {shown.id === "greed" && <GreedScale value={shown.value} />}
            <HistoryChart key={shown.id} reading={shown} />
            {shown.id === "greed" && (
              <>
                <h3 className="mt-5 text-sm text-muted-foreground">Días en cada nivel</h3>
                <GreedDays reading={shown} />
              </>
            )}
            {shown.risk && (
              <>
                <h3 className="mt-5 text-sm text-muted-foreground">Caída desde el máximo</h3>
                <DropChart key={shown.id} reading={shown} />
              </>
            )}
          </div>
          <div className={cn(COLUMNS, "mt-6 pb-1 text-right text-sm text-muted-foreground")}>
            {periods.map(([key, title], i) =>
              ranked ? (
                <button
                  key={key}
                  type="button"
                  aria-pressed={sort === key}
                  aria-label={`Ordenar por ${title.toLowerCase()}`}
                  onClick={() => setSort(key)}
                  className={cn(
                    "cursor-pointer rounded-md text-right whitespace-nowrap hover:text-foreground aria-pressed:text-foreground max-md:min-h-11",
                    i === 0 && "col-start-3",
                    FOCUS,
                  )}
                >
                  {title}
                </button>
              ) : (
                <span key={key} aria-hidden className={cn(i === 0 && "col-start-3")}>
                  {title}
                </span>
              ),
            )}
          </div>
          <ul className="-mx-3 flex flex-col gap-1">
            {rows.map((r) => (
              <li key={r.id}>
                <button
                  type="button"
                  aria-pressed={r.id === shown.id}
                  onClick={() => pick(r.id)}
                  className={cn(
                    COLUMNS,
                    "min-h-14 w-full cursor-pointer rounded-lg px-3 py-2 text-right font-mono text-sm tabular-nums hover:bg-muted/60 active:bg-muted aria-pressed:bg-muted",
                    FOCUS,
                  )}
                >
                  {/* El nivel de un sector no dice nada solo: queda en el gráfico. */}
                  <span
                    className={cn(
                      "truncate text-left font-sans font-medium",
                      ranked && "col-span-2",
                    )}
                  >
                    {r.name}
                  </span>
                  {!ranked && <span>{r.text(r.value)}</span>}
                  {periods.map(([key, title]) => (
                    <span key={key}>
                      <span className="sr-only">{title} </span>
                      <Change reading={r} of={key} />
                    </span>
                  ))}
                  <span className="col-span-2 text-left font-sans text-xs text-muted-foreground">
                    {[r.note, r.source].filter(Boolean).join(" · ")}
                  </span>
                  <span aria-hidden className="col-span-2 mt-1 h-4">
                    {ranked ? (
                      <ChangeBar value={r[sort]} all={rows.map((row) => row[sort])} />
                    ) : (
                      <Sparkline reading={r} />
                    )}
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <h3 className="mt-6 font-medium">Comparación</h3>
          <CompareChart readings={rows} picked={shown.id} />
        </>
      )}
    </>
  )
}
