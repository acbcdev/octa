import { waitFor } from "@testing-library/react"
import { todayKey } from "@/core/lib/day"
import { SNAPSHOT_KEY, useSnapshot } from "@/core/lib/snapshot"
import type { HabitLogRow, Snapshot } from "@/core/store/types"
import { store as appStore } from "@/core/store"
import { planHabitLogWrite, useSetDay, type SetDayInput } from "@/habits/habits.api"
import { habit, habitLogRow, renderApp } from "@/test/harness"
import type { Habit } from "@/core/types/database"

// Seam Store (spec habit-quick-increment): el +1 se decide en el sow optimista, leyendo el cache
// en el instante del mutate — no la render, que puede estar vieja. Dos mutates seguidos sin await
// reproducen el doble tap rápido sin esperar timers.
let mutateDay!: (input: SetDayInput) => void

function Probe() {
  // Monta la query del snapshot: sin esto el cache nunca carga y el onMutate no tiene nada.
  useSnapshot((s) => s.habitLog)
  const setDay = useSetDay()
  mutateDay = (input) => setDay.mutate(input)
  return null
}

const countHabit = (over: Partial<Habit> = {}) =>
  habit({ id: "h1", name: "Gym", metric: "count", target: 3, period: "day", ...over })

function renderProbe(h: Habit, habitLog: HabitLogRow[] = []) {
  return renderApp(<Probe />, { habits: [h], habitLog })
}

// ── Planificador puro (planHabitLogWrite) ───────────────────────────────────

describe("planHabitLogWrite", () => {
  test("week: value consolida en repDay, pone en 0 otras filas del período y preserva target congelado", () => {
    const h = countHabit({ period: "week", target: 5 })
    const log: HabitLogRow[] = [
      habitLogRow({ habit_id: "h1", day: "2026-08-17", amount: 2, target: 3 }), // lunes (misma sem)
      habitLogRow({ habit_id: "h1", day: "2026-08-18", amount: 1, target: 4 }), // martes (misma sem)
      habitLogRow({ habit_id: "h1", day: "2026-08-10", amount: 3, target: 3 }), // semana pasada (no tocar)
      habitLogRow({ habit_id: "h2", day: "2026-08-17", amount: 9, target: 9 }), // otro hábito (no tocar)
    ]

    const writes = planHabitLogWrite(log, {
      habit: h,
      day: "2026-08-20", // jueves = repDay
      value: 2,
      scope: "period",
    })

    expect(writes).toEqual([
      { habit_id: "h1", day: "2026-08-17", amount: 0, target: 3 },
      { habit_id: "h1", day: "2026-08-18", amount: 0, target: 4 },
      { habit_id: "h1", day: "2026-08-20", amount: 2, target: 5 },
    ])
  })

  test("week: delta negativo con repDay en 0 descuenta del progreso en días previos del período", () => {
    const h = countHabit({ period: "week", target: 3 })
    const log: HabitLogRow[] = [
      habitLogRow({ habit_id: "h1", day: "2026-08-17", amount: 2, target: 4 }),
      habitLogRow({ habit_id: "h1", day: "2026-08-18", amount: 1, target: 3 }),
    ]

    const writes = planHabitLogWrite(log, {
      habit: h,
      day: "2026-08-20", // repDay sin fila (0)
      delta: -1,
      scope: "period",
    })

    expect(writes).toEqual([
      { habit_id: "h1", day: "2026-08-17", amount: 0, target: 4 },
      { habit_id: "h1", day: "2026-08-18", amount: 0, target: 3 },
      { habit_id: "h1", day: "2026-08-20", amount: 2, target: 3 },
    ])
  })

  test("month: delta negativo con repDay en 0 descuenta del total mensual con piso en 0", () => {
    const h = countHabit({ period: "month", target: 4 })
    const log: HabitLogRow[] = [
      habitLogRow({ habit_id: "h1", day: "2026-08-01", amount: 1, target: 2 }),
      habitLogRow({ habit_id: "h1", day: "2026-07-15", amount: 5, target: 2 }), // mes anterior
    ]

    const writes = planHabitLogWrite(log, {
      habit: h,
      day: "2026-08-20",
      delta: -5,
      scope: "period",
    })

    expect(writes).toEqual([
      { habit_id: "h1", day: "2026-08-01", amount: 0, target: 2 },
      { habit_id: "h1", day: "2026-08-20", amount: 0, target: 4 },
    ])
  })

  test("week: delta positivo o negativo absorbible por repDay no toca otras filas del período", () => {
    const h = countHabit({ period: "week", target: 5 })
    const log: HabitLogRow[] = [
      habitLogRow({ habit_id: "h1", day: "2026-08-17", amount: 2, target: 3 }),
      habitLogRow({ habit_id: "h1", day: "2026-08-20", amount: 2, target: 3 }),
    ]

    expect(
      planHabitLogWrite(log, { habit: h, day: "2026-08-20", delta: 1, scope: "period" }),
    ).toEqual([{ habit_id: "h1", day: "2026-08-20", amount: 3, target: 3 }])

    expect(
      planHabitLogWrite(log, { habit: h, day: "2026-08-20", delta: -1, scope: "period" }),
    ).toEqual([{ habit_id: "h1", day: "2026-08-20", amount: 1, target: 3 }])
  })
})

// ── Mutación atómica sobre localStore + QueryClient ─────────────────────────

test("dos mutaciones rápidas con delta +1 suman 2, no dos veces 1", async () => {
  const h = countHabit()
  const { qc, store } = renderProbe(h)
  await waitFor(() => expect(qc.getQueryData<Snapshot>(SNAPSHOT_KEY)).toBeTruthy())

  mutateDay({ habit: h, day: todayKey(), delta: 1 })
  mutateDay({ habit: h, day: todayKey(), delta: 1 })

  await waitFor(() =>
    expect(qc.getQueryData<Snapshot>(SNAPSHOT_KEY)?.habitLog).toEqual([
      expect.objectContaining({ habit_id: "h1", day: todayKey(), amount: 2, target: 3 }),
    ]),
  )
  const snap = await store.snapshot()
  expect(snap.habitLog.find((r) => r.habit_id === "h1")?.amount).toBe(2)
})

test("delta −1 desde cero queda en cero, nunca negativo", async () => {
  const h = countHabit()
  const { qc } = renderProbe(h)
  await waitFor(() => expect(qc.getQueryData<Snapshot>(SNAPSHOT_KEY)).toBeTruthy())

  mutateDay({ habit: h, day: todayKey(), delta: -1 })
  await waitFor(() => expect(qc.getQueryData<Snapshot>(SNAPSHOT_KEY)?.habitLog[0]?.amount).toBe(0))
})

test("value es un set absoluto: el toggle de check escribe 0/1 tal cual", async () => {
  const h = habit({ id: "h1", metric: "check", target: 1 })
  const { qc } = renderProbe(h)
  await waitFor(() => expect(qc.getQueryData<Snapshot>(SNAPSHOT_KEY)).toBeTruthy())

  mutateDay({ habit: h, day: todayKey(), value: 1 })
  await waitFor(() => expect(qc.getQueryData<Snapshot>(SNAPSHOT_KEY)?.habitLog[0]?.amount).toBe(1))
  mutateDay({ habit: h, day: todayKey(), value: 0 })
  await waitFor(() => expect(qc.getQueryData<Snapshot>(SNAPSHOT_KEY)?.habitLog[0]?.amount).toBe(0))
})

test("fila nueva congela el target del hábito (ADR 0009); fila vieja lo conserva", async () => {
  const h = countHabit({ target: 5 })
  const { qc } = renderProbe(h, [habitLogRow({ habit_id: "h1", amount: 1, target: 3 })])
  await waitFor(() => expect(qc.getQueryData<Snapshot>(SNAPSHOT_KEY)).toBeTruthy())

  mutateDay({ habit: h, day: todayKey(), delta: 1 })
  await waitFor(() =>
    expect(qc.getQueryData<Snapshot>(SNAPSHOT_KEY)?.habitLog).toEqual([
      expect.objectContaining({ habit_id: "h1", amount: 2, target: 3 }),
    ]),
  )
})

test("semanal: delta negativo con repDay en 0 reduce el total del período en cache y store", async () => {
  const h = countHabit({ period: "week", target: 3 })
  const { qc, store } = renderProbe(h, [
    habitLogRow({ habit_id: "h1", day: "2026-08-17", amount: 3, target: 4 }),
  ])
  await waitFor(() => expect(qc.getQueryData<Snapshot>(SNAPSHOT_KEY)).toBeTruthy())

  mutateDay({ habit: h, day: "2026-08-20", delta: -1, scope: "period" })

  await waitFor(() =>
    expect(qc.getQueryData<Snapshot>(SNAPSHOT_KEY)?.habitLog).toEqual([
      { habit_id: "h1", day: "2026-08-17", amount: 0, target: 4 },
      { habit_id: "h1", day: "2026-08-20", amount: 2, target: 3 },
    ]),
  )
  const snap = await store.snapshot()
  expect(snap.habitLog).toEqual([
    { habit_id: "h1", day: "2026-08-17", amount: 0, target: 4 },
    { habit_id: "h1", day: "2026-08-20", amount: 2, target: 3 },
  ])
})

test("semanal: fallo de persistencia revierte todo el período en un solo rollback atómico", async () => {
  const h = countHabit({ period: "week", target: 5 })
  const initial: HabitLogRow[] = [
    habitLogRow({ habit_id: "h1", day: "2026-08-17", amount: 2, target: 3 }),
    habitLogRow({ habit_id: "h1", day: "2026-08-18", amount: 1, target: 3 }),
  ]
  const { qc } = renderProbe(h, initial)
  await waitFor(() => expect(qc.getQueryData<Snapshot>(SNAPSHOT_KEY)).toBeTruthy())

  let rejectSave!: (err: Error) => void
  const saveSpy = vi.spyOn(appStore, "save").mockImplementationOnce(
    () =>
      new Promise<void>((_resolve, reject) => {
        rejectSave = reject
      }),
  )
  try {
    mutateDay({ habit: h, day: "2026-08-20", value: 4, scope: "period" })
    // Primero aplica el sow optimista consolidando todo el período en un solo paso.
    await waitFor(() =>
      expect(qc.getQueryData<Snapshot>(SNAPSHOT_KEY)?.habitLog).toEqual([
        { habit_id: "h1", day: "2026-08-17", amount: 0, target: 3 },
        { habit_id: "h1", day: "2026-08-18", amount: 0, target: 3 },
        { habit_id: "h1", day: "2026-08-20", amount: 4, target: 5 },
      ]),
    )
    // Al fallar, todo el período vuelve atrás de una vez.
    rejectSave(new Error("boom"))
    await waitFor(() => expect(qc.getQueryData<Snapshot>(SNAPSHOT_KEY)?.habitLog).toEqual(initial))
  } finally {
    saveSpy.mockRestore()
  }
})
