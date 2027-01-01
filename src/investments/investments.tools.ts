import { asData } from "@/core/agent/prompt"
import type { Snapshot } from "@/core/store/types"
import type { Asset } from "@/core/types/database"
import { heldText, money, rate, signed, type Cur, curPrefix } from "@/investments/format"
import { assetSymbol, VERBS, type ImportDeps } from "@/investments/import"
import { portfolio, type Holding, type Total } from "@/investments/portfolio"
import type { Gain, Money } from "@/investments/position"
import { todayTrm, TRM_SOURCE } from "@/investments/trm"
import {
  annualSeries,
  appraise,
  CHECK_TITLES,
  type Appraisal,
  type Year,
} from "@/investments/valuation"

// Lectura de Inversiones. Sólo la expone el servidor
// MCP: el Agente del browser no lee Inversiones.
//
// Los términos de Alpaca (ticket 01, §9(i)) prohíben poner en un servidor MCP sus datos o algo con
// lo que se recalcule un precio. De una acción no salen: precio, valor, ganancia sin vender ni las
// que la incluyen, cierres, Valor razonable (ni por método), Margen de seguridad, ni el número detrás
// de una condición de Graham (dividendo ÷ precio y P/E × P/B lo devuelven). Sí salen la etiqueta y
// cada condición como cumple / falla / sin dato. Los precios de crypto son de Binance y salen.

export type InvestmentData = Pick<Snapshot, "assets" | "operations">

const NO_DATA = "sin dato"
const KINDS = { stock: "accion", crypto: "crypto" }

const amounts = (of: Money | null, format: (n: number, cur: Cur) => string = money) =>
  of ? `${format(of.usd, "usd")} · ${format(of.cop, "cop")}` : NO_DATA

const gain = (of: Gain | null) => amounts(of, signed)

const totalGain = (of: Gain | null) =>
  of
    ? `${gain(of)} (por el precio ${signed(of.asset, "cop")}, por el dólar ${signed(of.dollar, "cop")})`
    : NO_DATA

// De dónde salió cada Operación: la clave de Importación empieza con el broker.
const sources = (operations: Holding["operations"]) =>
  [...new Set(operations.map((op) => op.import_key?.split("|")[0] ?? "a mano"))]
    .toSorted()
    .join(", ")

const identity = ({ symbol, name, kind }: Asset) => ({
  simbolo: symbol,
  nombre: name,
  tipo: KINDS[kind],
})

// La razón la escribió el usuario (o salió de un archivo del broker): viaja envuelta como DATO.
function reasonLines(operations: Holding["operations"]) {
  const lines = operations
    .filter((op) => op.reason)
    .toSorted((a, b) => a.day.localeCompare(b.day))
    .map((op) => `- ${VERBS[op.type]} ${op.day}: ${asData("razon", {}, op.reason!)}`)
  return lines.length ? ["Razones:", ...lines] : []
}

function holdingText({ asset, operations, position: p }: Holding) {
  const days = operations.map((op) => op.day).toSorted()
  const lines: string[] = []
  if (p.incomplete) {
    lines.push("Historial incompleto: se vendió más de lo comprado. Posición y ganancia: sin dato.")
  } else {
    const open = p.quantity > 0
    lines.push(`Posición: ${heldText(p) ?? "nada"}`)
    if (open) lines.push(`Costo: ${amounts(p.cost)}`)
    lines.push(`Vendido: ${gain(p.realized)}`, `Dividendos: ${gain(p.dividends)}`)
    // Con la acción en la mano, estas cifras salen de su precio. Cerrada, no dependen de ninguno.
    if (asset.kind === "crypto" && open)
      lines.push(
        `Precio: ${asset.price === null ? NO_DATA : `${money(asset.price, "usd")} (${asset.price_source}, ${asset.price_at})`}`,
        `Valor: ${amounts(p.value)}`,
        `Sin vender: ${gain(p.unrealized)}`,
      )
    if (asset.kind === "crypto" || !open) lines.push(`Ganancia: ${totalGain(p.total)}`)
  }
  lines.push(...reasonLines(operations))
  return asData(
    "activo",
    {
      ...identity(asset),
      operaciones: operations.length,
      fuente: sources(operations),
      desde: days[0],
      hasta: days.at(-1)!,
    },
    lines.join("\n"),
  )
}

function totalText(total: Total, stockHeld: boolean) {
  return [
    "Total",
    ...(total.deposited ? [`Depositado: ${amounts(total.deposited)}`] : []),
    ...(total.open ? [`Costo: ${amounts(total.cost)}`] : []),
    ...(total.cash && Math.abs(total.cash.usd) >= 0.005
      ? [`Efectivo: ${amounts(total.cash)}`]
      : []),
    `Vendido: ${gain(total.realized)}`,
    `Dividendos: ${gain(total.dividends)}`,
    // Con una acción en la mano, el valor y la ganancia del total llevan su precio.
    ...(stockHeld
      ? []
      : [
          ...(total.open
            ? [`Valor: ${amounts(total.value)}`, `Sin vender: ${gain(total.unrealized)}`]
            : []),
          `Ganancia: ${totalGain(total.total)}`,
        ]),
  ].join("\n")
}

async function portfolioText(
  { assets, operations }: InvestmentData,
  rateOn: ImportDeps["rateOn"],
): Promise<string> {
  const trm = await todayTrm(rateOn).catch(() => null)
  const { holdings, watched, cashFlows, total, excluded } = portfolio(
    assets,
    operations,
    trm?.rate ?? null,
  )
  const stockHeld = holdings.some(
    (h) => h.asset.kind === "stock" && !h.position.incomplete && h.position.quantity > 0,
  )
  return [
    "De las Operaciones del usuario: Posición a costo promedio; en COP, cada una a su Tasa de compra.",
    `TRM: ${trm ? `${curPrefix("cop")}${rate(trm.rate)} (${TRM_SOURCE}, ${trm.day})` : NO_DATA}`,
    "Por los términos de Alpaca, de las acciones no salen por MCP el precio, el valor ni la ganancia sin vender, y ninguna ganancia que los incluya: se ven en la app.",
    "",
    ...(holdings.length || cashFlows.length ? [totalText(total, stockHeld)] : ["Sin Operaciones."]),
    ...excluded.map((name) => `Fuera del total: ${asData("activo", { nombre: name })}`),
    "",
    // Por nombre y no como la pantalla: ordenar por ganancia delata qué precio de acción es mayor.
    ...holdings.toSorted((a, b) => a.asset.name.localeCompare(b.asset.name)).map(holdingText),
    ...(watched.length
      ? ["", "Sin comprar", ...watched.map((a) => asData("activo", identity(a)))]
      : []),
  ].join("\n")
}

const CHECK_RESULTS = { true: "cumple", false: "falla", null: NO_DATA }

const perShare = (value: number | null) => (value === null ? NO_DATA : money(value, "usd"))

// Sin el cierre: es de Alpaca.
function yearText({ end, eps, fcf, book, dividend, paysDividend, netIncome, liquidity }: Year) {
  return `- Año cerrado ${end}: ${[
    `ganancia por acción ${perShare(eps)}`,
    `caja libre por acción ${perShare(fcf)}`,
    `valor en libros por acción ${perShare(book)}`,
    `dividendo por acción ${paysDividend ? perShare(dividend) : "no paga"}`,
    `ganancia neta ${perShare(netIncome)}`,
    `liquidez corriente ${liquidity === null ? NO_DATA : `${rate(liquidity)}×`}`,
  ].join("; ")}`
}

// De la valoración sólo se leen la etiqueta y si cada condición pasa: sus números dan el precio.
function appraisalLines({ margin, graham }: Appraisal, asset: Asset) {
  return [
    `Calculado con el precio de ${asset.price_source} consultado ${asset.price_at}`,
    `Etiqueta: ${margin ? (margin.verdict ?? "sin etiqueta: los dos métodos no coinciden") : "no calculable"}`,
    `Chequeo Graham: ${graham.filter((c) => c.pass).length} de ${graham.length}`,
    ...graham.map((c) => `- ${CHECK_TITLES[c.id]}: ${CHECK_RESULTS[`${c.pass}`]}`),
  ]
}

function companyText({ assets }: InvestmentData, typed: string): string {
  const symbol = assetSymbol("stock", typed)
  const asset = assets.find((a) => a.kind === "stock" && a.symbol === symbol)
  if (!asset)
    throw new Error(`No hay una acción «${typed}» en octa. get_portfolio da los símbolos.`)

  // La misma regla que la pantalla: sin 10-K, sin resultados o sin precio no hay datos.
  const appraisal = appraise(asset)
  const lines = appraisal
    ? [
        ...appraisalLines(appraisal, asset),
        `Resultados anuales (${asset.company!.source}, consultado ${asset.company!.fetched_at}; por acción, en acciones de hoy)`,
        ...annualSeries(asset.company!, asset.splits).map(yearText),
      ]
    : ["Etiqueta, Chequeo Graham y resultados anuales: sin dato"]
  return [
    asData("activo", identity(asset), lines.join("\n")),
    "Por los términos de Alpaca, por MCP no salen el precio, los cierres, el Valor razonable, el Margen de seguridad ni la cifra de P/E × P/B: se ven en la app.",
  ].join("\n")
}

export const investmentTools = [
  {
    name: "get_portfolio",
    description:
      "Portafolio de inversiones: por Activo, Posición, costo, ganancia vendida y dividendos en USD y COP, y las razones que anotó el usuario en sus Operaciones. De las crypto, además precio, valor y ganancia sin vender. De las acciones no salen el precio ni nada que lo use (términos de Alpaca).",
    schema: { type: "object", properties: {}, additionalProperties: false },
    risk: "read" as const,
    run: (data: InvestmentData, _args: Record<string, unknown>, rateOn: ImportDeps["rateOn"]) =>
      portfolioText(data, rateOn),
  },
  {
    name: "get_company",
    description:
      "Una acción: resultados anuales de la SEC (por acción, en acciones de hoy), la etiqueta Barata / Justa / Cara y cada condición del Chequeo Graham como cumple, falla o sin dato. No salen el precio, el Valor razonable ni el Margen de seguridad (términos de Alpaca).",
    schema: {
      type: "object",
      properties: { symbol: { type: "string" } },
      required: ["symbol"],
      additionalProperties: false,
    },
    risk: "read" as const,
    run: (data: InvestmentData, { symbol }: Record<string, unknown>) =>
      companyText(data, symbol as string),
  },
]
