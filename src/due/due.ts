import { dayKey } from "@/core/lib/day-key"
import type { DueCycle, DueItem } from "@/core/types/database"
import { money } from "@/investments/format"

// Suscripciones y fechas: cuándo toca cada una y cuánto suman al mes. Puro; lo usan la sección de Hoy
// y los avisos del celular.

export const CYCLES: Record<DueCycle, string> = {
  week: "Semanal",
  month: "Mensual",
  quarter: "Trimestral",
  semester: "Semestral",
  year: "Anual",
}
const MONTHS: Record<Exclude<DueCycle, "week">, number> = {
  month: 1,
  quarter: 3,
  semester: 6,
  year: 12,
}

export const DUE_CURRENCIES = ["USD", "COP", "EUR", "GBP", "MXN", "BRL", "ARS", "CLP", "PEN"]

const MS_PER_DAY = 86_400_000
// En UTC todos los días duran 24 h: un cambio de hora no corre la cuenta.
const utc = (day: string) => Date.parse(`${day}T00:00Z`)
const key = (ms: number) => new Date(ms).toISOString().slice(0, 10)

export const daysUntil = (day: string, today: string) => (utc(day) - utc(today)) / MS_PER_DAY

// El cobro número `n` contando desde `day`. Siempre desde el original: el 31 cae el 28 en febrero y
// vuelve al 31 en marzo.
function occurrence(day: string, cycle: DueCycle, n: number) {
  if (cycle === "week") return key(utc(day) + n * 7 * MS_PER_DAY)
  const [year, month, date] = day.split("-").map(Number)
  const index = year * 12 + month - 1 + n * MONTHS[cycle]
  const last = new Date(Date.UTC(Math.floor(index / 12), (index % 12) + 1, 0)).getUTCDate()
  return key(Date.UTC(Math.floor(index / 12), index % 12, Math.min(date, last)))
}

// Los próximos `count` días de una Suscripción, desde hoy inclusive. Una Fecha tiene uno solo, aunque ya
// haya pasado: sigue vencida hasta que el usuario la cambie.
export function nextDays(
  { day, cycle }: Pick<DueItem, "day" | "cycle">,
  today: string,
  count: number,
): string[] {
  if (!cycle) return [day]
  const passed = daysUntil(today, day)
  const length = cycle === "week" ? 7 : MONTHS[cycle] * 31
  // Nunca se pasa: ningún ciclo dura más que `length`.
  let n = Math.max(0, Math.floor(passed / length))
  while (occurrence(day, cycle, n) < today) n++
  return Array.from({ length: count }, (_, i) => occurrence(day, cycle, n + i))
}

export const nextDay = (item: Pick<DueItem, "day" | "cycle">, today: string) =>
  nextDays(item, today, 1)[0]

export type Due = { item: DueItem; day: string; days: number }

// Lo que toca primero, primero: lo vencido queda arriba.
export function upcoming(items: DueItem[], today = dayKey(new Date())): Due[] {
  return items
    .map((item) => {
      const day = nextDay(item, today)
      return { item, day, days: daysUntil(day, today) }
    })
    .toSorted((a, b) => a.day.localeCompare(b.day) || a.item.name.localeCompare(b.item.name))
}

// Lo que cuestan las Suscripciones por mes, una cifra por moneda: sin conversión no hay tasa que
// explicar. La moneda con más Suscripciones va primero.
export function monthlyCost(items: DueItem[]): { currency: string; amount: number }[] {
  const totals = new Map<string, { amount: number; count: number }>()
  for (const { cycle, amount, currency } of items) {
    if (!cycle || amount === null || !currency) continue
    const total = totals.get(currency) ?? { amount: 0, count: 0 }
    const perMonth = cycle === "week" ? 365 / 7 / 12 : 1 / MONTHS[cycle]
    totals.set(currency, { amount: total.amount + amount * perMonth, count: total.count + 1 })
  }
  return [...totals]
    .toSorted(([a, x], [b, y]) => y.count - x.count || a.localeCompare(b))
    .map(([currency, { amount }]) => ({ currency, amount }))
}

const OTHER = new Intl.NumberFormat("es-CO", { maximumFractionDigits: 2 })

// USD y COP como en Inversiones; el resto, con su código.
export function amountText(amount: number, currency: string) {
  if (currency === "COP") return money(amount, "cop")
  if (currency === "USD") return money(amount, "usd")
  return `${currency} ${OTHER.format(amount)}`
}

export function whenText(days: number, cycle: DueCycle | null) {
  if (days === 0) return "Hoy"
  if (days === 1) return "Mañana"
  if (days > 1) return days < 60 ? `En ${days} días` : `En ${Math.round(days / 30.44)} meses`
  if (cycle) return ""
  return days === -1 ? "Venció ayer" : `Venció hace ${-days} días`
}
