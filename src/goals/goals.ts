import { habitLog, parseDay } from "@/core/store/derive"
import type { Snapshot } from "@/core/store/types"
import type { Goal, GoalLog, Habit } from "@/core/types/database"
import { curPrefix, primaryCurrency } from "@/investments/format"

// Las monedas que ofrece el alta. La base acepta cualquier código ISO.
const CURRENCIES = ["USD", "COP", "EUR", "MXN", "ARS", "BRL", "CLP", "PEN", "GBP"]
// Primero la que se eligió en Ajustes.
export function currencies() {
  const first = primaryCurrency().toUpperCase()
  return [first, ...CURRENCIES.filter((c) => c !== first)]
}

export const isMoney = (unit: string) => unit !== "count" && unit !== "time"

const NUMBER = new Intl.NumberFormat("es-CO", { maximumFractionDigits: 2 })
const SHORT = new Intl.NumberFormat("es-CO", { maximumFractionDigits: 1 })

// Una cantidad en la unidad de la meta: "$1.200.000", "EUR 300", "12 h", "34".
export function amountText(value: number, unit: string) {
  const n = NUMBER.format(Math.abs(value))
  const sign = value < 0 ? "−" : ""
  if (unit === "count") return sign + n
  if (unit === "time") {
    const minutes = Math.round(Math.abs(value) / 60)
    return sign + (minutes < 60 ? `${minutes} min` : `${SHORT.format(minutes / 60)} h`)
  }
  if (unit === "USD" || unit === "COP") return sign + curPrefix(unit === "USD" ? "usd" : "cop") + n
  return `${sign}${unit} ${n}`
}

export type GoalState = {
  total: number
  // Parte de la meta que va hecha, de 0 a 1.
  done: number
  // Parte del plazo que ya pasó, de 0 a 1: por dónde iría con un ritmo parejo.
  expected: number
  met: boolean
  ended: boolean
  // Lo que falta para ir al día con ese ritmo parejo; 0 si va al día.
  behind: number
  pace: { amount: number; per: "día" | "semana" | "mes" } | null
}

// Días de calendario, sin que el cambio de hora cuente.
const daysBetween = (from: string, to: string) =>
  Math.round((parseDay(to).getTime() - parseDay(from).getTime()) / 86_400_000)

const PERIODS = [
  ["día", 1],
  ["semana", 7],
  ["mes", 365 / 12],
] as const

// Lo mínimo que vale la pena decir por período: "0,03 por día" no ayuda a nadie.
const MIN_PACE: Record<string, number> = { count: 1, time: 600 }

// Cuánto hay que avanzar para llegar, en el período más corto que da una cifra útil y que todavía cabe
// en lo que queda.
function paceFor(left: number, days: number, unit: string): GoalState["pace"] {
  // La plata se piensa por mes; si ya no queda un mes, por semana o por día.
  const options = isMoney(unit) ? PERIODS.toReversed() : PERIODS
  for (const [per, length] of options) {
    const amount = (left / days) * length
    // 12 en un año es justo 1 por mes, aunque en punto flotante dé 0,9999.
    if (length <= days && amount + 1e-9 >= (MIN_PACE[unit] ?? 0)) return { amount, per }
  }
  return null
}

export function goalState(
  goal: Goal,
  snap: Pick<Snapshot, "goalLog"> & { habitRows: ReturnType<typeof habitLog> },
  today: string,
): GoalState {
  const rows = goal.habit_id
    ? snap.habitRows.filter(
        (r) => r.habit_id === goal.habit_id && r.day >= goal.start_day && r.day <= goal.end_day,
      )
    : snap.goalLog.filter((r) => r.goal_id === goal.id)
  // Sin el ruido de punto flotante: 0,1 + 0,2 llega a 0,3.
  const total = Number(rows.reduce((sum, r) => sum + r.amount, 0).toFixed(6))
  const length = daysBetween(goal.start_day, goal.end_day) + 1
  // Hoy todavía no terminó: lo esperado es hasta ayer.
  const expected = Math.min(Math.max(daysBetween(goal.start_day, today) / length, 0), 1)
  const met = total >= goal.target
  const ended = today > goal.end_day
  const left = goal.target - total
  const from = today > goal.start_day ? today : goal.start_day
  return {
    total,
    done: Math.min(Math.max(total / goal.target, 0), 1),
    expected,
    met,
    ended,
    behind: met ? 0 : Math.max(expected * goal.target - total, 0),
    pace: met || ended ? null : paceFor(left, daysBetween(from, goal.end_day) + 1, goal.unit),
  }
}

export type GoalEntry = {
  goal: Goal
  state: GoalState
  // null con `goal.habit_id` = el hábito se eliminó; lo que registró sigue contando.
  habit: Habit | null
  // Avances a mano, del más nuevo al más viejo.
  log: GoalLog[]
}

// Las metas en curso, por la que vence antes y con las cumplidas al final, y las pasadas, por la más
// reciente.
export function goalEntries(snap: Snapshot, today: string) {
  const habitRows = habitLog(snap)
  const entries = snap.goals
    .map((goal): GoalEntry => ({
      goal,
      state: goalState(goal, { goalLog: snap.goalLog, habitRows }, today),
      habit: snap.habits.find((h) => h.id === goal.habit_id) ?? null,
      log: snap.goalLog
        .filter((r) => r.goal_id === goal.id)
        .toSorted((a, b) => b.day.localeCompare(a.day) || b.created_at.localeCompare(a.created_at)),
    }))
    .toSorted(
      (a, b) =>
        Number(a.state.met) - Number(b.state.met) ||
        a.goal.end_day.localeCompare(b.goal.end_day) ||
        a.goal.created_at.localeCompare(b.goal.created_at),
    )
  return {
    current: entries.filter((e) => !e.state.ended),
    ended: entries
      .filter((e) => e.state.ended)
      .toSorted((a, b) => b.goal.end_day.localeCompare(a.goal.end_day)),
  }
}

// "Faltan 96".
export const leftText = ({ goal, state }: Pick<GoalEntry, "goal" | "state">) =>
  state.met ? "Cumplida" : `Faltan ${amountText(goal.target - state.total, goal.unit)}`

// "2,9 por semana". null = no hay ritmo que decir.
export function paceText({ goal, state }: Pick<GoalEntry, "goal" | "state">) {
  if (!state.pace) return null
  const { amount, per } = state.pace
  // Hacia arriba y sin centavos en plata; con un decimal en lo demás.
  const text =
    goal.unit === "count"
      ? SHORT.format(amount)
      : amountText(isMoney(goal.unit) ? Math.ceil(amount) : amount, goal.unit)
  return `${text} por ${per}`
}

// El total ya dice la moneda: no se repite al lado.
export const targetText = ({ target, unit }: Goal) =>
  amountText(target, isMoney(unit) ? "count" : unit)
