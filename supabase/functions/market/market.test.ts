import assert from "node:assert/strict"
import { createMarketHandler, type MarketAsset, type MarketDeps } from "./handler.ts"

// Los bordes son falsos: la base del usuario, Alpaca, Binance y la TRM. Los precios son inventados;
// las formas de respuesta son las de la documentación de cada API.

// Ya es el 11 en UTC, pero sigue siendo el 10 en Bogotá y en Nueva York.
const NOW = new Date("2026-03-11T02:00:00.000Z")

const stock = (id: string, symbol: string, price_at: string | null = null): MarketAsset => ({
  id,
  symbol,
  name: `${symbol} Inc.`,
  kind: "stock",
  price_at,
})

const coin = (id: string, symbol: string, price_at: string | null = null): MarketAsset => ({
  id,
  symbol,
  name: symbol,
  kind: "crypto",
  price_at,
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

function world({
  assets = [] as MarketAsset[],
  trmAt = null as string | null,
  // Lo que está caído: un pedazo de URL, o "TRM".
  down = [] as string[],
} = {}) {
  const opened: string[] = []
  const requests: Request[] = []
  const saved: Record<string, unknown> = {}
  const rateDays: string[] = []

  const answer = (url: URL) => {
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
        load: async () => ({ assets, trmAt }),
        saveAsset: async (id, values) => void (saved[id] = values),
        saveTrm: async (values) => void (saved.trm = values),
      }
    },
    fetch: async (input, init) => {
      const request = new Request(input, init)
      requests.push(request)
      if (down.some((part) => request.url.includes(part))) return new Response(null, { status: 500 })
      return answer(new URL(request.url))
    },
    alpaca: { key: "key-id", secret: "secret-key" },
    rateOn: async (day) => {
      rateDays.push(day)
      if (down.includes("TRM")) throw new Error("datos.gov.co respondió 500")
      return 4000
    },
    now: () => NOW,
  }
  const call = (jwt?: string, body: unknown = { force: false }) =>
    createMarketHandler(deps)(
      new Request("https://project.supabase.co/functions/v1/market", {
        method: "POST",
        headers: jwt ? { authorization: `Bearer ${jwt}` } : {},
        body: JSON.stringify(body),
      }),
    )
  return { call, opened, requests, saved, rateDays }
}

Deno.test("market: exige un JWT válido y sin él no toca la base ni las fuentes", async () => {
  const { call, opened, requests } = world({ assets: [stock("a", "AAPL")] })
  for (const jwt of [undefined, "forged"]) {
    const response = await call(jwt)
    assert.equal(response.status, 401, `jwt=${jwt}`)
  }
  assert.deepEqual([opened, requests], [[], []])
})

Deno.test("market: guarda precio y splits de una acción, y la TRM, con fuente y hora", async () => {
  const { call, saved, rateDays } = world({ assets: [stock("a", "AAPL")] })

  const response = await call("good")

  assert.deepEqual(await response.json(), { updated: 2, failed: [] })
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
    trm: { rate: 4000, source: "datos.gov.co", fetched_at: NOW.toISOString() },
  })
  assert.deepEqual(rateDays, ["2026-03-10"])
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

  const soft = world({ assets, trmAt: ago(14) })
  await soft.call("good", { force: false })
  assert.deepEqual(Object.keys(soft.saved), ["old"])

  const stale = world({ assets: [], trmAt: ago(16) })
  const onlyTrm = world({ assets: [stock("fresh", "AAPL", ago(1))], trmAt: ago(16) })
  await Promise.all([stale.call("good"), onlyTrm.call("good")])
  // Sin Activos no hay nada que actualizar.
  assert.deepEqual(Object.keys(stale.saved), [])
  assert.deepEqual(Object.keys(onlyTrm.saved), ["trm"])

  const forced = world({ assets, trmAt: ago(1) })
  await forced.call("good", { force: true })
  assert.deepEqual(Object.keys(forced.saved).toSorted(), ["fresh", "old", "trm"])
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
    down: ["corporate-actions?symbols=AAPL", "TRM"],
  })

  const response = await call("good")

  assert.equal(response.status, 200)
  assert.deepEqual(await response.json(), {
    updated: 2,
    failed: ["AAPL Inc.", "ZZZZ Inc.", "NOPE", "TRM"],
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
