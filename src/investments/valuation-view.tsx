import { useId } from "react"
import { Check as Passed, Minus, X } from "lucide-react"
import { cn } from "@/core/lib/utils"
import type { Asset } from "@/core/types/database"
import { money, percent, rate, share } from "@/investments/format"
import {
  annualSeries,
  appraise,
  CHECK_TITLES,
  verdictOf,
  type Appraisal,
  type Check,
  type Verdict,
} from "@/investments/valuation"
import { YearsChart } from "@/investments/years-chart"

const ZONES: Verdict[] = ["Barata", "Justa", "Cara"]
const NONE = "No calculable"

// Tres zonas iguales (ADR 0023): el marcador va de 0,4 a 1,6 veces el Valor razonable.
function Gauge({ ratio, verdict, small }: { ratio: number; verdict: Verdict; small?: boolean }) {
  const left = Math.min(98, Math.max(2, ((ratio + 0.6) / 1.2) * 100))
  return (
    <span
      aria-hidden
      className={cn(
        "relative flex items-center",
        small ? "h-2 w-7 shrink-0 gap-px" : "h-4 gap-0.5",
      )}
    >
      {ZONES.map((zone) => (
        <span
          key={zone}
          className={cn(
            "flex-1 rounded-xs",
            small ? "h-0.5" : "h-1.5",
            zone === verdict ? "bg-muted-foreground" : "bg-track",
          )}
        />
      ))}
      <span
        className={cn(
          "absolute top-1/2 -translate-1/2 rounded-dot bg-foreground",
          small ? "size-1.5" : "size-3 ring-2 ring-card",
        )}
        style={{ left: `${left}%` }}
      />
    </span>
  )
}

// La etiqueta de la lista, con el indicador en chico. Sale de la misma cuenta que el detalle.
export function VerdictTag({ asset }: { asset: Asset }) {
  const margin = appraise(asset)?.margin
  // Si los dos métodos no coinciden, el detalle muestra qué dice cada uno.
  if (!margin?.verdict) return null
  return (
    <span className="flex shrink-0 items-center gap-2 self-center text-xs font-normal text-muted-foreground">
      <Gauge ratio={margin.ratio} verdict={margin.verdict} small />
      {margin.verdict}
    </span>
  )
}

// Valor razonable y Chequeo Graham de una acción.
export function Valuation({ asset }: { asset: Asset }) {
  const appraisal = appraise(asset)
  if (!appraisal) return <p className="text-sm text-muted-foreground">Sin datos de la empresa.</p>
  return (
    <div className="@container">
      <div className="grid gap-8 @xl:grid-cols-2">
        <FairValue appraisal={appraisal} price={asset.price!} />
        <Graham checks={appraisal.graham} />
      </div>
      {asset.company && (
        <YearsChart
          years={annualSeries(asset.company, asset.splits)}
          cash={appraisal.cashFlow !== undefined}
        />
      )}
    </div>
  )
}

function FairValue({ appraisal, price }: { appraisal: Appraisal; price: number }) {
  const headingId = useId()
  const { fair, margin, earnings, cashFlow } = appraisal
  const perShare = (value: number | null) => (value === null ? NONE : money(value, "usd"))
  const split = margin?.verdict === null
  // Sin una etiqueta en común, la de cada método va con su número.
  const method = (value: number | null) =>
    split && value !== null ? `${perShare(value)} · ${verdictOf(price, value)}` : perShare(value)
  return (
    <section aria-labelledby={headingId}>
      <Title id={headingId} text="Valor razonable" value={perShare(fair)} />
      {margin?.verdict && (
        <>
          <div className="mt-4">
            <Gauge ratio={margin.ratio} verdict={margin.verdict} />
          </div>
          <div className="mt-1 grid grid-cols-3 text-center text-xs">
            {ZONES.map((zone) => (
              <span
                key={zone}
                aria-current={zone === margin.verdict || undefined}
                className="text-muted-foreground aria-[current=true]:font-medium aria-[current=true]:text-foreground"
              >
                {zone}
              </span>
            ))}
          </div>
        </>
      )}
      <dl className="mt-4 text-sm">
        {margin && (
          <Metric
            title="Precio"
            value={`${share(Math.abs(margin.ratio), 1)} ${margin.ratio > 0 ? "por encima" : "por debajo"}`}
          />
        )}
        <Metric title="Por ganancias" value={method(earnings)} />
        {cashFlow !== undefined && <Metric title="Por caja libre" value={method(cashFlow)} />}
      </dl>
    </section>
  )
}

const CHECK_VALUES: Record<Check["id"], (value: number, check: Check) => string> = {
  positive: (n, { of }) => `${n} de ${of}`,
  growth: (n) => percent(n, 1),
  liquidity: (n) => `${rate(n)}×`,
  dividend: (n, { of, yield: y }) => `${y ? `${rate(y * 100)}% · ` : ""}${n} de ${of}`,
  multiple: rate,
}

const RESULTS = {
  true: { label: "Cumple", Icon: Passed, tone: "text-signal" },
  false: { label: "Falla", Icon: X, tone: "text-destructive" },
  null: { label: undefined, Icon: Minus, tone: "text-muted-foreground" },
}

function Graham({ checks }: { checks: Check[] }) {
  const headingId = useId()
  const passed = checks.filter((c) => c.pass).length
  return (
    <section aria-labelledby={headingId}>
      <Title id={headingId} text="Chequeo Graham" value={`${passed} de ${checks.length}`} />
      <ul className="mt-3 text-sm">
        {checks.map((check) => {
          const { id, pass, value } = check
          const { label, Icon, tone } = RESULTS[`${pass}`]
          return (
            <li key={id} className="flex min-h-8 items-center gap-2">
              {/* Sin dato ya lo dice el texto: el ícono queda oculto para el lector de pantalla. */}
              <Icon
                {...(pass !== null && { role: "img", "aria-label": label })}
                className={cn("size-4 shrink-0", tone)}
              />
              <span className="min-w-0 flex-1">{CHECK_TITLES[id]}</span>
              <span className="mono shrink-0 text-right">
                {pass === null ? "sin dato" : value !== null && CHECK_VALUES[id](value, check)}
              </span>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

export function Title({ id, text, value }: { id: string; text: string; value?: string }) {
  return (
    <h3 className="flex items-baseline justify-between gap-3 text-sm font-semibold">
      <span id={id}>{text}</span>
      {value && <span className="font-mono text-xs">{value}</span>}
    </h3>
  )
}

export function Metric({ title, value }: { title: string; value: string }) {
  return (
    <div className="flex min-h-8 items-center justify-between gap-3">
      <dt className="text-muted-foreground">{title}</dt>
      <dd className="mono">{value}</dd>
    </div>
  )
}
