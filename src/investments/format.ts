import { dayKey } from "@/core/lib/day-key"
import type { Asset, Operation } from "@/core/types/database"
import type { Money } from "@/investments/position"
import { colombiaDay, type Trm } from "@/investments/trm"

// Cifras de Inversiones. La pantalla y la sección de Hoy formatean igual.

export type Cur = "usd" | "cop"

const number = (options: Intl.NumberFormatOptions) => new Intl.NumberFormat("es-CO", options)
const CENTS = number({ minimumFractionDigits: 2, maximumFractionDigits: 2 })
const WHOLE = number({ maximumFractionDigits: 0 })
// Precios de crypto muy chicos: con dos decimales serían "0,00".
const TINY = number({ maximumSignificantDigits: 4 })
const UNITS = number({ maximumFractionDigits: 8 })
const RATE = number({ maximumFractionDigits: 2 })
const PERCENT = number({ maximumFractionDigits: 1 })

// El ruido de punto flotante no es una cifra.
const clean = (n: number) => (Math.abs(n) < 1e-8 ? 0 : n)

// Sin DOM (la función MCP) no hay preferencia: COP queda con "$" y USD con "US$".
export const primaryCurrency = (): Cur =>
  typeof document !== "undefined" && localStorage.getItem("bita-currency") !== "cop" ? "usd" : "cop"

// La moneda principal va con "$" pelado; sólo la otra lleva código.
export const curPrefix = (cur: Cur) =>
  cur === primaryCurrency() ? "$" : cur === "usd" ? "US$" : "COP$"

export function money(value: number, cur: Cur) {
  const n = clean(value)
  const abs = Math.abs(n)
  const tiny = abs > 0 && abs < (cur === "usd" ? 0.1 : 1)
  const text = (tiny ? TINY : cur === "usd" ? CENTS : WHOLE).format(abs)
  return `${n < 0 ? "−" : ""}${curPrefix(cur)}${text}`
}

// Para el eje de un gráfico: "$12 mil", "$1,5 M". Las cifras exactas van al lado.
export function compact(value: number, cur: Cur) {
  const abs = Math.abs(value)
  const [divisor, unit] = abs >= 1e6 ? [1e6, " M"] : abs >= 1e3 ? [1e3, " mil"] : [1, ""]
  return `${value < 0 ? "−" : ""}${curPrefix(cur)}${(abs < 0.1 ? TINY : RATE).format(abs / divisor)}${unit}`
}

export const signed = (n: number, cur: Cur) => (clean(n) > 0 ? "+" : "") + money(n, cur)

export const tone = (n: number) =>
  clean(n) > 0 ? "text-signal" : clean(n) < 0 ? "text-destructive" : undefined

// Ganancia sobre lo invertido.
export const percent = (gain: number, bought: number) =>
  `${clean(gain) < 0 ? "−" : "+"}${PERCENT.format(Math.abs(gain / bought) * 100)}%`

// La parte que es del total.
export const share = (part: number, whole: number) => `${PERCENT.format((part / whole) * 100)}%`

export const units = (n: number) => UNITS.format(n)
export const rate = (n: number) => RATE.format(n)
export const decimals = (n: number) => CENTS.format(n)
// Un cambio que ya viene en %, o en puntos cuando el valor mismo es un %.
// Lo que se redondea a cero no lleva signo.
export function change(n: number, points = false) {
  const text = points ? `${CENTS.format(Math.abs(n))} pts` : `${PERCENT.format(Math.abs(n))}%`
  return /[1-9]/.test(text) ? `${n < 0 ? "−" : "+"}${text}` : text
}

// Lo que se tiene y su costo promedio en dólares. null = hoy no se tiene nada.
export const heldText = ({ quantity, cost }: { quantity: number; cost: Money }) =>
  quantity > 0 ? `${units(quantity)} a ${price(cost.usd / quantity, "USD")}` : null

// Un precio en la moneda original de la Operación.
export function price(value: number, currency: Operation["currency"]) {
  if (currency === "COP") return money(value, "cop")
  const usd = money(value, "usd")
  return currency === "USD" ? usd : usd.replace(curPrefix("usd"), `${currency} `)
}

export const shortDay = (iso: string) =>
  new Date(iso).toLocaleDateString("es-CO", { day: "numeric", month: "short" }).replace(" de ", " ")

// Cuándo se trajo un precio: la hora, y el día si no es de hoy.
export function timeText(iso: string) {
  const at = new Date(iso)
  const time = at.toLocaleTimeString("es-CO", {
    hour: "numeric",
    minute: "2-digit",
    hourCycle: "h12",
  })
  if (dayKey(at) === dayKey(new Date())) return time
  return `${shortDay(iso)}, ${time}`
}

// La hora del dato más viejo que se muestra: todo lo demás es por lo menos así de nuevo. La TRM es de
// un día entero, sin hora.
export function pricesAt(assets: Asset[], trm: Trm | null | undefined, format = timeText) {
  const prices = assets.flatMap((a) => (a.price_at ? [a.price_at] : []))
  if (prices.length === 0) return "Sin precios"
  const oldest = prices.reduce((a, b) => (Date.parse(a) <= Date.parse(b) ? a : b))
  return trm && trm.day < colombiaDay(new Date(oldest))
    ? shortDay(`${trm.day}T12:00`)
    : format(oldest)
}

export const dayText = (day: string) =>
  new Date(`${day}T12:00`)
    .toLocaleDateString("es-CO", { day: "numeric", month: "short", year: "numeric" })
    .replaceAll(" de ", " ")
