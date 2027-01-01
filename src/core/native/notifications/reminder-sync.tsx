import { useEffect } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { SNAPSHOT_KEY } from "@/core/lib/snapshot"
import type { Snapshot } from "@/core/store/types"
import { REMINDER_SETTINGS_KEY } from "./reminder-plan"
import { syncDailyReminders, syncDueReminders } from "./reminder-scheduler"

// Side-effect host: keeps Android reminders (daily, and subscriptions and dates) aligned with the snapshot, settings, and app visibility.
export function ReminderSync() {
  const qc = useQueryClient()

  useEffect(() => {
    const sync = () => {
      const snapshot = qc.getQueryData<Snapshot>(SNAPSHOT_KEY)
      void syncDailyReminders(snapshot)
      void syncDueReminders(snapshot)
    }

    sync()

    const unsubscribe = qc.getQueryCache().subscribe((event) => {
      if (
        event.type === "updated" &&
        event.action.type === "success" &&
        event.query.queryKey[0] === SNAPSHOT_KEY[0]
      ) {
        sync()
      }
    })

    const onVisibility = () => {
      if (document.visibilityState === "visible") sync()
    }

    window.addEventListener(REMINDER_SETTINGS_KEY, sync)
    window.addEventListener("storage", sync)
    document.addEventListener("visibilitychange", onVisibility)

    return () => {
      unsubscribe()
      window.removeEventListener(REMINDER_SETTINGS_KEY, sync)
      window.removeEventListener("storage", sync)
      document.removeEventListener("visibilitychange", onVisibility)
    }
  }, [qc])

  return null
}
