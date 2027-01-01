import type { DueItem } from "@/core/types/database"
import { DUE_ID_BASE, DUE_MAX, planDue } from "./due-plan"

const item = (over: Partial<DueItem> = {}): DueItem => ({
  id: "d",
  user_id: "u",
  name: "Netflix",
  day: "2027-01-15",
  cycle: "month",
  amount: 44900,
  currency: "COP",
  remind_days: 3,
  deleted_at: null,
  created_at: "2027-01-01T00:00:00Z",
  ...over,
})
const now = new Date(2027, 0, 1, 10, 0)

test("a las 9:00, los días antes que se eligieron, para los próximos cobros", () => {
  const plan = planDue([item()], now)
  expect(plan.map((n) => n.at)).toEqual([
    new Date(2027, 0, 12, 9),
    new Date(2027, 1, 12, 9),
    new Date(2027, 2, 12, 9),
  ])
  expect(plan[0]).toMatchObject({ id: DUE_ID_BASE, title: "Netflix" })
  expect(plan[0].body).toMatch(/^Se cobra en 3 días: .*44\.900\.$/)
})

test("una Fecha avisa una vez; sin aviso, vencida o con la hora pasada, ninguna", () => {
  const date = { cycle: null, amount: null, currency: null }
  const plan = planDue(
    [item({ ...date, name: "Pasaporte", day: "2027-03-01", remind_days: 30 })],
    now,
  )
  expect(plan).toHaveLength(1)
  expect(plan[0]).toMatchObject({ body: "Vence en 30 días.", at: new Date(2027, 0, 30, 9) })
  expect(planDue([item({ remind_days: null })], now)).toEqual([])
  expect(planDue([item({ ...date, day: "2026-12-01" })], now)).toEqual([])
  expect(planDue([item({ ...date, day: "2027-01-01", remind_days: 0 })], now)).toEqual([])
})

test("una semanal con aviso de 30 días también avisa", () => {
  const plan = planDue([item({ cycle: "week", day: "2027-01-04", remind_days: 30 })], now)
  expect(plan.map((n) => n.at)).toEqual([
    new Date(2027, 0, 2, 9),
    new Date(2027, 0, 9, 9),
    new Date(2027, 0, 16, 9),
  ])
})

test("con muchas, entran las más cercanas y los ids no se repiten ni se salen del rango", () => {
  const many = Array.from({ length: 40 }, (_, i) =>
    item({ day: `2027-01-${String((i % 28) + 1).padStart(2, "0")}` }),
  )
  const plan = planDue(many, now)
  expect(plan).toHaveLength(DUE_MAX)
  expect(new Set(plan.map((n) => n.id)).size).toBe(DUE_MAX)
  expect(Math.max(...plan.map((n) => n.id))).toBeLessThan(DUE_ID_BASE + DUE_MAX)
  expect(plan.every((n, i) => i === 0 || plan[i - 1].at <= n.at)).toBe(true)
})
