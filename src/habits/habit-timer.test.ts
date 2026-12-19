import { dayKey } from "@/core/lib/day"
import {
  elapsedSeconds,
  pausedValue,
  readTimer,
  shownSeconds,
  timerDeadline,
  TIMER_KEY,
  webTimerEffects,
  type Timer,
} from "@/habits/habit-timer"
import { habit } from "@/test/harness"

const { success } = vi.hoisted(() => ({ success: vi.fn() }))
vi.mock("sonner", () => ({ toast: { success } }))

const NOW = 1_800_000_000_000
const SECONDS = (n: number) => n * 1000

const timer = (over: Partial<Timer> = {}): Timer => ({
  habitId: "h1",
  startedAt: NOW,
  startedDay: dayKey(new Date(NOW)),
  ...over,
})

beforeEach(() => {
  vi.spyOn(Date, "now").mockReturnValue(NOW)
  localStorage.clear()
  success.mockClear()
})

afterEach(() => vi.restoreAllMocks())

test("pausar a los 90s sobre un acumulado de 10 min escribe 690s", () => {
  // 10 min = 600s + 90s = 690s exactos, sin round (0011).
  expect(pausedValue(600, timer(), NOW + SECONDS(90))).toBe(690)
})

test("pausar antes de 1s no escribe nada", () => {
  // <1s no hay nada que sumar, así que no hay upsert.
  expect(pausedValue(600, timer(), NOW + 500)).toBe(null)
})

test("reanudar parte del acumulado de la DB, no de cero", () => {
  const t = timer()
  // El acumulado viene en segundos (720s = 12 min).
  expect(shownSeconds(720, t, NOW)).toBe(720)
  expect(shownSeconds(720, t, NOW + SECONDS(60))).toBe(780)
})

test("un startedAt viejo en localStorage sobrevive al reload", () => {
  localStorage.setItem(TIMER_KEY, JSON.stringify({ habitId: "h1", startedAt: NOW - SECONDS(300) }))

  const t = readTimer()!
  expect(t.habitId).toBe("h1")
  expect(elapsedSeconds(t, NOW)).toBe(300)
})

test("ignora la clave legacy bita-timer", () => {
  localStorage.setItem("bita-timer", JSON.stringify({ habitId: "h1", startedAt: NOW }))
  expect(readTimer()).toBe(null)
})

test("localStorage con basura no rompe: no hay cronómetro corriendo", () => {
  localStorage.setItem(TIMER_KEY, "{no-json")
  expect(readTimer()).toBe(null)
})

test("timer viejo sin startedDay lo deriva de startedAt al leer", () => {
  const startedAt = NOW - SECONDS(300)
  localStorage.setItem(TIMER_KEY, JSON.stringify({ habitId: "h1", startedAt }))

  const t = readTimer()!
  expect(t.startedDay).toBe(dayKey(new Date(startedAt)))
})

test("timerDeadline: good por debajo del target devuelve el timestamp exacto de la meta", () => {
  const h = habit({ kind: "good", metric: "time", target: 25 * 60 })
  // 10 min hechos -> faltan 15 min (900s)
  expect(timerDeadline(h, 10 * 60, NOW)).toBe(NOW + SECONDS(15 * 60))
})

test("timerDeadline: good ya cumplido o bad devuelven null (sin auto-finish)", () => {
  const good = habit({ kind: "good", metric: "time", target: 25 * 60 })
  const bad = habit({ kind: "bad", metric: "time", target: 25 * 60 })
  expect(timerDeadline(good, 25 * 60, NOW)).toBe(null)
  expect(timerDeadline(good, 30 * 60, NOW)).toBe(null)
  expect(timerDeadline(bad, 0, NOW)).toBe(null)
})

test("webTimerEffects.onFinish anuncia minutos derivados de segundos", () => {
  const h = habit({ name: "Leer", kind: "good", metric: "time", target: 25 * 60 })
  webTimerEffects.onFinish(h, 25 * 60)
  expect(success).toHaveBeenCalledWith("Leer — 25 min listos")
})
