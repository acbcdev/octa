import { problemOf, type ImportRow } from "@/investments/import"
import { readSheet, type SheetRow } from "@/investments/xlsx"

// El export de XTB → las filas que valida y guarda la Importación (`import.ts`). Alcanza con la hoja
// "Cash Operations".
//
// Formato del export (visto en uno real, 2026-12-28):
// - `.xlsx` con las hojas `Closed Positions`, `Cash Operations` y `Open Positions`. Las compras menos
//   las ventas de `Cash Operations` dieron exactamente las posiciones abiertas.
// - `Cash Operations`: 4 filas de metadatos, encabezado en la fila 5 y una fila final `Total`. `Time`
//   es una fecha serial de Excel en UTC.
// - La moneda de la cuenta está en el resumen de `Open Positions` (`Product`, `Metric`, `Amount`,
//   `Currency`).
// - Cantidad y precio salen sólo de `Comment`. `Withholding tax` es una fila aparte de su `Dividend`,
//   con el mismo `Ticker` y casi la misma hora (difiere en milisegundos).
// - El `Comment` de los depósitos trae número de cuenta y datos de pago.
// - Sin ver: comisiones, splits, ETFs, CFDs, cuentas en otra moneda y otros idiomas de XTB.

// Una fila del archivo que no se importa. El comentario no sale: el de un depósito trae datos de pago.
export type Skipped = { type: string; symbol: string; day: string; reason: string }

export const NOT_XTB = "No es un export de XTB."

const COLUMNS = ["Type", "Instrument", "Ticker", "Category", "Time", "Amount", "Comment"] as const
type Entry = {
  type: string
  name: string
  symbol: string
  category: string
  // Días, con decimales.
  time: number
  day: string
  amount: number
  comment: string
}

// Maps y no objetos: la clave la escribe el archivo.
const LABELS = new Map([
  ["Stock purchase", "Compra"],
  ["Stocks/ETF sale", "Venta"],
  ["Dividend", "Dividendo"],
  ["Withholding tax", "Retención"],
  ["Deposit", "Depósito"],
  ["Withdrawal", "Retiro"],
])
const CATEGORIES = new Map<string, ImportRow["instrument"]>([
  ["STOCK", "stock"],
  ["ETF", "etf"],
  ["CFD", "cfd"],
])

// "OPEN BUY ABC.US 1/1.45 @ 100.00": de 1,45 pedidas, esta fila ejecutó 1.
const SIZE = String.raw`(?:\S+ )?(\d+(?:\.\d+)?)(?:/\d+(?:\.\d+)?)? @ (\d+(?:\.\d+)?)$`
const TRADES = new Map([
  ["Stock purchase", { type: "buy" as const, size: new RegExp(`^OPEN BUY ${SIZE}`) }],
  ["Stocks/ETF sale", { type: "sell" as const, size: new RegExp(`^CLOSE BUY ${SIZE}`) }],
])

const SUMMARY = ["Product", "Metric", "Amount", "Currency"]

const MINUTE = 1 / (24 * 60)

export async function readXtb(file: Blob): Promise<{ rows: ImportRow[]; skipped: Skipped[] }> {
  const read = (await readEntries(file)).map((entry) => ({ entry, row: rowOf(entry) }))
  const taxes = pairTaxes(
    read.flatMap(({ entry, row }) =>
      entry.type === "Dividend" && typeof row !== "string" ? [entry] : [],
    ),
    // Una devolución (monto positivo) no es una comisión.
    read.flatMap(({ entry: e }) => (e.type === "Withholding tax" && e.amount < 0 ? [e] : [])),
  )
  const paired = new Set(taxes.values())

  const currency = await accountCurrency(file)
  if (currency && currency !== "USD")
    throw new Error(`La cuenta está en ${currency}: sólo se importan cuentas de XTB en USD.`)
  if (!currency)
    for (const { entry, row } of read) if (typeof row !== "string") assertUsd(entry, row)

  const rows: ImportRow[] = []
  const skipped: Skipped[] = []
  for (const { entry, row } of read) {
    const tax = taxes.get(entry)
    if (typeof row !== "string")
      rows.push(tax ? { ...row, fee: -tax.amount, fee_currency: "USD" } : row)
    else if (!paired.has(entry)) {
      const { type, symbol, day } = entry
      skipped.push({ type: LABELS.get(type) ?? type, symbol, day, reason: row })
    }
  }
  return { rows, skipped }
}

const hasAll = (row: SheetRow, names: readonly string[]) => {
  const cells = new Set(row.values())
  return names.every((name) => cells.has(name))
}

async function readEntries(file: Blob): Promise<Entry[]> {
  const foreign = new Error(NOT_XTB)
  const sheet = await readSheet(file, "Cash Operations").catch(() => null)
  if (!sheet) throw foreign
  const start = sheet.findIndex((row) => hasAll(row, COLUMNS))
  if (start < 0) throw foreign
  const letters = new Map([...sheet[start]].map(([letter, name]) => [name, letter]))

  return sheet.slice(start + 1).flatMap((row) => {
    const [type, name, symbol, category, serial, amount, comment] = COLUMNS.map(
      (column) => row.get(letters.get(column)!)?.trim() ?? "",
    )
    // La última fila es el total.
    if (!type || type === "Total") return []
    // Una fecha serial de Excel en UTC: días desde 1899-12-30.
    const time = Number(serial)
    const at = new Date(Date.UTC(1899, 11, 30) + time * 86_400_000)
    if (!time || Number.isNaN(at.getTime()) || Number.isNaN(Number(amount))) throw foreign
    const day = at.toISOString().slice(0, 10)
    return [{ type, name, symbol, category, time, day, amount: Number(amount), comment }]
  })
}

// La fila que se importa, o por qué no.
function rowOf(e: Entry): ImportRow | string {
  if (e.type === "Withholding tax") return "sin un dividendo importado"
  // El comentario de depósitos/retiros trae datos de pago: nunca se lee ni se guarda.
  if (e.type === "Deposit")
    return check({ type: "deposit", day: e.day, currency: "USD", amount: e.amount })
  if (e.type === "Withdrawal")
    return check({ type: "withdrawal", day: e.day, currency: "USD", amount: Math.abs(e.amount) })
  const trade = TRADES.get(e.type)
  if (!trade && e.type !== "Dividend") return "no es compra, venta, dividendo, depósito ni retiro"
  const instrument = CATEGORIES.get(e.category)
  if (!instrument) return `${e.category || "sin categoría"} no se importa`

  const base = {
    instrument,
    symbol: e.symbol,
    name: e.name || undefined,
    day: e.day,
    currency: "USD" as const,
  }
  if (!trade) return check({ ...base, type: "dividend", amount: e.amount })

  const size = trade.size.exec(e.comment)
  if (!size) return "sin cantidad y precio"
  const [quantity, price] = [Number(size[1]), Number(size[2])]
  return check({ ...base, type: trade.type, quantity, price })
}

const check = (row: ImportRow) => problemOf(row) ?? row

// La moneda de la cuenta está en el resumen de "Open Positions": Product | Metric | Amount | Currency.
// null = el archivo no lo trae.
async function accountCurrency(file: Blob): Promise<string | null> {
  const sheet = (await readSheet(file, "Open Positions").catch(() => null)) ?? []
  const header = sheet.findIndex((row) => hasAll(row, SUMMARY))
  if (header < 0) return null
  const [column] = [...sheet[header]].find(([, name]) => name === "Currency")!
  return sheet[header + 1]?.get(column)?.trim() || null
}

// Sin ese dato: en una cuenta en otra moneda el monto viene convertido y no da cantidad × precio. El
// margen es por el precio, que viene redondeado.
function assertUsd({ type, symbol, amount }: Entry, { quantity, price }: ImportRow) {
  if (quantity === undefined || price === undefined) return
  const total = quantity * price
  if (Math.abs(Math.abs(amount) - total) > 0.02 + total * 0.01)
    throw new Error(
      `Sólo se importan cuentas de XTB en USD: el monto de una ${LABELS.get(type)!.toLowerCase()} de ${symbol} no coincide con cantidad × precio.`,
    )
}

// Dividendo → su retención, que es una fila aparte con la misma acción y a milisegundos. Van en
// orden, así dos dividendos juntos no se cruzan las retenciones.
function pairTaxes(dividends: Entry[], taxes: Entry[]) {
  const byTime = (a: Entry, b: Entry) => a.time - b.time
  const free = dividends.toSorted(byTime)
  const pairs = new Map<Entry, Entry>()
  for (const tax of taxes.toSorted(byTime)) {
    const at = free.findIndex((d) => d.symbol === tax.symbol && Math.abs(byTime(d, tax)) < MINUTE)
    if (at >= 0) pairs.set(free.splice(at, 1)[0], tax)
  }
  return pairs
}
