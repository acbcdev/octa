import type { AssetKind, Currency } from "@/core/types/database"
import { dayText } from "@/investments/format"
import { assetSymbol, CURRENCIES, problemOf, type ImportRow } from "@/investments/import"
import type { Skipped } from "@/investments/xtb"

// El archivo de cualquier broker → las filas que valida y guarda la Importación (`import.ts`). Un
// export de XTB se lee solo (`xtb.ts`); de una tabla cualquiera se adivina qué es cada columna
// (`Plan`) y lo que no se puede adivinar se pregunta (`nextAsk`).

export const FIELDS = {
  day: "Fecha",
  symbol: "Símbolo",
  type: "Tipo",
  quantity: "Cantidad",
  price: "Precio",
  amount: "Total",
  fee: "Comisión",
  currency: "Moneda",
  name: "Nombre",
}
export type Field = keyof typeof FIELDS

export const VERBS = {
  buy: "Compra",
  sell: "Venta",
  dividend: "Dividendo",
  deposit: "Depósito",
  withdrawal: "Retiro",
  skip: "No importar",
}
export type Verb = keyof typeof VERBS

export type Table = {
  file: string
  headers: string[]
  rows: string[][]
  // Cómo se lee un número ambiguo (1,234) en este archivo.
  decimal: "," | "."
}
export type Source =
  | ({ kind: "table" } & Table)
  | { kind: "xtb"; file: string; rows: ImportRow[]; skipped: Skipped[] }

export type Plan = {
  // Qué es cada columna; null = no se usa.
  columns: (Field | null)[]
  // Qué quiere decir cada valor de la columna Tipo; undefined = hay que preguntarlo. Un Map: la clave
  // la escribe el archivo.
  verbs: Map<string, Verb | undefined>
  // null = el archivo no lo define (03/04/2026).
  dayFirst: boolean | null
  // Si las fechas se pueden leer de las dos formas, aunque el usuario ya haya elegido una.
  ambiguous: boolean
  kind: AssetKind
  broker: string
}

export type Line = {
  id: number
  label: string
  symbol: string
  day: string | null
} & ({ row: ImportRow; problem: null } | { row: null; problem: string })

// ── Leer el archivo ──────────────────────────────────────────────────────────

const NAMES: [Field, RegExp][] = [
  ["day", /date|fecha|time|hora/i],
  ["symbol", /symbol|ticker|pair|s[ií]mbolo|instrument|market/i],
  ["type", /side|action|type|tipo|operaci/i],
  ["quantity", /qty|quantity|cantidad|shares|units|executed|filled/i],
  ["price", /price|precio/i],
  ["fee", /fee|commission|comisi/i],
  ["amount", /amount|total|monto|importe|proceeds/i],
  ["currency", /currency|ccy|moneda|divisa/i],
  ["name", /name|description|nombre|descripci/i],
]

// Todo error es un mensaje para el usuario.
export async function readFile(file: File): Promise<Source> {
  const unreadable = new Error(`No se pudo leer ${file.name}.`)
  if (/\.(csv|tsv|txt)$/i.test(file.name)) return toTable(file.name, parseCsv(await file.text()))
  if (!/\.xlsx$/i.test(file.name)) throw unreadable

  // Aparte: estos lectores sólo se descargan con un .xlsx.
  const { NOT_XTB, readXtb } = await import("@/investments/xtb")
  try {
    return { kind: "xtb", file: file.name, ...(await readXtb(file)) }
  } catch (e) {
    if ((e as Error).message !== NOT_XTB) throw e
  }
  const { readSheet, sheetNames } = await import("@/investments/xlsx")
  let problem = unreadable
  for (const name of await sheetNames(file).catch(() => [])) {
    const sheet = await readSheet(file, name).catch(() => null)
    if (!sheet) continue
    try {
      return toTable(
        file.name,
        sheet.map((row) => {
          const cells: string[] = []
          for (const [letters, value] of row) cells[columnAt(letters)] = value
          return Array.from(cells, (cell) => cell ?? "")
        }),
      )
    } catch (e) {
      // Otra hoja puede tener las Operaciones.
      problem = e as Error
    }
  }
  throw problem
}

// A → 0, Z → 25, AA → 26.
const columnAt = (letters: string) =>
  [...letters].reduce((n, letter) => n * 26 + letter.charCodeAt(0) - 64, 0) - 1

export function parseCsv(text: string): string[][] {
  const count = (delimiter: string) => text.slice(0, 2000).split(delimiter).length
  const delimiter = [",", ";", "\t"].reduce((a, b) => (count(b) > count(a) ? b : a))
  const grid: string[][] = [[""]]
  let quoted = false
  for (const char of text.replace(/^\uFEFF/, "").replaceAll("\r", "")) {
    const row = grid.at(-1)!
    if (char === '"') quoted = !quoted
    else if (char === delimiter && !quoted) row.push("")
    else if (char === "\n" && !quoted) grid.push([""])
    else row[row.length - 1] += char
  }
  return grid
}

function toTable(file: string, grid: string[][]): Extract<Source, { kind: "table" }> {
  // Los brokers ponen los datos de la cuenta arriba del encabezado.
  const scores = grid
    .slice(0, 25)
    .map((row) => NAMES.filter(([, name]) => row.some((cell) => name.test(cell))).length)
  const start = scores.indexOf(Math.max(...scores))
  if (!(scores[start] >= 2)) throw new Error("No hay una tabla con Operaciones.")
  const rows = grid.slice(start + 1).filter((r) => r.filter((cell) => cell.trim()).length > 1)
  if (rows.length === 0) throw new Error("El archivo no tiene filas.")
  const seen = new Set(
    rows.flat().flatMap((cell) => (NUMBER.test(cell.trim()) ? [decimalIn(cell)] : [])),
  )
  return {
    kind: "table",
    file,
    headers: grid[start].map((h) => h.trim()),
    rows,
    decimal: seen.has(",") && !seen.has(".") ? "," : ".",
  }
}

export const cellsOf = (t: Table, column: number) =>
  t.rows.map((r) => (r[column] ?? "").trim()).filter(Boolean)

// ── Números y fechas ─────────────────────────────────────────────────────────

const LOCAL_DATE = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})/
// Un número solo, con su signo y su moneda. Una fecha con puntos no es uno.
const NUMBER = /^(?!\d{1,2}\.\d{1,2}\.\d{4})[-+(−]?[^\d.,]{0,4}\d[\d.,]*[^\d.,]{0,6}$/

// El separador decimal de un número: "" = no tiene, null = no se sabe (1,234).
function decimalIn(text: string): string | null {
  const s = text.replace(/[^\d.,]/g, "")
  const at = Math.max(s.lastIndexOf(","), s.lastIndexOf("."))
  if (at < 0) return ""
  // Repetido, agrupa miles (1.234.567).
  if (s.indexOf(s[at]) !== at) return ""
  const other = s[at] === "," ? "." : ","
  if (s.includes(other) || s.length - at - 1 !== 3 || /^0?$/.test(s.slice(0, at))) return s[at]
  return null
}

export function parseNumber(text: string, decimal: Table["decimal"]): number | undefined {
  // Un .xlsx guarda 0,012 como 1.2E-2.
  if (/^\s*[-+]?\d+(\.\d+)?e[-+]?\d+\s*$/i.test(text)) return Number(text)
  const s = text.replace(/[^\d.,]/g, "")
  if (!/\d/.test(s)) return undefined
  const separator = decimalIn(s) ?? decimal
  const at = separator ? s.lastIndexOf(separator) : -1
  const whole = (at < 0 ? s : s.slice(0, at)).replace(/[.,]/g, "")
  const value = Number(at < 0 ? whole : `${whole}.${s.slice(at + 1)}`)
  return /^\s*[-(−]/.test(text) ? -value : value
}

export function parseDay(text: string, dayFirst: boolean): string | null {
  // Una fecha serial de Excel: días desde 1899-12-30.
  if (/^\d{5}(\.\d+)?$/.test(text))
    return new Date(Date.UTC(1899, 11, 30) + Number(text) * 86_400_000).toISOString().slice(0, 10)
  const iso = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/.exec(text)
  const local = LOCAL_DATE.exec(text)
  const [y = "", m = "", d = ""] = iso
    ? [iso[1], iso[2], iso[3]]
    : local
      ? [local[3], local[dayFirst ? 2 : 1], local[dayFirst ? 1 : 2]]
      : []
  if (!y) return null
  const day = `${y}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`
  // El 31 de febrero cae en marzo.
  const real = new Date(Date.UTC(Number(y), Number(m) - 1, Number(d))).toISOString().slice(0, 10)
  return real === day ? day : null
}

// ── Qué es cada columna ──────────────────────────────────────────────────────

export const guessVerb = (text: string): Verb | undefined =>
  /interest|inter[eé]s|transfer|tax|retenci|\bfee\b/i.test(text)
    ? "skip"
    : /deposit|dep[oó]sito/i.test(text)
      ? "deposit"
      : /withdraw|retiro/i.test(text)
        ? "withdrawal"
        : /\b(buy|bought|compra)/i.test(text)
          ? "buy"
          : /\b(sell|sold|venta)/i.test(text)
            ? "sell"
            : /\bdiv/i.test(text)
              ? "dividend"
              : undefined

const valuesOf = (t: Table, columns: Plan["columns"], field: Field) =>
  columns.includes(field) ? cellsOf(t, columns.indexOf(field)) : []

const verbsOf = (t: Table, columns: Plan["columns"], known?: Plan["verbs"]): Plan["verbs"] =>
  new Map(valuesOf(t, columns, "type").map((v) => [v, known?.get(v) ?? guessVerb(v)]))

function datesOf(t: Table, columns: Plan["columns"]): Pick<Plan, "dayFirst" | "ambiguous"> {
  const dates = valuesOf(t, columns, "day").flatMap((v) => {
    const found = LOCAL_DATE.exec(v)
    return found ? [[Number(found[1]), Number(found[2])]] : []
  })
  if (dates.length === 0) return { dayFirst: false, ambiguous: false }
  if (dates.some(([first]) => first > 12)) return { dayFirst: true, ambiguous: false }
  if (dates.some(([, second]) => second > 12)) return { dayFirst: false, ambiguous: false }
  return { dayFirst: null, ambiguous: true }
}

function guess(t: Table): Plan {
  const columns: Plan["columns"] = t.headers.map(() => null)
  for (const [field, name] of NAMES) {
    const at = t.headers.findIndex((h, i) => !columns[i] && name.test(h))
    if (at >= 0) columns[at] = field
  }
  const crypto = valuesOf(t, columns, "symbol").some((s) =>
    /^(BTC|ETH|SOL|BNB|XRP|ADA|DOGE)([-/]?(USDT|USDC|USD))?$/i.test(s),
  )
  return {
    columns,
    verbs: verbsOf(t, columns),
    ...datesOf(t, columns),
    kind: crypto ? "crypto" : "stock",
    broker: "",
  }
}

export function setColumn(plan: Plan, t: Table, column: number, field: Field | null): Plan {
  const columns = plan.columns.map((f, i) => (i === column ? field : f === field ? null : f))
  const moved = (f: Field) => columns.indexOf(f) !== plan.columns.indexOf(f)
  return {
    ...plan,
    columns,
    // Una columna nueva trae sus propios valores; lo que ya se respondió queda.
    ...(moved("type") && { verbs: verbsOf(t, columns, plan.verbs) }),
    ...(moved("day") && datesOf(t, columns)),
  }
}

export function missingFields({ columns }: Plan): Field[] {
  const needed: Field[] = ["day", "symbol", "type", "quantity"]
  // Sin precio, sale de total ÷ cantidad.
  if (!columns.includes("amount")) needed.push("price")
  return needed.filter((f) => !columns.includes(f))
}

// ── Lo ya respondido ─────────────────────────────────────────────────────────

// Las respuestas del último archivo guardado con cada encabezado, en este dispositivo: el siguiente
// del mismo broker no vuelve a preguntar.
const LAYOUTS_KEY = "octa:import-layouts"
type Layout = Omit<Plan, "verbs" | "ambiguous"> & { verbs: [string, Verb][] }

function savedLayouts(): Record<string, Layout> {
  try {
    return JSON.parse(localStorage.getItem(LAYOUTS_KEY) ?? "{}")
  } catch {
    return {}
  }
}

const layoutOf = (t: Table) => t.headers.join("|")

export function rememberPlan(t: Table, { ambiguous: _, ...plan }: Plan) {
  const layouts = { ...savedLayouts(), [layoutOf(t)]: { ...plan, verbs: [...plan.verbs] } }
  try {
    localStorage.setItem(LAYOUTS_KEY, JSON.stringify(layouts))
  } catch {
    // Sin espacio, la próxima vez se pregunta de nuevo.
  }
}

export function planFor(source: Source): Plan {
  if (source.kind === "xtb")
    return {
      columns: [],
      verbs: new Map(),
      dayFirst: false,
      ambiguous: false,
      kind: "stock",
      broker: "XTB",
    }
  const saved = savedLayouts()[layoutOf(source)]
  if (!saved) return guess(source)
  const dates = datesOf(source, saved.columns)
  return {
    ...saved,
    verbs: verbsOf(source, saved.columns, new Map(saved.verbs)),
    ...dates,
    // Si este archivo lo define, vale más que la respuesta anterior.
    dayFirst: dates.dayFirst ?? saved.dayFirst,
  }
}

// ── Lo que falta saber ───────────────────────────────────────────────────────

// `column`: la columna de la que habla la opción, para señalarla en la tabla.
export type AskOption = { label: string; hint?: string; column?: number; next: Plan }
export type Ask = {
  title: string
  columns: number[]
  options: AskOption[]
  // Cuántas preguntas quedan después de ésta.
  more: number
  broker?: boolean
}

export const BROKERS = ["XTB", "Binance", "ARQ"]

const THE: Partial<Record<Field, string>> = { day: "la fecha", quantity: "la cantidad" }
const nameOf = (field: Field) => THE[field] ?? `el ${FIELDS[field].toLowerCase()}`

// Si esa columna podría ser ese campo.
function fits(field: Field, cells: string[]) {
  const dates = cells.every((c) => parseDay(c, true) || parseDay(c, false))
  if (field === "day") return dates
  const numbers = cells.every((c) => NUMBER.test(c) && !/[A-Z]{2}/i.test(c))
  return !dates && (field === "quantity" || field === "price" ? numbers : !numbers)
}

// Lo primero que no se pudo adivinar; null = no falta nada.
export function nextAsk(t: Table, plan: Plan): Ask | null {
  const missing = missingFields(plan)
  const unknown = [...plan.verbs].flatMap(([v, verb]) => (verb ? [] : [v]))
  const more =
    missing.length + unknown.length + Number(plan.dayFirst === null) + Number(!plan.broker) - 1

  if (missing.length > 0) {
    const [field] = missing
    const options = t.headers.flatMap((label, column) => {
      const cells = cellsOf(t, column)
      return !plan.columns[column] && cells.length > 0 && fits(field, cells)
        ? [{ label, hint: cells[0], column, next: setColumn(plan, t, column, field) }]
        : []
    })
    return {
      title: options.length ? `¿Cuál es ${nameOf(field)}?` : `El archivo no trae ${nameOf(field)}`,
      columns: options.map((o) => o.column),
      options,
      more,
    }
  }
  if (plan.dayFirst === null) {
    const column = plan.columns.indexOf("day")
    const dates = cellsOf(t, column).filter((d) => LOCAL_DATE.test(d))
    // Una fecha que se lee igual de las dos formas (04/04) no aclara nada.
    const date = dates.find((d) => parseDay(d, true) !== parseDay(d, false)) ?? dates[0]
    return {
      title: `¿Qué día es ${LOCAL_DATE.exec(date)![0]}?`,
      columns: [column],
      options: [true, false].map((dayFirst) => ({
        label: dayText(parseDay(date, dayFirst)!),
        next: { ...plan, dayFirst },
      })),
      more,
    }
  }
  if (unknown.length > 0)
    return {
      title: `¿Qué es ${unknown[0]}?`,
      columns: [],
      options: Object.entries(VERBS).map(([verb, label]) => ({
        label,
        next: { ...plan, verbs: new Map(plan.verbs).set(unknown[0], verb as Verb) },
      })),
      more,
    }
  if (!plan.broker)
    return {
      title: "¿De qué broker es?",
      columns: [],
      options: BROKERS.map((broker) => ({ label: broker, next: { ...plan, broker } })),
      more,
      broker: true,
    }
  return null
}

// ── Las filas ────────────────────────────────────────────────────────────────

// Todas las del archivo, con su Operación o con el motivo por el que no se importan.
export function linesOf(source: Source, plan: Plan): Line[] {
  if (source.kind === "table")
    return source.rows.map((cells, id) => lineOf(cells, id, source, plan))
  const lines = source.rows.map((row, id): Line => {
    const symbol = row.symbol?.replace(/\.US$/, "") ?? ""
    return { id, label: VERBS[row.type], symbol, day: row.day, row, problem: null }
  })
  return [
    ...lines,
    ...source.skipped.map(({ type, symbol, day, reason }, i): Line => ({
      id: lines.length + i,
      label: type,
      symbol,
      day,
      row: null,
      problem: reason,
    })),
  ]
}

function lineOf(cells: string[], id: number, t: Table, plan: Plan): Line {
  const get = (f: Field) => (cells[plan.columns.indexOf(f)] ?? "").trim()
  const size = (f: Field) => Math.abs(parseNumber(get(f), t.decimal) ?? 0)
  const verb = plan.verbs.get(get("type"))
  const day = parseDay(get("day"), plan.dayFirst ?? false)
  const typed = get("symbol").toUpperCase()
  // De un par (BTCUSDT) sale la moneda y en qué se pagó.
  const pair = plan.kind === "crypto" && /^(.+?)(?:[-/](USD)|[-/]?(USDT|USDC))$/.exec(typed)
  const known = assetSymbol(plan.kind, typed)
  const symbol = pair ? pair[1] : known || typed
  const line = {
    id,
    symbol: verb === "deposit" || verb === "withdrawal" ? "" : symbol,
    day,
    label: verb && verb !== "skip" ? VERBS[verb] : get("type"),
  }
  const out = (problem: string): Line => ({ ...line, row: null, problem })

  if (verb === "skip") return out("no es compra, venta, dividendo, depósito ni retiro")
  if (!verb) return out("sin tipo")
  if (!day) return out("sin fecha")
  const currency = (get("currency") || (pair && (pair[2] || pair[3])) || "USD").toUpperCase()
  if (!CURRENCIES.includes(currency as Currency)) return out(`${currency} no se importa`)

  const amount = size("amount")
  const fee = size("fee")
  if (verb === "deposit" || verb === "withdrawal") {
    if (!amount) return out("sin total")
    const row: ImportRow = {
      type: verb,
      day,
      currency: currency as Currency,
      amount,
      ...(fee && { fee, fee_currency: /[A-Z]{3,}$/.exec(get("fee"))?.[0] ?? currency }),
    }
    const problem = problemOf(row)
    return problem ? out(problem) : { ...line, row, problem: null }
  }

  const quantity = size("quantity")
  const price = size("price") || (quantity ? amount / quantity : 0)
  if (verb === "dividend" && !amount) return out("sin total")
  if (verb !== "dividend" && !(quantity && price)) return out("sin cantidad y precio")
  const row: ImportRow = {
    instrument: plan.kind,
    symbol: plan.kind === "stock" && known ? `${known}.US` : symbol,
    name: get("name") || undefined,
    type: verb,
    day,
    currency: currency as Currency,
    ...(verb === "dividend" ? { amount } : { quantity, price }),
    ...(fee && { fee, fee_currency: /[A-Z]{3,}$/.exec(get("fee"))?.[0] ?? currency }),
  }
  const problem = problemOf(row)
  return problem ? out(problem) : { ...line, row, problem: null }
}
