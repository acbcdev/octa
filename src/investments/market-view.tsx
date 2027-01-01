import { useId, useMemo, useRef, useState } from "react"
import { ChevronRight, CircleAlert } from "lucide-react"
import { useSize } from "@/core/hooks/use-size"
import { cn } from "@/core/lib/utils"
import type { MarketGroup } from "@/core/store/types"
import { Skeleton } from "@/core/ui/skeleton"
import { ToggleGroup, ToggleGroupItem } from "@/core/ui/toggle-group"
import {
  at,
  AXIS,
  AxisX,
  axisWidth,
  EndLabels,
  GridY,
  GUTTER,
  scaleX,
  scaleY,
  ticksOf,
  Tip,
  usePointer,
} from "@/investments/chart"
import { change, dayText, tone } from "@/investments/format"
import { readAll, type Reading } from "@/investments/indicators"
import { useMarketSeries } from "@/investments/market.api"

const FOCUS = "outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
// Nombre, valor, último día y un año.
const COLUMNS = "grid grid-cols-[minmax(0,1fr)_auto_4.5rem_4.5rem] items-center gap-x-3"

const GROUPS: [MarketGroup, string][] = [
  ["general", "General"],
  ["sectors", "Sectores"],
  ["crypto", "Cripto"],
]
const PERIODS = [
  ["change", "Último día"],
  ["yearChange", "1 año"],
] as const
type Period = (typeof PERIODS)[number][0]

function useReadings(group: MarketGroup) {
  const { series, ...rest } = useMarketSeries(group)
  return { readings: useMemo(() => readAll(group, series), [group, series]), ...rest }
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
  const { readings } = useReadings("general")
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

// Una vista por vez: los indicadores, y el último año del que se elija.
export function Market() {
  const headingId = useId()
  const [group, setGroup] = useState<MarketGroup>("general")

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
      <Group key={group} group={group} />
    </section>
  )
}

function Group({ group }: { group: MarketGroup }) {
  const { readings, isPending, error } = useReadings(group)
  const [picked, setPicked] = useState<Reading["id"] | null>(null)
  const [sort, setSort] = useState<Period>("yearChange")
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
      {isPending && <Skeleton className="mt-6 h-80 w-full" />}
      {shown && (
        <>
          <div ref={chart} className="scroll-mt-6 pt-4">
            <p className="flex items-baseline justify-between gap-3">
              <span className="truncate font-medium">{shown.name}</span>
              {/* Los cierres llegan con atraso: la hora de la cabecera no es la suya. */}
              <span className="mono-dim shrink-0 text-sm">{dayText(shown.day)}</span>
            </p>
            <YearChart key={shown.id} reading={shown} />
          </div>
          <div className={cn(COLUMNS, "mt-6 pb-1 text-right text-sm text-muted-foreground")}>
            {PERIODS.map(([key, title], i) =>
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
          <ul className="-mx-3">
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
                  {PERIODS.map(([key, title]) => (
                    <span key={key}>
                      <span className="sr-only">{title} </span>
                      <Change reading={r} of={key} />
                    </span>
                  ))}
                  {r.note && (
                    <span className="col-span-full text-left font-sans text-xs text-muted-foreground">
                      {[r.note, r.source].filter(Boolean).join(" · ")}
                    </span>
                  )}
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  )
}

function YearChart({ reading: { name, year, day, value, text } }: { reading: Reading }) {
  const [ref, size] = useSize<HTMLDivElement>()
  const [pointer, handlers] = usePointer()
  const averages = year.filter((p) => p.average !== null)
  const values = [...year.map((p) => p.value), ...averages.map((p) => p.average!)]
  const lo = Math.min(...values)
  const hi = Math.max(...values)
  const from = at(year[0].day)
  const to = at(day)
  const ticks = ticksOf(lo, hi)
  // En el eje alcanza con el número redondo.
  const tick = (n: number) => text(n).replace(/,00(?=%?$)/, "")
  const start = axisWidth(ticks, tick)
  const end = Math.max(start, (size?.w ?? 0) - GUTTER)
  const height = size?.h ?? 0
  const x = scaleX(from, to, start, end)
  const y = scaleY(lo, hi, height)
  const line = (points: [string, number][]) =>
    points.map(([d, n], i) => `${i ? "L" : "M"}${x(at(d))} ${y(n)}`).join("")

  const left = pointer && Math.min(end, Math.max(start, pointer.x))
  const hovered =
    left === null ? undefined : (year.findLast((p) => x(at(p.day)) <= left + 0.5) ?? year[0])
  const average = year.at(-1)!.average

  return (
    <div
      ref={ref}
      role="img"
      aria-label={`${name}, último año: ${text(value)} el ${dayText(day)}${
        average === null ? "" : `, promedio de 200 días ${text(average)}`
      }`}
      className="relative mt-3 h-44"
      {...handlers}
    >
      {size && (
        <svg width={size.w} height={height} className="absolute inset-0 overflow-visible">
          <GridY ticks={ticks} y={y} left={start} right={end} cur={tick} />
          <path
            d={line(averages.map((p) => [p.day, p.average!]))}
            className="fill-none stroke-muted-foreground"
          />
          <path
            d={line(year.map((p) => [p.day, p.value]))}
            strokeLinejoin="round"
            className="fill-none stroke-foreground stroke-2"
          />
          <circle cx={end} cy={y(value)} r={5} className="fill-foreground stroke-card stroke-2" />
          {average !== null && (
            <EndLabels
              x={end}
              labels={[
                { text: "Cierre", y: y(value) },
                { text: "200 días", y: y(average) },
              ]}
            />
          )}
          <AxisX from={from} to={to} left={start} right={end} height={height} />
          {hovered && (
            <line
              x1={x(at(hovered.day))}
              x2={x(at(hovered.day))}
              y1={0}
              y2={height - AXIS}
              className="stroke-muted-foreground"
            />
          )}
        </svg>
      )}
      {size && hovered && (
        <Tip
          x={x(at(hovered.day))}
          width={size.w}
          title={dayText(hovered.day)}
          rows={[
            [name, text(hovered.value)],
            ...(hovered.average === null
              ? []
              : [["Promedio 200 días", text(hovered.average)] as [string, string]]),
          ]}
        />
      )}
    </div>
  )
}
