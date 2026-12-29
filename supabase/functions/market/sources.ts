// Alpaca (acciones: último precio y splits, ticket 01) y Binance (crypto). Cada función devuelve el
// dato completo o tira: nunca un precio sin sus splits.
import type { Asset, Split } from "@/core/types/database"

export type Quote = Pick<Asset, "price" | "price_currency" | "price_source"> & { splits?: Split[] }

export type Sources = { fetch: typeof fetch; alpaca: { key: string; secret: string } }

const ALPACA = "https://data.alpaca.markets"
const DAY = 86_400_000

// YYYY-MM-DD del instante en esa zona horaria.
export const dayIn = (timeZone: string, date: Date) =>
  new Intl.DateTimeFormat("en-CA", { timeZone }).format(date)

async function getJson<T>(sources: Sources, url: string, headers?: HeadersInit): Promise<T> {
  const response = await sources.fetch(url, { headers, signal: AbortSignal.timeout(10_000) })
  // Sólo el host: la URL y el cuerpo no hacen falta para saber qué falló.
  if (!response.ok) throw new Error(`${new URL(url).host} respondió ${response.status}`)
  return await response.json()
}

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
const BINANCE = "https://data-api.binance.vision/api/v3/ticker/price"

export async function cryptoQuote(symbol: string, sources: Sources): Promise<Quote> {
  // Contadas 1:1 como USD (spec): contra USDT no hay par que consultar.
  if (symbol === "USDT" || symbol === "USDC")
    return { price: 1, price_currency: "USD", price_source: "1:1 con USD" }
  const latest = await getJson<{ price: string }>(
    sources,
    `${BINANCE}?symbol=${encodeURIComponent(symbol)}USDT`,
  )
  return {
    price: positive(latest.price, "Binance"),
    price_currency: "USDT",
    price_source: "Binance",
  }
}
