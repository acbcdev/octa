import type { Operation, Split } from "@/core/types/database"

// Ganancia en las dos monedas. En COP se separa lo que vino del Activo de lo que vino del dólar:
// `cop = asset + dollar`.
export type Gain = { usd: number; cop: number; asset: number; dollar: number }
export type Money = { usd: number; cop: number }

export type Position =
  // Se vendió más de lo comprado: falta historia y ningún número derivado sería cierto.
  | { incomplete: true }
  | {
      incomplete: false
      quantity: number
      cost: Money
      realized: Gain
      dividends: Gain
      // null = falta el precio o la TRM. Nunca cero.
      value: Money | null
      unrealized: Gain | null
      total: Gain | null
    }

export type Market = { price: number | null; trm: number | null; splits: Split[] }

const ZERO: Gain = { usd: 0, cop: 0, asset: 0, dollar: 0 }
// Ruido de punto flotante al sumar fracciones de crypto, no una tenencia real.
const DUST = 1e-9

const add = (a: Gain, b: Gain): Gain => ({
  usd: a.usd + b.usd,
  cop: a.cop + b.cop,
  asset: a.asset + b.asset,
  dollar: a.dollar + b.dollar,
})

// Lo que entró contra lo que costó, con el dólar a `rate`. El costo en dólares revaluado a esa tasa
// menos los pesos que costó es la parte del dólar; el resto es del Activo.
const gain = (proceeds: number, cost: Money, rate: number): Gain => ({
  usd: proceeds - cost.usd,
  cop: proceeds * rate - cost.cop,
  asset: (proceeds - cost.usd) * rate,
  dollar: cost.usd * rate - cost.cop,
})

const toUsd = (op: Operation, value: number) => (op.currency === "COP" ? value / op.rate : value)

// Las Operaciones sólo guardan el día: en el mismo día una compra va antes que una venta, si no un
// intradía parecería vender lo que no se tiene.
const byDay = (a: Operation, b: Operation) =>
  a.day.localeCompare(b.day) || Number(a.type === "sell") - Number(b.type === "sell")

// Costo promedio con comisiones incluidas (spec de Inversiones). `operations` = las de UN Activo.
export function position(operations: Operation[], { price, trm, splits }: Market): Position {
  let quantity = 0
  let cost: Money = { usd: 0, cop: 0 }
  let realized = ZERO
  let dividends = ZERO

  for (const op of operations.toSorted(byDay)) {
    if (op.type === "dividend") {
      const net = toUsd(op, op.amount - op.fee)
      dividends = add(dividends, gain(net, { usd: 0, cop: 0 }, op.rate))
      continue
    }
    // Un split multiplica las unidades previas; el monto pagado no cambia.
    const units = splits.reduce((n, s) => (op.day < s.day ? n * s.ratio : n), op.quantity)
    const gross = op.quantity * op.price
    if (op.type === "buy") {
      const paid = toUsd(op, gross + op.fee)
      quantity += units
      cost = { usd: cost.usd + paid, cop: cost.cop + paid * op.rate }
      continue
    }
    if (units > quantity + DUST) return { incomplete: true }
    const part = Math.min(1, units / quantity)
    const sold = { usd: cost.usd * part, cop: cost.cop * part }
    realized = add(realized, gain(toUsd(op, gross - op.fee), sold, op.rate))
    quantity -= units
    cost =
      quantity > DUST ? { usd: cost.usd - sold.usd, cop: cost.cop - sold.cop } : { usd: 0, cop: 0 }
  }

  if (quantity <= DUST) quantity = 0
  const closed = quantity === 0
  const usd = closed ? 0 : price === null ? null : quantity * price
  const rate = closed ? 0 : trm
  const unrealized = usd === null || rate === null ? null : gain(usd, cost, rate)
  return {
    incomplete: false,
    quantity,
    cost,
    realized,
    dividends,
    value: usd === null || rate === null ? null : { usd, cop: usd * rate },
    unrealized,
    total: unrealized && add(add(unrealized, realized), dividends),
  }
}
