import { dayKey } from "@/core/lib/day"
import {
  dailyCompliance,
  habitState,
  notebooksPage,
  readGoal,
  readStats,
} from "@/core/store/derive"
import { habitTileState, type Tone } from "@/habits/habit-tile-state"
import { displayAmount, displayTarget, unit } from "@/habits/habits"
import type { Habit, HabitKind, HabitMetric, HabitPeriod } from "@/core/types/database"
import type { Snapshot } from "@/core/store/types"

export type WidgetHabitStatus = "done" | "clean" | "over" | "pending"

export type WidgetHabitItem = {
  id: string
  name: string
  icon: string | null
  kind: HabitKind
  period: HabitPeriod
  metric: HabitMetric
  total: number
  target: number
  pct: number
  status: WidgetHabitStatus
  valueText: string
  compactValueText: string
}

export type WidgetStatsDay = {
  met: number
  total: number
  progress: number
  full: boolean
}

export type WidgetStats = {
  days: WidgetStatsDay[]
  fullDays: number
  totalDays: number
  avgPct: number
  todayPct: number
  todayMet: number
  todayTotal: number
}

export type WidgetReviewSummary = {
  today: number
  goal: number | null
  streak: number
  met: boolean
  pct: number
}

export type WidgetNotebookItem = {
  id: string
  name: string
  icon: string | null
  rounds: number
}

// Resumen de widget (ADR 0029): cache de solo lectura para los widgets nativos.
export type WidgetSummary = {
  day: string
  updatedAt: string
  habits: {
    met: number
    total: number
    items: WidgetHabitItem[]
  }
  stats: WidgetStats
  review: WidgetReviewSummary
  notebooks: WidgetNotebookItem[]
}

const NOTEBOOKS_LIMIT = 6

function byLastReadDesc(a: { last_read: string | null }, b: { last_read: string | null }): number {
  if (a.last_read === b.last_read) return 0
  if (a.last_read === null) return 1
  if (b.last_read === null) return -1
  return b.last_read.localeCompare(a.last_read)
}
}

const STATUS_BY_TONE: Record<Tone, WidgetHabitStatus> = {
  done: "done",
  clean: "clean",
  over: "over",
  off: "pending",
  idle: "pending",
}

const PERIOD_SUFFIX: Record<HabitPeriod, string> = {
  day: "",
  week: " sem",
  month: " mes",
}

const IS_DONE: Record<WidgetHabitStatus, number> = {
  pending: 0,
  over: 0,
  done: 1,
  clean: 1,
}

const COMPACT_MAX_LEN = 7

function formatValueText(
  h: Pick<Habit, "metric" | "period">,
  status: WidgetHabitStatus,
  total: number,
  target: number,
  pct: number,
  compact: boolean,
): string {
  if (status === "done") return "✓"
  if (status === "clean") return "limpio"
  if (status === "over") return `+${total - target}`
  if (h.metric === "check") return "hoy"
  const ratio = `${total}/${target}`
  if (compact) return ratio.length > COMPACT_MAX_LEN ? `${pct}%` : ratio
  return `${ratio}${unit(h)}${PERIOD_SUFFIX[h.period]}`
}

export function buildWidgetSummary(snap: Snapshot, now = new Date()): WidgetSummary {
  const complianceDays = dailyCompliance(snap, now)
  const compliance = complianceDays.at(-1)
  const met = compliance?.met ?? 0
  const total = compliance?.total ?? 0

  const days: WidgetStatsDay[] = complianceDays.map((d) => ({
    met: d.met,
    total: d.total,
    progress: d.progress,
    full: d.total > 0 && d.met === d.total,
  }))
  const fullDays = days.filter((d) => d.full).length
  const totalDays = days.length
  const avgPct =
    totalDays > 0 ? Math.round((days.reduce((a, x) => a + x.progress, 0) / totalDays) * 100) : 0
  const todayPct = Math.round((compliance?.progress ?? 0) * 100)

  const items: WidgetHabitItem[] = snap.habits
    .toSorted((a, b) => a.created_at.localeCompare(b.created_at))
    .map((h) => {
      const state = habitState(snap, h.id, now)
      const rawTotal = state?.total ?? 0
      const tile = habitTileState(h, rawTotal, false, null)
      const status = STATUS_BY_TONE[tile.tone]
      const displayTotal = displayAmount(h, rawTotal)
      const displayGoal = displayTarget(h)
      const pct =
        status === "over"
          ? 0
          : status === "clean" || status === "done"
            ? 100
            : Math.round(tile.block)

      return {
        id: h.id,
        name: h.name,
        icon: h.icon,
        kind: h.kind,
        period: h.period,
        metric: h.metric,
        total: displayTotal,
        target: displayGoal,
        pct,
        status,
        valueText: formatValueText(h, status, displayTotal, displayGoal, pct, false),
        compactValueText: formatValueText(h, status, displayTotal, displayGoal, pct, true),
      }
    })
    .toSorted((a, b) => IS_DONE[a.status] - IS_DONE[b.status])

  const todayReads = readStats(snap, now).today
  const goalInfo = readGoal(snap, now)
  const goal = goalInfo?.target ?? null
  const streak = goalInfo?.streak ?? 0
  const review: WidgetReviewSummary = {
    today: todayReads,
    goal,
    streak,
    met: goal !== null && todayReads >= goal,
    pct: goal !== null && goal > 0 ? Math.min(100, Math.round((todayReads / goal) * 100)) : 0,
  }

  const notebooks: WidgetNotebookItem[] = notebooksPage(snap, {
    q: "",
    status: "active",
    sort: "recientes",
    page: 1,
    pageSize: 1000,
  })
    .rows.toSorted(byLastReadDesc)
    .slice(0, NOTEBOOKS_LIMIT)
    .map(({ id, name, icon, rounds }) => ({ id, name, icon, rounds }))

  return {
    day: dayKey(now),
    updatedAt: now.toISOString(),
    habits: { met, total, items },
    stats: {
      days,
      fullDays,
      totalDays,
      avgPct,
      todayPct,
      todayMet: met,
      todayTotal: total,
    },
    review,
    notebooks,
  }
}
