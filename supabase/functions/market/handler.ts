// Precios y resultados de las empresas (ADR 0033). Se escribe sólo lo que llegó completo: si
// una fuente falla, el dato anterior queda como estaba, con su hora.
import { corsHeaders } from "@supabase/supabase-js/cors"
import type { MarketRefresh } from "@/core/store/types"
import type { Asset, Company } from "@/core/types/database"
import { COMPANY_STALE_MS, STALE_MS } from "@/investments/market"
import { bearerToken, type VerifiedUser } from "../_shared/auth.ts"
import { companyData, type CompanySources } from "./edgar.ts"
import {
  assetDrawdown,
  cryptoQuote,
  dayQuotes,
  isMarketGroup,
  marketSeries,
  searchAssets,
  stockQuote,
  type Quote,
} from "./sources.ts"

// `company_at` = cuándo se trajeron los resultados de la empresa.
export type MarketAsset = Pick<Asset, "id" | "symbol" | "name" | "kind" | "price_at"> & {
  company_at: string | null
}

// La base del usuario, con su JWT: RLS aplica.
export type MarketSession = {
  load(): Promise<MarketAsset[]>
  saveAsset(
    id: string,
    values: (Quote & { price_at: string }) | { company: Company },
  ): Promise<void>
}

export type MarketDeps = CompanySources & {
  verifyToken(jwt: string): Promise<VerifiedUser | null>
  openSession(jwt: string): MarketSession
  now(): Date
}

// `force` = el botón: pide todo aunque sea de hace un minuto.
async function refresh(
  session: MarketSession,
  force: boolean,
  deps: MarketDeps,
): Promise<MarketRefresh> {
  const now = deps.now()
  const at = now.toISOString()
  const stale = (since: string | null) =>
    force || !since || now.getTime() - Date.parse(since) > STALE_MS
  const assets = await session.load()

  const jobs: [name: string, run: () => Promise<void>][] = assets
    .filter((a) => stale(a.price_at))
    .map((a) => [
      a.name,
      async () => {
        const quote =
          a.kind === "crypto"
            ? await cryptoQuote(a.symbol, deps)
            : await stockQuote(a.symbol, now, deps)
        await session.saveAsset(a.id, { ...quote, price_at: at })
      },
    ])

  const results = await Promise.allSettled(jobs.map(([, run]) => run()))
  const failed = jobs.flatMap(([name], i) => (results[i].status === "rejected" ? [name] : []))
  let updated = jobs.length - failed.length

  // Los resultados no son un precio: el botón no los pide de nuevo. Van de a una empresa, porque cada
  // archivo de la SEC pesa varios MB y la SEC limita los pedidos.
  const company = companyData(deps)
  for (const a of assets) {
    const fresh = a.company_at && now.getTime() - Date.parse(a.company_at) <= COMPANY_STALE_MS
    if (a.kind !== "stock" || fresh) continue
    try {
      const data = await company(a.symbol)
      await session.saveAsset(a.id, { company: { source: "SEC EDGAR", fetched_at: at, ...data } })
      updated++
    } catch {
      failed.push(`resultados de ${a.name}`)
    }
  }
  return { updated, failed }
}

// Lo que llega del cliente va en URLs de terceros: sólo símbolos con forma de símbolo.
const quotable = (a: unknown): a is Pick<Asset, "symbol" | "kind"> => {
  const { symbol, kind } = (a ?? {}) as Partial<Asset>
  return (kind === "stock" || kind === "crypto") && /^[A-Z0-9.]{1,15}$/.test(symbol ?? "")
}

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: corsHeaders })

export function createMarketHandler(deps: MarketDeps): (req: Request) => Promise<Response> {
  return async (req) => {
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders })

    const jwt = bearerToken(req)
    const user = jwt ? await deps.verifyToken(jwt) : null
    if (!jwt || !user) return json({ error: "Sesión inválida" }, 401)

    const body = await req.json().catch(() => null)
    if (typeof body?.search === "string") {
      try {
        return json(await searchAssets(body.search.slice(0, 40), deps))
      } catch {
        return json({ error: "No se pudo buscar" }, 502)
      }
    }
    if (Array.isArray(body?.quotes))
      return json(await dayQuotes(body.quotes.filter(quotable).slice(0, 12), deps))
    if (quotable(body?.drawdown)) {
      try {
        const found = await assetDrawdown(body.drawdown, deps)
        return json(found ? [found] : [])
      } catch {
        return json({ error: "No se pudo traer la historia" }, 502)
      }
    }
    if (isMarketGroup(body?.series)) return json(await marketSeries(body.series, deps.now(), deps))
    const force = body?.force === true
    return json(await refresh(deps.openSession(jwt), force, deps))
  }
}
