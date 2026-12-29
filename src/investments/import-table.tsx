import { useMemo, type ReactNode } from "react"
import {
  ArrowUpDown,
  Calendar,
  CaseSensitive,
  Check,
  CircleDollarSign,
  Coins,
  EyeOff,
  Hash,
  Layers,
  Percent,
  Sigma,
  type LucideIcon,
} from "lucide-react"
import { cn } from "@/core/lib/utils"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from "@/core/ui/select"
import {
  cellsOf,
  FIELDS,
  guessVerb,
  missingFields,
  parseDay,
  parseNumber,
  setColumn,
  VERBS,
  type Field,
  type Line,
  type Plan,
  type Table,
  type Verb,
} from "@/investments/broker-file"
import { dayText, price, units } from "@/investments/format"
import { CURRENCIES } from "@/investments/import"

const NUMERIC = new Set<Field>(["quantity", "price", "amount", "fee"])
const HEAD = "h-15 border-b border-border bg-popover p-1 align-bottom font-normal"
const CELL = "h-10 truncate px-3 whitespace-nowrap"
const MONO = "font-mono text-xs tabular-nums"
// Una pregunta abierta no es un error: alcanza con el borde.
export const ASK = "aria-invalid:ring-0 dark:aria-invalid:border-destructive"
// El borde del select más este padding alinean su texto con el de las celdas.
const TRIGGER =
  "w-full justify-start gap-1 bg-transparent px-[7px] dark:bg-transparent [&>svg]:size-3.5 [&>svg]:opacity-60 hover:[&>svg]:opacity-100 disabled:cursor-default disabled:opacity-100 disabled:[&_svg]:invisible"

// Tapa el final de la fila: no ocupa una columna y sigue a la vista al desplazar la tabla.
const Reason = ({ children }: { children: ReactNode }) => (
  <span className="absolute inset-y-0 right-0 flex items-center bg-linear-to-r from-transparent to-popover to-[2rem] pr-3 pl-10 font-sans text-xs text-muted-foreground">
    {children}
  </span>
)

// Sale sólo del texto del archivo, con lugar para el formato de octa: elegir qué es una columna no le
// cambia el ancho.
function shapeOf(table: Table, column: number) {
  const cells = cellsOf(table, column)
  const numeric =
    cells.length > 0 && cells.every((c) => /^[-(]?[$€£]?\s?[\d.,]+\)?\s?[A-Z]{0,5}$/.test(c))
  const longest = Math.max(0, ...cells.map((c) => c.length))
  return { numeric, width: Math.min(224, Math.max(100, (longest + (numeric ? 4 : 2)) * 7 + 24)) }
}

// El archivo como vino: cada columna dice qué es, y sus celdas pasan al formato de octa apenas se
// entienden.
export function MappedTable({
  table,
  plan,
  setPlan,
  lines,
  locked,
  reasons,
  asked,
  pointed,
}: {
  table: Table
  plan: Plan
  setPlan: (plan: Plan) => void
  lines: Line[]
  locked: boolean
  // Muestra por qué no se importa cada fila.
  reasons: boolean
  // Las columnas por las que se pregunta, y la que el usuario está señalando.
  asked: number[]
  pointed: number | null
}) {
  const shapes = useMemo(() => table.headers.map((_, i) => shapeOf(table, i)), [table])
  const last = table.headers.length - 1
  // Sin una columna para cada campo ninguna fila es válida todavía: no hay motivo para apagarlas.
  const unmapped = missingFields(plan).length > 0

  return (
    <table
      className="w-full table-fixed border-separate border-spacing-0"
      style={{ minWidth: shapes.reduce((sum, s) => sum + s.width, 0) }}
    >
      <colgroup>
        {shapes.map((s, i) => (
          <col key={i} style={{ width: s.width }} />
        ))}
      </colgroup>
      <thead className="sticky top-0 z-20">
        <tr>
          {table.headers.map((header, i) => (
            <th
              key={i}
              data-asked={asked[0] === i ? "" : undefined}
              className={cn(
                HEAD,
                shapes[i].numeric ? "text-right" : "text-left",
                pointed === i && "bg-muted",
              )}
            >
              <span className="block truncate px-2 text-xs text-muted-foreground">{header}</span>
              <ColumnField
                header={header}
                numeric={shapes[i].numeric}
                field={plan.columns[i]}
                plan={plan}
                locked={locked}
                asked={asked.includes(i)}
                onChange={(field, dayFirst) => {
                  const next = setColumn(plan, table, i, field)
                  setPlan(dayFirst === undefined ? next : { ...next, dayFirst })
                }}
              />
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {lines.map((line) => {
          const reason = reasons && line.problem
          const cells = table.rows[line.id]
          const type = (cells[plan.columns.indexOf("type")] ?? "").trim()
          const readable = plan.verbs.get(type) !== "skip" && (unmapped || !!line.row)
          return (
            <tr key={line.id}>
              {table.headers.map((_, i) => {
                const field = plan.columns[i]
                const raw = (cells[i] ?? "").trim()
                const text = field && readable ? textOf(field, raw, line, table, plan) : null
                // Lo que octa no conocía se puede corregir después de responderlo.
                const asks = field === "type" && raw && !guessVerb(raw)
                const covered = i === last && !!reason
                return (
                  <td
                    key={i}
                    className={cn(
                      CELL,
                      shapes[i].numeric && "text-right",
                      (shapes[i].numeric || field === "symbol") && MONO,
                      (text === null || reason) && "text-muted-foreground",
                      covered && "sticky right-0 z-10 overflow-visible",
                      asks && "px-1",
                      pointed === i && "bg-muted text-foreground",
                    )}
                  >
                    {asks ? (
                      <VerbField
                        raw={raw}
                        verb={plan.verbs.get(raw)}
                        locked={locked}
                        onChange={(verb) =>
                          setPlan({ ...plan, verbs: new Map(plan.verbs).set(raw, verb) })
                        }
                      />
                    ) : (
                      !covered && (text ?? raw)
                    )}
                    {covered && <Reason>{reason}</Reason>}
                  </td>
                )
              })}
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}

// Una celda como la lee octa; null = todavía no se entiende. Cada una va por su cuenta: que falte una
// columna no apaga las demás.
function textOf(field: Field, raw: string, line: Line, t: Table, plan: Plan): string | null {
  if (field === "day" && plan.dayFirst === null) return null
  if (line.row) return shownAs(field, line, raw, parseNumber(raw, t.decimal))
  if (field === "day") {
    const day = parseDay(raw, plan.dayFirst!)
    return day && dayText(day)
  }
  if (field === "symbol") return line.symbol
  if (field === "type") return line.label
  if (field === "currency" || field === "name") return raw
  const n = parseNumber(raw, t.decimal)
  if (n === undefined) return raw
  if (field === "quantity") return units(Math.abs(n))
  const paidIn = (t.rows[line.id][plan.columns.indexOf("currency")] ?? "").trim().toUpperCase()
  const currency = CURRENCIES.find((c) => c === (paidIn || "USD"))
  return currency ? price(Math.abs(n), currency) : raw
}

// Una celda como se va a guardar.
function shownAs(field: Field, line: Line, raw = "", total?: number): string {
  const row = line.row!
  const money = (n: number | undefined) => (n === undefined ? "" : price(n, row.currency))
  const text: Record<Field, () => string> = {
    day: () => dayText(row.day),
    symbol: () => line.symbol,
    type: () => line.label,
    quantity: () => (row.quantity === undefined ? "" : units(row.quantity)),
    price: () => money(row.price),
    // El total del archivo, que puede incluir la comisión.
    amount: () => money(Math.abs(total ?? row.amount ?? row.quantity! * row.price!)),
    fee: () => money(row.fee),
    currency: () => raw,
    name: () => raw,
  }
  return text[field]()
}

const NONE = "none"
// Las dos lecturas de 03/04/2026 son dos respuestas a la misma pregunta: cuál columna es la fecha.
const DAY_FIRST = "day:true"
const MONTH_FIRST = "day:false"

const ICONS: Record<Field, LucideIcon> = {
  day: Calendar,
  symbol: Hash,
  type: ArrowUpDown,
  quantity: Layers,
  price: CircleDollarSign,
  amount: Sigma,
  fee: Percent,
  currency: Coins,
  name: CaseSensitive,
}

const infoOf = (kind: Plan["kind"]): Record<Field, string> => ({
  day: "cuándo fue",
  symbol: kind === "crypto" ? "BTC" : "AAPL",
  type: "compra o venta",
  quantity: kind === "crypto" ? "cuántas monedas" : "cuántas acciones",
  price: "de cada una",
  amount: "todo junto",
  fee: "del broker",
  currency: "USD, COP",
  name: kind === "crypto" ? "Bitcoin" : "Apple Inc",
})

function ColumnField({
  header,
  numeric,
  field,
  plan,
  locked,
  asked,
  onChange,
}: {
  header: string
  numeric: boolean
  field: Field | null
  plan: Plan
  locked: boolean
  asked: boolean
  onChange: (field: Field | null, dayFirst?: boolean) => void
}) {
  const twoWays = field === "day" && plan.ambiguous
  const asks = twoWays && plan.dayFirst === null
  const value = asks ? "" : twoWays ? `day:${plan.dayFirst}` : (field ?? NONE)
  const label = field ? FIELDS[field] : "No usar"
  const info = infoOf(plan.kind)
  const options = (Object.keys(FIELDS) as Field[]).flatMap(
    (f): { value: string; field: Field; info: string }[] =>
      f === "day" && twoWays
        ? [
            { value: DAY_FIRST, field: f, info: "día/mes" },
            { value: MONTH_FIRST, field: f, info: "mes/día" },
          ]
        : [{ value: f, field: f, info: info[f] }],
  )
  return (
    <Select
      disabled={locked}
      value={value}
      onValueChange={(v) => {
        if (v === DAY_FIRST || v === MONTH_FIRST) onChange("day", v === DAY_FIRST)
        else onChange(v === NONE ? null : (v as Field))
      }}
    >
      <SelectTrigger
        aria-label={`${header}: ${label}`}
        title={field ? info[field] : undefined}
        aria-invalid={asks || asked}
        className={cn(
          TRIGGER,
          "border-transparent font-medium",
          // La flecha va a la izquierda: el nombre termina donde terminan sus números.
          numeric && "flex-row-reverse",
          !field && "font-normal text-muted-foreground",
          ASK,
        )}
      >
        <SelectValue placeholder={label}>{label}</SelectValue>
      </SelectTrigger>
      <SelectContent position="popper" align={numeric ? "end" : "start"}>
        {options.map((o) => (
          <Option
            key={o.value}
            value={o.value}
            icon={ICONS[o.field]}
            checked={value === o.value}
            name={FIELDS[o.field]}
            info={o.info}
          />
        ))}
        <SelectSeparator />
        <Option value={NONE} icon={EyeOff} checked={value === NONE} name="No usar" />
      </SelectContent>
    </Select>
  )
}

// Una línea: a la izquierda qué es, a la derecha cómo se ve.
function Option({
  value,
  icon: Icon,
  checked,
  name,
  info,
}: {
  value: string
  icon: LucideIcon
  checked: boolean
  name: string
  info?: string
}) {
  const Mark = checked ? Check : Icon
  return (
    <SelectItem
      value={value}
      textValue={name}
      // El tilde va en el lugar del ícono y no en el que SelectItem reserva a la derecha.
      className="h-6 px-2 py-0 max-md:h-10 [&>span:first-child]:hidden [&>span:last-child]:w-full"
    >
      <Mark className={cn("size-3.5", !checked && "text-muted-foreground")} />
      <span className={cn(checked && "font-medium")}>{name}</span>
      {info && <span className="ml-auto pl-5 text-xs text-muted-foreground">{info}</span>}
    </SelectItem>
  )
}

function VerbField({
  raw,
  verb,
  locked,
  onChange,
}: {
  raw: string
  verb: Verb | undefined
  locked: boolean
  onChange: (verb: Verb) => void
}) {
  return (
    <Select disabled={locked} value={verb ?? ""} onValueChange={(v) => onChange(v as Verb)}>
      <SelectTrigger
        aria-label={raw}
        aria-invalid={!verb}
        data-asked={verb ? undefined : ""}
        size="sm"
        title={verb && raw}
        className={cn(TRIGGER, verb && "border-transparent", ASK)}
      >
        <SelectValue placeholder={raw} />
      </SelectTrigger>
      <SelectContent position="popper" align="start">
        {Object.entries(VERBS).map(([value, label]) => (
          <SelectItem key={value} value={value}>
            {label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

const KNOWN: Field[] = ["day", "symbol", "type", "quantity", "price", "fee", "amount"]

// Un formato que octa ya conoce: la misma tabla, sin nada que elegir.
export function KnownTable({ lines }: { lines: Line[] }) {
  return (
    <table className="w-full min-w-3xl table-fixed border-separate border-spacing-0">
      <thead className="sticky top-0 z-20">
        <tr>
          {KNOWN.map((f) => (
            <th
              key={f}
              className={cn(HEAD, "px-3 pb-3", NUMERIC.has(f) ? "text-right" : "text-left")}
            >
              <span className="font-medium">{FIELDS[f]}</span>
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {lines.map((line) => (
          <tr key={line.id}>
            {KNOWN.map((f) => {
              const covered = f === "amount" && !line.row
              const partial: Partial<Record<Field, string | null>> = {
                day: line.day && dayText(line.day),
                symbol: line.symbol,
                type: line.label,
              }
              return (
                <td
                  key={f}
                  className={cn(
                    CELL,
                    NUMERIC.has(f) && "text-right",
                    (NUMERIC.has(f) || f === "symbol") && MONO,
                    !line.row && "text-muted-foreground",
                    covered && "sticky right-0 z-10 overflow-visible",
                  )}
                >
                  {line.row ? shownAs(f, line) : partial[f]}
                  {covered && <Reason>{line.problem}</Reason>}
                </td>
              )
            })}
          </tr>
        ))}
      </tbody>
    </table>
  )
}
