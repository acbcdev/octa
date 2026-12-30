import type { AssetKind, Currency, ImportedOperation, Operation } from "@/core/types/database"

// Importación (.scratch/inversiones/spec.md): un lote leído de un archivo del broker → las filas que
// escribe la función SQL `import_operations` (migración 0019). El export de XTB (`xtb.ts`) y el MCP
// pasan por acá, así arman la misma clave.

const BROKERS = ["xtb", "binance", "arq"] as const
export const CURRENCIES: Currency[] = ["USD", "USDT", "USDC", "COP"]

// Una fila como la dice el broker, antes de validarla. Depósitos y retiros no llevan Activo.
export type ImportRow = {
  instrument?: AssetKind | "etf" | "cfd"
  symbol?: string
  name?: string
  type: Operation["type"]
  day: string
  quantity?: number
  price?: number
  amount?: number
  currency: Currency
  fee?: number
  fee_currency?: string
  rate?: number
  reason?: string
}

export const isCash = (type: Operation["type"]) => type === "deposit" || type === "withdrawal"

export type ImportDeps = {
  // COP por dólar vigente ese día.
  rateOn(day: string): Promise<number>
  // Escribe todo o nada y devuelve las claves creadas; las que ya existían se omiten.
  save(batch: ImportedOperation[]): Promise<string[]>
}

// Sin el `.US` y con la clase tras un punto: BRK-B y BRK.B son la misma acción.
const symbolOf = ({ symbol }: Pick<ImportRow, "symbol">) =>
  symbol?.trim().toUpperCase().replace(/\.US$/, "").replace("-", ".") ?? ""

export const VERBS: Record<Operation["type"], string> = {
  buy: "compra",
  sell: "venta",
  dividend: "dividendo",
  deposit: "depósito",
  withdrawal: "retiro",
}
// El monto de una compra o venta es cantidad × precio; dividendo, depósito y retiro llevan monto.
const SIZE_FIELDS: Record<Operation["type"], readonly string[]> = {
  buy: ["quantity", "price"],
  sell: ["quantity", "price"],
  dividend: ["amount"],
  deposit: ["amount"],
  withdrawal: ["amount"],
}

// Acciones como las nombra XTB; de una crypto, la moneda sola, sin el par (BTCUSDT) ni separadores.
const SYMBOLS = {
  stock: {
    valid: /^[A-Z0-9]+([.-][A-Z0-9]+)?\.US$/,
    hint: "sólo acciones de EE. UU., con sufijo .US (AAPL.US)",
  },
  crypto: {
    // Un par son dos tickers pegados. Rechazar todo lo que termine en USD, BTC o ETH se llevaría
    // monedas reales (PYUSD, WBTC, STETH): salvo USDT y USDC, sólo se reconoce el par de una grande.
    valid:
      /^(?!.+(USDT|USDC)$|(BTC|ETH|BNB|SOL|XRP|ADA|DOGE)(USD|BUSD|FDUSD|TUSD|EUR|COP|BTC|ETH|BNB)$)[A-Z0-9]+$/,
    hint: "de una crypto va solo la moneda (BTC, no BTCUSDT)",
  },
}

// Una acción sin el `.US`: el ticker y, como mucho, su clase (BRK.B). Un sufijo más largo es otro
// mercado (CSPX.UK, SAP.DE, AAPL.MX).
const BARE_TICKER = /^[A-Z0-9]+([.-][A-Z])?$/

// El alta manual de un Activo guarda el mismo símbolo que la Importación: si no, importar crearía un
// segundo Activo. A mano una acción se escribe con o sin `.US`. null = la Importación lo rechazaría.
export function assetSymbol(kind: AssetKind, typed: string): string | null {
  const raw = typed.trim().toUpperCase()
  const asBroker = kind === "stock" && BARE_TICKER.test(raw) ? `${raw}.US` : raw
  return SYMBOLS[kind].valid.test(asBroker) ? symbolOf({ symbol: raw }) : null
}

const unitOf = (currency: string) => (["USD", "USDT", "USDC"].includes(currency) ? "USD" : currency)

function feeProblem({ fee = 0, fee_currency, currency }: ImportRow): string | undefined {
  if (fee < 0) return "fee no puede ser negativa"
  if (fee_currency === undefined) return fee > 0 ? "con fee falta fee_currency" : undefined
  const paidIn = fee_currency.trim().toUpperCase()
  // Se guarda en la moneda de la Operación y no se convierte.
  if (unitOf(paidIn) !== unitOf(currency))
    return `comisión en ${paidIn}: tiene que venir en la moneda de la Operación (${currency})`
}

// Por qué una fila no se puede importar.
export function problemOf(row: ImportRow): string | undefined {
  if (!isCash(row.type)) {
    if (!row.instrument) return "falta instrument"
    if (row.instrument === "etf" || row.instrument === "cfd")
      return `${row.instrument.toUpperCase()} no se importa: sólo acciones de EE. UU. y crypto spot`
    if (!row.symbol) return "falta symbol"
    const symbol = SYMBOLS[row.instrument]
    if (!symbol.valid.test(row.symbol.trim().toUpperCase())) return symbol.hint
  }
  for (const field of ["quantity", "price", "amount"] as const) {
    const wanted = SIZE_FIELDS[row.type].includes(field)
    if (wanted && row[field] === undefined) return `falta ${field}`
    if (!wanted && row[field] !== undefined) return `no lleva ${field}`
  }
  if (row.quantity !== undefined && row.quantity <= 0) return "quantity debe ser mayor que 0"
  if (row.price !== undefined && row.price < 0) return "price no puede ser negativo"
  if (row.amount !== undefined && row.amount <= 0) return "amount debe ser mayor que 0"
  if (row.rate !== undefined && row.rate <= 0) return "rate debe ser mayor que 0"
  if (row.reason?.includes("\n")) return "reason es de una sola línea"
  return feeProblem(row)
}

const rowError = (row: ImportRow, i: number, problem: string) => {
  const what = [VERBS[row.type], !isCash(row.type) && symbolOf(row)].filter(Boolean).join(" ")
  return new Error(`fila ${i + 1} (${what} ${row.day}): ${problem}. No se guardó ninguna fila.`)
}

// La clave de Importación de cada fila. Sale de lo que dice el archivo (día, símbolo, tipo, cantidad y
// monto) más un contador: dos compras iguales el mismo día son dos Operaciones. Por el contador hay
// que pasar siempre el archivo entero, no sólo sus filas nuevas.
export function importKeys(broker: string, rows: ImportRow[]): string[] {
  const seen = new Map<string, number>()
  return rows.map((row) => {
    const total = row.amount ?? row.quantity! * row.price!
    const base = [
      broker,
      row.day,
      isCash(row.type) ? "" : symbolOf(row),
      row.type,
      row.quantity?.toFixed(8),
      total.toFixed(2),
    ].join("|")
    const nth = (seen.get(base) ?? 0) + 1
    seen.set(base, nth)
    return `${base}|${nth}`
  })
}

// Días que se consultan a la vez: un historial de años son cientos, y juntos vencerían en la cola.
const RATES_AT_ONCE = 8

// Valida el lote y le pone Tasa de compra y clave de Importación. No escribe nada. Las filas cuya
// clave está en `already` quedan afuera.
export async function planImport(
  broker: string,
  rows: ImportRow[],
  rateOn: ImportDeps["rateOn"],
  already: ReadonlySet<string> = new Set(),
): Promise<ImportedOperation[]> {
  // Las reglas primero, sin red: un lote inválido no consulta la TRM.
  rows.forEach((row, i) => {
    const problem = problemOf(row)
    if (problem) throw rowError(row, i, problem)
  })

  const keys = importKeys(broker, rows)
  const added = rows.flatMap((row, i) => (already.has(keys[i]) ? [] : [{ row, i }]))

  const rates = new Map<string, number>()
  const undated = added.filter(({ row }) => row.rate === undefined)
  const first = [...new Map(undated.toReversed().map((at) => [at.row.day, at])).values()]
  for (let from = 0; from < first.length; from += RATES_AT_ONCE)
    await Promise.all(
      first.slice(from, from + RATES_AT_ONCE).map(async ({ row, i }) => {
        const rate = await rateOn(row.day).catch((e: Error) => {
          throw rowError(row, i, e.message)
        })
        rates.set(row.day, rate)
      }),
    )

  return added.map(({ row, i }) => {
    const cash = isCash(row.type)
    return {
      // `problemOf` ya rechazó etf y cfd.
      kind: cash ? null : (row.instrument as AssetKind),
      symbol: cash ? null : symbolOf(row),
      name: cash ? null : (row.name ?? symbolOf(row)),
      type: row.type,
      day: row.day,
      quantity: row.quantity ?? null,
      price: row.price ?? null,
      amount: row.amount ?? null,
      currency: row.currency,
      fee: row.fee ?? 0,
      rate: row.rate ?? rates.get(row.day)!,
      reason: row.reason?.trim() || null,
      import_key: keys[i],
    }
  })
}

const rowSchema = {
  type: "object",
  properties: {
    instrument: { enum: ["stock", "crypto", "etf", "cfd"] },
    symbol: { type: "string" },
    name: { type: "string" },
    type: { enum: ["buy", "sell", "dividend", "deposit", "withdrawal"] },
    day: { type: "string" },
    quantity: { type: "number" },
    price: { type: "number" },
    amount: { type: "number" },
    currency: { enum: CURRENCIES },
    fee: { type: "number" },
    fee_currency: { type: "string" },
    rate: { type: "number" },
    reason: { type: "string" },
  },
  required: ["type", "day", "currency"],
  additionalProperties: false,
} as const

// Cada fila se nombra por su posición en el lote, que es como el cliente la mostró al confirmar.
function report(broker: string, batch: ImportedOperation[], created: Set<string>): string {
  const lines = batch.map((op, i) => {
    const size =
      op.type === "buy" || op.type === "sell" ? `${op.quantity} × ${op.price}` : op.amount
    const what = op.symbol ? `${VERBS[op.type]} ${op.symbol}` : VERBS[op.type]
    return `- fila ${i + 1}: ${what} ${op.day}, ${size} ${op.currency}, comisión ${op.fee}, tasa ${op.rate}`
  })
  const added = lines.filter((_, i) => created.has(batch[i].import_key))
  const skipped = lines.filter((_, i) => !created.has(batch[i].import_key))
  return [
    `Importación ${broker}: ${added.length} creadas, ${skipped.length} omitidas por repetidas.`,
    ...(added.length ? ["Creadas:", ...added] : []),
    ...(skipped.length ? ["Omitidas por repetidas:", ...skipped] : []),
  ].join("\n")
}

export const importTool = {
  name: "import_operations",
  description: [
    "Importa un lote de Operaciones de inversión (compra, venta, dividendo) leídas de un archivo o screenshot del broker y crea los Activos que falten.",
    "Es todo o nada: con una fila inválida no se guarda ninguna. Repetir una importación no duplica.",
    "Acciones de EE. UU.: symbol con sufijo .US, como en XTB (AAPL.US). Crypto spot: solo la moneda (BTC, no BTCUSDT).",
    "instrument es lo que la fila ES: un ETF o un CFD se declara como tal, y se rechaza.",
    "currency: USD, USDT, USDC o COP. Con fee, fee_currency es obligatoria.",
    "Compra y venta llevan quantity y price; dividendo lleva amount.",
    "rate = COP por dólar de esa Operación; sin rate se usa la TRM oficial del día.",
  ].join(" "),
  schema: {
    type: "object",
    properties: {
      broker: { enum: BROKERS },
      operations: { type: "array", minItems: 1, items: rowSchema },
    },
    required: ["broker", "operations"],
    additionalProperties: false,
  },
  async run(args: Record<string, unknown>, { rateOn, save }: ImportDeps): Promise<string> {
    const { broker, operations } = args as { broker: string; operations: ImportRow[] }
    const batch = await planImport(broker, operations, rateOn)
    return report(broker, batch, new Set(await save(batch)))
  },
}
