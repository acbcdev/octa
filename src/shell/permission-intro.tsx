import { useEffect, useState } from "react"
import { Check } from "lucide-react"
import {
  checkExactAlarmPermission,
  openExactAlarmSettings,
  type ExactAlarmStatus,
} from "@/core/native/notifications/exact-alarm"
import {
  checkReminderPermission,
  requestReminderPermission,
} from "@/core/native/notifications/reminder-scheduler"
import { Button } from "@/core/ui/button"
import { Drialog, DrialogContent, DrialogHeader, DrialogTitle } from "@/core/ui/drialog"

export const PERMISSION_INTRO_KEY = "octa:permission-intro"

type Status = { notifications: boolean; exactAlarm: ExactAlarmStatus }

// Shown on the first launch that lacks a permission; closing it, however, is remembered.
// Settings → Hábitos remains the place to grant them later.
export function PermissionIntro() {
  const [status, setStatus] = useState<Status | null>(null)
  const [open, setOpen] = useState(false)

  async function refresh() {
    const [notifications, exactAlarm] = await Promise.all([
      checkReminderPermission(),
      checkExactAlarmPermission(),
    ])
    const next = { notifications: notifications !== "denied", exactAlarm }
    setStatus(next)
    return next
  }

  useEffect(() => {
    if (localStorage.getItem(PERMISSION_INTRO_KEY)) return
    void refresh().then((s) => setOpen(!s.notifications || s.exactAlarm === "denied"))
    // Exact alarms are granted on an Android settings screen: recheck on return.
    const onVisibility = () => {
      if (document.visibilityState === "visible") void refresh()
    }
    document.addEventListener("visibilitychange", onVisibility)
    return () => document.removeEventListener("visibilitychange", onVisibility)
  }, [])

  function close() {
    localStorage.setItem(PERMISSION_INTRO_KEY, "1")
    setOpen(false)
  }

  if (!status) return null

  const rows = [
    {
      label: "Notificaciones",
      granted: status.notifications,
      request: () => requestReminderPermission().then(refresh),
    },
    ...(status.exactAlarm === "unavailable"
      ? []
      : [
          {
            label: "Alarmas exactas",
            granted: status.exactAlarm === "granted",
            request: openExactAlarmSettings,
          },
        ]),
  ]
  const done = rows.every((r) => r.granted)

  return (
    <Drialog open={open} onOpenChange={(next) => !next && close()}>
      <DrialogContent aria-describedby={undefined}>
        <DrialogHeader>
          <DrialogTitle>Permisos</DrialogTitle>
        </DrialogHeader>
        <div className="flex flex-col gap-3 p-4">
          {rows.map((r) => (
            <div key={r.label} className="flex min-h-11 items-center justify-between gap-4">
              <p className="text-sm font-medium">{r.label}</p>
              {r.granted ? (
                <Check aria-label="Permitido" className="text-signal" />
              ) : (
                <Button variant="outline" size="sm" onClick={() => void r.request()}>
                  Permitir
                </Button>
              )}
            </div>
          ))}
          <Button variant={done ? "default" : "ghost"} block onClick={close}>
            {done ? "Listo" : "Ahora no"}
          </Button>
        </div>
      </DrialogContent>
    </Drialog>
  )
}
