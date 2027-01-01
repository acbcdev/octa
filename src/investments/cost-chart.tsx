import { useMemo } from "react"
import { useSize } from "@/core/hooks/use-size"
import { useToday } from "@/core/lib/day"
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
import { useCurrency } from "@/investments/currency"
import { dayText, money } from "@/investments/format"
import { costHistory } from "@/investments/history"
import type { Portfolio } from "@/investments/portfolio"

// El costo de lo que se tuvo, día a día, y lo que eso vale hoy. El valor de días pasados no se
// dibuja: octa sólo guarda el último precio.
export function CostChart({ portfolio }: { portfolio: Portfolio }) {
  const [first] = useCurrency()
  const today = useToday()
  const [ref, size] = useSize<HTMLDivElement>()
  const [pointer, handlers] = usePointer()
  const points = useMemo(() => costHistory(portfolio), [portfolio])
  const last = points.at(-1)
  // Con todo comprado hoy todavía no hay recorrido.
  if (!last || points[0].day >= today) return null

  const value = portfolio.total.open ? (portfolio.total.value?.[first] ?? null) : null
  const from = at(points[0].day)
  const to = Math.max(at(today), at(last.day))
  const hi = Math.max(value ?? 0, ...points.map((p) => p.cost[first])) || 1
  const ticks = ticksOf(0, hi)
  const start = axisWidth(ticks, first)
  const width = Math.max(start, (size?.w ?? 0) - GUTTER)
  const height = size?.h ?? 0
  const x = scaleX(from, to, start, width)
  const y = scaleY(0, hi, height)
  const cost = last.cost[first]
  const line = `M${start} ${y(0)}${points
    .map((p) => `H${x(at(p.day))}V${y(p.cost[first])}`)
    .join("")}H${width}`

  const left = pointer && Math.min(width, Math.max(start, pointer.x))
  // El último punto que ya había pasado a esa altura del eje.
  const hovered =
    left === null ? undefined : (points.findLast((p) => x(at(p.day)) <= left + 0.5) ?? points[0])
  const atEnd = left !== null && left >= width - 8

  return (
    <div
      ref={ref}
      role="img"
      aria-label={`Costo desde el ${dayText(points[0].day)}: hoy ${money(cost, first)}${
        value === null ? "" : `, valor ${money(value, first)}`
      }`}
      className="relative mt-6 h-44"
      {...handlers}
    >
      {size && (
        <svg width={size.w} height={height} className="absolute inset-0 overflow-visible">
          <GridY ticks={ticks} y={y} left={start} right={width} cur={first} />
          <path d={`${line}V${y(0)}Z`} className="fill-foreground/5" />
          <path d={line} className="fill-none stroke-muted-foreground stroke-2" />
          {value !== null && (
            <>
              <line
                x1={width}
                x2={width}
                y1={y(cost)}
                y2={y(value)}
                className="stroke-foreground stroke-2"
              />
              <circle
                cx={width}
                cy={y(value)}
                r={5}
                className="fill-foreground stroke-card stroke-2"
              />
            </>
          )}
          <EndLabels
            x={width}
            labels={[
              ...(cost > 0 || value === null ? [{ text: "Costo", y: y(cost) }] : []),
              ...(value === null ? [] : [{ text: "Valor", y: y(value) }]),
            ]}
          />
          <AxisX from={from} to={to} left={start} right={width} height={height} />
          {left !== null && (
            <line
              x1={left}
              x2={left}
              y1={0}
              y2={height - AXIS}
              className="stroke-muted-foreground"
            />
          )}
        </svg>
      )}
      {size && hovered && left !== null && (
        <Tip
          x={left}
          width={size.w}
          title={dayText(atEnd ? today : hovered.day)}
          rows={[
            ["Costo", money(hovered.cost[first], first)],
            ...(atEnd && value !== null
              ? [["Valor", money(value, first)] as [string, string]]
              : []),
          ]}
        />
      )}
    </div>
  )
}
