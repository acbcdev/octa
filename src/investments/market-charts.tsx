// Los gráficos de Mercado. Monocromos: el elegido va en blanco y el resto, atenuado (ADR 0023).
import { useSize } from "@/core/hooks/use-size"
import { cn } from "@/core/lib/utils"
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
import { change, dayText, share } from "@/investments/format"
import { BEAR, CORRECTION, GREED, type Reading } from "@/investments/indicators"

const path = (points: [x: number, y: number][]) =>
  points.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join("")
const wholePercent = (n: number) => (n < 0 ? `−${share(-n, 100)}` : share(n, 100))

export function HistoryChart({
  reading: { id, name, range, days, day, value, text },
}: {
  reading: Reading
}) {
  const [ref, size] = useSize<HTMLDivElement>()
  const [pointer, handlers] = usePointer()
  const averages = days.filter((p) => p.average !== null)
  const values = [...days.map((p) => p.value), ...averages.map((p) => p.average!)]
  // La codicia va siempre de 0 a 100: la mitad de arriba es codicia y la de abajo, miedo.
  const greed = id === "greed"
  const lo = greed ? 0 : Math.min(...values)
  const hi = greed ? 100 : Math.max(...values)
  const from = at(days[0].day)
  const to = at(day)
  const ticks = greed ? [0, 50, 100] : ticksOf(lo, hi)
  // En el eje alcanza con el número redondo.
  const tick = (n: number) => text(n).replace(/,00(?=%?$)/, "")
  const start = axisWidth(ticks, tick)
  const end = Math.max(start, (size?.w ?? 0) - GUTTER)
  const height = size?.h ?? 0
  const x = scaleX(from, to, start, end)
  const y = scaleY(lo, hi, height)
  const line = (points: [string, number][]) => path(points.map(([d, n]) => [x(at(d)), y(n)]))

  const left = pointer && Math.min(end, Math.max(start, pointer.x))
  const hovered =
    left === null ? undefined : (days.findLast((p) => x(at(p.day)) <= left + 0.5) ?? days[0])
  const average = days.at(-1)!.average

  return (
    <div
      ref={ref}
      role="img"
      aria-label={`${name}, ${range.title}: ${text(value)} el ${dayText(day)}${
        average === null ? "" : `, promedio de 200 días ${text(average)}`
      }`}
      className="relative mt-3 h-44"
      {...handlers}
    >
      {size && (
        <svg width={size.w} height={height} className="absolute inset-0 overflow-visible">
          <GridY ticks={ticks} y={y} left={start} right={end} cur={tick} />
          {greed && (
            <>
              <rect
                x={start}
                width={end - start}
                y={y(100)}
                height={y(50) - y(100)}
                className="fill-foreground/5"
              />
              <EndLabels
                x={end}
                labels={[
                  { text: "Codicia", y: y(75) },
                  { text: "Miedo", y: y(25) },
                ]}
              />
            </>
          )}
          <path
            d={line(averages.map((p) => [p.day, p.average!]))}
            className="fill-none stroke-muted-foreground"
          />
          <path
            d={line(days.map((p) => [p.day, p.value]))}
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

// Cuánto cayó desde su máximo, día a día, con los cortes de corrección y mercado bajista.
export function DropChart({ reading: { name, days, day } }: { reading: Reading }) {
  const [ref, size] = useSize<HTMLDivElement>()
  const [pointer, handlers] = usePointer()
  const worst = Math.min(BEAR, ...days.map((p) => p.drop))
  const ticks = [0, CORRECTION, BEAR]
  const from = at(days[0].day)
  const to = at(day)
  const start = axisWidth(ticks, wholePercent)
  const end = Math.max(start, (size?.w ?? 0) - GUTTER)
  const height = size?.h ?? 0
  const x = scaleX(from, to, start, end)
  const y = scaleY(worst, 0, height)
  const line = path(days.map((p) => [x(at(p.day)), y(p.drop)]))
  const left = pointer && Math.min(end, Math.max(start, pointer.x))
  const hovered =
    left === null ? undefined : (days.findLast((p) => x(at(p.day)) <= left + 0.5) ?? days[0])
  const now = days.at(-1)!.drop

  return (
    <div
      ref={ref}
      role="img"
      aria-label={`${name}, caída desde el máximo: ${change(now)}`}
      className="relative mt-1 h-28"
      {...handlers}
    >
      {size && (
        <svg width={size.w} height={height} className="absolute inset-0 overflow-visible">
          <GridY ticks={ticks} y={y} left={start} right={end} cur={wholePercent} />
          <path d={`${line}V${y(0)}H${start}Z`} className="fill-foreground/10" />
          <path d={line} strokeLinejoin="round" className="fill-none stroke-foreground" />
          <EndLabels x={end} labels={[{ text: change(now), y: y(now), strong: true }]} />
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
          rows={[["Bajo el máximo", change(hovered.drop)]]}
        />
      )}
    </div>
  )
}

type CompareLine = {
  id: string
  name: string
  points: { time: number; day: string; value: number }[]
  now: number
  average?: boolean
}

// Promedio equiponderado día a día; si una serie no operó ese día, mantiene su último cierre.
function averageLine(lines: CompareLine[]): CompareLine {
  const days = [...new Set(lines.flatMap((l) => l.points.map((p) => p.day)))].toSorted()
  const cursor = lines.map(() => -1)
  const points = days.map((day) => {
    let sum = 0
    let count = 0
    for (let i = 0; i < lines.length; i++) {
      const pts = lines[i].points
      while (cursor[i] + 1 < pts.length && pts[cursor[i] + 1].day <= day) cursor[i]++
      if (cursor[i] >= 0) {
        sum += pts[cursor[i]].value
        count++
      }
    }
    return { time: at(day), day, value: sum / count }
  })
  return { id: "average", name: "Promedio", points, now: points.at(-1)!.value, average: true }
}

// Todos desde el mismo punto de partida, el comienzo del rango. El miedo y las tasas no entran: no son precios.
export function CompareChart({ readings, picked }: { readings: Reading[]; picked: string }) {
  const [ref, size] = useSize<HTMLDivElement>()
  const [pointer, handlers] = usePointer()
  const series: CompareLine[] = readings
    .filter((r) => r.price)
    .map((r) => ({
      id: r.id,
      name: r.name,
      points: r.days.map((p) => ({
        time: at(p.day),
        day: p.day,
        value: (p.value / r.base - 1) * 100,
      })),
      now: (r.value / r.base - 1) * 100,
    }))
    .toSorted((a, b) => b.now - a.now)
  if (series.length < 2) return null

  const average = averageLine(series)
  const lines = [...series, average]
  const values = series.flatMap((l) => l.points.map((p) => p.value))
  const lo = Math.min(0, ...values)
  const hi = Math.max(0, ...values)
  const from = Math.min(...series.map((l) => l.points[0].time))
  const to = Math.max(...series.map((l) => l.points.at(-1)!.time))
  const ticks = ticksOf(lo, hi)
  // Con muchas líneas se nombran la elegida, las dos puntas y el promedio; las demás, al pasar por encima.
  const named = [
    ...series.filter(
      (l, i) => series.length <= 6 || l.id === picked || i === 0 || i === series.length - 1,
    ),
    average,
  ]
  const gutter = Math.max(...named.map((l) => l.name.length)) * 5.6 + 12
  const start = axisWidth(ticks, wholePercent)
  const end = Math.max(start, (size?.w ?? 0) - gutter)
  const height = size?.h ?? 0
  const x = scaleX(from, to, start, end)
  const y = scaleY(lo, hi, height)

  // La línea más cercana al puntero ese día.
  const left = pointer && Math.min(end, Math.max(start, pointer.x))
  const near =
    left === null
      ? null
      : lines
          .map((l) => ({
            ...l,
            point: l.points.findLast((p) => x(p.time) <= left + 0.5) ?? l.points[0],
          }))
          .reduce((a, b) =>
            Math.abs(y(b.point.value) - pointer!.y) < Math.abs(y(a.point.value) - pointer!.y)
              ? b
              : a,
          )
  const strong = near?.id ?? picked
  // Con la codicia elegida no hay cuál destacar: ninguna se atenúa.
  const rest = lines.some((l) => l.id === strong)
    ? "stroke-muted-foreground/40"
    : "stroke-muted-foreground"
  const order = (l: CompareLine) => (l.id === strong ? 2 : l.average ? 1 : 0)

  return (
    <div
      ref={ref}
      role="img"
      aria-label={`Comparación en ${readings[0].range.title}: ${lines.map((l) => `${l.name} ${change(l.now)}`).join(", ")}`}
      className="relative mt-3 h-60"
      {...handlers}
    >
      {size && (
        <svg width={size.w} height={height} className="absolute inset-0 overflow-visible">
          <GridY ticks={ticks} y={y} left={start} right={end} cur={wholePercent} />
          <line x1={start} x2={end} y1={y(0)} y2={y(0)} className="stroke-muted-foreground" />
          {/* El promedio sobre el fondo, y la destacada al final para que quede encima. */}
          {lines
            .toSorted((a, b) => order(a) - order(b))
            .map((l) => (
              <path
                key={l.id}
                d={path(l.points.map((p) => [x(p.time), y(p.value)]))}
                strokeLinejoin="round"
                strokeDasharray={l.average ? "4 3" : undefined}
                className={cn(
                  "fill-none",
                  l.id === strong
                    ? "stroke-foreground stroke-2"
                    : l.average
                      ? "stroke-foreground/60 stroke-[1.5]"
                      : rest,
                )}
              />
            ))}
          <EndLabels
            x={end}
            labels={named.map((l) => ({ text: l.name, y: y(l.now), strong: l.id === strong }))}
          />
          <AxisX from={from} to={to} left={start} right={end} height={height} />
          {near && (
            <circle
              cx={x(near.point.time)}
              cy={y(near.point.value)}
              r={4}
              className="fill-foreground stroke-card stroke-2"
            />
          )}
        </svg>
      )}
      {size && near && (
        <Tip
          x={x(near.point.time)}
          width={size.w}
          title={dayText(near.point.day)}
          rows={[[near.name, change(near.point.value)]]}
        />
      )}
    </div>
  )
}

// El rango en el renglón del indicador. Sin ejes: la forma, no las cifras.
export function Sparkline({ reading: { days } }: { reading: Reading }) {
  const values = days.map((p) => p.value)
  const lo = Math.min(...values)
  const hi = Math.max(...values)
  const x = scaleX(at(days[0].day), at(days.at(-1)!.day), 0, 100)
  return (
    <svg viewBox="0 0 100 16" preserveAspectRatio="none" className="h-4 w-full">
      <path
        d={path(days.map((p) => [x(at(p.day)), 15 - ((p.value - lo) / (hi - lo || 1)) * 14]))}
        vectorEffect="non-scaling-stroke"
        className="fill-none stroke-muted-foreground"
      />
    </svg>
  )
}

// El cambio de un sector contra el de los demás: hacia la derecha subió, hacia la izquierda bajó.
export function ChangeBar({ value, all }: { value: number | null; all: (number | null)[] }) {
  const known = all.map((n) => n ?? 0)
  const lo = Math.min(0, ...known)
  const span = Math.max(0, ...known) - lo || 1
  const zero = (-lo / span) * 100
  const size = (Math.abs(value ?? 0) / span) * 100
  return (
    <span className="relative flex h-full items-center">
      <span className="absolute inset-y-0 w-px bg-muted-foreground" style={{ left: `${zero}%` }} />
      <span
        className="absolute h-1.5 rounded-xs bg-foreground"
        style={{ left: `${(value ?? 0) < 0 ? zero - size : zero}%`, width: `${size}%` }}
      />
    </span>
  )
}

// Dónde cae hoy la codicia entre sus cinco clases.
export function GreedScale({ value }: { value: number }) {
  const active = GREED.findIndex(([top]) => value <= top)
  return (
    <div role="img" aria-label={`${value} de 100: ${GREED[active][1]}`} className="mt-4">
      <div className="relative flex h-3 gap-0.5">
        {GREED.map(([top, title], i) => (
          <span
            key={title}
            className={cn("rounded-xs", i === active ? "bg-muted-foreground" : "bg-track")}
            style={{ width: `${top - (GREED[i - 1]?.[0] ?? 0)}%` }}
          />
        ))}
        <span
          className="absolute -inset-y-1 w-1 -translate-x-1/2 rounded-xs bg-foreground ring-2 ring-card"
          style={{ left: `${value}%` }}
        />
      </div>
      <div className="mt-2 flex justify-between text-xs text-muted-foreground">
        <span>Miedo</span>
        <span>Codicia</span>
      </div>
    </div>
  )
}

// Miedo contra codicia: cuántos días del rango pasó en cada clase.
export function GreedDays({ reading: { days } }: { reading: Reading }) {
  const counts = GREED.map(([top, title], i) => ({
    title,
    count: days.filter((p) => p.value <= top && p.value > (GREED[i - 1]?.[0] ?? -1)).length,
  }))
  const most = Math.max(...counts.map((c) => c.count))
  return (
    <dl className="mt-3 grid grid-cols-[auto_1fr_auto] items-center gap-x-4 gap-y-2 text-sm">
      {counts.toReversed().map(({ title, count }) => (
        <div key={title} className="contents">
          <dt className="text-muted-foreground">{title}</dt>
          <dd aria-hidden>
            <span
              className="block h-1.5 rounded-xs bg-foreground"
              style={{ width: `${(count / most) * 100}%` }}
            />
          </dd>
          <dd className="text-right font-mono tabular-nums">{count}</dd>
        </div>
      ))}
    </dl>
  )
}
