import assert from "node:assert/strict"
import type { Company } from "@/core/types/database"
import { annualSeries, appraise } from "@/investments/valuation"
import apple from "./fixtures/aapl-companyfacts.json" with { type: "json" }
import { createMarketHandler, type MarketAsset, type MarketDeps } from "./handler.ts"

// Los bordes son falsos: la base del usuario, Alpaca, Binance y la SEC. Los precios son
// inventados; las formas de respuesta son las de la documentación de cada API. Los resultados de Apple
// (`fixtures/`) son los reales de SEC EDGAR, recortados a las etiquetas que se leen.

// Ya es el 11 en UTC, pero sigue siendo el 10 en Bogotá y en Nueva York.
const NOW = new Date("2026-03-11T02:00:00.000Z")

// Por defecto con los resultados anuales al día: sólo los tests de la empresa los piden.
const stock = (
  id: string,
  symbol: string,
  price_at: string | null = null,
  company_at: string | null = NOW.toISOString(),
): MarketAsset => ({
  id,
  symbol,
  name: `${symbol} Inc.`,
  kind: "stock",
  price_at,
  company_at,
})

const coin = (id: string, symbol: string, price_at: string | null = null): MarketAsset => ({
  id,
  symbol,
  name: symbol,
  kind: "crypto",
  price_at,
  company_at: null,
})

const PRICES: Record<string, number> = { AAPL: 150, "BRK.B": 400, NVDA: 120, BTCUSDT: 50_000 }
const SPLITS: Record<string, object> = {
  AAPL: {
    forward_splits: [
      { symbol: "AAPL", ex_date: "2020-08-31", old_rate: 1, new_rate: 4 },
      // Anunciado y todavía sin regir.
      { symbol: "AAPL", ex_date: "2026-03-11", old_rate: 1, new_rate: 2 },
    ],
    reverse_splits: [{ symbol: "AAPL", ex_date: "2001-05-02", old_rate: 8, new_rate: 1 }],
  },
}

type Facts = Record<string, { units: Record<string, object[]> }>

// Los CIK de la SEC, y lo que responde por cada uno.
const CIKS: Record<string, number> = { AAPL: 320193 }
const FACTS: Record<string, Facts> = { AAPL: apple.facts["us-gaap"] }
const SIC: Record<string, string> = { AAPL: "3571" }

const DAY_MS = 86_400_000

// Un cierre mensual por mes desde 2016, distinto en cada uno para saber cuál se tomó.
const BARS = Array.from({ length: 12 * 11 }, (_, i) => {
  const month = new Date(Date.UTC(2016, i, 1))
  return { t: month.toISOString(), c: month.getUTCFullYear() * 100 + month.getUTCMonth() + 1 }
})

function world({
  assets = [] as MarketAsset[],
  // Lo que está caído: un pedazo de URL.
  down = [] as string[],
  // Empresas de la SEC además de Apple, por símbolo como lo escribe la SEC.
  companies = {} as Record<string, { facts: Facts | null; sic: string }>,
  secUserAgent = "octa-test contacto@example.com",
} = {}) {
  const opened: string[] = []
  const requests: Request[] = []
  const saved: Record<string, unknown> = {}

  const ciks = {
    ...CIKS,
    ...Object.fromEntries(Object.keys(companies).map((symbol, i) => [symbol, i + 1])),
  }
  const bySymbol = (cik: string) =>
    Object.keys(ciks).find((symbol) => `CIK${String(ciks[symbol]).padStart(10, "0")}.json` === cik)!

  const sec = (url: URL) => {
    if (url.pathname === "/files/company_tickers.json")
      return Response.json(
        Object.fromEntries(
          Object.entries(ciks).map(([ticker, cik_str], i) => [
            i,
            { cik_str, ticker, title: ticker },
          ]),
        ),
      )
    const symbol = bySymbol(url.pathname.split("/").at(-1)!)
    if (url.pathname.startsWith("/submissions/"))
      return Response.json({ sic: companies[symbol]?.sic ?? SIC[symbol] })
    const gaap = symbol in companies ? companies[symbol].facts : FACTS[symbol]
    return gaap
      ? Response.json({ facts: { "us-gaap": gaap } })
      : new Response("<Error><Code>NoSuchKey</Code></Error>", { status: 404 })
  }

  const answer = (url: URL) => {
    if (url.host.endsWith("sec.gov")) return sec(url)
    if (url.pathname === "/v2/stocks/bars") {
      const symbol = url.searchParams.get("symbols")!
      // En dos páginas: la API puede cortar antes de `limit`.
      const second = url.searchParams.get("page_token") === "p2"
      return Response.json({
        bars: { [symbol]: second ? BARS.slice(60) : BARS.slice(0, 60) },
        next_page_token: second ? null : "p2",
      })
    }
    if (url.host === "fred.stlouisfed.org")
      return new Response("observation_date,X\n2026-03-06,10.5\n2026-03-09,\n2026-03-10,.\n")
    // Lo más nuevo primero.
    if (url.host === "api.alternative.me")
      return Response.json({
        data: [
          { value: "19", value_classification: "Extreme Fear", timestamp: "1773187200" },
          { value: "30", value_classification: "Fear", timestamp: "1773100800" },
        ],
      })
    if (url.pathname.endsWith("/klines"))
      return Response.json([[Date.parse("2026-03-11"), "1", "2", "3", "50000.5", "9"]])
    if (url.host === "data-api.binance.vision") {
      const pair = url.searchParams.get("symbol")!
      return PRICES[pair]
        ? Response.json({ symbol: pair, price: String(PRICES[pair]) })
        : Response.json({ code: -1121, msg: "Invalid symbol." }, { status: 400 })
    }
    const symbol = url.searchParams.get("symbols") ?? url.pathname.split("/")[3]
    if (url.pathname.endsWith("/trades/latest"))
      return PRICES[symbol]
        ? Response.json({ symbol, trade: { p: PRICES[symbol], t: NOW.toISOString() } })
        : Response.json({ message: "no trade found" }, { status: 404 })
    if (url.pathname === "/v1/corporate-actions") {
      // NVDA llega en dos páginas: la API puede cortar antes de `limit`.
      if (symbol === "NVDA") {
        const second = url.searchParams.get("page_token") === "p2"
        const split = second
          ? { ex_date: "2024-06-10", old_rate: 1, new_rate: 10 }
          : { ex_date: "2021-07-20", old_rate: 1, new_rate: 4 }
        return Response.json({
          corporate_actions: { forward_splits: [{ symbol, ...split }] },
          next_page_token: second ? null : "p2",
        })
      }
      return Response.json({ corporate_actions: SPLITS[symbol] ?? {}, next_page_token: null })
    }
    return new Response(null, { status: 404 })
  }

  const deps: MarketDeps = {
    verifyToken: async (jwt) => (jwt === "good" ? { userId: "u1" } : null),
    openSession: (jwt) => {
      opened.push(jwt)
      return {
        load: async () => assets,
        saveAsset: async (id, values) => void (saved[id] = values),
      }
    },
    fetch: async (input, init) => {
      const request = new Request(input, init)
      requests.push(request)
      if (down.some((part) => request.url.includes(part)))
        return new Response(null, { status: 500 })
      return answer(new URL(request.url))
    },
    alpaca: { key: "key-id", secret: "secret-key" },
    secUserAgent,
    now: () => NOW,
  }
  // `reply` suplanta a las fuentes en una prueba que no usa las de arriba.
  const call = (
    jwt?: string,
    body: unknown = { force: false },
    reply?: (request: Request) => Response,
  ) =>
    createMarketHandler(
      reply
        ? {
            ...deps,
            fetch: async (i, init) => (await deps.fetch(i, init), reply(new Request(i, init))),
          }
        : deps,
    )(
      new Request("https://project.supabase.co/functions/v1/market", {
        method: "POST",
        headers: jwt ? { authorization: `Bearer ${jwt}` } : {},
        body: JSON.stringify(body),
      }),
    )
  return { call, opened, requests, saved }
}

Deno.test("market: exige un JWT válido y sin él no toca la base ni las fuentes", async () => {
  const { call, opened, requests } = world({ assets: [stock("a", "AAPL")] })
  for (const jwt of [undefined, "forged"]) {
    const response = await call(jwt)
    assert.equal(response.status, 401, `jwt=${jwt}`)
  }
  assert.deepEqual([opened, requests], [[], []])
})

Deno.test("market: guarda precio y splits de una acción, con fuente y hora", async () => {
  const { call, saved } = world({ assets: [stock("a", "AAPL")] })

  const response = await call("good")

  assert.deepEqual(await response.json(), { updated: 1, failed: [] })
  assert.deepEqual(saved, {
    a: {
      price: 150,
      price_currency: "USD",
      price_source: "Alpaca",
      price_at: NOW.toISOString(),
      splits: [
        { day: "2001-05-02", ratio: 0.125 },
        { day: "2020-08-31", ratio: 4 },
      ],
    },
  })
})

Deno.test("market: a Alpaca le pide toda la historia de splits con la key del servidor", async () => {
  const { call, requests, saved } = world({ assets: [stock("b", "BRK-B")] })

  const response = await call("good")

  // Alpaca escribe la clase con punto.
  assert.equal((saved.b as { price: number }).price, 400)
  const splits = new URL(requests.find((r) => r.url.includes("corporate-actions"))!.url)
  assert.equal(splits.searchParams.get("symbols"), "BRK.B")
  assert.equal(splits.searchParams.get("types"), "forward_split,reverse_split")
  // Sin fechas, Alpaca responde sólo lo de hoy.
  assert.ok(splits.searchParams.get("start")! <= "2000-01-01")
  assert.ok(splits.searchParams.get("end")! >= "2026-03-10")
  for (const request of requests) {
    assert.equal(request.headers.get("APCA-API-KEY-ID"), "key-id")
    assert.equal(request.headers.get("APCA-API-SECRET-KEY"), "secret-key")
  }
  assert.doesNotMatch(await response.text(), /key-id|secret-key/)
})

Deno.test("market: una crypto sale de Binance, sin la key de Alpaca; USDT y USDC valen 1", async () => {
  const { call, saved, requests } = world({ assets: [coin("c", "BTC"), coin("u", "USDT")] })

  await call("good")

  const price_at = NOW.toISOString()
  assert.deepEqual(
    [saved.c, saved.u],
    [
      { price: 50_000, price_currency: "USDT", price_source: "Binance", price_at },
      { price: 1, price_currency: "USD", price_source: "1:1 con USD", price_at },
    ],
  )
  assert.equal(requests.length, 1)
  assert.equal(requests[0].headers.get("APCA-API-KEY-ID"), null)
})

const ago = (minutes: number) => new Date(NOW.getTime() - minutes * 60_000).toISOString()

Deno.test("market: actualiza sólo lo que tiene más de 15 minutos; con force, todo", async () => {
  const assets = [stock("fresh", "AAPL", ago(15)), coin("old", "BTC", ago(16))]

  const soft = world({ assets })
  await soft.call("good", { force: false })
  assert.deepEqual(Object.keys(soft.saved), ["old"])

  const forced = world({ assets })
  await forced.call("good", { force: true })
  assert.deepEqual(Object.keys(forced.saved).toSorted(), ["fresh", "old"])
})

Deno.test("market: si una fuente falla no pisa el dato anterior, actualiza el resto y lo nombra", async () => {
  const { call, saved } = world({
    assets: [
      stock("a", "AAPL"),
      stock("b", "BRK-B"),
      stock("z", "ZZZZ"),
      coin("x", "NOPE"),
      coin("c", "BTC"),
    ],
    // El precio de AAPL responde, sus splits no: guardar el precio solo daría un valor falso.
    down: ["corporate-actions?symbols=AAPL"],
  })

  const response = await call("good")

  assert.equal(response.status, 200)
  assert.deepEqual(await response.json(), {
    updated: 2,
    failed: ["AAPL Inc.", "ZZZZ Inc.", "NOPE"],
  })
  assert.deepEqual(Object.keys(saved).toSorted(), ["b", "c"])
})

Deno.test("market: responde el preflight del navegador sin JWT", async () => {
  const response = await createMarketHandler({} as MarketDeps)(
    new Request("https://project.supabase.co/functions/v1/market", { method: "OPTIONS" }),
  )
  assert.equal(response.status, 204)
  assert.match(response.headers.get("access-control-allow-headers")!, /authorization/)
})

Deno.test("market: junta todas las páginas de splits", async () => {
  // La valoración ajusta la historia por acción con ellos (ticket 06): uno de menos la rompe entera.
  const { call, saved } = world({ assets: [stock("n", "NVDA")] })

  await call("good")

  assert.deepEqual((saved.n as { splits: unknown }).splits, [
    { day: "2021-07-20", ratio: 4 },
    { day: "2024-06-10", ratio: 10 },
  ])
})

const SPLIT_4_1 = [{ day: "2020-08-31", ratio: 4 }]
const companyOf = (saved: Record<string, unknown>, id: string) =>
  (saved[id] as { company: Company }).company
const cents = (values: (number | null)[]) => values.map((v) => v && Number(v.toFixed(2)))

Deno.test("market: los resultados de Apple, ajustados por split, no saltan", async () => {
  const { call, saved } = world({ assets: [stock("a", "AAPL", null, null)] })

  const response = await call("good")

  assert.deepEqual(await response.json(), { updated: 2, failed: [] })
  const company = companyOf(saved, "a")
  assert.equal(company.source, "SEC EDGAR")
  assert.equal(company.fetched_at, NOW.toISOString())
  assert.equal(company.sic, "3571")

  // Sin ajustar, el último 10-K de cada año salta de 9,21 (FY2017) a 2,98 (FY2018).
  const series = annualSeries(company, SPLIT_4_1)
  assert.deepEqual(
    series.map((y) => Number(y.end.slice(0, 4))),
    [2014, 2015, 2016, 2017, 2018, 2019, 2020, 2021, 2022, 2023, 2024, 2025, 2026],
  )
  assert.deepEqual(
    cents(series.map((y) => y.eps)),
    [1.61, 2.31, 2.08, 2.3, 2.98, 2.97, 3.28, 5.61, 6.11, 6.13, 6.08, 7.46, 8.98],
  )
  assert.deepEqual(
    cents(series.map((y) => y.fcf)),
    [2.05, 3.02, 2.43, 2.46, 3.21, 3.17, 4.19, 5.51, 6.83, 6.3, 7.06, 6.58, 9.24],
  )
  // Apple cierra a fines de septiembre: el cierre es el de ese mes, también ajustado.
  assert.deepEqual(
    series.slice(0, 4).map((y) => y.close),
    [null, null, 201609 / 4, 201709 / 4],
  )
  assert.equal(series.at(-1)!.close, 202609)

  // A un precio inventado de 100: falla el balance (1,02) y el múltiplo (P/E × P/B ≈ 175).
  const { graham } = appraise({ price: 100, splits: SPLIT_4_1, company })!
  assert.deepEqual(
    graham.map((c) => c.pass),
    [true, true, false, true, false],
  )
  assert.deepEqual(cents(graham.slice(0, 3).map((c) => c.value)), [10, 1.73, 1.02])
  assert.equal(Math.round(graham[4].value!), 175)
})

const isSec = (request: Request) => new URL(request.url).host.endsWith("sec.gov")
const bars = (requests: Request[]) => requests.filter((r) => r.url.includes("/v2/stocks/bars"))

Deno.test("market: a la SEC le manda el contacto del secreto; sin él no le pide nada", async () => {
  const named = world({ assets: [stock("a", "AAPL", null, null)] })
  await named.call("good")
  const toSec = named.requests.filter(isSec)
  assert.equal(toSec.length, 3)
  for (const request of toSec) {
    assert.equal(request.headers.get("user-agent"), "octa-test contacto@example.com")
    assert.equal(request.headers.get("APCA-API-KEY-ID"), null)
  }

  const unnamed = world({ assets: [stock("a", "AAPL", null, null)], secUserAgent: "" })
  const response = await unnamed.call("good")
  assert.deepEqual(await response.json(), { updated: 1, failed: ["resultados de AAPL Inc."] })
  assert.deepEqual(unnamed.requests.filter(isSec), [])
  assert.ok(!("company" in (unnamed.saved.a as object)))
})

Deno.test("market: los resultados se piden cada 7 días, el botón no los adelanta", async () => {
  const days = (n: number) => ago(n * 24 * 60)
  for (const [company_at, asked] of [
    [null, true],
    [days(8), true],
    [days(6), false],
  ] as const) {
    const { call, requests } = world({
      assets: [stock("a", "AAPL", ago(1), company_at), coin("c", "BTC")],
    })
    await call("good", { force: true })
    assert.equal(requests.some(isSec), asked, `company_at=${company_at}`)
  }
})

// Un 10-K mínimo, con cifras inventadas: un renglón por año fiscal.
const tenK = (ends: string[], val: number, form = "10-K") => ({
  USD: ends.map((end) => ({
    start: new Date(Date.parse(end) - 364 * 86_400_000).toISOString().slice(0, 10),
    end,
    val,
    form,
    filed: "2026-02-01",
  })),
})

Deno.test("market: sin 10-K la empresa queda sin datos", async () => {
  const { call, saved, requests } = world({
    assets: [
      // Presenta 20-F, no está en la SEC, o la SEC no tiene sus cifras.
      stock("arm", "ARM", ago(1), null),
      stock("etf", "ZZZZ", ago(1), null),
      stock("new", "BRK-B", ago(1), null),
    ],
    companies: {
      ARM: { facts: { NetIncomeLoss: { units: tenK(["2025-03-31"], 5, "20-F") } }, sic: "3674" },
      "BRK-B": { facts: null, sic: "6331" },
    },
  })

  const response = await call("good")

  assert.deepEqual((await response.json()).failed, [])
  for (const id of ["arm", "etf", "new"]) {
    const { sic, years } = companyOf(saved, id)
    assert.deepEqual([sic, years], [null, []], id)
  }
  assert.deepEqual(bars(requests), [])
})

Deno.test("market: el símbolo con punto se busca en la SEC con guion", async () => {
  const { call, saved } = world({
    assets: [stock("b", "BRK.B", ago(1), null)],
    companies: {
      "BRK-B": {
        facts: { NetIncomeLoss: { units: tenK(["2025-12-31"], 5) } },
        sic: "6331",
      },
    },
  })

  await call("good")

  assert.equal(companyOf(saved, "b").sic, "6331")
})

Deno.test("market: el cierre fiscal es el del mes que el año casi completa", async () => {
  // Adobe puede cerrar a principios de diciembre y NVIDIA a fines de enero.
  const { call, saved } = world({
    assets: [stock("x", "ADBE", ago(1), null)],
    companies: {
      ADBE: {
        facts: {
          NetIncomeLoss: { units: tenK(["2016-12-02", "2018-01-28", "2018-12-30"], 5) },
        },
        sic: "7372",
      },
    },
  })

  await call("good")

  assert.deepEqual(
    companyOf(saved, "x").years.map((y) => y.close?.month),
    ["2016-11", "2018-01", "2018-12"],
  )
})

Deno.test("market: sin acciones diluidas las deduce de la EPS, y sin capex no hay caja libre", async () => {
  const perShare = (ends: string[], val: number) => ({ "USD/shares": tenK(ends, val).USD })
  const ends = ["2024-12-31", "2025-12-31"]
  const { call, saved } = world({
    assets: [stock("g", "GOOG", ago(1), null)],
    companies: {
      GOOG: {
        facts: {
          NetIncomeLoss: { units: tenK(ends, 1000) },
          EarningsPerShareDiluted: { units: perShare(ends, 20) },
          NetCashProvidedByUsedInOperatingActivities: { units: tenK(ends, 900) },
          PaymentsToAcquirePropertyPlantAndEquipment: { units: tenK(["2025-12-31"], 100) },
          PaymentsOfDividends: { units: tenK(["2025-12-31"], 150) },
        },
        sic: "7370",
      },
    },
  })

  await call("good")

  // 1.000 ÷ 20 = 50 acciones.
  const [before, last] = annualSeries(companyOf(saved, "g"), [])
  assert.deepEqual([before.fcf, before.paysDividend, before.dividend], [null, false, null])
  assert.deepEqual([last.fcf, last.paysDividend, last.dividend], [16, true, 3])
})

Deno.test("market: si fallan la SEC o los cierres, no pisa los resultados y lo nombra", async () => {
  for (const down of ["company_tickers", "companyfacts", "submissions", "/v2/stocks/bars"]) {
    const { call, saved } = world({
      assets: [stock("a", "AAPL", ago(1), null)],
      down: [down],
    })

    const response = await call("good")

    assert.deepEqual(
      await response.json(),
      { updated: 0, failed: ["resultados de AAPL Inc."] },
      down,
    )
    assert.deepEqual(saved, {}, down)
  }
})

Deno.test("market: el buscador deja sólo acciones de EE. UU. y crypto, como las guarda octa", async () => {
  const { call } = world()
  const quotes = [
    { symbol: "BRK-B", quoteType: "EQUITY", exchange: "NYQ", longname: "Berkshire" },
    { symbol: "SPY", quoteType: "ETF", exchange: "PCX", longname: "SPDR" },
    { symbol: "VOD.L", quoteType: "EQUITY", exchange: "LSE", longname: "Vodafone" },
    { symbol: "BTC-USD", quoteType: "CRYPTOCURRENCY", shortname: "Bitcoin USD" },
    { symbol: "BTC-EUR", quoteType: "CRYPTOCURRENCY", shortname: "Bitcoin EUR" },
  ]

  const response = await call("good", { search: "b" }, () => Response.json({ quotes }))

  assert.deepEqual(await response.json(), [
    { symbol: "BRK.B", name: "Berkshire", kind: "stock" },
    { symbol: "BTC", name: "Bitcoin", kind: "crypto" },
  ])
})

Deno.test("market: cotiza con el cambio del día y omite lo que no llega o no es un símbolo", async () => {
  const { call, requests } = world()
  // La misma respuesta para todo: Binance no la entiende y esa moneda se omite.
  const snapshots = () =>
    Response.json({ AAPL: { latestTrade: { p: 110 }, prevDailyBar: { c: 100 } } })
  const quotes = [
    { symbol: "AAPL", kind: "stock" },
    { symbol: "BTC", kind: "crypto" },
    { symbol: "A&feed=sip", kind: "stock" },
  ]

  const response = await call("good", { quotes }, snapshots)

  const [first, ...rest] = await response.json()
  assert.deepEqual(
    [first.symbol, first.price, Math.round(first.change), rest],
    ["AAPL", 110, 10, []],
  )
  assert.ok(requests.every((r) => !r.url.includes("sip")))
})

Deno.test("market: la mayor caída junta todas las páginas y no toca la base", async () => {
  const { call, requests, saved } = world()
  const first = Date.parse("2017-08-17")
  // 1.500 días: hacen falta dos pedidos. Sube a 200, cae a 50 en el segundo y se recupera.
  const candles = (request: Request) => {
    const start = Number(new URL(request.url).searchParams.get("startTime"))
    const from = Math.max(0, (start - first) / DAY_MS)
    return Response.json(
      Array.from({ length: Math.min(1000, 1500 - from) }, (_, i) => {
        const close = from + i === 900 ? "200" : from + i === 1100 ? "50" : "100"
        return [first + (from + i) * DAY_MS, "1", "1", "1", close]
      }),
    )
  }
  const ask = async (symbol: string, kind: string, reply?: typeof candles) =>
    await (await call("good", { drawdown: { symbol, kind } }, reply)).json()

  // Las velas son diarias: 900 y 1.100 días después de la primera.
  assert.deepEqual(await ask("BTC", "crypto", candles), [
    { drop: 75, from: "2020-02-03", to: "2020-08-21", since: "2017-08-17" },
  ])
  assert.deepEqual(await ask("USDT", "crypto"), [])

  // Los cierres de prueba sólo suben.
  const [found] = await ask("AAPL", "stock")
  assert.deepEqual([found.drop, found.since], [0, "2016-01-01"])
  const [daily] = bars(requests)
  assert.ok(daily.url.includes("timeframe=1Day") && daily.url.includes("adjustment=split"))
  assert.deepEqual(saved, {})
})

Deno.test("market: si falla la historia lo dice en vez de dar una caída a medias", async () => {
  const { call } = world({ down: ["klines"] })
  assert.equal((await call("good", { drawdown: { symbol: "BTC", kind: "crypto" } })).status, 502)
})

Deno.test("market: la deuda es el total o la suma de sus partes, y las acciones en millones se corrigen", async () => {
  const ends = ["2024-12-31", "2025-12-31"]
  const usd = (val: number) => ({ units: tenK(ends, val) })
  const { call, saved } = world({
    assets: [stock("a", "TOTAL", ago(1), null), stock("b", "PARTS", ago(1), null)],
    companies: {
      TOTAL: {
        facts: {
          NetIncomeLoss: usd(8_000_000_000),
          EarningsPerShareDiluted: { units: { "USD/shares": tenK(ends, 10).USD } },
          // McDonald's presenta 716,4 por 716,4 millones.
          WeightedAverageNumberOfDilutedSharesOutstanding: {
            units: { shares: tenK(ends, 800).USD },
          },
          LongTermDebt: usd(90),
          LongTermDebtNoncurrent: usd(70),
        },
        sic: "5812",
      },
      PARTS: {
        facts: {
          NetIncomeLoss: usd(1),
          LongTermDebtNoncurrent: usd(70),
          LongTermDebtCurrent: usd(5),
        },
        sic: "5812",
      },
    },
  })

  await call("good")

  const last = (id: string) => companyOf(saved, id).years.at(-1)!
  assert.deepEqual([last("a").debt, last("a").shares!.val], [90, 800_000_000])
  assert.equal(last("b").debt, 75)
})

Deno.test("market: el mercado general trae un cierre por día y omite la serie que falla", async () => {
  const { call, requests, saved } = world({ down: ["id=VIXCLS"] })
  const response = await call("good", { series: "general" })

  const points = [["2026-03-06", 10.5]]
  assert.deepEqual(await response.json(), [
    { id: "sp500", points },
    { id: "nasdaq", points },
    { id: "nikkei", points },
    { id: "gold", points: [["2026-03-11", 50_000.5]] },
    { id: "oil", points },
    { id: "bond", points },
    { id: "dollar", points },
  ])
  // Sin key y sin tocar la base.
  assert.deepEqual(saved, {})
  for (const request of requests) assert.equal(request.headers.get("APCA-API-KEY-ID"), null)
})

Deno.test("market: sectores y cripto son vistas aparte; la codicia va del día más viejo al más nuevo", async () => {
  const sectors = world()
  const found: { id: string }[] = await (await sectors.call("good", { series: "sectors" })).json()
  assert.equal(found.length, 14)
  assert.ok(sectors.requests.some((r) => r.url.includes("id=NASDAQNQUSB4010&")))

  const crypto = world()
  const [greed, ...coins] = await (await crypto.call("good", { series: "crypto" })).json()
  assert.deepEqual(greed.points, [
    ["2026-03-10", 30],
    ["2026-03-11", 19],
  ])
  assert.deepEqual(
    coins.map((c: { id: string }) => c.id),
    ["btc", "eth", "sol"],
  )
})

Deno.test("market: una serie larga de Binance se pide por partes, sin repetir ni saltar un día", async () => {
  const today = Date.UTC(2026, 2, 11)
  const { call } = world()
  const candles = (request: Request) => {
    const url = new URL(request.url)
    if (!url.host.includes("binance")) return new Response("", { status: 503 })
    const start = Number(url.searchParams.get("startTime"))
    const days = Math.min(1000, Math.floor((today - start) / DAY_MS) + 1)
    return Response.json(
      Array.from({ length: days }, (_, i) => [start + i * DAY_MS, "1", "1", "1", "1"]),
    )
  }
  const [btc] = await (await call("good", { series: "crypto" }, candles)).json()
  const days = btc.points.map(([day]: [string, number]) => Date.parse(day))
  assert.equal(days.at(-1), today)
  assert.ok(days.length > 2000)
  assert.ok(days.every((day: number, i: number) => i === 0 || day - days[i - 1] === DAY_MS))
})
