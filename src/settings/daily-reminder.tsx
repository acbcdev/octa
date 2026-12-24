import { useEffect, useState } from "react"
import {
  checkExactAlarmPermission,
  openExactAlarmSettings,
  type ExactAlarmStatus,
} from "@/core/notifications/exact-alarm"
import {
  requestReminderPermission,
  useReminderSettings,
} from "@/core/notifications/reminder-scheduler"
import { Button } from "@/core/ui/button"
import { Input } from "@/core/ui/input"
import { Switch } from "@/core/ui/switch"
import { Block, Group, Row } from "@/settings/ui"

export function DailyReminderGroup() {
  const [settings, setSettings] = useReminderSettings()
  const [denied, setDenied] = useState(false)
  const [exactAlarm, setExactAlarm] = useState<ExactAlarmStatus | null>(null)

  useEffect(() => {
    let active = true
    const refresh = () => {
      void checkExactAlarmPermission().then((status) => {
        if (active) setExactAlarm(status)
      })
    }
    refresh()
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") refresh()
    }
    document.addEventListener("visibilitychange", onVisibilityChange)
    return () => {
      active = false
      document.removeEventListener("visibilitychange", onVisibilityChange)
    }
  }, [])

  async function onToggle(next: boolean) {
    if (!next) {
      setDenied(false)
      setSettings((prev) => ({ ...prev, enabled: false }))
      return
    }
    const perm = await requestReminderPermission()
    if (perm === "granted") {
      setDenied(false)
      setSettings((prev) => ({ ...prev, enabled: true }))
    } else {
      setDenied(perm === "denied")
      setSettings((prev) => ({ ...prev, enabled: false }))
    }
  }

  return (
    <>
      <Group title="Recordatorio diario">
        <Row
          label="Activar recordatorio"
          desc="Te avisa una vez al día si te queda algún hábito diario pendiente."
        >
          <Switch
            checked={settings.enabled}
            onCheckedChange={(checked) => void onToggle(checked)}
            aria-label="Activar recordatorio diario"
          />
        </Row>
        {denied && (
          <Block className="pt-0">
            <p className="text-sm text-destructive">
              El permiso de notificaciones está desactivado. Habilitalo en los ajustes de Android
              para recibir el recordatorio.
            </p>
          </Block>
        )}
        <Row label="Hora" desc="Hora local en la que querés recibir el aviso.">
          <Input
            type="time"
            value={settings.time}
            aria-label="Hora del recordatorio"
            className="w-28 tabular-nums"
            onChange={(e) => {
              const next = e.target.value
              if (next) setSettings((prev) => ({ ...prev, time: next }))
            }}
          />
        </Row>
      </Group>
      {exactAlarm === "denied" && (
        <Group title="Alarmas exactas">
          <Row
            label="Alarma del Cronómetro"
            desc="Sin este permiso puede llegar con demora. Habilitalo en los ajustes de Android."
          >
            <Button variant="outline" size="sm" block onClick={() => void openExactAlarmSettings()}>
              Abrir ajustes
            </Button>
          </Row>
        </Group>
      )}
    </>
  )
}
