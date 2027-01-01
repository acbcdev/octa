// El mercado general: qué se muestra de cada indicador y cómo se lee. Todo se deriva de sus cierres.
import type { MarketGroup, MarketSeries } from "@/core/store/types"
import { decimals, money, units } from "@/investments/format"

// `risk`: subir es buena noticia para lo invertido, así que lleva color, máximo y promedio. En los
// otros (oro, petróleo, miedo, tasas, dólar) subir no es ni bueno ni malo. `points`: el cambio va en puntos, porque
// el valor ya es un porcentaje.
type Indicator = {
  id: MarketSeries["id"]
  name: string
  text: (n: number) => string
  risk?: boolean
  // Es un precio: se puede comparar cuánto subió contra otros.
  price?: boolean
  points?: boolean
  // Va a la vista si la fuente lo exige.
  source?: string
}

const sector = (id: Indicator["id"], name: string): Indicator => ({
  id,
  name,
  text: decimals,
  risk: true,
  price: true,
})
const coin = (id: Indicator["id"], name: string): Indicator => ({
  id,
  name,
  text: (n) => money(n, "usd"),
  risk: true,
  price: true,
})

export const INDICATORS: Record<MarketGroup, Indicator[]> = {
  general: [
    { id: "sp500", name: "S&P 500", text: decimals, risk: true, price: true },
    { id: "nasdaq", name: "Nasdaq", text: decimals, risk: true, price: true },
    { id: "nikkei", name: "Nikkei 225", text: decimals, risk: true, price: true },
    { id: "gold", name: "Oro", text: (n) => money(n, "usd"), price: true },
    { id: "oil", name: "Petróleo", text: (n) => money(n, "usd"), price: true },
    { id: "vix", name: "VIX", text: decimals },
    { id: "bond", name: "Bono de EE. UU.", text: (n) => `${decimals(n)}%`, points: true },
    { id: "dollar", name: "Dólar global", text: decimals, price: true },
  ],
  sectors: [
    sector("tech", "Tecnología"),
    sector("chips", "Semiconductores"),
    // Cripto no tiene un índice público: la representa Bitcoin.
    coin("btc", "Cripto (Bitcoin)"),
    sector("autos", "Autos"),
    sector("health", "Salud"),
    sector("financials", "Finanzas"),
    sector("energy", "Energía"),
    sector("industrials", "Industria"),
    sector("discretionary", "Consumo no esencial"),
    sector("staples", "Consumo básico"),
    sector("telecom", "Telecomunicaciones"),
    sector("realEstate", "Inmobiliario"),
    sector("materials", "Materiales"),
    sector("utilities", "Servicios públicos"),
  ],
  crypto: [
    {
      id: "greed",
      name: "Miedo y codicia",
      text: units,
      points: true,
      source: "Alternative.me",
    },
    coin("btc", "Bitcoin"),
    coin("eth", "Ethereum"),
    coin("sol", "Solana"),
  ],
}

const AVERAGE = 200

export type Reading = Indicator & {
  // El último año: el cierre de cada día y, si hay historia, el promedio de los 200 anteriores.
  // `drop`: cuánto está por debajo del máximo de los doce meses anteriores, en %.
  year: { day: string; value: number; average: number | null; drop: number }[]
  // El cierre de hace un año, o el primero que haya: desde ahí se mide la comparación.
  base: number
  day: string
  value: number
  // Contra el cierre anterior y contra hace un año, en % o en puntos. null = no hay con qué comparar.
  change: number | null
  yearChange: number | null
  // Lo que dice el indicador en palabras, si dice algo.
  note: string | null
}

// Redondeado: 90 contra 100 tiene que dar −10 justo.
const below = (close: number, top: number) => Number(((close / top - 1) * 100).toFixed(6))

const yearBefore = (day: string) => `${Number(day.slice(0, 4)) - 1}${day.slice(4)}`

export const CORRECTION = -10
export const BEAR = -20

// Umbrales de uso común: 10% bajo el máximo es una corrección, 20% un mercado bajista; un VIX de 20
// es tensión y uno de 30, miedo.
const fall = (drop: number) =>
  drop <= BEAR ? "Mercado bajista" : drop <= CORRECTION ? "Corrección" : "Cerca del máximo"
const fear = (vix: number) => (vix >= 30 ? "Miedo" : vix >= 20 ? "Tensión" : "Calma")
// Los cortes de Alternative.me.
export const GREED = [
  [25, "Miedo extremo"],
  [46, "Miedo"],
  [54, "Neutral"],
  [75, "Codicia"],
  [100, "Codicia extrema"],
] as const
const greed = (n: number) => GREED.find(([top]) => n <= top)![1]

const note = (i: Indicator, value: number, drop: number) => {
  if (i.id === "vix") return fear(value)
  if (i.id === "greed") return greed(value)
  return i.risk ? fall(drop) : null
}

export function read(indicator: Indicator, points: MarketSeries["points"]): Reading | null {
  const last = points.at(-1)
  if (!last) return null
  const [day, value] = last
  const since = yearBefore(day)

  let sum = 0
  let first = 0
  const all = points.map(([at, close], i) => {
    sum += close - (i >= AVERAGE ? points[i - AVERAGE][1] : 0)
    const average = indicator.risk && i >= AVERAGE - 1 ? sum / AVERAGE : null
    while (points[first][0] < yearBefore(at)) first++
    const top = Math.max(...points.slice(first, i + 1).map((p) => p[1]))
    return { day: at, value: close, average, drop: below(close, top) }
  })
  const year = all.filter((p) => p.day >= since)
  const diff = (before: number | undefined) =>
    before === undefined ? null : indicator.points ? value - before : (value / before - 1) * 100
  // El cierre vigente hace un año: ese día pudo ser festivo.
  const old = points.findLast(([at]) => at <= since)?.[1]

  return {
    ...indicator,
    year,
    base: old ?? year[0].value,
    day,
    value,
    change: diff(points.at(-2)?.[1]),
    yearChange: diff(old),
    note: note(indicator, value, year.at(-1)!.drop),
  }
}

export const readAll = (group: MarketGroup, series: MarketSeries[]): Reading[] =>
  INDICATORS[group].flatMap((i) => read(i, series.find((s) => s.id === i.id)?.points ?? []) ?? [])
