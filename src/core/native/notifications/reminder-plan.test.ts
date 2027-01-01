import { describe, expect, it } from "vitest"
import type { Habit } from "@/core/types/database"
import type { HabitLogRow, Snapshot } from "@/core/store/types"
import { planNotifications, REMINDER_MESSAGES } from "./reminder-plan"

const habit = (overrides: Partial<Habit> = {}): Habit => ({
  id: "h1",
  user_id: "u1",
  name: "Estudiar",
  icon: null,
  kind: "good",
  metric: "check",
  target: 1,
  period: "day",
  days: null,
  tracks: null,
  deleted_at: null,
  created_at: "2026-01-01T10:00:00.000Z",
  ...overrides,
})

const snap = (
  habits: Habit[],
  habitLog: HabitLogRow[] = [],
  reads: Snapshot["reads"] = [],
): Snapshot => ({
  notebooks: [],
  notes: [],
  reads,
  habits,
  habitLog,
  assets: [],
  operations: [],
  saved: [],
  due: [],
  goals: [],
  goalLog: [],
  accounts: [],
  movements: [],
})

describe("planNotifications", () => {
  it("returns empty when disabled", () => {
    const now = new Date(2026, 11, 22, 10, 0)
    expect(planNotifications(snap([habit()]), { enabled: false, time: "20:00" }, now)).toEqual([])
  })

  it("plans 7 days when enabled and a good daily habit is pending", () => {
    const now = new Date(2026, 11, 22, 10, 0)
    const plan = planNotifications(snap([habit()]), { enabled: true, time: "20:00" }, now)

    expect(plan).toHaveLength(7)
    expect(plan.map((n) => n.at)).toEqual(
      Array.from({ length: 7 }, (_, i) => new Date(2026, 11, 22 + i, 20, 0, 0, 0)),
    )
    expect(plan.every((n) => n.channelId === "reminders_v2")).toBe(true)
    expect(new Set(plan.map((n) => n.id)).size).toBe(7)
    expect(plan.every((n) => (REMINDER_MESSAGES as readonly string[]).includes(n.body))).toBe(true)
  })

  it("returns empty when there are no good daily habits", () => {
    const now = new Date(2026, 11, 22, 10, 0)
    const onlyOther = snap([
      habit({ id: "b", kind: "bad", period: "day", target: 0 }),
      habit({ id: "w", kind: "good", period: "week", target: 3 }),
      habit({ id: "m", kind: "good", period: "month", target: 5 }),
    ])
    expect(planNotifications(onlyOther, { enabled: true, time: "20:00" }, now)).toEqual([])
  })

  it("omits only today when all good daily habits are already met", () => {
    const now = new Date(2026, 11, 22, 10, 0)
    const s = snap(
      [habit({ id: "h1" }), habit({ id: "r", tracks: "reads", target: 2 })],
      [{ habit_id: "h1", day: "2026-12-22", amount: 1, target: 1 }],
      [
        { note_id: "n1", read_at: new Date(2026, 11, 22, 9, 0).toISOString(), grade: null },
        { note_id: "n2", read_at: new Date(2026, 11, 22, 9, 30).toISOString(), grade: null },
      ],
    )
    const plan = planNotifications(s, { enabled: true, time: "20:00" }, now)

    expect(plan).toHaveLength(6)
    expect(plan[0].at).toEqual(new Date(2026, 11, 23, 20, 0, 0, 0))
  })

  it("keeps today when reading goal (tracks: 'reads') is still pending", () => {
    const now = new Date(2026, 11, 22, 10, 0)
    const s = snap(
      [habit({ id: "r", tracks: "reads", target: 2 })],
      [],
      [{ note_id: "n1", read_at: new Date(2026, 11, 22, 9, 0).toISOString(), grade: null }],
    )
    const plan = planNotifications(s, { enabled: true, time: "20:00" }, now)

    expect(plan).toHaveLength(7)
    expect(plan[0].at).toEqual(new Date(2026, 11, 22, 20, 0, 0, 0))
  })

  it("omits today when today's reminder time has already passed", () => {
    const now = new Date(2026, 11, 22, 20, 0)
    const plan = planNotifications(snap([habit()]), { enabled: true, time: "20:00" }, now)

    expect(plan).toHaveLength(6)
    expect(plan[0].at).toEqual(new Date(2026, 11, 23, 20, 0, 0, 0))
  })

  it("rotates generic messages across consecutive days", () => {
    const now = new Date(2026, 11, 22, 10, 0)
    const plan = planNotifications(snap([habit()]), { enabled: true, time: "20:00" }, now)

    const bodies = plan.map((n) => n.body)
    expect(new Set(bodies).size).toBe(REMINDER_MESSAGES.length)
  })

  it("does not fire today for a bad habit over ceiling or a pending weekly/monthly habit", () => {
    const now = new Date(2026, 11, 22, 10, 0)
    const s = snap(
      [
        habit({ id: "good-day", kind: "good", period: "day", target: 1 }),
        habit({ id: "bad-day", kind: "bad", period: "day", target: 0 }),
        habit({ id: "good-week", kind: "good", period: "week", target: 3 }),
        habit({ id: "good-month", kind: "good", period: "month", target: 5 }),
      ],
      [
        { habit_id: "good-day", day: "2026-12-22", amount: 1, target: 1 },
        { habit_id: "bad-day", day: "2026-12-22", amount: 2, target: 0 },
      ],
    )
    const plan = planNotifications(s, { enabled: true, time: "20:00" }, now)

    expect(plan).toHaveLength(6)
    expect(plan[0].at).toEqual(new Date(2026, 11, 23, 20, 0, 0, 0))
  })

  it("ignores habit.days filter when planning", () => {
    const now = new Date(2026, 11, 22, 10, 0) // Tuesday (2)
    const s = snap([habit({ days: [1] })]) // Monday only
    const plan = planNotifications(s, { enabled: true, time: "20:00" }, now)

    expect(plan).toHaveLength(7)
    expect(plan[0].at).toEqual(new Date(2026, 11, 22, 20, 0, 0, 0))
  })
})
