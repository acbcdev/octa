import { dayKey } from "@/core/lib/day-key"
import type { DueItem } from "@/core/types/database"
import { amountText, nextDays } from "@/due/due"
import { REMINDER_CHANNEL_ID, type PlannedNotification } from "./reminder-plan"

/** Fixed range 3000..3059, apart from the daily reminder (2000..) and the timer alarm (9001). */
export const DUE_ID_BASE = 3000
export const DUE_MAX = 60
/** Charges planned per subscription, so a weekly one cannot fill the range. */
const PER_ITEM = 3
const HOUR = 9

export const allDueIds = () => Array.from({ length: DUE_MAX }, (_, i) => DUE_ID_BASE + i)

function bodyFor(item: DueItem, days: number) {
  const when = days === 0 ? "hoy" : days === 1 ? "mañana" : `en ${days} días`
  if (!item.cycle || item.amount === null || !item.currency) return `Vence ${when}.`
  return `Se cobra ${when}: ${amountText(item.amount, item.currency)}.`
}

// One notification at 9:00, `remind_days` before each due day. The text is frozen at schedule time,
// so it counts days from the moment it fires.
export function planDue(items: DueItem[], now = new Date()): PlannedNotification[] {
  return items
    .flatMap((item) => {
      const days = item.remind_days
      if (days === null) return []
      // Charges whose reminder day is already behind do not use up the count: a weekly one with a
      // 30-day reminder starts at the charge 30 days from now.
      const from = new Date(now.getFullYear(), now.getMonth(), now.getDate() + days)
      return nextDays(item, dayKey(from), PER_ITEM).map((due) => {
        const [year, month, date] = due.split("-").map(Number)
        return { item, days, at: new Date(year, month - 1, date - days, HOUR) }
      })
    })
    .filter(({ at }) => at > now)
    .toSorted((a, b) => a.at.getTime() - b.at.getTime())
    .slice(0, DUE_MAX)
    .map(({ item, days, at }, i) => ({
      id: DUE_ID_BASE + i,
      title: item.name,
      body: bodyFor(item, days),
      at,
      channelId: REMINDER_CHANNEL_ID,
    }))
}
