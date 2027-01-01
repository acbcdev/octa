// Alpaca (acciones: último precio y splits, ticket 01) y Binance (crypto). Cada función devuelve el
// dato completo o tira: nunca un precio sin sus splits.
import type {
  AssetMatch,
  AssetQuote,
  Drawdown,
  MarketGroup,
  MarketSeries,
} from "@/core/store/types"
import type { Asset, Split } from "@/core/types/database"
import { assetSymbol } from "@/investments/import"
import { deepestDrop, type Close } from "@/investments/risk"

export type Quote = Pick<Asset, "price" | "price_currency" | "price_source"> & { splits?: Split[] }

export type Sources = { fetch: typeof fetch; alpaca: { key: string; secret: string } }

const ALPACA = "https://data.alpaca.markets"
const DAY = 86_400_000

const utcDay = (ms: number) => new Date(ms).toISOString().slice(0, 10)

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
  const closes = await stockCloses(symbol, { timeframe: "1Month", adjustment: "raw" }, sources)
  return new Map(closes.map(([day, close]) => [day.slice(0, 7), close]))
}

const SINCE = "2016-01-01"

async function stockCloses(
  symbol: string,
  options: { timeframe: "1Month" | "1Day"; adjustment: "raw" | "split" },
  sources: Sources,
): Promise<Close[]> {
  type Bars = { bars: Record<string, { t: string; c: number }[] | undefined> }
  const ticker = alpacaTicker(symbol)
  const range = new URLSearchParams({
    symbols: ticker,
    ...options,
    start: SINCE,
    limit: "10000",
  })
  const closes: Close[] = []
  for (;;) {
    const page = await getJson<Bars & { next_page_token: string | null }>(
      sources,
      `${ALPACA}/v2/stocks/bars?${range}`,
      alpacaHeaders(sources),
    )
    for (const bar of page.bars[ticker] ?? []) closes.push([bar.t.slice(0, 10), bar.c])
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
const BINANCE_API = "https://data-api.binance.vision/api/v3"
const BINANCE = `${BINANCE_API}/ticker`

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

const STABLE = new Set(["USDT", "USDC"])
// Binance da hasta 1.000 velas por pedido.
const CANDLES = 1000

// Un cierre por día. La última vela es la de hoy (UTC), todavía abierta: su cierre es el precio de ahora.
async function cryptoCloses(pair: string, from: string, sources: Sources): Promise<Close[]> {
  const closes: Close[] = []
  let start = Date.parse(from)
  for (;;) {
    const page = await getJson<[openTime: number, ...prices: string[]][]>(
      sources,
      `${BINANCE_API}/klines?symbol=${encodeURIComponent(pair)}&interval=1d&limit=${CANDLES}&startTime=${start}`,
    )
    for (const candle of page) closes.push([utcDay(candle[0]), positive(candle[4], "Binance")])
    if (page.length < CANDLES) return closes
    start = page.at(-1)![0] + DAY
  }
}

// La mayor caída por cierres diarios, desde 2016 o desde que cotiza. No se guarda: se pide al abrir el
// Activo.
export async function assetDrawdown(
  { symbol, kind }: Pick<Asset, "symbol" | "kind">,
  sources: Sources,
): Promise<Drawdown | null> {
  if (kind === "stock")
    return deepestDrop(
      await stockCloses(symbol, { timeframe: "1Day", adjustment: "split" }, sources),
    )
  // Contadas 1:1 como USD: no hay par que mirar.
  return STABLE.has(symbol)
    ? null
    : deepestDrop(await cryptoCloses(`${symbol}USDT`, SINCE, sources))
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

// Seis años: se dibujan hasta cinco, y el máximo de cada día mira los doce meses anteriores.
const SERIES_DAYS = 2192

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
  // Sectores de la bolsa de EE. UU. (Nasdaq US Benchmark). El número es el código ICB del sector.
  tech: "NASDAQNQUSB10",
  chips: "NASDAQNQUSB10102010",
  telecom: "NASDAQNQUSB15",
  health: "NASDAQNQUSB20",
  financials: "NASDAQNQUSB30",
  realEstate: "NASDAQNQUSB35",
  discretionary: "NASDAQNQUSB40",
  autos: "NASDAQNQUSB4010",
  staples: "NASDAQNQUSB45",
  industrials: "NASDAQNQUSB50",
  materials: "NASDAQNQUSB55",
  energy: "NASDAQNQUSB60",
  utilities: "NASDAQNQUSB65",
} as const

async function fredSeries(id: keyof typeof FRED, from: string, sources: Sources) {
  const params = new URLSearchParams({ id: FRED[id], cosd: from })
  const response = await get(sources, `https://fred.stlouisfed.org/graph/fredgraph.csv?${params}`)
  const points = (await response.text()).split("\n").flatMap((line): [string, number][] => {
    const [day, text = ""] = line.trim().split(",")
    const value = Number(text)
    // Los festivos vienen vacíos o con un punto. Un rendimiento puede ser cero o negativo.
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || text === "" || Number.isNaN(value)) return []
    return [[day, value]]
  })
  return { id, points }
}

// El oro es PAXG: un token canjeable por una onza.
const PAIRS = { btc: "BTCUSDT", eth: "ETHUSDT", sol: "SOLUSDT", gold: "PAXGUSDT" } as const

async function binanceSeries(id: keyof typeof PAIRS, from: string, sources: Sources) {
  return { id, points: await cryptoCloses(PAIRS[id], from, sources) }
}

// Índice de miedo y codicia de cripto, de 0 a 100. Público, sin key; exige nombrar la fuente.
async function greedSeries(sources: Sources) {
  const { data } = await getJson<{ data: { value: string; timestamp: string }[] }>(
    sources,
    `https://api.alternative.me/fng/?limit=${SERIES_DAYS}`,
  )
  const points = data
    .map((d): [string, number] => [utcDay(Number(d.timestamp) * 1000), Number(d.value)])
    .toReversed()
  return { id: "greed" as const, points }
}

const GROUPS: Record<MarketGroup, MarketSeries["id"][]> = {
  general: ["sp500", "nasdaq", "nikkei", "gold", "oil", "vix", "bond", "dollar"],
  sectors: [
    "tech",
    "chips",
    "btc",
    "autos",
    "health",
    "financials",
    "energy",
    "industrials",
    "discretionary",
    "staples",
    "telecom",
    "realEstate",
    "materials",
    "utilities",
  ],
  crypto: ["greed", "btc", "eth", "sol"],
}

export const isMarketGroup = (group: unknown): group is MarketGroup =>
  typeof group === "string" && Object.hasOwn(GROUPS, group)

// El mercado general. La serie que no llega, o llega vacía, no vuelve.
export async function marketSeries(
  group: MarketGroup,
  now: Date,
  sources: Sources,
): Promise<MarketSeries[]> {
  const from = utcDay(now.getTime() - SERIES_DAYS * DAY)
  const results = await Promise.allSettled(
    GROUPS[group].map((id): Promise<MarketSeries> => {
      if (id === "greed") return greedSeries(sources)
      return id in PAIRS
        ? binanceSeries(id as keyof typeof PAIRS, from, sources)
        : fredSeries(id as keyof typeof FRED, from, sources)
    }),
  )
  return results.flatMap((r) =>
    r.status === "fulfilled" && r.value.points.length > 0 ? [r.value] : [],
  )
}
