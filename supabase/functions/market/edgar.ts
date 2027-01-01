// SEC EDGAR: los datos anuales de una empresa. Entra un símbolo y sale un renglón por año fiscal; las
// etiquetas us-gaap, los años fiscales y el cierre de cada uno no salen de acá.
import type { Company, Filed, FiscalYear } from "@/core/types/database"
import { monthlyCloses, type Sources } from "./sources.ts"

// La SEC rechaza pedidos sin un contacto en el User-Agent: lo decide el dueño del proyecto.
export type CompanySources = Sources & { secUserAgent: string }

type Row = { start?: string; end: string; val: number; filed: string; form: string }
type Gaap = Record<string, { units: Record<string, Row[] | undefined> } | undefined>

const DAY = 86_400_000
const days = (from: string, to: string) => (Date.parse(to) - Date.parse(from)) / DAY

// Por `end`, el valor del 10-K presentado más tarde: trae las reexpresiones. Las etiquetas van en
// orden de preferencia y la siguiente sólo llena los años que las anteriores no tienen, porque las
// empresas cambian de etiqueta. `flow` = un valor del año (no un saldo).
function byYear(gaap: Gaap, tags: string[], unit: string, flow: boolean): Map<string, Filed> {
  const out = new Map<string, Filed>()
  for (const tag of tags) {
    const found = new Map<string, Filed>()
    for (const row of gaap[tag]?.units[unit] ?? []) {
      // Cada 10-K trae tres años, así que desde 2016 llega hasta 2014. Los 10-K también traen
      // trimestres, y los años de 52/53 semanas no duran siempre lo mismo.
      if (!row.form.startsWith("10-K") || row.filed < "2016-01-01") continue
      if (
        flow &&
        !(row.start && days(row.start, row.end) >= 340 && days(row.start, row.end) <= 390)
      )
        continue
      const current = found.get(row.end)
      if (!current || row.filed > current.filed)
        found.set(row.end, { val: row.val, filed: row.filed })
    }
    for (const [end, value] of found) if (!out.has(end)) out.set(end, value)
  }
  return out
}

function fiscalYears(gaap: Gaap): Omit<FiscalYear, "close">[] {
  const flow = (tags: string[], unit = "USD") => byYear(gaap, tags, unit, true)
  const balance = (tags: string[]) => byYear(gaap, tags, "USD", false)

  const eps = flow(
    ["EarningsPerShareDiluted", "EarningsPerShareBasicAndDiluted", "EarningsPerShareBasic"],
    "USD/shares",
  )
  const netIncome = flow(["NetIncomeLoss", "ProfitLoss"])
  const cfo = flow([
    "NetCashProvidedByUsedInOperatingActivities",
    "NetCashProvidedByUsedInOperatingActivitiesContinuingOperations",
  ])
  const capex = flow([
    "PaymentsToAcquirePropertyPlantAndEquipment",
    "PaymentsToAcquireProductiveAssets",
  ])
  const shares = flow(["WeightedAverageNumberOfDilutedSharesOutstanding"], "shares")
  const declared = flow(
    ["CommonStockDividendsPerShareDeclared", "CommonStockDividendsPerShareCashPaid"],
    "USD/shares",
  )
  const paid = flow(["PaymentsOfDividendsCommonStock", "PaymentsOfDividends"])
  const equity = balance([
    "StockholdersEquity",
    "StockholdersEquityIncludingPortionAttributableToNoncontrollingInterest",
  ])
  const assetsCurrent = balance(["AssetsCurrent"])
  const liabilitiesCurrent = balance(["LiabilitiesCurrent"])

  const longTermDebt = balance(["LongTermDebt"])
  // Sin el total se suman sus dos partes: lo que vence después del año y lo que vence en él.
  const debtLater = balance(["LongTermDebtNoncurrent", "LongTermDebtAndCapitalLeaseObligations"])
  const debtNow = balance(["LongTermDebtCurrent", "LongTermDebtAndCapitalLeaseObligationsCurrent"])

  const ends = [...new Set([...netIncome.keys(), ...eps.keys()])].toSorted()
  return ends.map((end) => {
    const value = (map: Map<string, Filed>) => map.get(end)?.val ?? null
    const perShare = eps.get(end)
    const income = value(netIncome)
    // Sin acciones diluidas se deducen de la ganancia. Con una EPS cercana a cero el redondeo de la
    // EPS pesa demasiado.
    const deduced =
      perShare && income && Math.abs(perShare.val) >= 0.1
        ? { val: income / perShare.val, filed: perShare.filed }
        : null
    // Algunas las presentan en millones sin decirlo (McDonald's): lejos de las deducidas, no sirven.
    const reported = shares.get(end)
    const times = reported && deduced ? reported.val / deduced.val : 1
    const count = (times > 0.1 && times < 10 ? reported : null) ?? deduced
    const total = paid.get(end)
    const later = value(debtLater)
    return {
      end,
      eps: perShare ?? null,
      shares: count,
      dividend:
        declared.get(end) ??
        (total && count ? { val: total.val / count.val, filed: count.filed } : null),
      paysDividend: (declared.get(end)?.val ?? 0) > 0 || (total?.val ?? 0) > 0,
      netIncome: income,
      cfo: value(cfo),
      capex: value(capex),
      equity: value(equity),
      assetsCurrent: value(assetsCurrent),
      liabilitiesCurrent: value(liabilitiesCurrent),
      // Un total en cero no manda sobre una parte que no lo es.
      debt:
        value(longTermDebt) ||
        (later === null ? value(longTermDebt) : later + (value(debtNow) ?? 0)),
    }
  })
}

// Devuelve los datos de un símbolo. El mapa de tickers se pide una sola vez por llamada.
export function companyData(sources: CompanySources) {
  let tickers: Promise<Map<string, number>> | undefined

  // null = la SEC no tiene ese archivo.
  async function get<T>(url: string): Promise<T | null> {
    if (!sources.secUserAgent) throw new Error("Falta SEC_USER_AGENT")
    const response = await sources.fetch(url, {
      headers: { "user-agent": sources.secUserAgent },
      signal: AbortSignal.timeout(15_000),
    })
    if (response.status === 404) return null
    if (!response.ok) throw new Error(`${new URL(url).host} respondió ${response.status}`)
    return await response.json()
  }

  async function loadTickers() {
    type Entry = { cik_str: number; ticker: string }
    const all = await get<Record<string, Entry>>("https://www.sec.gov/files/company_tickers.json")
    if (!all) throw new Error("La SEC no tiene el mapa de tickers")
    return new Map(Object.values(all).map((e) => [e.ticker, e.cik_str]))
  }

  return async (symbol: string): Promise<Pick<Company, "sic" | "years">> => {
    const none = { sic: null, years: [] }
    // La SEC escribe las clases con guion (BRK-B) y Alpaca con punto.
    const cik = (await (tickers ??= loadTickers())).get(symbol.replace(".", "-"))
    if (!cik) return none
    const file = `CIK${String(cik).padStart(10, "0")}.json`
    const facts = await get<{ facts: { "us-gaap"?: Gaap } }>(
      `https://data.sec.gov/api/xbrl/companyfacts/${file}`,
    )
    const years = fiscalYears(facts?.facts["us-gaap"] ?? {})
    if (years.length === 0) return none

    const [submissions, closes] = await Promise.all([
      get<{ sic: string }>(`https://data.sec.gov/submissions/${file}`),
      monthlyCloses(symbol, sources),
    ])
    if (!submissions) throw new Error("La SEC no tiene la ficha de la empresa")
    return {
      sic: submissions.sic,
      years: years.map((year) => {
        // Algunos años terminan a principios del mes siguiente: manda el mes que casi completan.
        const month = new Date(Date.parse(year.end) - 15 * DAY).toISOString().slice(0, 7)
        const price = closes.get(month)
        return { ...year, close: price ? { month, price } : null }
      }),
    }
  }
}
