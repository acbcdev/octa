// Integración del Cronómetro contra localStore() + fake TimerEffects:
// - Host a nivel app (<HabitTimerHost />): auto-finish sin ninguna vista hoja montada, timeout
//   exacto al deadline (cero setInterval de 1s), idempotencia entre instancias/tabs.
// - Cross-midnight (spec habit-timer-attribution): pausa y auto-finish acreditan a startedDay.
// - Puerto TimerEffects: onStart(habit, deadline) sincrónico al play, onCancel en pausa/cambio/clear
//   externo, onFinish al cruzar meta.
// - Sincronización cross-tab vía storage event y MiniTimer sobre habitTileState.
import { useEffect, useState, type ReactNode } from "react"
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react"
import { HabitTiles } from "@/habits/habit-tiles"
import { MiniTimer } from "@/habits/mini-timer"
import {
  HabitTimerHost,
  TimerEffectsContext,
  type TimerCommand,
  type TimerEffects,
} from "@/habits/habit-timer"
import { HabitZoomHost } from "@/habits/habit-zoom"
import { HabitOverlayContext } from "@/habits/habit-overlay-context"
import { dayKey } from "@/core/lib/day"
import { setStored } from "@/core/hooks/use-stored"
import { store as appStore } from "@/core/store"
import { habit, habitLogRow, renderApp } from "@/test/harness"
import type { Snapshot } from "@/core/store/types"

vi.mock("@/core/store", async () => {
  const { localStore } = await import("@/core/store/local-store")
  return { store: localStore() }
})

// Lunes 20 de agosto de 2026, 00:19. El timer arrancó el domingo 19 a las 23:59 — el caso
// verbatim del spec. Todo determinista: Date.now mockeado, timer sembrado en localStorage.
const NOW = new Date(2026, 7, 20, 0, 19, 0)
const STARTED_AT = NOW.getTime() - 20 * 60 * 1000 // dom 19, 23:59
const DAY_START = "2026-08-19"

const TIMER_KEY = "bita-timer:v1"
const MIN = 60

function timeHabit(over = {}) {
  return habit({
    id: "h1",
    name: "Leer",
    kind: "good",
    metric: "time",
    target: 60 * MIN, // 60 min/día en segundos (0011)
    period: "day",
    created_at: "2026-08-01T12:00:00Z",
    ...over,
  })
}

function fakeEffects() {
  const effects: TimerEffects & {
    onStart: ReturnType<typeof vi.fn<TimerEffects["onStart"]>>
    onCancel: ReturnType<typeof vi.fn<TimerEffects["onCancel"]>>
    onFinish: ReturnType<typeof vi.fn<TimerEffects["onFinish"]>>
  } = {
    onStart: vi.fn(),
    onCancel: vi.fn(),
    onFinish: vi.fn(),
  }
  return effects
}

// renderApp hace localStorage.clear() al seedear, así que el timer se siembra en un useEffect
// del mount vía setStored(TIMER_KEY, ...) para que useStored() reaccione de inmediato.
type TimerOver = { habitId?: string; startedDay?: string; startedAt?: number }

function TimerSeed({ over }: { over: TimerOver }) {
  useEffect(() => {
    setStored(TIMER_KEY, JSON.stringify({ habitId: "h1", startedAt: STARTED_AT, ...over }))
  }, [over])
  return null
}

function TestZoomShell({ children }: { children: ReactNode }) {
  const [zoomId, setZoomId] = useState<string | null>(null)
  return (
    <HabitOverlayContext.Provider value={{ openZoom: setZoomId, openHabits: () => {} }}>
      {children}
      {zoomId && <HabitZoomHost habitId={zoomId} onClose={() => setZoomId(null)} />}
    </HabitOverlayContext.Provider>
  )
}

function mountTimerApp(
  ui: ReactNode,
  seed: Partial<Snapshot>,
  effects = fakeEffects(),
  timerOver?: TimerOver,
) {
  const res = renderApp(
    <TimerEffectsContext.Provider value={effects}>
      {timerOver !== undefined && <TimerSeed over={timerOver} />}
      <HabitTimerHost />
      <TestZoomShell>{ui}</TestZoomShell>
    </TimerEffectsContext.Provider>,
    seed,
  )
  return { ...res, effects }
}

let nowSpy: ReturnType<typeof vi.spyOn>

beforeEach(() => {
  nowSpy = vi.spyOn(Date, "now").mockReturnValue(NOW.getTime())
})

afterEach(() => vi.restoreAllMocks())

// ── Host a nivel app (sin vistas hoja montadas) ─────────────────────────────

test("auto-finish corre con sólo <HabitTimerHost /> montado (sin HabitTiles ni MiniTimer)", async () => {
  // Simula ?focus=1 o mobile fuera de Hoy: cero vistas de reloj montadas, pero el host en Shell
  // acredita a startedDay, limpia TIMER_KEY y dispara onFinish.
  nowSpy.mockReturnValue(new Date(2026, 7, 20, 0, 2, 0).getTime())
  const h = timeHabit({ target: 20 * MIN })
  const seed: Partial<Snapshot> = {
    habits: [h],
    habitLog: [habitLogRow({ habit_id: "h1", day: DAY_START, amount: 18 * MIN, target: 20 * MIN })],
  }
  const { store, effects } = mountTimerApp(null, seed, fakeEffects(), {})

  await waitFor(async () => {
    expect((await store.snapshot()).habitLog).toEqual([
      { habit_id: "h1", day: DAY_START, amount: 21 * MIN, target: 20 * MIN },
    ])
  })
  expect(effects.onFinish).toHaveBeenCalledTimes(1)
  expect(effects.onFinish).toHaveBeenCalledWith(h, 21 * MIN)
  expect(effects.onCancel).not.toHaveBeenCalled()
  expect(localStorage.getItem(TIMER_KEY)).toBe(null)
})

test("HabitTimerHost no instala ningún setInterval de 1s y auto-termina al deadline exacto", async () => {
  nowSpy.mockRestore()
  const intervalSpy = vi.spyOn(globalThis, "setInterval")
  const today = dayKey(new Date())
  const h = timeHabit({ target: 20 * MIN })
  const seed: Partial<Snapshot> = {
    habits: [h],
    habitLog: [habitLogRow({ habit_id: "h1", day: today, amount: 18 * MIN, target: 20 * MIN })],
  }
  // Faltan ~200ms para los 20 min.
  const { effects } = mountTimerApp(null, seed, fakeEffects(), {
    startedAt: Date.now() - 2 * MIN * 1000 + 200,
    startedDay: today,
  })

  await waitFor(() => expect(effects.onFinish).toHaveBeenCalledWith(h, 20 * MIN), {
    timeout: 2000,
  })
  const oneSecIntervals = intervalSpy.mock.calls.filter(([, ms]) => ms === 1000)
  expect(oneSecIntervals).toHaveLength(0)
})

test("auto-finish con dos hosts montados (o dos tabs): una escritura y un solo onFinish", async () => {
  nowSpy.mockReturnValue(new Date(2026, 7, 20, 0, 2, 0).getTime())
  const seed: Partial<Snapshot> = {
    habits: [timeHabit({ target: 20 * MIN })],
    habitLog: [habitLogRow({ habit_id: "h1", day: DAY_START, amount: 18 * MIN, target: 20 * MIN })],
  }
  const save = vi.spyOn(appStore, "save")
  const effects = fakeEffects()
  renderApp(
    <TimerEffectsContext.Provider value={effects}>
      <TimerSeed over={{}} />
      <HabitTimerHost />
      <HabitTimerHost />
    </TimerEffectsContext.Provider>,
    seed,
  )
  await waitFor(() => expect(effects.onFinish).toHaveBeenCalled())
  await new Promise((r) => setTimeout(r, 50))
  expect(effects.onFinish).toHaveBeenCalledTimes(1)
  expect(effects.onCancel).not.toHaveBeenCalled()
  expect(save.mock.calls.filter(([t]) => t === "habit_log")).toHaveLength(1)
})

// ── Cross-midnight attribution ──────────────────────────────────────────────

test("pausa cross-midnight: un solo upsert sobre startedDay, onCancel y limpia TIMER_KEY", async () => {
  const seed: Partial<Snapshot> = {
    habits: [timeHabit()],
    habitLog: [habitLogRow({ habit_id: "h1", day: DAY_START, amount: 12 * MIN, target: 60 * MIN })],
  }
  const { store, effects } = mountTimerApp(<HabitTiles />, seed, fakeEffects(), {})
  const pause = (await screen.findAllByRole("button", { name: "Pausar Leer" }))[0]
  fireEvent.click(pause)

  await waitFor(async () => {
    expect((await store.snapshot()).habitLog).toEqual([
      { habit_id: "h1", day: DAY_START, amount: 32 * MIN, target: 60 * MIN },
    ])
  })
  expect(effects.onCancel).toHaveBeenCalledTimes(1)
  expect(localStorage.getItem(TIMER_KEY)).toBe(null)
})

test("pausa cross-midnight: el cache optimista ya tiene la fila de startedDay antes del round-trip", async () => {
  const seed: Partial<Snapshot> = {
    habits: [timeHabit()],
    habitLog: [habitLogRow({ habit_id: "h1", day: DAY_START, amount: 12 * MIN, target: 60 * MIN })],
  }
  const { qc, store } = mountTimerApp(<HabitTiles />, seed, fakeEffects(), {})
  const pause = (await screen.findAllByRole("button", { name: "Pausar Leer" }))[0]
  fireEvent.click(pause)

  await waitFor(() => {
    const snap = qc.getQueryData<Snapshot>(["snapshot"])
    expect(snap?.habitLog).toEqual([
      { habit_id: "h1", day: DAY_START, amount: 32 * MIN, target: 60 * MIN },
    ])
  })
  await waitFor(async () => {
    expect((await store.snapshot()).habitLog).toEqual([
      { habit_id: "h1", day: DAY_START, amount: 32 * MIN, target: 60 * MIN },
    ])
  })
})

test("timer viejo sin startedDay: la pausa igual acredita al día derivado de startedAt", async () => {
  const seed: Partial<Snapshot> = {
    habits: [timeHabit()],
    habitLog: [],
  }
  const { store } = mountTimerApp(<HabitTiles />, seed, fakeEffects(), { startedDay: undefined })
  const pause = (await screen.findAllByRole("button", { name: "Pausar Leer" }))[0]
  fireEvent.click(pause)

  await waitFor(async () => {
    expect((await store.snapshot()).habitLog).toEqual([
      { habit_id: "h1", day: DAY_START, amount: 20 * MIN, target: 60 * MIN },
    ])
  })
})

// ── Play / switch / cancel / TimerEffects ───────────────────────────────────

test("play en good por debajo de la meta calcula deadline sincrónicamente para onStart", async () => {
  const now = new Date()
  nowSpy.mockReturnValue(now.getTime())
  const today = dayKey(now)
  const h = timeHabit({ id: "h1", name: "Leer", target: 30 * MIN })
  const seed: Partial<Snapshot> = {
    habits: [h],
    habitLog: [habitLogRow({ habit_id: "h1", day: today, amount: 10 * MIN, target: 30 * MIN })],
  }
  const { effects } = mountTimerApp(<HabitTiles />, seed)
  const play = (await screen.findAllByRole("button", { name: "Reanudar Leer" }))[0]
  fireEvent.click(play)

  // 10 min hechos de 30 min -> faltan 20 min exactos desde now.
  expect(effects.onStart).toHaveBeenCalledTimes(1)
  expect(effects.onStart).toHaveBeenCalledWith(
    h,
    now.getTime() + 20 * MIN * 1000,
    expect.any(Number),
  )
})

test("play en good ya cumplido o en bad pasa deadline=null a onStart", async () => {
  const today = dayKey(NOW)
  const doneGood = timeHabit({
    id: "h1",
    name: "Leer",
    kind: "good",
    target: 20 * MIN,
    created_at: "2026-08-01T12:00:00Z",
  })
  const bad = timeHabit({
    id: "h2",
    name: "Redes",
    kind: "bad",
    target: 30 * MIN,
    created_at: "2026-08-02T12:00:00Z",
  })
  const seed: Partial<Snapshot> = {
    habits: [doneGood, bad],
    habitLog: [habitLogRow({ habit_id: "h1", day: today, amount: 20 * MIN, target: 20 * MIN })],
  }
  const { effects } = mountTimerApp(<HabitTiles />, seed)

  fireEvent.click((await screen.findAllByRole("button", { name: "Registrar Leer" }))[0])
  expect(effects.onStart).toHaveBeenLastCalledWith(doneGood, null, expect.any(Number))

  fireEvent.click((await screen.findAllByRole("button", { name: "Registrar recaída de Redes" }))[0])
  expect(effects.onCancel).toHaveBeenCalledTimes(1)
  expect(effects.onStart).toHaveBeenLastCalledWith(bad, null, expect.any(Number))
})

test("cambiar de hábito guarda el anterior, cancela su alarma y arranca el nuevo con deadline", async () => {
  const h1 = timeHabit({
    id: "h1",
    name: "Leer",
    target: 60 * MIN,
    created_at: "2026-08-01T12:00:00Z",
  })
  const h2 = timeHabit({
    id: "h2",
    name: "Meditar",
    target: 15 * MIN,
    created_at: "2026-08-02T12:00:00Z",
  })
  const seed: Partial<Snapshot> = { habits: [h1, h2], habitLog: [] }
  const { store, effects } = mountTimerApp(<HabitTiles />, seed, fakeEffects(), { habitId: "h1" })

  // h1 lleva 20 min corriendo; dar play en h2 guarda h1, cancela alarma y arranca h2.
  const startH2 = (await screen.findAllByRole("button", { name: "Registrar Meditar" }))[0]
  fireEvent.click(startH2)

  await waitFor(async () => {
    expect((await store.snapshot()).habitLog).toEqual([
      { habit_id: "h1", day: DAY_START, amount: 20 * MIN, target: 60 * MIN },
    ])
  })
  expect(effects.onCancel).toHaveBeenCalledTimes(1)
  expect(effects.onStart).toHaveBeenCalledWith(
    h2,
    NOW.getTime() + 15 * MIN * 1000,
    expect.any(Number),
  )
})

// ── Sincronización cross-tab (storage event) ────────────────────────────────

test("sync cross-tab: storage event arranca y limpia el cronómetro en otra pestaña", async () => {
  const h = timeHabit({ id: "h1", name: "Leer", target: 60 * MIN })
  const seed: Partial<Snapshot> = { habits: [h], habitLog: [] }
  const { effects } = mountTimerApp(<HabitTiles />, seed)

  await screen.findAllByRole("button", { name: "Registrar Leer" })

  // Otra pestaña arranca el cronómetro (escribe TIMER_KEY y dispara `storage`).
  act(() => {
    localStorage.setItem(
      TIMER_KEY,
      JSON.stringify({ habitId: "h1", startedAt: STARTED_AT, startedDay: DAY_START }),
    )
    window.dispatchEvent(new StorageEvent("storage", { key: TIMER_KEY }))
  })
  expect((await screen.findAllByRole("button", { name: "Pausar Leer" }))[0]).toBeInTheDocument()

  // Otra pestaña borra el cronómetro: la UI vuelve a inactivo y se llama onCancel() local.
  act(() => {
    localStorage.removeItem(TIMER_KEY)
    window.dispatchEvent(new StorageEvent("storage", { key: TIMER_KEY }))
  })
  await waitFor(() => expect(effects.onCancel).toHaveBeenCalledTimes(1))
  expect((await screen.findAllByRole("button", { name: "Registrar Leer" }))[0]).toBeInTheDocument()
})

// ── MiniTimer y Zoom ────────────────────────────────────────────────────────

test("MiniTimer muestra el hábito corriendo, pausa y abre HabitZoom", async () => {
  const seed: Partial<Snapshot> = { habits: [timeHabit()], habitLog: [] }
  const { store, effects } = mountTimerApp(<MiniTimer />, seed, fakeEffects(), {})

  const pause = await screen.findByRole("button", { name: "Pausar Leer" })
  expect(screen.getByText("20:00")).toBeInTheDocument()

  // Abrir zoom desde la pill y cerrar con Esc.
  fireEvent.click(screen.getByRole("button", { name: "Ampliar Leer" }))
  const zoom = await screen.findByRole("dialog", { name: "Leer" })
  expect(zoom).toHaveTextContent("20:00/60 min")
  fireEvent.keyDown(zoom, { key: "Escape" })
  await waitFor(() => expect(screen.queryByRole("dialog")).toBe(null))

  // Pausar desde la pill guarda en localStore y dispara onCancel.
  fireEvent.click(pause)
  await waitFor(async () => {
    expect((await store.snapshot()).habitLog).toEqual([
      { habit_id: "h1", day: DAY_START, amount: 20 * MIN, target: 60 * MIN },
    ])
  })
  expect(effects.onCancel).toHaveBeenCalledTimes(1)
})

test("el botón Ampliar de HabitTiles abre el zoom; el número del zoom pausa; Esc cierra", async () => {
  mountTimerApp(<HabitTiles />, { habits: [timeHabit()], habitLog: [] }, fakeEffects(), {})
  await screen.findAllByRole("button", { name: "Pausar Leer" })
  fireEvent.click(screen.getByRole("button", { name: "Ampliar Leer" }))

  const zoom = await screen.findByRole("dialog", { name: "Leer" })
  expect(zoom).toHaveTextContent("20:00/60 min")
  expect(localStorage.getItem(TIMER_KEY)).not.toBe(null)

  // El número del zoom pausa sin cerrar.
  fireEvent.click(within(zoom).getByText("20:00"))
  await waitFor(() => expect(localStorage.getItem(TIMER_KEY)).toBe(null))
  expect(screen.getByRole("dialog", { name: /^Leer.*pausado$/ })).toBeInTheDocument()

  fireEvent.keyDown(zoom, { key: "Escape" })
  await waitFor(() => expect(screen.queryByRole("dialog")).toBe(null))
})

// ── Notification buttons (native) ───────────────────────────────────────────

function withCommands(pending: TimerCommand[]) {
  const effects = fakeEffects()
  let send: (commands: TimerCommand[]) => void = () => {}
  effects.onCommands = (handler) => {
    send = handler
    handler(pending)
    return () => {}
  }
  return { effects, send: (commands: TimerCommand[]) => act(() => send(commands)) }
}

const at = (minutes: number) => STARTED_AT + minutes * MIN * 1000

test("pausing from the notification with the app closed credits up to the tap, not to the reopening", async () => {
  // Goal of 15 min already crossed by the clock at NOW (20 min): auto-finish must not win.
  const h = timeHabit({ target: 15 * MIN })
  const { effects } = withCommands([{ action: "pause", habitId: "h1", at: at(5) }])
  const { store } = mountTimerApp(null, { habits: [h] }, effects, {})

  await waitFor(async () => {
    expect((await store.snapshot()).habitLog).toEqual([
      expect.objectContaining({ habit_id: "h1", day: DAY_START, amount: 5 * MIN }),
    ])
  })
  expect(localStorage.getItem(TIMER_KEY)).toBe(null)
  expect(effects.onFinish).not.toHaveBeenCalled()
})

test("pause, resume and pause made with the app closed add up without the gap", async () => {
  const { effects } = withCommands([
    { action: "pause", habitId: "h1", at: at(5) },
    { action: "resume", habitId: "h1", at: at(12) },
    { action: "pause", habitId: "h1", at: at(15) },
  ])
  const { store } = mountTimerApp(null, { habits: [timeHabit()] }, effects, {})

  await waitFor(async () => {
    expect((await store.snapshot()).habitLog).toEqual([
      expect.objectContaining({ habit_id: "h1", day: DAY_START, amount: 8 * MIN }),
    ])
  })
})

test("resuming from the notification with the app open starts the timer from the saved time", async () => {
  const h = timeHabit()
  const day = dayKey(NOW)
  const { effects, send } = withCommands([])
  mountTimerApp(
    <HabitTiles />,
    { habits: [h], habitLog: [habitLogRow({ habit_id: "h1", day, amount: 5 * MIN })] },
    effects,
  )
  await screen.findAllByText("Leer")
  send([{ action: "resume", habitId: "h1", at: NOW.getTime() }])

  await waitFor(() =>
    expect(effects.onStart).toHaveBeenCalledWith(
      h,
      NOW.getTime() + 55 * MIN * 1000,
      NOW.getTime() - 5 * MIN * 1000,
    ),
  )
  expect(JSON.parse(localStorage.getItem(TIMER_KEY)!)).toEqual({
    habitId: "h1",
    startedAt: NOW.getTime(),
    startedDay: day,
  })
})
