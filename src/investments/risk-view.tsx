import { useId } from "react"
import type { Asset } from "@/core/types/database"
import { dayText, percent, rate, share } from "@/investments/format"
import { useDrawdown } from "@/investments/market.api"
import { weights, type Portfolio } from "@/investments/portfolio"
import { companyRisk } from "@/investments/risk"
import { Metric, Title } from "@/investments/valuation-view"

const NO_DATA = "sin dato"

function debtText(years: number | null) {
  if (years === null) return NO_DATA
  if (years === 0) return "No tiene"
  if (years === Infinity) return "Sin caja libre"
  const text = rate(years)
  return `${text} ${text === "1" ? "año" : "años"} de caja libre`
}

// Lo que puede salir mal con un Activo: cuánto pesa, cuánto llegó a caer y, en una empresa, su deuda y
// las acciones que emite.
export function Risk({ asset, portfolio }: { asset: Asset; portfolio: Portfolio }) {
  const headingId = useId()
  const drawdown = useDrawdown(asset)
  const weight = weights(portfolio.holdings).get(asset.id)
  const company = asset.kind === "stock" ? companyRisk(asset) : null
  const fall = drawdown.data
  if (weight === undefined && !fall && !drawdown.isError && !company) return null

  return (
    <section aria-labelledby={headingId} className="mt-8">
      <Title id={headingId} text="Riesgo" />
      <dl className="mt-3 text-sm">
        {weight !== undefined && (
          <Metric title="Peso en el portafolio" value={share(weight, 100)} />
        )}
        {drawdown.isError && <Metric title="Mayor caída" value="No se pudo traer" />}
        {fall && (
          <>
            <Metric
              title={`Mayor caída desde ${fall.since.slice(0, 4)}`}
              value={fall.drop > 0 ? percent(-fall.drop, 100) : "0%"}
            />
            {fall.drop > 0 && (
              <div className="mono-dim -mt-1 pb-1 text-right text-xs">
                <dt className="sr-only">Del máximo al mínimo</dt>
                <dd>
                  {dayText(fall.from)} – {dayText(fall.to)}
                </dd>
              </div>
            )}
          </>
        )}
        {company?.debtYears !== undefined && (
          <Metric title="Deuda de largo plazo" value={debtText(company.debtYears)} />
        )}
        {company && (
          <Metric
            title="Acciones en circulación, 5 años"
            value={company.dilution === null ? NO_DATA : percent(company.dilution, 1)}
          />
        )}
      </dl>
    </section>
  )
}
