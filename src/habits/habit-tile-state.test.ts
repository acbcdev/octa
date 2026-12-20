import { habitTileState } from "@/habits/habit-tile-state"
import type { Habit } from "@/core/types/database"

const MIN = 60

function h(over: Partial<Habit> = {}): Habit {
  return {
    id: "h1",
    user_id: "u1",
    name: "Leer",
    icon: null,
    kind: "good",
    metric: "count",
    target: 3,
    period: "day",
    days: null,
    tracks: null,
    deleted_at: null,
    created_at: "2026-01-01T12:00:00Z",
    ...over,
  }
}

describe("habitTileState", () => {
  test("good count: off (0) → idle (1/3) → done (3/3)", () => {
    const habit = h({ name: "Agua", kind: "good", metric: "count", target: 3 })

    expect(habitTileState(habit, 0, false, null)).toEqual({
      tone: "off",
      toneClass: "text-muted-foreground",
      block: 0,
      run: { running: false, clock: null, paused: false },
      quickLabel: "Registrar Agua",
      valueText: "0",
      subText: "/3",
      checked: false,
      zeroCeiling: false,
    })

    expect(habitTileState(habit, 1, false, null)).toMatchObject({
      tone: "idle",
      toneClass: "",
      valueText: "1",
      subText: "/3",
      checked: false,
    })

    expect(habitTileState(habit, 3, false, null)).toEqual({
      tone: "done",
      toneClass: "text-signal",
      block: 100,
      run: { running: false, clock: null, paused: false },
      quickLabel: "Registrar Agua",
      valueText: "3",
      subText: "/3",
      checked: false,
      zeroCeiling: false,
    })
  })

  test("good check: off (0) → done (1), sin valueText ni subText", () => {
    const habit = h({ name: "Meditar", kind: "good", metric: "check", target: 1 })

    expect(habitTileState(habit, 0, false, null)).toMatchObject({
      tone: "off",
      toneClass: "text-muted-foreground",
      block: 0,
      valueText: "",
      subText: "",
      checked: false,
      zeroCeiling: false,
    })

    expect(habitTileState(habit, 1, false, null)).toMatchObject({
      tone: "done",
      toneClass: "text-signal",
      block: 100,
      valueText: "",
      subText: "",
      checked: true,
      zeroCeiling: false,
    })
  })

  test("bad count con techo 0 (zeroCeiling): clean (0) → over (2), omite /0", () => {
    const habit = h({ name: "Azúcar", kind: "bad", metric: "count", target: 0 })

    expect(habitTileState(habit, 0, false, null)).toEqual({
      tone: "clean",
      toneClass: "",
      block: 0,
      run: { running: false, clock: null, paused: false },
      quickLabel: "Registrar recaída de Azúcar",
      valueText: "0",
      subText: "",
      checked: false,
      zeroCeiling: true,
    })

    expect(habitTileState(habit, 2, false, null)).toEqual({
      tone: "over",
      toneClass: "text-destructive",
      block: 0,
      run: { running: false, clock: null, paused: false },
      quickLabel: "Registrar recaída de Azúcar",
      valueText: "2",
      subText: "",
      checked: false,
      zeroCeiling: true,
    })
  })

  test("bad count con techo > 0: clean (0) → idle (1/2) → over (3/2) con subText", () => {
    const habit = h({ name: "Café", kind: "bad", metric: "count", target: 2 })

    expect(habitTileState(habit, 0, false, null)).toMatchObject({
      tone: "clean",
      toneClass: "",
      valueText: "0",
      subText: "/2",
      zeroCeiling: false,
    })

    expect(habitTileState(habit, 1, false, null)).toMatchObject({
      tone: "idle",
      toneClass: "",
      block: 50,
      valueText: "1",
      subText: "/2",
    })

    expect(habitTileState(habit, 3, false, null)).toMatchObject({
      tone: "over",
      toneClass: "text-destructive",
      block: 0,
      valueText: "3",
      subText: "/2",
    })
  })

  test("good time: off (0), running (clock), paused (reloj formateado), done (minutos)", () => {
    const habit = h({ name: "Leer", kind: "good", metric: "time", target: 25 * MIN })

    expect(habitTileState(habit, 0, false, null)).toMatchObject({
      tone: "off",
      toneClass: "text-muted-foreground",
      run: { running: false, clock: null, paused: false },
      quickLabel: "Registrar Leer",
      valueText: "0",
      subText: "/25 min",
    })

    expect(habitTileState(habit, 5 * MIN, true, "05:00")).toMatchObject({
      tone: "idle",
      toneClass: "",
      block: 20,
      run: { running: true, clock: "05:00", paused: false },
      quickLabel: "Pausar Leer",
      valueText: "05:00",
      subText: "/25 min",
    })

    expect(habitTileState(habit, 5 * MIN, false, null)).toMatchObject({
      tone: "idle",
      toneClass: "",
      block: 20,
      run: { running: false, clock: "05:00", paused: true },
      quickLabel: "Reanudar Leer",
      valueText: "05:00",
      subText: "/25 min",
    })

    expect(habitTileState(habit, 25 * MIN, false, null)).toMatchObject({
      tone: "done",
      toneClass: "text-signal",
      block: 100,
      run: { running: false, clock: null, paused: false },
      quickLabel: "Registrar Leer",
      valueText: "25",
      subText: "/25 min",
    })
  })

  test("bad time con techo 0 (zeroCeiling): omite /0 min", () => {
    const habit = h({ name: "Redes", kind: "bad", metric: "time", target: 0 })

    expect(habitTileState(habit, 0, false, null)).toMatchObject({
      tone: "clean",
      toneClass: "",
      valueText: "0",
      subText: "",
      zeroCeiling: true,
    })
  })
})
