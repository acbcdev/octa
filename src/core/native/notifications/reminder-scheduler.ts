import { isNative } from "@/core/native/platform"
import { useLocalStorage } from "@/core/hooks/use-stored"
import type { Snapshot } from "@/core/store/types"
import {
  allReminderIds,
  planNotifications,
  REMINDER_CHANNEL_ID,
  REMINDER_CHANNEL_NAME,
  REMINDER_LEGACY_CHANNEL_ID,
  REMINDER_SETTINGS_KEY,
  REMINDER_SOUND,
  reminderSettingsCodec,
  type ReminderSettings,
} from "./reminder-plan"

type LocalNotificationsPlugin = typeof import("@capacitor/local-notifications").LocalNotifications

let channelReady = false
// Serialize cancel+schedule passes so rapid snapshot updates never interleave.
let queue: Promise<void> = Promise.resolve()

// Boxed to avoid returning Capacitor's Proxy directly from an async function: JS thenable
// assimilation would call `LocalNotifications.then()` and hang the promise.
async function loadPlugin(): Promise<{ plugin: LocalNotificationsPlugin } | null> {
  if (!isNative()) return null
  try {
    const { LocalNotifications } = await import("@capacitor/local-notifications")
    return { plugin: LocalNotifications }
  } catch {
    return null
  }
}

export function loadReminderSettings(): ReminderSettings {
  return reminderSettingsCodec.parse(localStorage.getItem(REMINDER_SETTINGS_KEY))
}

export function useReminderSettings() {
  return useLocalStorage(REMINDER_SETTINGS_KEY, reminderSettingsCodec)
}

export async function checkReminderPermission(): Promise<"granted" | "denied" | "unavailable"> {
  const box = await loadPlugin()
  if (!box) return "unavailable"
  try {
    const status = await box.plugin.checkPermissions()
    return status.display === "granted" ? "granted" : "denied"
  } catch {
    return "unavailable"
  }
}

export async function requestReminderPermission(): Promise<"granted" | "denied" | "unavailable"> {
  const box = await loadPlugin()
  const plugin = box?.plugin
  if (!plugin) return "unavailable"
  try {
    const status = await plugin.requestPermissions()
    return status.display === "granted" ? "granted" : "denied"
  } catch {
    return "unavailable"
  }
}

async function ensureChannel(plugin: LocalNotificationsPlugin) {
  if (channelReady) return
  try {
    await plugin.deleteChannel?.({ id: REMINDER_LEGACY_CHANNEL_ID })
  } catch {
    // Missing channel or unsupported method on an older APK → safe to ignore.
  }
  await plugin.createChannel({
    id: REMINDER_CHANNEL_ID,
    name: REMINDER_CHANNEL_NAME,
    importance: 4,
    vibration: true,
    sound: REMINDER_SOUND,
  })
  channelReady = true
}

export function syncDailyReminders(
  snapshot: Snapshot | undefined,
  settings = loadReminderSettings(),
  now = new Date(),
): Promise<void> {
  if (!isNative()) return Promise.resolve()

  const run = async () => {
    const box = await loadPlugin()
    const plugin = box?.plugin
    if (!plugin) return
    try {
      await plugin.cancel({
        notifications: allReminderIds().map((id) => ({ id })),
      })

      if (!settings.enabled || !snapshot) return

      const perms = await plugin.checkPermissions()
      if (perms.display !== "granted") return

      const plan = planNotifications(snapshot, settings, now)
      if (plan.length === 0) return

      await ensureChannel(plugin)
      await plugin.schedule({
        notifications: plan.map((n) => ({
          id: n.id,
          title: n.title,
          body: n.body,
          channelId: n.channelId,
          schedule: { at: n.at, allowWhileIdle: true },
          isExactNotification: false,
        })),
      })
    } catch {
      // Missing plugin or unsupported method on an older APK → no-op.
    }
  }

  queue = queue.then(run, run)
  return queue
}
