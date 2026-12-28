// Throwaway prototype data. Prices, exchange rates and fair values are invented.
import { useMemo, useState } from "react"

export const STATES = [
  "default",
  "vacío",
  "cargando",
  "sin precio",
  "error",
  "incompleto",
  "desborde",
] as const
export type State = (typeof STATES)[number]

export type OpType = "compra" | "venta" | "dividendo"
export type Currency = "USD" | "USDT" | "USDC" | "COP"
export type Op = {
  id: string
  symbol: string
  type: OpType
  date: string
  // A dividend is qty 1 × its amount.
  qty: number
  price: number
  fee: number
  currency: Currency
  rate: number
  reason: string
}
export type Fund = {
  eps: number | null
  fcf: number | null
  years: number
  growth: number
  current: number | null
  dividend: number
  pepb: number | null
}
const fund = (
  eps: number | null,
  fcf: number | null,
  years: number,
  growth: number,
  current: number | null,
  dividend: number,
  pepb: number | null,
): Fund => ({ eps, fcf, years, growth, current, dividend, pepb })

export type Asset = {
  symbol: string
  name: string
  kind: "acción" | "crypto"
  price: number
  fair?: number
  fund?: Fund
}

export const TRM = 3712.4
export const TODAY = "2026-12-28"

const stock = (symbol: string, name: string, price: number, fund?: Fund): Asset => {
  const methods = [fund?.eps, fund?.fcf].filter((n) => n != null)
  const fair = methods.length ? methods.reduce((a, b) => a + b) / methods.length : undefined
  return { symbol, name, kind: "acción", price, fair, fund }
}
const coin = (symbol: string, name: string, price: number): Asset => ({
  symbol,
  name,
  kind: "crypto",
  price,
})

export const CATALOG: Asset[] = [
  stock("AAPL", "Apple", 345.67, fund(242, 231, 10, 2.3, 0.9, 0.003, 1900)),
  stock("GOOGL", "Alphabet", 312.4, fund(305, 275, 10, 5.4, 1.8, 0.003, 230)),
  stock("JPM", "JPMorgan Chase", 298.1, fund(305, null, 10, 1.9, null, 0.02, 38)),
  stock("KO", "Coca-Cola", 71.2, fund(88, 96, 10, 0.42, 1.1, 0.029, 260)),
  coin("BTC", "Bitcoin", 88420),
  coin("ETH", "Ether", 3012.5),
  stock("MSFT", "Microsoft", 512.3, fund(402, 394, 10, 6.1, 1.3, 0.007, 340)),
  stock("COST", "Costco", 921.5, fund(545, 535, 10, 2.4, 1, 0.006, 1450)),
  stock("TSM", "Taiwan Semiconductor Manufacturing Company Limited", 301.8),
  stock("NVDA", "NVIDIA", 189.6, fund(99, 93, 10, 48, 4.1, 0.0002, 1900)),
  stock("INTC", "Intel", 38.4, fund(null, null, 8, -1.2, 1.3, 0, null)),
  coin("SHIB", "Shiba Inu", 0.0000118),
  coin("SOL", "Solana", 141.7),
  stock("V", "Visa", 341.2, fund(336, 324, 10, 2.9, 1.1, 0.007, 510)),
  stock("PG", "Procter & Gamble", 148.3, fund(158, 162, 10, 0.9, 0.7, 0.028, 150)),
  stock("DIS", "Disney", 111.9, fund(121, 115, 9, 0.1, 0.7, 0.009, 32)),
  stock("NKE", "Nike", 64.8, fund(95, 99, 10, 0.05, 2.2, 0.025, 210)),
  stock("PEP", "PepsiCo", 146.1, fund(190, 186, 10, 0.5, 0.8, 0.038, 230)),
  stock("ADBE", "Adobe", 352.4, fund(498, 522, 10, 10.4, 1, 0, 270)),
]

let seq = 0
export const newId = () => `op-${++seq}`
const op = (
  symbol: string,
  type: OpType,
  date: string,
  qty: number,
  price: number,
  rate: number,
  extra: Partial<Op> = {},
): Op => ({
  id: newId(),
  symbol,
  type,
  date,
  qty,
  price,
  rate,
  fee: 0,
  currency: "USD",
  reason: "",
  ...extra,
})

const BASE: Op[] = [
  op("AAPL", "compra", "2025-02-11", 8, 227.4, 4118, { fee: 1 }),
  op("AAPL", "compra", "2025-08-06", 4, 213.2, 4052, { fee: 1, reason: "Bajó tras resultados" }),
  op("AAPL", "dividendo", "2026-05-14", 1, 3.12, 3790),
  op("GOOGL", "compra", "2025-04-09", 10, 158.7, 4389, {
    fee: 1,
    reason: "Cayó por los aranceles, el negocio sigue igual",
  }),
  op("GOOGL", "venta", "2026-03-03", 4, 301.5, 3795, { fee: 1, reason: "Pesaba demasiado" }),
  op("JPM", "compra", "2025-11-19", 6, 303.2, 3768),
  op("KO", "compra", "2026-02-10", 25, 78.9, 3671, { reason: "Paga dividendo hace 60 años" }),
  op("KO", "dividendo", "2026-04-01", 1, 13.25, 3745),
  op("BTC", "compra", "2024-12-19", 0.018, 96400, 4402, { currency: "USDT", fee: 1.74 }),
  op("BTC", "compra", "2025-11-21", 0.012, 84200, 3799, { currency: "USDT", fee: 1.01 }),
  op("BTC", "compra", "2026-07-02", 0.002, 325_000_000, 3801, { currency: "COP" }),
  op("ETH", "compra", "2025-08-22", 0.6, 4720, 4021, { currency: "USDC", fee: 2.83 }),
]
const BASE_ASSETS = ["AAPL", "GOOGL", "JPM", "KO", "BTC", "ETH", "MSFT", "COST"]

const MANY: Op[] = [
  op("NVDA", "compra", "2025-04-04", 4000, 96.3, 4310, { fee: 12.5 }),
  op("TSM", "compra", "2025-06-12", 1250, 211.8, 4188, {
    reason:
      "Fabrica los chips de casi todas las demás empresas de la lista y nadie más llega a ese tamaño de nodo",
  }),
  op("SHIB", "compra", "2025-01-08", 48_250_000, 0.0000214, 4352, { currency: "USDT" }),
  op("INTC", "compra", "2024-08-05", 300, 19.7, 4142),
  op("INTC", "venta", "2026-01-23", 300, 45.1, 3655),
  ...["SOL", "V", "PG", "DIS", "NKE", "PEP", "ADBE"].map((symbol, i) =>
    op(
      symbol,
      "compra",
      `2025-${String(i + 3).padStart(2, "0")}-14`,
      3 + i * 2,
      CATALOG.find((a) => a.symbol === symbol)!.price * (0.8 + i * 0.07),
      4200 - i * 60,
    ),
  ),
]

function seed(state: State) {
  if (state === "vacío") return { symbols: [], ops: [] }
  if (state === "desborde")
    return { symbols: CATALOG.map((a) => a.symbol), ops: [...BASE, ...MANY] }
  if (state === "incompleto")
    return {
      symbols: BASE_ASSETS,
      ops: [...BASE, op("GOOGL", "venta", "2026-09-15", 10, 308.2, 3740)],
    }
  return { symbols: BASE_ASSETS, ops: BASE }
}

// ---------- Derivation (spec: average cost, fees included) ----------

export type Money = { usd: number; cop: number }
export type Gain = Money & { asset: number; fx: number }
export type Position = {
  qty: number
  bought: Money
  cost: Money
  value: Money | null
  unrealized: Gain | null
  realized: Gain
  dividends: Gain
  gain: Gain | null
  broken: boolean
}

const zero = (): Gain => ({ usd: 0, cop: 0, asset: 0, fx: 0 })
const add = (a: Gain, b: Gain): Gain => ({
  usd: a.usd + b.usd,
  cop: a.cop + b.cop,
  asset: a.asset + b.asset,
  fx: a.fx + b.fx,
})

// Net amount of an operation in USD: fees raise what a buy costs and lower what a sale pays.
export function netUsd(o: Op) {
  const net = o.qty * o.price + (o.type === "compra" ? o.fee : -o.fee)
  return o.currency === "COP" ? net / o.rate : net
}

export function position(ops: Op[], price: number | null, trm = TRM): Position {
  let qty = 0
  let broken = false
  let cost: Money = { usd: 0, cop: 0 }
  const bought: Money = { usd: 0, cop: 0 }
  let realized = zero()
  let dividends = zero()
  for (const o of ops.toSorted((a, b) => a.date.localeCompare(b.date))) {
    const net = netUsd(o)
    if (o.type === "compra") {
      qty += o.qty
      cost = { usd: cost.usd + net, cop: cost.cop + net * o.rate }
      bought.usd += net
      bought.cop += net * o.rate
    } else if (o.type === "dividendo") {
      dividends = add(dividends, { usd: net, cop: net * o.rate, asset: net * o.rate, fx: 0 })
    } else if (o.qty > qty + 1e-9) {
      broken = true
    } else {
      const part = o.qty / qty
      const sold = { usd: cost.usd * part, cop: cost.cop * part }
      realized = add(realized, {
        usd: net - sold.usd,
        cop: net * o.rate - sold.cop,
        asset: (net - sold.usd) * o.rate,
        fx: sold.usd * o.rate - sold.cop,
      })
      qty -= o.qty
      cost = { usd: cost.usd - sold.usd, cop: cost.cop - sold.cop }
    }
  }
  const held = qty > 1e-9
  if (!held) cost = { usd: 0, cop: 0 }
  const known = !broken && (price !== null || !held)
  const usd = held ? qty * (price ?? 0) : 0
  const unrealized = known
    ? {
        usd: usd - cost.usd,
        cop: usd * trm - cost.cop,
        asset: (usd - cost.usd) * trm,
        fx: cost.usd * trm - cost.cop,
      }
    : null
  return {
    qty: held ? qty : 0,
    bought,
    cost,
    broken,
    value: known ? { usd, cop: usd * trm } : null,
    unrealized,
    realized,
    dividends,
    gain: unrealized && add(add(unrealized, realized), dividends),
  }
}

export type Row = Asset & { ops: Op[]; pos: Position; quote: number | null; tracked: boolean }

// The total is literally the sum of its rows; rows without a gain are named in `missing`.
export function total(rows: Row[]) {
  const mine = rows.filter((r) => !r.tracked)
  const known = mine.filter((r) => r.pos.gain && r.pos.value)
  // Cost and past results need no price: with none at all they still add up.
  const base = known.length > 0 ? known : mine.filter((r) => !r.pos.broken)
  const sum = (f: (r: Row) => number) => base.reduce((n, r) => n + f(r), 0)
  const money = (f: (p: Position) => Money): Money => ({
    usd: sum((r) => f(r.pos).usd),
    cop: sum((r) => f(r.pos).cop),
  })
  const gains = (f: (p: Position) => Gain) => base.reduce((g, r) => add(g, f(r.pos)), zero())
  const ok = known.length > 0
  const pos: Position = {
    qty: 0,
    broken: false,
    bought: money((p) => p.bought),
    cost: money((p) => p.cost),
    value: ok ? money((p) => p.value!) : null,
    unrealized: ok ? gains((p) => p.unrealized!) : null,
    realized: gains((p) => p.realized),
    dividends: gains((p) => p.dividends),
    gain: ok ? gains((p) => p.gain!) : null,
  }
  return { pos, missing: ok ? mine.filter((r) => !known.includes(r)).map((r) => r.name) : [] }
}

export function label({ quote, fair }: Row) {
  if (!quote || !fair) return null
  if (quote <= 0.8 * fair) return "Barata"
  return quote >= 1.2 * fair ? "Cara" : "Justa"
}

// Graham check. null = no data, which is not a failure.
export function graham({ fund: f, quote }: Row) {
  if (!f) return []
  const pepb = quote === null ? null : f.pepb
  const row = (title: string, pass: boolean | null, value: string) => ({ title, pass, value })
  return [
    row("Ganancias 10 años seguidos", f.years === 10, `${f.years} de 10`),
    row(
      "Ganancias +33% en 10 años",
      f.growth >= 1 / 3,
      `${f.growth > 0 ? "+" : "−"}${percent(Math.abs(f.growth))}`,
    ),
    row(
      "Activos corrientes ≥ 2× pasivos",
      f.current === null ? null : f.current >= 2,
      `${rateText(f.current ?? 0)}×`,
    ),
    row("Paga dividendos", f.dividend > 0, f.dividend > 0 ? percent(f.dividend) : "no"),
    row("P/E × P/B ≤ 22,5", pepb === null ? null : pepb <= 22.5, rateText(pepb ?? 0)),
  ]
}

// ---------- Mock store ----------

export function useBook(state: State) {
  const [data, setData] = useState(() => seed(state))
  const [status, setStatus] = useState<"ok" | "error" | "none">(
    state === "error" ? "error" : state === "sin precio" ? "none" : "ok",
  )
  const [at, setAt] = useState("10:42")
  const [refreshing, setRefreshing] = useState(false)

  const rows = useMemo(
    () =>
      data.symbols.map((symbol): Row => {
        const asset = CATALOG.find((a) => a.symbol === symbol)!
        const ops = data.ops.filter((o) => o.symbol === symbol)
        const quote = status === "none" ? null : asset.price
        return { ...asset, ops, quote, pos: position(ops, quote), tracked: ops.length === 0 }
      }),
    [data, status],
  )

  return {
    loading: state === "cargando",
    trm: TRM,
    rows,
    total: useMemo(() => total(rows), [rows]),
    status,
    at,
    refreshing,
    refresh() {
      setRefreshing(true)
      setTimeout(() => {
        setRefreshing(false)
        setStatus("ok")
        setAt(new Date().toTimeString().slice(0, 5))
      }, 900)
    },
    saveOp: (o: Op) =>
      setData((d) => ({
        ...d,
        ops: d.ops.some((x) => x.id === o.id)
          ? d.ops.map((x) => (x.id === o.id ? o : x))
          : [...d.ops, o],
      })),
    removeOp: (id: string) => setData((d) => ({ ...d, ops: d.ops.filter((o) => o.id !== id) })),
    addAsset: (symbol: string) =>
      setData((d) => ({ ...d, symbols: [...new Set([...d.symbols, symbol])] })),
  }
}
export type Book = ReturnType<typeof useBook>

// ---------- Format ----------

const nf = (o: Intl.NumberFormatOptions) => new Intl.NumberFormat("es-CO", o)
const cents = nf({ minimumFractionDigits: 2, maximumFractionDigits: 2 })
const whole = nf({ maximumFractionDigits: 0 })
const tiny = nf({ maximumSignificantDigits: 4 })
export const qtyText = (n: number) => nf({ maximumFractionDigits: 8 }).format(n)
export const percent = (n: number) =>
  `${nf({ maximumFractionDigits: Math.abs(n) < 0.1 ? 2 : 0 }).format(n * 100)}%`
export const rateText = (n: number) => nf({ maximumFractionDigits: 2 }).format(n)

export type Cur = "usd" | "cop"
export function money(n: number, cur: Cur) {
  const abs = Math.abs(n)
  const small = abs > 0 && abs < (cur === "usd" ? 0.1 : 1)
  const text = small ? tiny.format(abs) : cur === "usd" ? cents.format(abs) : whole.format(abs)
  return `${n < 0 ? "−" : ""}${cur === "usd" ? "US$" : "$"}${text}`
}
export const signed = (n: number, cur: Cur) => (n > 0 ? "+" : "") + money(n, cur)
export const pct = (p: Position, cur: Cur) => {
  if (!p.gain || !p.bought[cur]) return ""
  const v = (p.gain[cur] / p.bought[cur]) * 100
  return `${v < 0 ? "−" : "+"}${nf({ maximumFractionDigits: 1 }).format(Math.abs(v))}%`
}
export const tone = (n: number) => (n < 0 ? "text-destructive" : "text-signal")
export const dateText = (d: string) =>
  new Date(`${d}T12:00`)
    .toLocaleDateString("es-CO", { day: "numeric", month: "short", year: "numeric" })
    .replaceAll(" de ", " ")
