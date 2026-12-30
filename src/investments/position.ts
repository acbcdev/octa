import type { Operation, Split } from "@/core/types/database"
import { splitFactor } from "@/investments/market"

// Ganancia en las dos monedas. En COP se separa lo que vino del Activo de lo que vino del dólar:
// `cop = asset + dollar`.
export type Gain = { usd: number; cop: number; asset: number; dollar: number }
export type Money = { usd: number; cop: number }

// Las cuentas de un Activo, o de todo el portafolio.
export type Statement = {
  cost: Money
  // Lo pagado por todas las compras, incluido lo ya vendido: la base del porcentaje.
  bought: Money
  realized: Gain
  dividends: Gain
  // null = falta el precio o la TRM. Nunca cero.
  value: Money | null
  unrealized: Gain | null
  total: Gain | null
}

export type Position =
  // Se vendió más de lo comprado: falta historia y ningún número derivado sería cierto.
  { incomplete: true } | ({ incomplete: false; quantity: number } & Statement)

export type Market = { price: number | null; trm: number | null; splits: Split[] }

export const ZERO: Gain = { usd: 0, cop: 0, asset: 0, dollar: 0 }
export const add = (a: Gain, b: Gain): Gain => ({
  usd: a.usd + b.usd,
  cop: a.cop + b.cop,
  asset: a.asset + b.asset,
  dollar: a.dollar + b.dollar,
})

// Lo que entró contra lo que costó, con el dólar a `rate`. El costo en dólares revaluado a esa tasa
// menos los pesos que costó es la parte del dólar; el resto es del Activo. La ganancia en COP sale en
// pesos enteros: así las líneas de un desglose dan el total que se ve.
const gain = (proceeds: number, cost: Money, rate: number): Gain => {
  const cop = Math.round(proceeds * rate - cost.cop)
  const dollar = Math.round(cost.usd * rate - cost.cop)
  return { usd: proceeds - cost.usd, cop, asset: cop - dollar, dollar }
}

// Lo que movió una Operación, en dólares. La comisión sube lo que cuesta una compra y baja lo que
// deja una venta o un dividendo.
export function netUsd(op: Operation) {
  const gross = op.amount === null ? op.quantity * op.price : op.amount
  const net = op.type === "buy" ? gross + op.fee : gross - op.fee
  return op.currency === "COP" ? net / op.rate : net
}

// Las Operaciones sólo guardan el día: en el mismo día una compra va antes que una venta, si no un
// intradía parecería vender lo que no se tiene.
const byDay = (a: Operation, b: Operation) =>
  a.day.localeCompare(b.day) || Number(a.type === "sell") - Number(b.type === "sell")

// Costo promedio con comisiones incluidas (spec de Inversiones). `operations` = las de UN Activo.
export function position(operations: Operation[], { price, trm, splits }: Market): Position {
  let quantity = 0
  let cost: Money = { usd: 0, cop: 0 }
  let bought: Money = { usd: 0, cop: 0 }
  let realized = ZERO
  let dividends = ZERO
  let unitsBought = 0
  // Las cantidades son decimales sumados en punto flotante: cada suma puede errar en un EPSILON de lo
  // comprado, y con millones de unidades eso es mucho más que en fracciones. Por debajo es ruido.
  const dust = () => operations.length * unitsBought * Number.EPSILON

  for (const op of operations.toSorted(byDay)) {
    if (op.asset_id === null) continue // depósitos y retiros
    if (op.type === "dividend") {
      dividends = add(dividends, gain(netUsd(op), { usd: 0, cop: 0 }, op.rate))
      continue
    }
    // Un split multiplica las unidades previas; el monto pagado no cambia.
    const units = op.quantity * splitFactor(splits, op.day)
    if (op.type === "buy") {
      const paid = netUsd(op)
      quantity += units
      unitsBought += units
      cost = { usd: cost.usd + paid, cop: cost.cop + paid * op.rate }
      bought = { usd: bought.usd + paid, cop: bought.cop + paid * op.rate }
      continue
    }
    if (units > quantity + dust()) return { incomplete: true }
    const part = Math.min(1, units / quantity)
    const sold = { usd: cost.usd * part, cop: cost.cop * part }
    realized = add(realized, gain(netUsd(op), sold, op.rate))
    quantity -= units
    if (quantity <= dust()) quantity = 0
    cost = quantity ? { usd: cost.usd - sold.usd, cop: cost.cop - sold.cop } : { usd: 0, cop: 0 }
  }

  const closed = quantity === 0
  const usd = closed ? 0 : price === null ? null : quantity * price
  const rate = closed ? 0 : trm
  const unrealized = usd === null || rate === null ? null : gain(usd, cost, rate)
  return {
    incomplete: false,
    quantity,
    cost,
    bought,
    realized,
    dividends,
    value: usd === null || rate === null ? null : { usd, cop: usd * rate },
    unrealized,
    total: unrealized && add(add(unrealized, realized), dividends),
  }
}
