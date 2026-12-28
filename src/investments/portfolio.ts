import type { Asset, Operation } from "@/core/types/database"
import {
  position,
  type Gain,
  type Money,
  type Position,
  type Statement,
} from "@/investments/position"

// Un Activo con sus Operaciones y la Posición que sale de ellas.
export type Holding = { asset: Asset; operations: Operation[]; position: Position }

export type Total = Statement & {
  // false = hoy no se tiene nada: costo y valor son cero por definición.
  open: boolean
}

export type Portfolio = {
  // Activos con Operaciones: primero lo que se tiene, después lo vendido.
  holdings: Holding[]
  // Activos que se siguen sin haber comprado nada.
  watched: Asset[]
  total: Total
  // Activos con Operaciones que el total no incluye: sin ellos el total parecería completo.
  excluded: string[]
}

type Complete = Holding & { position: Extract<Position, { incomplete: false }> }

const isComplete = (h: Holding): h is Complete => !h.position.incomplete
const held = ({ position: p }: Holding) => p.incomplete || p.quantity > 0
// Sin ganancia conocida va al final (`??` y no `||`: una ganancia de cero es un dato).
const gainCop = ({ position: p }: Holding) =>
  (p.incomplete ? null : p.total?.cop) ?? Number.MIN_SAFE_INTEGER
const costUsd = ({ position: p }: Holding) => (p.incomplete ? 0 : p.cost.usd)

const byRelevance = (a: Holding, b: Holding) =>
  Number(held(b)) - Number(held(a)) ||
  gainCop(b) - gainCop(a) ||
  costUsd(b) - costUsd(a) ||
  a.asset.name.localeCompare(b.asset.name)

const money = (values: Money[]) =>
  values.reduce((a, b) => ({ usd: a.usd + b.usd, cop: a.cop + b.cop }), { usd: 0, cop: 0 })
const gains = (values: Gain[]) =>
  values.reduce(
    (a, b) => ({
      usd: a.usd + b.usd,
      cop: a.cop + b.cop,
      asset: a.asset + b.asset,
      dollar: a.dollar + b.dollar,
    }),
    { usd: 0, cop: 0, asset: 0, dollar: 0 },
  )

function totals(holdings: Holding[]): { total: Total; counted: Holding[] } {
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
      cost: money(rows.map((p) => p.cost)),
      bought: money(rows.map((p) => p.bought)),
      realized: gains(rows.map((p) => p.realized)),
      dividends: gains(rows.map((p) => p.dividends)),
      value: known ? money(rows.map((p) => p.value!)) : null,
      unrealized: known ? gains(rows.map((p) => p.unrealized!)) : null,
      total: known ? gains(rows.map((p) => p.total!)) : null,
    },
  }
}

export function portfolio(assets: Asset[], operations: Operation[], trm: number | null): Portfolio {
  const holdings: Holding[] = []
  const watched: Asset[] = []
  // Se recorre por Activo vivo: las Operaciones de uno borrado quedan afuera solas.
  for (const asset of assets) {
    const own = operations.filter((op) => op.asset_id === asset.id)
    if (own.length === 0) {
      watched.push(asset)
      continue
    }
    const market = { price: asset.price, trm, splits: asset.splits }
    holdings.push({ asset, operations: own, position: position(own, market) })
  }

  const { total, counted } = totals(holdings)
  return {
    holdings: holdings.toSorted(byRelevance),
    watched,
    total,
    excluded: holdings
      .filter((h) => !counted.includes(h))
      .map((h) => h.asset.name)
      .toSorted((a, b) => a.localeCompare(b)),
  }
}
