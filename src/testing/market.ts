import type { Drawdown, MarketGroup, MarketSeries } from "@/core/store/types"
import type { Asset } from "@/core/types/database"
import { dayKey } from "@/core/lib/day-key"
import { INDICATORS } from "@/investments/indicators"
import { seeded, subSeed } from "@/testing/random"

// Mercado inventado para el modo de prueba. Cada serie es un camino al azar con semilla que arranca
// siempre el mismo día: avanzar el reloj agrega cierres, no cambia los viejos.

export const TEST_TRM = 4000
export const TEST_SOURCE = "Datos de prueba"

export const CATALOG: (Pick<Asset, "symbol" | "name" | "kind"> & { start: number })[] = [
  { symbol: "AAPL", name: "Apple", kind: "stock", start: 120 },
  { symbol: "KO", name: "Coca-Cola", kind: "stock", start: 45 },
  { symbol: "MSFT", name: "Microsoft", kind: "stock", start: 210 },
  { symbol: "BTC", name: "Bitcoin", kind: "crypto", start: 30_000 },
  { symbol: "ETH", name: "Ethereum", kind: "crypto", start: 1800 },
]

const YEARS = 6
// El nivel inicial de cada indicador. El resto arranca en 100.
const START: Partial<Record<MarketSeries["id"], number>> = {
  sp500: 3800,
  nasdaq: 12_000,
  nikkei: 28_000,
  gold: 1800,
  oil: 70,
  vix: 18,
  bond: 4,
  btc: 30_000,
  eth: 1800,
  sol: 40,
  greed: 50,
}
// Los que se mueven alrededor de un nivel en vez de crecer.
const LEVELS = new Set<string>(["vix", "bond", "dollar", "greed"])

function walk(seed: number, name: string, start: number, now: Date): [string, number][] {
  const rng = seeded(subSeed(seed, name))
  const level = LEVELS.has(name)
  const today = dayKey(now)
  const points: [string, number][] = []
  let value = start
  for (const d = new Date(2020, 0, 1); dayKey(d) <= today; d.setDate(d.getDate() + 1)) {
    const step = (rng.next() - 0.5) * 0.04
    value *= 1 + step + (level ? (start / value - 1) * 0.05 : 0.0004)
    points.push([dayKey(d), Math.round(value * 100) / 100])
  }
  return points
}

export const closes = (seed: number, { symbol, kind }: Pick<Asset, "symbol" | "kind">, now: Date) =>
  walk(seed, `${kind}:${symbol}`, CATALOG.find((a) => a.symbol === symbol)?.start ?? 100, now)

export function series(seed: number, group: MarketGroup, now: Date): MarketSeries[] {
  return INDICATORS[group].map(({ id }) => ({
    id,
    points: walk(seed, id, START[id] ?? 100, now).slice(-365 * YEARS),
  }))
}

export function drawdown(points: [string, number][]): Drawdown | null {
  let peak = points[0]
  if (!peak) return null
  let worst: Drawdown = { drop: 0, from: peak[0], to: peak[0], since: peak[0] }
  for (const point of points) {
    if (point[1] > peak[1]) peak = point
    const drop = (1 - point[1] / peak[1]) * 100
    if (drop > worst.drop) worst = { drop, from: peak[0], to: point[0], since: worst.since }
  }
  return worst
}
