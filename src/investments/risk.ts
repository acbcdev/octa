// Qué tan riesgoso es un Activo. Son números para comparar, sin límites ni etiquetas propias.
import type { Drawdown } from "@/core/store/types"
import type { Asset } from "@/core/types/database"
import { annualSeries, consecutiveYears, financial } from "@/investments/valuation"

export type Close = [day: string, price: number]

// La mayor caída entre un cierre y otro posterior. `closes` va del más viejo al más nuevo.
export function deepestDrop(closes: Close[]): Drawdown | null {
  if (closes.length === 0) return null
  const since = closes[0][0]
  let peak = closes[0]
  let worst: Drawdown = { drop: 0, from: since, to: since, since }
  for (const close of closes) {
    if (close[1] > peak[1]) peak = close
    const drop = (1 - close[1] / peak[1]) * 100
    if (drop > worst.drop) worst = { drop, from: peak[0], to: close[0], since }
  }
  return worst
}

export type CompanyRisk = {
  // Cuántos años de caja libre (promedio de los últimos 3) pide la deuda de largo plazo. Infinity = no
  // genera caja libre para pagarla; null = sin dato. No está en bancos ni aseguradoras: su deuda es su
  // materia prima.
  debtYears?: number | null
  // Cuánto cambiaron las acciones en los últimos 5 años. Más acciones = una parte más chica para cada
  // una. null = sin dato.
  dilution: number | null
}

// null = no hay datos de la empresa, con la misma regla que `appraise`.
export function companyRisk({
  price,
  splits,
  company,
}: Pick<Asset, "price" | "splits" | "company">): CompanyRisk | null {
  if (price === null || !company?.years.length) return null
  const { years, sic } = company
  const last = years.length - 1

  const six = consecutiveYears(annualSeries(company, splits), last, 6)
  const [before, now] = [six?.[0].shares, six?.[5].shares]
  const dilution = before && now ? now / before - 1 : null
  if (financial(sic)) return { dilution }

  const { debt } = years[last]
  const cash = consecutiveYears(years, last, 3)?.map((y) =>
    y.cfo !== null && y.capex !== null ? y.cfo - y.capex : null,
  )
  if (debt === 0) return { debtYears: 0, dilution }
  if (debt == null || !cash?.every((n) => n !== null)) return { debtYears: null, dilution }
  const average = cash.reduce((a, b) => a + b, 0) / cash.length
  return { debtYears: average > 0 ? debt / average : Infinity, dilution }
}
