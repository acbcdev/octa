import type { Asset, Operation } from "@/core/types/database"
import { splitFactor } from "@/investments/market"
import { atDepositRate, type Portfolio } from "@/investments/portfolio"
import { position, type Money } from "@/investments/position"

// Lo que costaba, al cierre de `day`, todo lo que se tenía.
export type CostPoint = { day: string; cost: Money }

// Un punto por cada día con Operaciones, de los mismos Activos que suma el total: el último es
// `total.cost`.
export function costHistory({
  holdings,
  cashFlows,
  total,
}: Pick<Portfolio, "holdings" | "cashFlows" | "total">): CostPoint[] {
  const changes = holdings.flatMap(({ asset, operations, position: p }) => {
    if (p.incomplete || (total.total && !p.total)) return []
    const own = operations.map((op) => atDepositRate(op, cashFlows))
    const days = [...new Set(own.map((op) => op.day))].toSorted()
    let before: Money = { usd: 0, cop: 0 }
    return days.flatMap((day) => {
      const then = position(
        own.filter((op) => op.day <= day),
        { price: null, trm: null, splits: asset.splits },
      )
      if (then.incomplete) return []
      const change = { day, usd: then.cost.usd - before.usd, cop: then.cost.cop - before.cop }
      before = then.cost
      return [change]
    })
  })
  const points: CostPoint[] = []
  for (const { day, usd, cop } of changes.toSorted((a, b) => a.day.localeCompare(b.day))) {
    const last = points.at(-1)
    const cost = { usd: (last?.cost.usd ?? 0) + usd, cop: (last?.cost.cop ?? 0) + cop }
    if (last?.day === day) last.cost = cost
    else points.push({ day, cost })
  }
  return points
}

// Una compra o una venta, en dólares y en acciones de hoy: así se compara con el precio actual.
export type Trade = {
  id: string
  type: "buy" | "sell"
  day: string
  quantity: number
  price: number
}

export function trades(operations: Operation[], splits: Asset["splits"]): Trade[] {
  return operations
    .flatMap((op) => {
      if (op.type !== "buy" && op.type !== "sell") return []
      const factor = splitFactor(splits, op.day)
      const usd = op.currency === "COP" ? op.price / op.rate : op.price
      const { id, type, day } = op
      return [{ id, type, day, quantity: op.quantity * factor, price: usd / factor }]
    })
    .toSorted((a, b) => a.day.localeCompare(b.day))
}
