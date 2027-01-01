import { Link } from "react-router-dom"
import { useSize } from "@/core/hooks/use-size"
import { cn } from "@/core/lib/utils"
import { AssetLogo } from "@/investments/asset-logo"
import { percent, tone } from "@/investments/format"
import { FOCUS } from "@/investments/overview"
import type { Row } from "@/investments/today"
import { TodayTip } from "@/investments/today-tip"
import { route } from "@/routes"

const LABEL = 14
const PAD = 4
// Tres pasos redondos a cada lado del cero, así el eje termina en un número.
const TICKS = [-3, -2, -1, 0, 1, 2, 3]
const stepOf = (rows: Row[]) =>
  Math.ceil(Math.max(10, ...rows.map((r) => Math.abs(r.pct ?? 0))) / 15) * 5
// El eje termina 20px antes de cada lado: lugar para la última marca y su número.
const tickAt = (tick: number) => `calc(50% + (50% - 20px) * ${tick / 3})`

// Altura de un peso entre el menor (0) y el mayor (1), con raíz para separar a los chicos.
function rise(rows: Row[]) {
  const roots = rows.map((r) => Math.sqrt(r.weight))
  const low = Math.min(...roots)
  const span = Math.max(...roots) - low || 1
  return (weight: number) => (Math.sqrt(weight) - low) / span
}

// Aparta las cajas que se pisan y tira de cada una hacia su lugar verdadero.
function place(rows: Row[], width: number, height: number) {
  const edge = stepOf(rows) * 3
  const up = rise(rows)
  const most = Math.max(...rows.map((r) => Math.abs(r.gain)), 1)
  const max = width < 420 ? 28 : 40
  const nodes = rows.map((row) => {
    const d = 18 + Math.sqrt(Math.abs(row.gain) / most) * (max - 18)
    const w = Math.max(d, 30) + PAD
    const h = d + LABEL + PAD
    // Sin rendimiento va sobre el eje del cero: sigue a la vista y el tooltip no inventa un %.
    const tx = width / 2 + ((row.pct ?? 0) / edge) * (width / 2 - 20)
    const ty = height - h / 2 - up(row.weight) * (height - h)
    return { row, d, w, h, x: tx, y: ty, tx, ty }
  })
  // ponytail: O(n² × 240) en cada render; con cientos de Activos habría que memorizar.
  for (let step = 0; step < 240; step++) {
    if (step < 160)
      for (const n of nodes) {
        n.x += (n.tx - n.x) * 0.02
        n.y += (n.ty - n.y) * 0.02
      }
    nodes.forEach((a, i) => {
      for (const b of nodes.slice(i + 1)) {
        const ox = (a.w + b.w) / 2 - Math.abs(a.x - b.x)
        const oy = (a.h + b.h) / 2 - Math.abs(a.y - b.y)
        if (ox <= 0 || oy <= 0) continue
        if (ox < oy) {
          const push = (ox / 2) * (a.x < b.x ? -1 : 1)
          a.x += push
          b.x -= push
        } else {
          const push = (oy / 2) * (a.y < b.y ? -1 : 1)
          a.y += push
          b.y -= push
        }
      }
    })
    for (const n of nodes) {
      n.x = Math.min(width - n.w / 2, Math.max(n.w / 2, n.x))
      n.y = Math.min(height - n.h / 2, Math.max(n.h / 2, n.y))
    }
  }
  return nodes
}

// A lo ancho el rendimiento, a lo alto el peso, el tamaño es la plata ganada o perdida.
export function TodayScatter({ rows }: { rows: Row[] }) {
  const [ref, size] = useSize<HTMLDivElement>()
  const step = stepOf(rows)
  const up = rise(rows)
  const nodes = size ? place(rows, size.w, size.h) : []

  return (
    <div className="flex h-full flex-col gap-1">
      <div ref={ref} className="relative min-h-0 flex-1">
        {TICKS.map((tick) => (
          <span
            key={tick}
            className={cn(
              "absolute inset-y-0 border-l",
              tick ? "border-border/40" : "border-dashed border-muted-foreground/60",
            )}
            style={{ left: tickAt(tick) }}
          />
        ))}
        <span className="absolute top-1 left-2 text-xs text-muted-foreground">Peso</span>
        {[2, 5, 10, 15]
          .filter((w) => up(w) > 0 && up(w) < 1)
          .map((w) => (
            <span
              key={w}
              className="absolute inset-x-0 border-t border-border/60 pr-2 text-right font-mono text-2xs text-muted-foreground"
              style={{ bottom: `calc(25px + (100% - 50px) * ${up(w)})` }}
            >
              {w}%
            </span>
          ))}
        <ul className="[@media(hover:hover)]:[&:has(li:hover)>li:not(:hover)]:opacity-40">
          {nodes.map(({ row, d, x, y }) => (
            <li
              key={row.asset.id}
              className="absolute -translate-x-1/2 -translate-y-1/2 transition-opacity duration-150 focus-within:z-10 hover:z-10"
              style={{ left: x, top: y }}
            >
              <TodayTip row={row}>
                <Link
                  to={route.investments(row.asset.id)}
                  aria-label={row.asset.name}
                  className={cn("flex flex-col items-center rounded-lg", FOCUS, tone(row.gain))}
                >
                  <span
                    className="flex rounded-full ring-[1.5px] ring-current ring-offset-2 ring-offset-card"
                    style={{ width: d, height: d }}
                  >
                    <AssetLogo
                      symbol={row.asset.symbol}
                      kind={row.asset.kind}
                      className="size-full text-xs"
                    />
                  </span>
                  <span className="mt-1 font-mono text-2xs leading-3 text-muted-foreground">
                    {row.asset.symbol}
                  </span>
                </Link>
              </TodayTip>
            </li>
          ))}
        </ul>
      </div>
      <div aria-hidden className="relative h-6 font-mono text-2xs text-muted-foreground">
        <span className="absolute inset-x-5 top-0 border-t border-muted-foreground" />
        {TICKS.map((tick) => (
          <span
            key={tick}
            className="absolute top-0 flex -translate-x-1/2 flex-col items-center gap-0.5"
            style={{ left: tickAt(tick) }}
          >
            <span
              className={cn(
                "w-px bg-muted-foreground",
                Math.abs(tick) === 3 ? "h-2 -translate-y-1" : "h-1",
              )}
            />
            <span className={cn(Math.abs(tick) === 3 && "font-semibold text-foreground")}>
              {tick ? percent(tick * step, 100) : "0%"}
            </span>
          </span>
        ))}
      </div>
      <span className="text-center text-xs text-muted-foreground">Rendimiento · tamaño = $</span>
    </div>
  )
}
