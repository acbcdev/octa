import { useEffect, useState } from "react"
import {
  checkExactAlarmPermission,
  openExactAlarmSettings,
  type ExactAlarmStatus,
} from "@/core/native/notifications/exact-alarm"
import { Button } from "@/core/ui/button"
import { Group, Row } from "@/settings/ui"

export function ExactAlarmGroup() {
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

  if (exactAlarm !== "denied") return null

  return (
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
  )
}
