import type { DueItem } from "@/core/types/database"
import { amountText, monthlyCost, nextDay, nextDays, upcoming, whenText } from "@/due/due"

const item = (over: Partial<DueItem> = {}): DueItem => ({
  id: crypto.randomUUID(),
  user_id: "u",
  name: "Netflix",
  day: "2027-01-15",
  cycle: "month",
  amount: 10,
  currency: "USD",
  remind_days: 3,
  deleted_at: null,
  created_at: "2027-01-01T00:00:00Z",
  ...over,
})

test("una Suscripción pasa sola al próximo cobro; el día del cobro todavía es ese", () => {
  expect(nextDay(item(), "2027-01-15")).toBe("2027-01-15")
  expect(nextDay(item(), "2027-01-16")).toBe("2027-02-15")
  expect(nextDay(item({ cycle: "week" }), "2027-01-23")).toBe("2027-01-29")
  expect(nextDay(item({ cycle: "quarter" }), "2027-01-16")).toBe("2027-04-15")
  expect(nextDay(item({ cycle: "semester" }), "2027-01-16")).toBe("2027-07-15")
  expect(nextDay(item({ cycle: "year", day: "2020-03-01" }), "2027-03-02")).toBe("2028-03-01")
})

test("un cobro futuro no se adelanta", () => {
  expect(nextDay(item({ day: "2027-06-10" }), "2027-01-01")).toBe("2027-06-10")
})

test("el 31 cae el último día del mes corto y vuelve al 31", () => {
  const rent = item({ day: "2027-01-31" })
  expect(nextDays(rent, "2027-02-01", 3)).toEqual(["2027-02-28", "2027-03-31", "2027-04-30"])
  expect(nextDay(item({ day: "2024-02-29", cycle: "year" }), "2027-01-01")).toBe("2027-02-28")
  expect(nextDay(item({ day: "2024-02-29", cycle: "year" }), "2028-01-01")).toBe("2028-02-29")
})

test("desde cualquier día, el próximo cobro es hoy o después y el anterior ya pasó", () => {
  const weekly = item({ day: "2019-05-31", cycle: "month" })
  for (let i = 0; i < 400; i++) {
    const today = new Date(Date.UTC(2027, 0, 1 + i)).toISOString().slice(0, 10)
    const next = nextDay(weekly, today)
    expect(next >= today).toBe(true)
    expect(Date.parse(next) - Date.parse(today)).toBeLessThan(31 * 86_400_000)
  }
})

test("una Fecha pasada sigue vencida y va primero", () => {
  const passport = item({ name: "Pasaporte", cycle: null, amount: null, day: "2026-12-30" })
  const rows = upcoming([item(), passport], "2027-01-01")
  expect(rows.map((r) => [r.item.name, r.days])).toEqual([
    ["Pasaporte", -2],
    ["Netflix", 14],
  ])
})

test("el costo al mes reparte cada frecuencia y no mezcla monedas", () => {
  expect(
    monthlyCost([
      item({ amount: 120, cycle: "year" }),
      item({ amount: 30, cycle: "quarter" }),
      item({ amount: 7, cycle: "week", currency: "COP" }),
      item({ cycle: null, amount: null, currency: null }),
    ]),
  ).toEqual([
    { currency: "USD", amount: 20 },
    { currency: "COP", amount: expect.closeTo(30.42, 2) },
  ])
})

test("textos", () => {
  expect([0, 1, 5, 365].map((d) => whenText(d, null))).toEqual([
    "Hoy",
    "Mañana",
    "En 5 días",
    "En 12 meses",
  ])
  expect(whenText(-1, null)).toBe("Venció ayer")
  expect(whenText(-3, null)).toBe("Venció hace 3 días")
  expect(amountText(12.5, "EUR")).toBe("EUR 12,5")
})
