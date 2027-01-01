import { EMPTY_SNAPSHOT } from "@/core/store/types"
import { amountText, goalEntries, leftText, paceText } from "@/goals/goals"
import { goal, goalLogRow, habit, habitLogRow, readRow } from "@/test/harness"
import type { Snapshot } from "@/core/store/types"

const one = (snap: Partial<Snapshot>, today: string) => {
  const { current, ended } = goalEntries({ ...EMPTY_SNAPSHOT, ...snap }, today)
  return [...current, ...ended][0]
}

test("con un hábito, suma lo que registró dentro del plazo", () => {
  const h = habit({ id: "h" })
  const g = goal({ habit_id: "h", target: 150, start_day: "2027-01-01", end_day: "2027-12-31" })
  const habitLog = ["2026-12-31", "2027-01-01", "2027-06-01", "2028-01-01"].map((day) =>
    habitLogRow({ habit_id: "h", day }),
  )
  const other = habitLogRow({ habit_id: "otro", day: "2027-01-02" })
  const snap = { goals: [g], habits: [h], habitLog: [...habitLog, other] }
  expect(one(snap, "2027-06-02").state.total).toBe(2)
  // Con el hábito eliminado, lo registrado sigue contando.
  const gone = one({ ...snap, habits: [] }, "2027-06-02")
  expect(gone.state.total).toBe(2)
  expect(gone.habit).toBeNull()
})

test("el hábito de leer suma los repasos, que no están en habit_log", () => {
  const h = habit({ id: "h", tracks: "reads", metric: "count", target: 3 })
  const g = goal({ habit_id: "h", target: 10 })
  const reads = ["2027-02-01T15:00:00Z", "2027-02-01T16:00:00Z", "2027-02-03T15:00:00Z"].map(
    (read_at) => readRow({ read_at }),
  )
  expect(one({ goals: [g], habits: [h], reads }, "2027-02-04").state.total).toBe(3)
})

test("a mano, suma avances y resta retiros, sin ruido de decimales", () => {
  const g = goal({ id: "g", unit: "USD", target: 0.3 })
  const goalLog = [0.1, 0.5, -0.3].map((amount) => goalLogRow({ goal_id: "g", amount }))
  const { state } = one({ goals: [g], goalLog }, "2027-02-01")
  expect(state.total).toBe(0.3)
  expect(state).toMatchObject({ met: true, done: 1, behind: 0, pace: null })
})

test("compara con un ritmo parejo: hoy no cuenta hasta que termine", () => {
  const g = goal({ target: 10, start_day: "2027-01-01", end_day: "2027-01-10" })
  expect(one({ goals: [g] }, "2027-01-01").state).toMatchObject({ expected: 0, behind: 0 })
  expect(one({ goals: [g] }, "2027-01-06").state).toMatchObject({ expected: 0.5, behind: 5 })
  const early = one({ goals: [g] }, "2026-12-01").state
  expect(early).toMatchObject({ expected: 0, behind: 0, pace: { amount: 1, per: "día" } })
})

test("dice cuánto falta en el período que da una cifra útil", () => {
  const text = (over: Parameters<typeof goal>[0], today = "2027-01-01") => {
    const entry = one({ goals: [goal(over)] }, today)
    return [leftText(entry), paceText(entry)].filter(Boolean).join(" · ")
  }
  expect(text({ target: 150 })).toBe("Faltan 150 · 2,9 por semana")
  expect(text({ target: 12 })).toBe("Faltan 12 · 1 por mes")
  // Menos de una por mes: no hay ritmo que decir.
  expect(text({ target: 2 })).toBe("Faltan 2")
  expect(text({ target: 100 * 3600, unit: "time" })).toBe("Faltan 100 h · 16 min por día")
  expect(text({ target: 1200, unit: "EUR" })).toBe("Faltan EUR 1.200 · EUR 100 por mes")
  // Sin un mes por delante, la plata va por semana.
  expect(text({ target: 100, unit: "EUR" }, "2027-12-18")).toBe(
    "Faltan EUR 100 · EUR 50 por semana",
  )
  // El último día falta todo hoy; después ya no hay ritmo.
  expect(text({ target: 5 }, "2027-12-31")).toBe("Faltan 5 · 5 por día")
  expect(text({ target: 5 }, "2028-01-01")).toBe("Faltan 5")
})

test("en curso va primero la que vence antes; la pasada sale aparte", () => {
  const goals = [
    goal({ id: "hecha", end_day: "2027-03-31" }),
    goal({ id: "dic", end_day: "2027-12-31" }),
    goal({ id: "mar", end_day: "2027-03-31" }),
    goal({ id: "ene", end_day: "2027-01-31" }),
  ]
  const goalLog = [goalLogRow({ goal_id: "hecha", amount: 10 })]
  const { current, ended } = goalEntries({ ...EMPTY_SNAPSHOT, goals, goalLog }, "2027-03-31")
  // Las cumplidas, al final.
  expect(current.map((e) => e.goal.id)).toEqual(["mar", "dic", "hecha"])
  expect(ended.map((e) => e.goal.id)).toEqual(["ene"])
})

test("escribe cada cantidad en su unidad", () => {
  expect(amountText(1234.5, "count")).toBe("1.234,5")
  expect(amountText(1500, "time")).toBe("25 min")
  expect(amountText(5400, "time")).toBe("1,5 h")
  expect(amountText(-300, "EUR")).toBe("−EUR 300")
})
