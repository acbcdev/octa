// Plata en cualquier moneda. Inversiones tiene su propio formato: allá todo es USD o COP.

const FORMATS = new Map<string, Intl.NumberFormat>()

// "$25.000", "US$12,50", "EUR 9": el código o símbolo no es ambiguo entre monedas.
export function money(value: number, currency: string) {
  let format = FORMATS.get(currency)
  if (!format) {
    format = new Intl.NumberFormat("es-CO", {
      style: "currency",
      currency,
      minimumFractionDigits: 0,
      maximumFractionDigits: 2,
    })
    FORMATS.set(currency, format)
  }
  // El ruido de punto flotante no es una cifra.
  const cents = Math.round(Math.abs(value) * 100) / 100
  const decimals = Number.isInteger(cents) ? 0 : 2
  const text = format
    .formatToParts(cents)
    .map((p) => (p.type === "fraction" ? p.value.padEnd(decimals, "0") : p.value))
    .join("")
    // Pegado al signo, como en Inversiones; un código de letras sí lleva espacio.
    .replace(/\$\s/u, "$$")
  return `${value < 0 && cents > 0 ? "−" : ""}${text}`
}

const PLAIN = new Intl.NumberFormat("es-CO", { maximumFractionDigits: 2 })
// Lo que se ve en el campo de un monto al abrirlo.
export const amountText = (value: number) => PLAIN.format(value)

// "25.000", "25,000.50", "12,5", "1 200". Con un solo separador, tres cifras detrás son miles: nadie
// escribe milésimas de plata. null = no es un monto.
export function parseAmount(text: string): number | null {
  const clean = text.replace(/[\s'’]/gu, "")
  if (!/^\d[\d.,]*$/.test(clean)) return null
  const last = Math.max(clean.lastIndexOf("."), clean.lastIndexOf(","))
  const decimals = last < 0 ? 0 : clean.length - last - 1
  const isDecimal = decimals === 1 || decimals === 2
  const whole = (isDecimal ? clean.slice(0, last) : clean).replace(/[.,]/g, "")
  return Number(isDecimal ? `${whole}.${clean.slice(last + 1)}` : whole)
}

// Las que se ofrecen al crear una Cuenta, con su país: la de quien abre la app va primero.
const COUNTRIES: Record<string, string> = {
  COP: "CO",
  USD: "US",
  EUR: "ES",
  MXN: "MX",
  ARS: "AR",
  BRL: "BR",
  CLP: "CL",
  PEN: "PE",
  UYU: "UY",
  DOP: "DO",
  CRC: "CR",
  GTQ: "GT",
  BOB: "BO",
  PYG: "PY",
  VES: "VE",
  GBP: "GB",
  CAD: "CA",
  CHF: "CH",
  JPY: "JP",
}
export const CURRENCIES = Object.keys(COUNTRIES)

export function localCurrency(locale = navigator.language) {
  const country = locale.split("-")[1]?.toUpperCase()
  return CURRENCIES.find((c) => COUNTRIES[c] === country) ?? "USD"
}

// "enero 2027"
export const monthText = (month: string) =>
  new Date(`${month}-15T12:00`)
    .toLocaleDateString("es", { month: "long", year: "numeric" })
    .replace(" de ", " ")

// "viernes 1", el día dentro de su mes.
export const dayText = (day: string) =>
  new Date(`${day}T12:00`)
    .toLocaleDateString("es", { weekday: "long", day: "numeric" })
    .replace(",", "")

export function shiftMonth(month: string, by: number) {
  const [year, m] = month.split("-").map(Number)
  const date = new Date(year, m - 1 + by, 15)
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`
}
