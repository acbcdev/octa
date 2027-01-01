import { useState, type PointerEvent, type ReactNode } from "react"
import { cn } from "@/core/lib/utils"
import { compact, shortDay, type Cur } from "@/investments/format"

// Lo que comparten los gráficos del detalle: escalas, ejes, leyenda y la etiqueta al pasar por encima.

// Alto del eje de abajo y lugar a la derecha para nombrar cada línea donde termina.
export const AXIS = 20
export const GUTTER = 56
const TOP = 8

// Lo que dice cada número del eje: plata, o lo que arme el gráfico.
type AxisText = Cur | ((n: number) => string)
const axisText = (n: number, text: AxisText) =>
  typeof text === "function" ? text(n) : compact(n, text)

export const at = (day: string) => Date.parse(`${day}T12:00`)

// Números redondos dentro de [lo, hi], unos tres.
export function ticksOf(lo: number, hi: number) {
  const raw = (hi - lo) / 3
  if (!(raw > 0)) return []
  const power = 10 ** Math.floor(Math.log10(raw))
  const step = [1, 2, 5, 10].find((n) => n * power >= raw)! * power
  const first = Math.ceil(lo / step)
  return Array.from({ length: Math.floor(hi / step) - first + 1 }, (_, i) => (first + i) * step)
}

export const scaleY = (lo: number, hi: number, height: number) => (n: number) =>
  TOP + (1 - (n - lo) / (hi - lo || 1)) * (height - AXIS - TOP)

// El lugar que piden los números del eje a la izquierda (mono de 11px).
export const axisWidth = (ticks: number[], cur: AxisText) =>
  Math.max(0, ...ticks.map((tick) => axisText(tick, cur).length)) * 6.7 + 10

export const scaleX = (from: number, to: number, left: number, right: number) => (time: number) =>
  left + ((time - from) / (to - from || 1)) * (right - left)

export function GridY({
  ticks,
  y,
  left,
  right,
  cur,
}: {
  ticks: number[]
  y: (n: number) => number
  left: number
  right: number
  cur: AxisText
}) {
  return ticks.map((tick) => (
    <g key={tick}>
      <line x1={left} x2={right} y1={y(tick)} y2={y(tick)} className="stroke-border" />
      <text
        y={y(tick)}
        dominantBaseline="central"
        className="fill-muted-foreground font-mono text-2xs"
      >
        {axisText(tick, cur)}
      </text>
    </g>
  ))
}

const MONTHS = [1, 3, 6, 12, 24, 60]

// Comienzos de mes o de año según lo que entre; en un período muy corto, los dos extremos.
function timeTicks(from: number, to: number, width: number) {
  const start = new Date(from)
  const all = Array.from(
    { length: Math.ceil((to - from) / 2_500_000_000) + 2 },
    (_, i) => new Date(start.getFullYear(), start.getMonth() + i, 1, 12),
  ).filter((d) => d.getTime() >= from && d.getTime() <= to)
  const fits = MONTHS.map((step) =>
    all.filter((d) => (d.getFullYear() * 12 + d.getMonth()) % step === 0),
  ).find((list) => list.length * 64 <= width)
  if (!fits || fits.length < 2)
    return [from, to].map((time) => ({ time, text: shortDay(new Date(time).toISOString()) }))
  return fits.map((d) => ({
    time: d.getTime(),
    text:
      d.getMonth() === 0
        ? String(d.getFullYear())
        : d.toLocaleDateString("es-CO", { month: "short" }),
  }))
}

export function AxisX({
  from,
  to,
  left,
  right,
  height,
}: {
  from: number
  to: number
  left: number
  right: number
  height: number
}) {
  const x = scaleX(from, to, left, right)
  return timeTicks(from, to, right - left).map(({ time, text }) => (
    <text
      key={time}
      x={x(time)}
      y={height - 4}
      // En los bordes se alinea hacia adentro para no cortarse.
      textAnchor={x(time) < left + 16 ? "start" : x(time) > right - 16 ? "end" : "middle"}
      className="fill-muted-foreground font-mono text-2xs"
    >
      {text}
    </text>
  ))
}

// El nombre de cada línea donde termina. Si dos quedan muy juntos, se separan.
export function EndLabels({
  x,
  labels,
}: {
  x: number
  labels: { text: string; y: number; strong?: boolean }[]
}) {
  let last = -Infinity
  return labels
    .toSorted((a, b) => a.y - b.y)
    .map(({ text, y, strong }) => {
      last = Math.max(y, last + 14)
      return (
        <text
          key={text}
          x={x + 8}
          y={last}
          dominantBaseline="central"
          className={cn("text-2xs", strong ? "fill-foreground" : "fill-muted-foreground")}
        >
          {text}
        </text>
      )
    })
}

// Dónde está el puntero dentro del gráfico. null = afuera.
export function usePointer() {
  const [pointer, setPointer] = useState<{ x: number; y: number } | null>(null)
  const move = (e: PointerEvent<HTMLElement>) => {
    const box = e.currentTarget.getBoundingClientRect()
    setPointer({ x: e.clientX - box.left, y: e.clientY - box.top })
  }
  const leave = () => setPointer(null)
  return [
    pointer,
    { onPointerMove: move, onPointerDown: move, onPointerLeave: leave, onPointerCancel: leave },
  ] as const
}

// Con la piel del Tooltip. Va del lado del punto que tiene lugar.
export function Tip({
  x,
  width,
  title,
  rows,
}: {
  x: number
  width: number
  title: ReactNode
  rows: [string, string][]
}) {
  return (
    <div
      className="pointer-events-none absolute top-0 z-10 grid grid-cols-[auto_auto] gap-x-4 gap-y-1 rounded-md bg-foreground px-3 py-1.5 text-xs whitespace-nowrap text-background"
      style={x < width / 2 ? { left: x + 12 } : { right: width - x + 12 }}
    >
      <span className="col-span-2 font-medium">{title}</span>
      {rows.map(([name, value]) => (
        <span key={name} className="contents">
          <span>{name}</span>
          <span className="text-right font-mono">{value}</span>
        </span>
      ))}
    </div>
  )
}

export function Legend({ items }: { items: { text: string; mark: string }[] }) {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
      {items.map(({ text, mark }) => (
        <li key={text} className="flex items-center gap-2">
          <span aria-hidden className={cn("size-2.5", mark)} />
          {text}
        </li>
      ))}
    </ul>
  )
}
