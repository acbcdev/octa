import { Link } from "react-router-dom"
import { useSize } from "@/core/hooks/use-size"
import { cn } from "@/core/lib/utils"
import { AssetLogo } from "@/investments/asset-logo"
import { useCurrency } from "@/investments/currency"
import { money, percent, share, tone } from "@/investments/format"
import { FOCUS } from "@/investments/overview"
import type { Row } from "@/investments/today"
import { TodayTip } from "@/investments/today-tip"
import { route, ROUTES } from "@/routes"

// Treemap "squarified" (Bruls et al.): la franja crece mientras su peor proporción mejora.
// `values` de mayor a menor.
function squarify(values: number[], w: number, h: number) {
  const total = values.reduce((a, b) => a + b, 0)
  const areas = values.map((v) => (v / total) * w * h)
  const sum = (from: number, to: number) => areas.slice(from, to).reduce((a, b) => a + b, 0)
  const boxes: { x: number; y: number; w: number; h: number }[] = []
  let x = 0
  let y = 0
  let start = 0
  while (start < areas.length) {
    const side = Math.min(w, h)
    const worst = (end: number) => {
      const s2 = sum(start, end) ** 2
      return Math.max((side ** 2 * areas[start]) / s2, s2 / (side ** 2 * areas[end - 1]))
    }
    let end = start + 1
    while (end < areas.length && worst(end + 1) <= worst(end)) end++
    const thick = sum(start, end) / side
    let off = 0
    for (let i = start; i < end; i++) {
      const len = areas[i] / thick
      boxes.push(w >= h ? { x, y: y + off, w: thick, h: len } : { x: x + off, y, w: len, h: thick })
      off += len
    }
    if (w >= h) {
      x += thick
      w -= thick
    } else {
      y += thick
      h -= thick
    }
    start = end
  }
  return boxes
}

// El área es el valor. Los Activos más grandes tienen su tile; el resto va en una columna angosta,
// fuera de escala: como tile, la suma de los chicos pesaría más que el más grande.
export function TodayMap({ rows }: { rows: Row[] }) {
  const [first] = useCurrency()
  const [ref, size] = useSize<HTMLUListElement>()
  const max = size && size.w < 520 ? 6 : 9
  const cut = rows.length > max + 1 ? max : rows.length
  const shown = rows.slice(0, cut)
  const tail = rows.slice(cut)
  const total = rows.reduce((n, r) => n + r.value, 0)
  const tailValue = tail.reduce((n, r) => n + r.value, 0)
  const boxes = size
    ? squarify(
        // Un piso de área para que el ticker se lea; las cifras son las reales.
        shown.map((r) => Math.max(r.value, total * 0.045)),
        size.w,
        size.h,
      )
    : []

  return (
    <div className="-m-0.5 flex h-full">
      <ul ref={ref} className="relative min-w-0 flex-1">
        {boxes.map((box, i) => {
          const row = shown[i]
          const big = box.w >= 140 && box.h >= 120
          return (
            <li
              key={row.asset.id}
              className="absolute p-0.5"
              style={{ left: box.x, top: box.y, width: box.w, height: box.h }}
            >
              <TodayTip row={row}>
                <Link
                  to={route.investments(row.asset.id)}
                  className={cn(
                    "flex size-full flex-col justify-between overflow-hidden rounded-lg bg-muted hover:bg-track",
                    big ? "p-4" : "p-2.5",
                    FOCUS,
                  )}
                >
                  <span className="flex min-w-0 items-center gap-2">
                    {box.w >= 76 && (
                      <AssetLogo
                        symbol={row.asset.symbol}
                        kind={row.asset.kind}
                        className={big ? "size-9" : "size-5 text-2xs"}
                      />
                    )}
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium">{row.asset.symbol}</span>
                      {big && (
                        <span className="block truncate text-xs text-muted-foreground">
                          {row.asset.name}
                        </span>
                      )}
                    </span>
                  </span>
                  <span className="min-w-0 font-mono tabular-nums">
                    {/* Sólo si el monto entra entero; si no, está en el tooltip. */}
                    {big && money(row.value, first).length * 12 <= box.w - 36 && (
                      <span className="block truncate text-xl font-light tracking-tight">
                        {money(row.value, first)}
                      </span>
                    )}
                    <span className={cn("block truncate text-xs font-medium", tone(row.gain))}>
                      {row.pct !== null && percent(box.w < 64 ? Math.round(row.pct) : row.pct, 100)}
                    </span>
                  </span>
                </Link>
              </TodayTip>
            </li>
          )
        })}
      </ul>
      {tail.length > 0 && (
        <Link
          to={ROUTES.investments}
          className={cn(
            "m-0.5 flex w-16 shrink-0 flex-col items-center justify-center gap-1 rounded-lg border hover:bg-muted max-md:w-12",
            FOCUS,
          )}
        >
          <span className="text-sm font-medium">+{tail.length}</span>
          <span className="mono-dim text-2xs">{share(tailValue, total)}</span>
        </Link>
      )}
    </div>
  )
}
