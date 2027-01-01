// Alpaca (acciones: último precio y splits, ticket 01) y Binance (crypto). Cada función devuelve el
// dato completo o tira: nunca un precio sin sus splits.
import type { AssetMatch, AssetQuote, MarketSeries } from "@/core/store/types"
import type { Asset, Split } from "@/core/types/database"
import { assetSymbol } from "@/investments/import"

export type Quote = Pick<Asset, "price" | "price_currency" | "price_source"> & { splits?: Split[] }

export type Sources = { fetch: typeof fetch; alpaca: { key: string; secret: string } }

const ALPACA = "https://data.alpaca.markets"
const DAY = 86_400_000

// YYYY-MM-DD del instante en esa zona horaria.
const dayIn = (timeZone: string, date: Date) =>
  new Intl.DateTimeFormat("en-CA", { timeZone }).format(date)

async function get(sources: Sources, url: string, headers?: HeadersInit): Promise<Response> {
  const response = await sources.fetch(url, { headers, signal: AbortSignal.timeout(10_000) })
  // Sólo el host: la URL y el cuerpo no hacen falta para saber qué falló.
  if (!response.ok) throw new Error(`${new URL(url).host} respondió ${response.status}`)
  return response
}

const getJson = async <T>(sources: Sources, url: string, headers?: HeadersInit): Promise<T> =>
  await (await get(sources, url, headers)).json()

function positive(value: unknown, source: string): number {
  const n = Number(value)
  if (!(n > 0)) throw new Error(`${source} no devolvió un precio`)
  return n
}

type AlpacaSplit = { ex_date: string; old_rate: number; new_rate: number }
type AlpacaActions = {
  corporate_actions: Record<string, AlpacaSplit[] | undefined>
  next_page_token: string | null
}

// TODOS los splits, no sólo los posteriores a la primera Operación: la valoración ajusta con ellos
// la historia por acción desde 2016 (ticket 06). Alpaca puede cortar una página antes de `limit`.
async function allSplits(ticker: string, now: Date, sources: Sources, headers: HeadersInit) {
  const range = new URLSearchParams({
    symbols: ticker,
    types: "forward_split,reverse_split",
    // Una compra anterior a 2016 también necesita los suyos.
    start: "1990-01-01",
    // Las fechas filtran por `process_date`, que puede ser posterior a la fecha en que rige.
    end: dayIn("America/New_York", new Date(now.getTime() + 30 * DAY)),
    limit: "1000",
  })
  const splits: AlpacaSplit[] = []
  for (;;) {
    const page = await getJson<AlpacaActions>(
      sources,
      `${ALPACA}/v1/corporate-actions?${range}`,
      headers,
    )
    const { forward_splits = [], reverse_splits = [] } = page.corporate_actions
    splits.push(...forward_splits, ...reverse_splits)
    if (!page.next_page_token) break
    range.set("page_token", page.next_page_token)
  }
  const today = dayIn("America/New_York", now)
  return splits
    .filter((s) => s.ex_date <= today)
    .map((s) => ({ day: s.ex_date, ratio: s.new_rate / s.old_rate }))
    .toSorted((a, b) => a.day.localeCompare(b.day))
}

const alpacaHeaders = (sources: Sources) => ({
  "APCA-API-KEY-ID": sources.alpaca.key,
  "APCA-API-SECRET-KEY": sources.alpaca.secret,
})

// La clase va con punto (BRK.B). La app la guarda así; una fila escrita directo en la tabla puede
// traer guion.
const alpacaTicker = (symbol: string) => symbol.replace("-", ".")

// Cierres mensuales sin ajustar desde 2016, por mes "YYYY-MM": el ajuste por split se hace al derivar.
export async function monthlyCloses(symbol: string, sources: Sources) {
  type Bars = { bars: Record<string, { t: string; c: number }[] | undefined> }
  const ticker = alpacaTicker(symbol)
  const range = new URLSearchParams({
    symbols: ticker,
    timeframe: "1Month",
    start: "2016-01-01",
    adjustment: "raw",
    limit: "10000",
  })
  const closes = new Map<string, number>()
  for (;;) {
    const page = await getJson<Bars & { next_page_token: string | null }>(
      sources,
      `${ALPACA}/v2/stocks/bars?${range}`,
      alpacaHeaders(sources),
    )
    for (const bar of page.bars[ticker] ?? []) closes.set(bar.t.slice(0, 7), bar.c)
    if (!page.next_page_token) return closes
    range.set("page_token", page.next_page_token)
  }
}

export async function stockQuote(symbol: string, now: Date, sources: Sources): Promise<Quote> {
  const headers = alpacaHeaders(sources)
  const ticker = alpacaTicker(symbol)
  const [latest, splits] = await Promise.all([
    getJson<{ trade?: { p: number } }>(
      sources,
      `${ALPACA}/v2/stocks/${encodeURIComponent(ticker)}/trades/latest?feed=iex`,
      headers,
    ),
    allSplits(ticker, now, sources, headers),
  ])
  return {
    price: positive(latest.trade?.p, "Alpaca"),
    price_currency: "USD",
    price_source: "Alpaca",
    splits,
  }
}

// El host de sólo datos de mercado: api.binance.com rechaza pedidos desde algunas regiones.
const BINANCE = "https://data-api.binance.vision/api/v3/ticker"

export async function cryptoQuote(symbol: string, sources: Sources): Promise<Quote> {
  // Contadas 1:1 como USD (spec): contra USDT no hay par que consultar.
  if (symbol === "USDT" || symbol === "USDC")
    return { price: 1, price_currency: "USD", price_source: "1:1 con USD" }
  const latest = await getJson<{ price: string }>(
    sources,
    `${BINANCE}/price?symbol=${encodeURIComponent(symbol)}USDT`,
  )
  return {
    price: positive(latest.price, "Binance"),
    price_currency: "USDT",
    price_source: "Binance",
  }
}

// Bolsas de EE. UU. como las nombra Yahoo; fuera queda lo OTC, que Alpaca no cotiza.
const US_EXCHANGES = new Set(["NMS", "NGM", "NCM", "NYQ", "ASE", "PCX", "BTS"])

type YahooQuote = {
  symbol: string
  quoteType: string
  exchange?: string
  shortname?: string
  longname?: string
}

// Buscador de Yahoo: sin key y sin contrato. Si cambia, el alta a mano sigue funcionando.
export async function searchAssets(query: string, sources: Sources): Promise<AssetMatch[]> {
  const params = new URLSearchParams({ q: query, quotesCount: "12", newsCount: "0" })
  const { quotes = [] } = await getJson<{ quotes?: YahooQuote[] }>(
    sources,
    `https://query1.finance.yahoo.com/v1/finance/search?${params}`,
    { "User-Agent": "Mozilla/5.0" },
  )
  return quotes
    .flatMap((q): AssetMatch[] => {
      const name = q.longname ?? q.shortname ?? q.symbol
      if (q.quoteType === "CRYPTOCURRENCY") {
        const symbol = q.symbol.endsWith("-USD") && assetSymbol("crypto", q.symbol.slice(0, -4))
        return symbol ? [{ symbol, name: name.replace(/ USD$/, ""), kind: "crypto" }] : []
      }
      // ETFs fuera (CONTEXT.md). Un punto es otro mercado: Yahoo escribe la clase con guion.
      if (q.quoteType !== "EQUITY" || !US_EXCHANGES.has(q.exchange ?? "")) return []
      const symbol = !q.symbol.includes(".") && assetSymbol("stock", q.symbol)
      return symbol ? [{ symbol, name, kind: "stock" }] : []
    })
    .slice(0, 6)
}

// Precio de ahora y cambio del día. Lo que una fuente no trae, no vuelve.
export async function dayQuotes(
  assets: Pick<Asset, "symbol" | "kind">[],
  sources: Sources,
): Promise<AssetQuote[]> {
  type Snapshot = { latestTrade?: { p: number }; prevDailyBar?: { c: number } }
  const stocks = assets.filter((a) => a.kind === "stock").map((a) => a.symbol)
  const fromStocks = async (): Promise<AssetQuote[]> => {
    if (!stocks.length) return []
    const params = new URLSearchParams({ symbols: stocks.join(","), feed: "iex" })
    const found = await getJson<Record<string, Snapshot | undefined>>(
      sources,
      `${ALPACA}/v2/stocks/snapshots?${params}`,
      alpacaHeaders(sources),
    )
    return stocks.flatMap((symbol): AssetQuote[] => {
      const price = found[symbol]?.latestTrade?.p
      const before = found[symbol]?.prevDailyBar?.c
      if (!price || !before) return []
      return [{ symbol, kind: "stock", price, change: (price / before - 1) * 100 }]
    })
  }
  const fromCrypto = async ({ symbol }: Pick<Asset, "symbol">): Promise<AssetQuote[]> => {
    if (symbol === "USDT" || symbol === "USDC")
      return [{ symbol, kind: "crypto", price: 1, change: 0 }]
    const day = await getJson<{ lastPrice: string; priceChangePercent: string }>(
      sources,
      `${BINANCE}/24hr?symbol=${encodeURIComponent(symbol)}USDT`,
    )
    const price = positive(day.lastPrice, "Binance")
    return [{ symbol, kind: "crypto", price, change: Number(day.priceChangePercent) }]
  }
  const results = await Promise.allSettled([
    fromStocks(),
    ...assets.filter((a) => a.kind === "crypto").map(fromCrypto),
  ])
  return results.flatMap((r) => (r.status === "fulfilled" ? r.value : []))
}

// Dos años: el promedio de 200 días necesita casi uno antes del que se dibuja.
const SERIES_DAYS = 730

// Series públicas de FRED (Reserva Federal de St. Louis), sin key: cierres, con un día o más de atraso.
const FRED = {
  sp500: "SP500",
  nasdaq: "NASDAQCOM",
  nikkei: "NIKKEI225",
  oil: "DCOILWTICO",
  vix: "VIXCLS",
  bond: "DGS10",
  // El dólar contra las monedas de los socios comerciales de EE. UU., no contra una sola.
  dollar: "DTWEXBGS",
} as const

async function fredSeries(id: keyof typeof FRED, from: string, sources: Sources) {
  const params = new URLSearchParams({ id: FRED[id], cosd: from })
  const response = await get(
    sources,
    `https://fred.stlouisfed.org/graph/fredgraph.csv?${params}`,
  )
  const points = (await response.text()).split("\n").flatMap((line): [string, number][] => {
    const [day, text = ""] = line.trim().split(",")
    const value = Number(text)
    // Los festivos vienen vacíos o con un punto. Un rendimiento puede ser cero o negativo.
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || text === "" || Number.isNaN(value)) return []
    return [[day, value]]
  })
  return { id, points }
}

// La última vela es la de hoy (UTC), todavía abierta: su cierre es el precio de ahora.
async function btcSeries(sources: Sources) {
  const candles = await getJson<[openTime: number, ...prices: string[]][]>(
    sources,
    `https://data-api.binance.vision/api/v3/klines?symbol=BTCUSDT&interval=1d&limit=${SERIES_DAYS}`,
  )
  const points = candles.map((c): [string, number] => [
    new Date(c[0]).toISOString().slice(0, 10),
    positive(c[4], "Binance"),
  ])
  return { id: "btc" as const, points }
}

// El mercado general. La serie que no llega, o llega vacía, no vuelve.
export async function marketSeries(now: Date, sources: Sources): Promise<MarketSeries[]> {
  const from = new Date(now.getTime() - SERIES_DAYS * DAY).toISOString().slice(0, 10)
  const results = await Promise.allSettled([
    fredSeries("sp500", from, sources),
    fredSeries("nasdaq", from, sources),
    fredSeries("nikkei", from, sources),
    btcSeries(sources),
    fredSeries("oil", from, sources),
    fredSeries("vix", from, sources),
    fredSeries("bond", from, sources),
    fredSeries("dollar", from, sources),
  ])
  return results.flatMap((r) =>
    r.status === "fulfilled" && r.value.points.length > 0 ? [r.value] : [],
  )
}
