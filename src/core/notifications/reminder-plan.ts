import type { Codec } from "@/core/lib/hooks/use-stored"
import { habitState } from "@/core/store/derive"
import type { Snapshot } from "@/core/store/types"

export type ReminderSettings = {
  enabled: boolean
  /** 24h local time in "HH:mm" format. */
  time: string
}

export type PlannedNotification = {
  id: number
  title: string
  body: string
  at: Date
  channelId: string
}

export const REMINDER_SETTINGS_KEY = "octa:daily-reminder"
export const REMINDER_CHANNEL_ID = "reminders_v2"
export const REMINDER_LEGACY_CHANNEL_ID = "reminders"
export const REMINDER_CHANNEL_NAME = "Recordatorios"
export const REMINDER_SOUND = "octa_reminder.wav"
/** Fixed range 2000..2006 so rescheduling never collides with timer alarm IDs. */
export const REMINDER_ID_BASE = 2000
export const REMINDER_DAYS = 7

export const DEFAULT_REMINDER_SETTINGS: ReminderSettings = {
  enabled: false,
  time: "20:00",
}

// Generic pool in Spanish (voseo): text is frozen at schedule time, so no habit names or counts.
export const REMINDER_MESSAGES = [
  "Te queda algún hábito por cerrar hoy.",
  "Todavía estás a tiempo de sumar tus hábitos del día.",
  "Un rato para cerrar lo que te propusiste hoy.",
  "Antes de terminar el día, pasá por tus hábitos.",
  "¿Cómo venís hoy? Todavía queda algo pendiente.",
  "Cerrá el día con un paso más en tus hábitos.",
  "Un minuto alcanza para ponerte al día con hoy.",
] as const

const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/
const MS_PER_DAY = 86_400_000

function parseTime(time: string): { hour: number; minute: number } | null {
  const match = TIME_RE.exec(time)
  if (!match) return null
  return { hour: Number(match[1]), minute: Number(match[2]) }
}

export const reminderSettingsCodec: Codec<ReminderSettings> = {
  parse(raw) {
    if (!raw) return DEFAULT_REMINDER_SETTINGS
    try {
      const parsed = JSON.parse(raw) as Partial<ReminderSettings>
      const time =
        typeof parsed.time === "string" && TIME_RE.test(parsed.time)
          ? parsed.time
          : DEFAULT_REMINDER_SETTINGS.time
      return {
        enabled: typeof parsed.enabled === "boolean" ? parsed.enabled : false,
        time,
      }
    } catch {
      return DEFAULT_REMINDER_SETTINGS
    }
  },
  serialize: (v) => JSON.stringify(v),
}

export function allReminderIds(): number[] {
  return Array.from({ length: REMINDER_DAYS }, (_, i) => REMINDER_ID_BASE + i)
}

function messageForDate(date: Date): string {
  const epochDay = Math.floor(
    Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / MS_PER_DAY,
  )
  const index =
    ((epochDay % REMINDER_MESSAGES.length) + REMINDER_MESSAGES.length) % REMINDER_MESSAGES.length
  return REMINDER_MESSAGES[index]
}

// Schedules up to 7 daily reminders starting today.
// Only `good` habits with `period: "day"` (including `tracks: "reads"`) count; `habit.days` is ignored.
export function planNotifications(
  snapshot: Snapshot,
  settings: ReminderSettings,
  now = new Date(),
): PlannedNotification[] {
  if (!settings.enabled) return []
  const time = parseTime(settings.time)
  if (!time) return []

  const dailyGood = snapshot.habits.filter((h) => h.kind === "good" && h.period === "day")
  if (dailyGood.length === 0) return []

  const allMetToday = dailyGood.every((h) => habitState(snapshot, h.id, now)?.met === true)

  const plan: PlannedNotification[] = []
  for (let offset = 0; offset < REMINDER_DAYS; offset++) {
    const at = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() + offset,
      time.hour,
      time.minute,
      0,
      0,
    )
    if (offset === 0 && (at.getTime() <= now.getTime() || allMetToday)) continue

    plan.push({
      id: REMINDER_ID_BASE + offset,
      title: "octa",
      body: messageForDate(at),
      at,
      channelId: REMINDER_CHANNEL_ID,
    })
  }
  return plan
}
