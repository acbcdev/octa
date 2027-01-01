import { createElement } from "react"
import { act, fireEvent, screen, waitFor } from "@testing-library/react"
import { dayKey } from "@/core/lib/day"
import { setStored } from "@/core/hooks/use-stored"
import {
  formatClock,
  HabitTimerHost,
  TimerEffectsContext,
  useHabitTimer,
  webTimerEffects,
  type TimerEffects,
} from "@/habits/habit-timer"
import { habit, habitLogRow, renderApp } from "@/test/harness"
import type { Snapshot } from "@/core/store/types"
import type { Habit } from "@/core/types/database"

const { success } = vi.hoisted(() => ({ success: vi.fn() }))
vi.mock("sonner", () => ({ toast: { success } }))

vi.mock("@/core/store", async () => {
  const { localStore } = await import("@/core/store/local-store")
  return { store: localStore() }
})

const TIMER_KEY = "bita-timer:v1"
const NOW = 1_800_000_000_000
const TODAY = dayKey(new Date(NOW))
const SEC = 1000

function timeHabit(over: Partial<Habit> = {}): Habit {
  return habit({
    id: "h1",
    name: "Leer",
    kind: "good",
    metric: "time",
    target: 25 * 60,
    period: "day",
    created_at: "2026-08-01T12:00:00Z",
    ...over,
  })
}

function fakeEffects() {
  return {
    onStart: vi.fn<TimerEffects["onStart"]>(),
    onCancel: vi.fn<TimerEffects["onCancel"]>(),
    onFinish: vi.fn<TimerEffects["onFinish"]>(),
  }
}

function TimerProbe({ habits }: { habits: Habit[] }) {
  const { runningId, shown, clock, toggle } = useHabitTimer()
  return createElement(
    "div",
    null,
    createElement("span", { "data-testid": "running" }, runningId ?? "none"),
    createElement("span", { "data-testid": "shown" }, String(shown)),
    createElement("span", { "data-testid": "clock" }, clock ?? "idle"),
    ...habits.map((h) =>
      createElement("button", { key: h.id, onClick: () => toggle(h) }, `toggle-${h.id}`),
    ),
  )
}

async function mountSeam(
  seed: Partial<Snapshot>,
  effects = fakeEffects(),
  extraHosts: TimerEffects[] = [],
) {
  const habits = seed.habits ?? []
  const res = renderApp(
    createElement(
      TimerEffectsContext.Provider,
      { value: effects },
      createElement(HabitTimerHost),
      ...extraHosts.map((fx, i) =>
        createElement(
          TimerEffectsContext.Provider,
          { key: i, value: fx },
          createElement(HabitTimerHost),
        ),
      ),
      createElement(TimerProbe, { habits }),
    ),
    seed,
  )
  await waitFor(() => expect(res.qc.getQueryData(["snapshot"])).toBeDefined())
  return { ...res, effects }
}

let nowSpy: ReturnType<typeof vi.spyOn>

beforeEach(() => {
  nowSpy = vi.spyOn(Date, "now").mockReturnValue(NOW)
  localStorage.clear()
  success.mockClear()
})

afterEach(() => vi.restoreAllMocks())

// ── Arranque, avance y pausa ────────────────────────────────────────────────

test("reanudar parte del acumulado de la DB, avanza en cada tick y calcula deadline exacto", async () => {
  const h = timeHabit({ id: "h1", target: 25 * 60 })
  const { effects } = await mountSeam({
    habits: [h],
    habitLog: [habitLogRow({ habit_id: "h1", day: TODAY, amount: 12 * 60, target: 25 * 60 })],
  })

  vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] })
  try {
    fireEvent.click(screen.getByRole("button", { name: "toggle-h1" }))

    expect(screen.getByTestId("running")).toHaveTextContent("h1")
    expect(screen.getByTestId("shown")).toHaveTextContent("720")
    expect(screen.getByTestId("clock")).toHaveTextContent("12:00")
    // 12 min hechos de 25 min -> faltan 13 min (780s) exactos desde NOW.
    expect(effects.onStart).toHaveBeenCalledWith(h, NOW + 13 * 60 * SEC, expect.any(Number))

    nowSpy.mockReturnValue(NOW + 60 * SEC)
    act(() => {
      vi.advanceTimersByTime(1000)
    })
    expect(screen.getByTestId("shown")).toHaveTextContent("780")
    expect(screen.getByTestId("clock")).toHaveTextContent("13:00")
  } finally {
    vi.useRealTimers()
  }
})

test("pausar a los 90s sobre un acumulado de 10 min escribe 690s exactos y dispara un solo onCancel", async () => {
  const h = timeHabit({ id: "h1", target: 25 * 60 })
  const { store, effects } = await mountSeam({
    habits: [h],
    habitLog: [habitLogRow({ habit_id: "h1", day: TODAY, amount: 600, target: 25 * 60 })],
  })

  fireEvent.click(screen.getByRole("button", { name: "toggle-h1" }))

  nowSpy.mockReturnValue(NOW + 90 * SEC)
  fireEvent.click(screen.getByRole("button", { name: "toggle-h1" }))

  await waitFor(async () => {
    expect((await store.snapshot()).habitLog).toEqual([
      { habit_id: "h1", day: TODAY, amount: 690, target: 25 * 60 },
    ])
  })
  expect(effects.onCancel).toHaveBeenCalledTimes(1)
  expect(screen.getByTestId("running")).toHaveTextContent("none")
})

test("pausar antes de 1s no escribe nada en habit_log pero cancela una sola vez", async () => {
  const h = timeHabit({ id: "h1", target: 25 * 60 })
  const { store, effects } = await mountSeam({
    habits: [h],
    habitLog: [habitLogRow({ habit_id: "h1", day: TODAY, amount: 600, target: 25 * 60 })],
  })

  fireEvent.click(screen.getByRole("button", { name: "toggle-h1" }))

  nowSpy.mockReturnValue(NOW + 500)
  fireEvent.click(screen.getByRole("button", { name: "toggle-h1" }))

  expect(effects.onCancel).toHaveBeenCalledTimes(1)
  expect((await store.snapshot()).habitLog).toEqual([
    { habit_id: "h1", day: TODAY, amount: 600, target: 25 * 60 },
  ])
})

test("arrancar good ya cumplido o bad pasa deadline=null a onStart", async () => {
  const doneGood = timeHabit({ id: "h1", kind: "good", target: 25 * 60 })
  const bad = timeHabit({ id: "h2", name: "Redes", kind: "bad", target: 25 * 60 })
  const { effects } = await mountSeam({
    habits: [doneGood, bad],
    habitLog: [habitLogRow({ habit_id: "h1", day: TODAY, amount: 25 * 60, target: 25 * 60 })],
  })

  fireEvent.click(screen.getByRole("button", { name: "toggle-h1" }))
  expect(effects.onStart).toHaveBeenLastCalledWith(doneGood, null, expect.any(Number))

  fireEvent.click(screen.getByRole("button", { name: "toggle-h2" }))
  expect(effects.onCancel).toHaveBeenCalledTimes(1)
  expect(effects.onStart).toHaveBeenLastCalledWith(bad, null, expect.any(Number))
})

// ── Cambio de hábito y auto-finish ──────────────────────────────────────────

test("cambiar de hábito guarda el anterior, cancela una vez y arranca el nuevo", async () => {
  const h1 = timeHabit({ id: "h1", name: "Leer", target: 60 * 60 })
  const h2 = timeHabit({ id: "h2", name: "Meditar", target: 15 * 60 })
  const { store, effects } = await mountSeam({ habits: [h1, h2], habitLog: [] })

  fireEvent.click(screen.getByRole("button", { name: "toggle-h1" }))

  nowSpy.mockReturnValue(NOW + 120 * SEC)
  fireEvent.click(screen.getByRole("button", { name: "toggle-h2" }))

  await waitFor(async () => {
    expect((await store.snapshot()).habitLog).toEqual([
      { habit_id: "h1", day: TODAY, amount: 120, target: 60 * 60 },
    ])
  })
  expect(effects.onCancel).toHaveBeenCalledTimes(1)
  expect(effects.onStart).toHaveBeenLastCalledWith(
    h2,
    NOW + 120 * SEC + 15 * 60 * SEC,
    expect.any(Number),
  )
  expect(screen.getByTestId("running")).toHaveTextContent("h2")
})

test("auto-finish guarda el total, dispara onFinish una vez y no dispara onCancel", async () => {
  const h = timeHabit({ id: "h1", target: 20 * 60 })
  const { store, effects } = await mountSeam({
    habits: [h],
    habitLog: [habitLogRow({ habit_id: "h1", day: TODAY, amount: 18 * 60, target: 20 * 60 })],
  })

  act(() => {
    setStored(
      TIMER_KEY,
      JSON.stringify({ habitId: "h1", startedAt: NOW - 3 * 60 * SEC, startedDay: TODAY }),
    )
  })

  await waitFor(() => expect(effects.onFinish).toHaveBeenCalledTimes(1))
  expect(effects.onFinish).toHaveBeenCalledWith(h, 21 * 60)
  expect(effects.onCancel).not.toHaveBeenCalled()
  expect((await store.snapshot()).habitLog).toEqual([
    { habit_id: "h1", day: TODAY, amount: 21 * 60, target: 20 * 60 },
  ])
  expect(localStorage.getItem(TIMER_KEY)).toBe(null)
})

// ── Persistencia, legacy y basura en localStorage ───────────────────────────

test.each([
  { state: "sin startedDay", startedDay: undefined },
  { state: "con startedDay vacío", startedDay: "" },
])(
  "un timer persistido $state sobrevive al reload y acredita al día derivado de startedAt",
  async ({ startedDay }) => {
    const startedAt = NOW - 300 * SEC
    const h = timeHabit({ id: "h1", target: 60 * 60 })
    const { store } = await mountSeam({ habits: [h], habitLog: [] })

    act(() => {
      setStored(TIMER_KEY, JSON.stringify({ habitId: "h1", startedAt, startedDay }))
    })

    expect(screen.getByTestId("running")).toHaveTextContent("h1")
    expect(screen.getByTestId("shown")).toHaveTextContent("300")
    expect(screen.getByTestId("clock")).toHaveTextContent("05:00")

    fireEvent.click(screen.getByRole("button", { name: "toggle-h1" }))
    await waitFor(async () => {
      expect((await store.snapshot()).habitLog).toEqual([
        { habit_id: "h1", day: dayKey(new Date(startedAt)), amount: 300, target: 60 * 60 },
      ])
    })
  },
)

test("ignora la clave legacy bita-timer y no rompe con JSON corrupto en TIMER_KEY", async () => {
  const h = timeHabit({ id: "h1" })
  await mountSeam({ habits: [h], habitLog: [] })

  act(() => {
    localStorage.setItem("bita-timer", JSON.stringify({ habitId: "h1", startedAt: NOW }))
    setStored(TIMER_KEY, "{no-json")
  })
  expect(screen.getByTestId("running")).toHaveTextContent("none")
  expect(screen.getByTestId("clock")).toHaveTextContent("idle")
})

// ── Cross-tab StorageEvent y aislamiento de instancias ──────────────────────

test("cross-tab start mientras está idle sincroniza la UI sin disparar onCancel espurio", async () => {
  const h = timeHabit({ id: "h1", target: 60 * 60 })
  const { effects } = await mountSeam({ habits: [h], habitLog: [] })

  act(() => {
    localStorage.setItem(
      TIMER_KEY,
      JSON.stringify({ habitId: "h1", startedAt: NOW, startedDay: TODAY }),
    )
    window.dispatchEvent(new StorageEvent("storage", { key: TIMER_KEY }))
  })

  expect(screen.getByTestId("running")).toHaveTextContent("h1")
  expect(effects.onCancel).not.toHaveBeenCalled()
})

test("cross-tab localStorage.clear() (key === null) cancela si había timer activo y no si estaba idle", async () => {
  const h = timeHabit({ id: "h1", target: 60 * 60 })
  const { effects } = await mountSeam({ habits: [h], habitLog: [] })

  // Idle + clear externo: sin onCancel espurio.
  act(() => {
    localStorage.clear()
    window.dispatchEvent(new StorageEvent("storage", { key: null }))
  })
  expect(effects.onCancel).not.toHaveBeenCalled()

  // Activo + clear externo: dispara onCancel una vez.
  fireEvent.click(screen.getByRole("button", { name: "toggle-h1" }))
  expect(screen.getByTestId("running")).toHaveTextContent("h1")

  // Clave no relacionada no cancela el timer activo.
  act(() => {
    window.dispatchEvent(new StorageEvent("storage", { key: "other-key" }))
  })
  expect(effects.onCancel).not.toHaveBeenCalled()

  act(() => {
    localStorage.clear()
    window.dispatchEvent(new StorageEvent("storage", { key: null }))
  })
  expect(screen.getByTestId("running")).toHaveTextContent("none")
  expect(effects.onCancel).toHaveBeenCalledTimes(1)
})

test("dos instancias de HabitTimerHost con TimerEffects independientes no comparten estado global", async () => {
  const h1 = timeHabit({ id: "h1", name: "Leer", target: 60 * 60 })
  const h2 = timeHabit({ id: "h2", name: "Meditar", target: 60 * 60 })
  const fxA = fakeEffects()
  const fxB = fakeEffects()
  await mountSeam({ habits: [h1, h2], habitLog: [] }, fxA, [fxB])

  // Arranca h1 y cambia a h2 en el mismo timestamp NOW: solo fxA (del toggle) recibe onCancel.
  fireEvent.click(screen.getByRole("button", { name: "toggle-h1" }))
  fireEvent.click(screen.getByRole("button", { name: "toggle-h2" }))
  expect(fxA.onCancel).toHaveBeenCalledTimes(1)
  expect(fxB.onCancel).not.toHaveBeenCalled()

  // Borrado cross-tab del timer activo (mismo startedAt NOW): ambos hosts cancelan su propia alarma.
  act(() => {
    localStorage.removeItem(TIMER_KEY)
    window.dispatchEvent(new StorageEvent("storage", { key: TIMER_KEY }))
  })
  expect(fxA.onCancel).toHaveBeenCalledTimes(2)
  expect(fxB.onCancel).toHaveBeenCalledTimes(1)
})

test("formatClock y webTimerEffects.onFinish formatean minutos/segundos correctamente", () => {
  expect(formatClock(0)).toBe("00:00")
  expect(formatClock(90)).toBe("01:30")
  expect(formatClock(3599)).toBe("59:59")
  expect(formatClock(5400)).toBe("1:30:00")

  const h = habit({ name: "Leer", kind: "good", metric: "time", target: 25 * 60 })
  webTimerEffects.onFinish(h, 25 * 60)
  expect(success).toHaveBeenCalledWith("Leer — 25 min listos")
})
