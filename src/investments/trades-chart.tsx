import { useSize } from "@/core/hooks/use-size"
import { useToday } from "@/core/lib/day"
import {
  at,
  AxisX,
  axisWidth,
  EndLabels,
  GridY,
  GUTTER,
  Legend,
  scaleX,
  scaleY,
  ticksOf,
  Tip,
  usePointer,
} from "@/investments/chart"
import { dayText, money, units } from "@/investments/format"
import { trades, type Trade } from "@/investments/history"
import type { Holding } from "@/investments/portfolio"

const KINDS: Record<Trade["type"], { text: string; mark: string; dot: string }> = {
  buy: { text: "Compra", mark: "rounded-full bg-foreground", dot: "fill-foreground stroke-card" },
  sell: {
    text: "Venta",
    mark: "rounded-full border-2 border-foreground",
    dot: "fill-card stroke-foreground",
  },
}
const REACH = 24

// A qué precio se compró y se vendió, contra el precio de hoy y el costo promedio. Siempre en
// dólares y por acción de hoy, como el precio de la cabecera.
export function TradesChart({ holding: { asset, operations, position: p } }: { holding: Holding }) {
  const today = useToday()
  const [ref, size] = useSize<HTMLDivElement>()
  const [pointer, handlers] = usePointer()
  const all = trades(operations, asset.splits)
  if (all.length === 0) return null

  const average = !p.incomplete && p.quantity > 0 ? p.cost.usd / p.quantity : null
  const lines = [
    { text: "Precio", value: asset.price, className: "stroke-foreground" },
    { text: "Promedio", value: average, className: "stroke-muted-foreground" },
  ].flatMap((l) => (l.value === null ? [] : [{ ...l, value: l.value }]))
  const prices = [...all.map((t) => t.price), ...lines.map((l) => l.value)]
  const low = Math.min(...prices)
  const high = Math.max(...prices)
  // Con un solo precio no hay rango: se le da uno alrededor.
  const room = (high - low) * 0.12 || high * 0.1 || 1
  const lo = Math.max(0, low - room)
  const hi = high + room
  // Un margen de tiempo antes del primer punto, para que no quede pegado al eje.
  const begin = at(all[0].day)
  const to = Math.max(at(today), at(all[all.length - 1].day))
  const margin = Math.max((to - begin) * 0.08, 86_400_000)
  const from = begin - margin

  const ticks = ticksOf(lo, hi)
  const start = axisWidth(ticks, "usd")
  const width = Math.max(start, (size?.w ?? 0) - GUTTER)
  const height = size?.h ?? 0
  const x = scaleX(from, to, start, width)
  const y = scaleY(lo, hi, height)
  const dots = all.map((t) => ({ ...t, x: x(at(t.day)), y: y(t.price) }))
  const near = pointer
    ? dots
        .map((t) => ({ ...t, far: Math.hypot(t.x - pointer.x, t.y - pointer.y) }))
        .filter((t) => t.far <= REACH)
        .toSorted((a, b) => a.far - b.far)[0]
    : undefined
  const kinds = (["buy", "sell"] as const).filter((k) => all.some((t) => t.type === k))

  return (
    <div className="mt-6">
      <Legend items={kinds.map((k) => KINDS[k])} />
      <div
        ref={ref}
        role="img"
        aria-label={`Precio de cada operación. ${lines
          .map((l) => `${l.text}: ${money(l.value, "usd")}`)
          .join(", ")}`}
        className="relative mt-2 h-44"
        {...handlers}
      >
        {size && (
          <svg width={size.w} height={height} className="absolute inset-0 overflow-visible">
            <GridY ticks={ticks} y={y} left={start} right={width} cur="usd" />
            {lines.map((l) => (
              <line
                key={l.text}
                x1={start}
                x2={width}
                y1={y(l.value)}
                y2={y(l.value)}
                className={`${l.className} stroke-2`}
              />
            ))}
            <EndLabels x={width} labels={lines.map((l) => ({ text: l.text, y: y(l.value) }))} />
            <AxisX from={from} to={to} left={start} right={width} height={height} />
            {dots.map((t) => (
              <circle
                key={t.id}
                cx={t.x}
                cy={t.y}
                r={near?.id === t.id ? 7 : 5}
                className={`${KINDS[t.type].dot} stroke-2`}
              />
            ))}
          </svg>
        )}
        {size && near && (
          <Tip
            x={near.x}
            width={size.w}
            title={dayText(near.day)}
            rows={[
              [KINDS[near.type].text, `${units(near.quantity)} × ${money(near.price, "usd")}`],
            ]}
          />
        )}
      </div>
    </div>
  )
}
