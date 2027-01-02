import { habitsTools } from "@/habits/habits.tools"
import type { AgentView } from "@/core/agent/tool"
import { EMPTY_SNAPSHOT, type Snapshot } from "@/core/store/types"
import type { Habit } from "@/core/types/database"

const habit = (over: Partial<Habit>): Habit => ({
  id: "h1",
  user_id: "u1",
  name: "Correr",
  icon: null,
  kind: "good",
  metric: "count",
  target: 3,
  period: "day",
  days: null,
  tracks: null,
  deleted_at: null,
  created_at: "2026-01-01T00:00:00Z",
  ...over,
})

function plan(habits: Habit[], args: Record<string, unknown>) {
  const snap: Snapshot = { ...EMPTY_SNAPSHOT, habits }
  const view: AgentView = {
    snapshot: async () => snap,
    note: async () => {
      throw new Error("sin notas")
    },
    pending: () => new Set(),
  }
  const tool = habitsTools.find((t) => t.name === "log_habit_day")
  if (!tool || tool.risk === "read") throw new Error("log_habit_day write tool missing")
  return tool.plan(args, { view, now: new Date("2026-03-02T12:00:00") })
}

test("log_habit_day registra el total del día de un hábito común", async () => {
  const op = await plan([habit({})], { habit_id: "h1", amount: 2 })
  expect(op.after).toMatchObject({ habit_id: "h1", day: "2026-03-02", amount: 2, target: 3 })
})

test("log_habit_day rechaza Leer notas: su log sale de las notas leídas", async () => {
  // Una fila en habit_log se sumaría a las lecturas del día (habitLog en derive.ts).
  const reads = habit({ id: "r", name: "Leer notas", tracks: "reads" })
  await expect(plan([reads], { habit_id: "r", amount: 4 })).rejects.toThrow(
    "se registra solo al marcar notas como leídas",
  )
})
