import type { Asset, Operation } from "@/core/types/database"
import {
  add,
  netUsd,
  position,
  ZERO,
  type Gain,
  type Money,
  type Position,
  type Statement,
} from "@/investments/position"
import { splitFactor } from "@/investments/market"

// Un Activo con sus Operaciones y la Posición que sale de ellas.
export type Holding = { asset: Asset; operations: Operation[]; position: Position }
export type CashOperation = Extract<Operation, { type: "deposit" | "withdrawal" }>

export type Total = Statement & {
  // false = hoy no se tiene nada: costo y valor son cero por definición.
  open: boolean
  // null = no hay depósitos ni retiros registrados.
  deposited: Money | null
  // Efectivo sin invertir en el broker. null = sin depósitos/retiros o sin TRM.
  cash: Money | null
}

// La parte del portafolio que está en un broker. Sin efectivo: es de la cuenta entera.
export type Broker = { name: string; holdings: Holding[]; total: Total }

export type Portfolio = {
  // Ordenados por lo que vale cada uno; sus totales suman el total.
  brokers: Broker[]
  // Activos con Operaciones: primero lo que se tiene, después lo vendido.
  holdings: Holding[]
  // Activos que se siguen sin haber comprado nada.
  watched: Asset[]
  // Depósitos y retiros de efectivo, sin Activo.
  cashFlows: CashOperation[]
  total: Total
  // Activos con Operaciones que el total no incluye: sin ellos el total parecería completo.
  excluded: string[]
}

type Complete = Holding & { position: Extract<Position, { incomplete: false }> }

const isComplete = (h: Holding): h is Complete => !h.position.incomplete
// Se tiene, o le falta historia y no se sabe cuánto.
export const held = ({ position: p }: Holding) => p.incomplete || p.quantity > 0

// Qué parte del valor es cada Activo, en %, por id. Sin precio o sin nada en la mano no tiene; el
// efectivo no cuenta. La TRM es la misma para todos: da igual en qué moneda se mida.
export function weights(holdings: Holding[]): Map<string, number> {
  const known = holdings.flatMap(({ asset, position: p }) =>
    !p.incomplete && p.value && p.value.usd > 0 ? [[asset.id, p.value.usd] as const] : [],
  )
  const whole = known.reduce((sum, [, usd]) => sum + usd, 0)
  return new Map(known.map(([id, usd]) => [id, (usd / whole) * 100]))
}

// Sin ganancia conocida va al final (`??` y no `||`: una ganancia de cero es un dato).
const gainCop = ({ position: p }: Holding) =>
  (p.incomplete ? null : p.total?.cop) ?? Number.MIN_SAFE_INTEGER
const costUsd = ({ position: p }: Holding) => (p.incomplete ? 0 : p.cost.usd)

const byRelevance = (a: Holding, b: Holding) =>
  Number(held(b)) - Number(held(a)) ||
  gainCop(b) - gainCop(a) ||
  costUsd(b) - costUsd(a) ||
  a.asset.name.localeCompare(b.asset.name)

const sumMoney = (values: Money[]) =>
  values.reduce((a, b) => ({ usd: a.usd + b.usd, cop: a.cop + b.cop }), { usd: 0, cop: 0 })
const sumGains = (values: Gain[]) => values.reduce(add, ZERO)

const CASH_SIGN: Record<Operation["type"], number> = {
  deposit: 1,
  withdrawal: -1,
  buy: -1,
  sell: 1,
  dividend: 1,
}

// Los pesos sólo se convierten al depositar: una Operación en dólares hereda la tasa promedio de los
// depósitos hechos hasta su día. Sin depósitos previos, o si fue en pesos, vale la suya.
// ponytail: promedio acumulado; los retiros y lo ya gastado no mueven el promedio.
export function atDepositRate(op: Operation, cashFlows: CashOperation[]): Operation {
  if (op.currency === "COP") return op
  let usd = 0
  let cop = 0
  for (const flow of cashFlows) {
    if (flow.type !== "deposit" || flow.day > op.day) continue
    usd += netUsd(flow)
    cop += netUsd(flow) * flow.rate
  }
  return usd > 0 ? { ...op, rate: cop / usd } : op
}

function cashSummary(
  cashFlows: CashOperation[],
  holdings: Holding[],
  trm: number | null,
): Pick<Total, "deposited" | "cash"> {
  if (cashFlows.length === 0) return { deposited: null, cash: null }
  let depUsd = 0
  let depCop = 0
  for (const op of cashFlows) {
    const sign = CASH_SIGN[op.type]
    const usd = netUsd(op)
    depUsd += sign * usd
    depCop += sign * usd * op.rate
  }
  const liveOps = [...cashFlows, ...holdings.flatMap((h) => h.operations)]
  const cashUsd = liveOps.reduce((sum, op) => sum + CASH_SIGN[op.type] * netUsd(op), 0)
  return {
    deposited: { usd: depUsd, cop: depCop },
    cash: trm === null ? null : { usd: cashUsd, cop: cashUsd * trm },
  }
}

function totals(
  holdings: Holding[],
  cashFlows: CashOperation[],
  trm: number | null,
): { total: Total; counted: Holding[] } {
  const complete = holdings.filter(isComplete)
  const open = complete.filter((h) => h.position.quantity > 0)
  const priced = open.some((h) => h.position.total)
  // Si no hay precio para nada de lo que se tiene no hay valor ni ganancia que mostrar, pero el
  // costo y lo ya realizado siguen sumando. Con algún precio, sólo entra lo que tiene ganancia.
  const counted = open.length === 0 || priced ? complete.filter((h) => h.position.total) : complete
  const known = counted.length > 0 && (open.length === 0 || priced)
  const rows = counted.map((h) => h.position)
  return {
    counted,
    total: {
      open: open.length > 0,
      ...cashSummary(cashFlows, holdings, trm),
      cost: sumMoney(rows.map((p) => p.cost)),
      bought: sumMoney(rows.map((p) => p.bought)),
      realized: sumGains(rows.map((p) => p.realized)),
      dividends: sumGains(rows.map((p) => p.dividends)),
      value: known ? sumMoney(rows.map((p) => p.value!)) : null,
      unrealized: known ? sumGains(rows.map((p) => p.unrealized!)) : null,
      total: known ? sumGains(rows.map((p) => p.total!)) : null,
    },
  }
}

export const MANUAL = "A mano"
const BROKER_NAMES: Record<string, string> = { xtb: "XTB", arq: "ARQ" }

// La clave de Importación empieza con el broker, en minúsculas. Sin clave, se cargó a mano.
function brokerOf({ import_key }: Operation) {
  const key = import_key?.split("|")[0]
  return key ? (BROKER_NAMES[key] ?? key[0].toUpperCase() + key.slice(1)) : MANUAL
}

// Las Operaciones de un Activo repartidas por broker. Una venta descuenta primero de su broker y lo
// que no le alcanza (o toda, si se cargó a mano) de los demás, empezando por el que compró primero.
// Un dividendo a mano va al primero que compró.
function splitByBroker(operations: Operation[], splits: Asset["splits"]) {
  const slices = new Map<string, Operation[]>()
  // Cantidad que queda en cada broker, en acciones de hoy; el orden es el de la primera compra.
  const left = new Map<string, number>()
  const put = (name: string, op: Operation) => slices.set(name, [...(slices.get(name) ?? []), op])
  const ordered = operations.toSorted(
    (a, b) => a.day.localeCompare(b.day) || Number(a.type !== "buy") - Number(b.type !== "buy"),
  )
  for (const op of ordered) {
    const own = brokerOf(op)
    if (op.type === "buy") {
      left.set(own, (left.get(own) ?? 0) + op.quantity * splitFactor(splits, op.day))
      put(own, op)
      continue
    }
    if (op.type !== "sell") {
      put(own === MANUAL ? (left.keys().next().value ?? own) : own, op)
      continue
    }
    const factor = splitFactor(splits, op.day)
    let pending = op.quantity * factor
    for (const name of new Set([own, ...left.keys()])) {
      const part = Math.min(pending, left.get(name) ?? 0)
      if (part <= 1e-9) continue
      left.set(name, left.get(name)! - part)
      pending -= part
      const ratio = part / (op.quantity * factor)
      put(name, { ...op, quantity: op.quantity * ratio, fee: op.fee * ratio })
    }
    // Más de lo comprado en total: falta historia, y queda a la vista en su broker.
    if (pending > 1e-9) {
      const ratio = pending / (op.quantity * factor)
      put(own, { ...op, quantity: op.quantity * ratio, fee: op.fee * ratio })
    }
  }
  return slices
}

function brokers(holdings: Holding[], trm: number | null): Broker[] {
  const byName = new Map<string, Holding[]>()
  for (const { asset, operations } of holdings) {
    const market = { price: asset.price, trm, splits: asset.splits }
    for (const [name, own] of splitByBroker(operations, asset.splits))
      byName.set(name, [
        ...(byName.get(name) ?? []),
        { asset, operations: own, position: position(own, market) },
      ])
  }
  return [...byName]
    .map(([name, own]) => ({
      name,
      holdings: own.toSorted(byRelevance),
      total: totals(own, [], trm).total,
    }))
    .toSorted(
      (a, b) =>
        (b.total.value?.cop ?? 0) - (a.total.value?.cop ?? 0) || a.name.localeCompare(b.name),
    )
}

export function portfolio(assets: Asset[], operations: Operation[], trm: number | null): Portfolio {
  const holdings: Holding[] = []
  const watched: Asset[] = []
  const cashFlows = operations.filter(
    (op): op is CashOperation => op.type === "deposit" || op.type === "withdrawal",
  )
  // Se recorre por Activo vivo: las Operaciones de uno borrado quedan afuera solas.
  for (const asset of assets) {
    const own = operations.filter((op) => op.asset_id === asset.id)
    if (own.length === 0) {
      watched.push(asset)
      continue
    }
    const market = { price: asset.price, trm, splits: asset.splits }
    holdings.push({
      asset,
      operations: own,
      position: position(
        own.map((op) => atDepositRate(op, cashFlows)),
        market,
      ),
    })
  }

  const { total, counted } = totals(holdings, cashFlows, trm)
  // Sobre las Operaciones ya con su Tasa de compra, para que las partes sumen el total.
  const adjusted = holdings.map((h) => ({
    ...h,
    operations: h.operations.map((op) => atDepositRate(op, cashFlows)),
  }))

  return {
    brokers: brokers(adjusted, trm),
    holdings: holdings.toSorted(byRelevance),
    watched,
    cashFlows,
    total,
    excluded: holdings
      .filter((h) => !counted.includes(h))
      .map((h) => h.asset.name)
      .toSorted((a, b) => a.localeCompare(b)),
  }
}
