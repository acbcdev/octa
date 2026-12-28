import { Check, Minus, X } from "lucide-react"
import { cn } from "@/core/lib/utils"
import { graham, label, money, percent, type Row } from "./data"

// Three equal zones (cheap / fair / expensive) = price from 0.4× to 1.6× the fair value.
const at = (ratio: number) => `${Math.min(98, Math.max(2, ((ratio - 0.4) / 1.2) * 100))}%`
const ZONES = ["Barata", "Justa", "Cara"]

export function Gauge({ row, small }: { row: Row; small?: boolean }) {
  const current = label(row)
  return (
    <span
      className={cn(
        "relative flex items-center",
        small ? "h-2 w-7 shrink-0 gap-px" : "h-4 gap-0.5",
      )}
    >
      {ZONES.map((z) => (
        <span
          key={z}
          className={cn(
            "flex-1 rounded-xs",
            small ? "h-0.5" : "h-1.5",
            z === current ? "bg-muted-foreground" : "bg-track",
          )}
        />
      ))}
      {row.quote !== null && row.fair && (
        <span
          className={cn(
            "absolute top-1/2 -translate-1/2 rounded-dot bg-foreground",
            small ? "size-1.5" : "size-3 ring-2 ring-card",
          )}
          style={{ left: at(row.quote / row.fair) }}
        />
      )}
    </span>
  )
}

export function Valuation({ row }: { row: Row }) {
  if (row.kind === "crypto") return null
  if (!row.fund)
    return <p className="text-sm text-muted-foreground">Sin datos de la empresa para valorarla.</p>
  const { eps, fcf } = row.fund
  const checks = graham(row)
  const current = label(row)
  return (
    <div className="grid gap-8 lg:grid-cols-2">
      <section>
        <Title text="Valor razonable" value={row.fair ? money(row.fair, "usd") : "No calculable"} />
        {row.fair && (
          <>
            <div className="mt-4">
              <Gauge row={row} />
            </div>
            <div className="mt-1 grid grid-cols-3 text-center text-xs">
              {ZONES.map((z) => (
                <span key={z} className={z === current ? "font-medium" : "text-muted-foreground"}>
                  {z}
                </span>
              ))}
            </div>
            <dl className="mt-4 text-sm">
              {row.quote !== null && (
                <Metric
                  title="Precio"
                  value={`${percent(Math.abs(row.quote / row.fair - 1))} ${row.quote > row.fair ? "por encima" : "por debajo"}`}
                />
              )}
              {eps && <Metric title="Por ganancias" value={money(eps, "usd")} />}
              {fcf && <Metric title="Por caja libre" value={money(fcf, "usd")} />}
            </dl>
          </>
        )}
      </section>
      <section>
        <Title text="Chequeo Graham" value={`${checks.filter((c) => c.pass).length} de 5`} />
        <ul className="mt-3 text-sm">
          {checks.map((c) => {
            const Icon = c.pass === null ? Minus : c.pass ? Check : X
            return (
              <li key={c.title} className="flex min-h-8 items-center gap-2">
                <Icon
                  aria-label={c.pass === null ? "Sin dato" : c.pass ? "Cumple" : "Falla"}
                  className={cn(
                    "size-4 shrink-0",
                    c.pass === false
                      ? "text-destructive"
                      : c.pass
                        ? "text-signal"
                        : "text-muted-foreground",
                  )}
                />
                <span className="min-w-0 flex-1">{c.title}</span>
                <span className="mono shrink-0 text-right">
                  {c.pass === null ? "sin dato" : c.value}
                </span>
              </li>
            )
          })}
        </ul>
      </section>
    </div>
  )
}

function Title({ text, value }: { text: string; value: string }) {
  return (
    <h3 className="flex items-baseline justify-between gap-3 text-sm font-semibold">
      {text}
      <span className="font-mono text-xs">{value}</span>
    </h3>
  )
}

function Metric({ title, value }: { title: string; value: string }) {
  return (
    <div className="flex h-8 items-center justify-between gap-3">
      <dt className="text-muted-foreground">{title}</dt>
      <dd className="mono">{value}</dd>
    </div>
  )
}
