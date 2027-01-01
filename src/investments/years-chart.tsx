import { useId } from "react"
import { useSize } from "@/core/hooks/use-size"
import {
  AXIS,
  axisWidth,
  GridY,
  Legend,
  scaleY,
  ticksOf,
  Tip,
  usePointer,
} from "@/investments/chart"
import { money } from "@/investments/format"
import type { Year } from "@/investments/valuation"

const SERIES = [
  { key: "eps", text: "Ganancias", mark: "rounded-xs bg-foreground", fill: "fill-foreground" },
  {
    key: "fcf",
    text: "Caja libre",
    mark: "rounded-xs bg-muted-foreground",
    fill: "fill-muted-foreground",
  },
] as const

// Los últimos 10 años por acción: lo que hay detrás del Valor razonable y del Chequeo Graham.
// `cash` = la caja libre dice algo de esta empresa (no en bancos ni aseguradoras).
export function YearsChart({ years: all, cash }: { years: Year[]; cash: boolean }) {
  const headingId = useId()
  const [ref, size] = useSize<HTMLDivElement>()
  const [pointer, handlers] = usePointer()
  const years = all.slice(-10)
  const series = SERIES.filter(
    (s) => (s.key === "eps" || cash) && years.some((y) => y[s.key] !== null),
  )
  const values = years.flatMap((y) => series.flatMap((s) => y[s.key] ?? []))
  // Un solo año no es una tendencia.
  if (years.length < 2 || values.length === 0) return null

  const lo = Math.min(0, ...values)
  const hi = Math.max(0, ...values)
  const ticks = ticksOf(lo, hi)
  const left = axisWidth(ticks, "usd")
  const width = Math.max(0, (size?.w ?? 0) - left)
  const height = size?.h ?? 0
  const y = scaleY(lo, hi, height)
  const group = width / years.length
  const bar = Math.min(20, (group * 0.72) / series.length)
  const middle = (i: number) => left + group * (i + 0.5)
  const index =
    pointer && pointer.x >= left
      ? Math.min(years.length - 1, Math.floor((pointer.x - left) / group))
      : null
  const text = (value: number | null) => (value === null ? "sin dato" : money(value, "usd"))

  return (
    <section aria-labelledby={headingId} className="mt-8">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h3 id={headingId} className="text-sm font-semibold">
          Por acción
        </h3>
        <Legend items={[...series]} />
      </div>
      <div ref={ref} aria-hidden className="relative mt-4 h-44" {...handlers}>
        {size && (
          <svg width={size.w} height={height} className="absolute inset-0 overflow-visible">
            <GridY ticks={ticks} y={y} left={left} right={size.w} cur="usd" />
            {index !== null && (
              <rect
                x={left + group * index}
                width={group}
                height={height - AXIS}
                className="fill-foreground/5"
              />
            )}
            {years.map((year, i) => (
              <g key={year.end}>
                {series.map((s, j) => {
                  const value = year[s.key]
                  if (value === null) return null
                  const tall = Math.abs(y(value) - y(0))
                  return (
                    <rect
                      key={s.key}
                      x={middle(i) + (j - series.length / 2) * bar + 1}
                      y={Math.min(y(value), y(0))}
                      width={Math.max(1, bar - 2)}
                      height={Math.max(1, tall)}
                      rx={Math.min(2, tall / 2)}
                      className={s.fill}
                    />
                  )
                })}
                <text
                  x={middle(i)}
                  y={height - 4}
                  textAnchor="middle"
                  className="fill-muted-foreground font-mono text-2xs"
                >
                  {group >= 36 ? year.end.slice(0, 4) : `’${year.end.slice(2, 4)}`}
                </text>
              </g>
            ))}
            <line x1={left} x2={size.w} y1={y(0)} y2={y(0)} className="stroke-muted-foreground" />
          </svg>
        )}
        {size && index !== null && (
          <Tip
            x={middle(index)}
            width={size.w}
            title={years[index].end.slice(0, 4)}
            rows={series.map((s) => [s.text, text(years[index][s.key])])}
          />
        )}
      </div>
      <table className="sr-only">
        <thead>
          <tr>
            <th>Año</th>
            {series.map((s) => (
              <th key={s.key}>{s.text}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {years.map((year) => (
            <tr key={year.end}>
              <th scope="row">{year.end.slice(0, 4)}</th>
              {series.map((s) => (
                <td key={s.key}>{text(year[s.key])}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}
