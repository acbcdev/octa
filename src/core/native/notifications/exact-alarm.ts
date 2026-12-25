import { isNative } from "@/core/native/platform"

export type ExactAlarmStatus = "granted" | "denied" | "unavailable"

type ExactAlarmPlugin = {
  checkExactNotificationSetting?: () => Promise<{ exact_alarm?: string }>
}

export async function checkExactAlarmWith(plugin: ExactAlarmPlugin): Promise<ExactAlarmStatus> {
  if (typeof plugin.checkExactNotificationSetting !== "function") {
    return "unavailable"
  }
  try {
    const status = await plugin.checkExactNotificationSetting()
    if (status?.exact_alarm === "granted") return "granted"
    if (status?.exact_alarm === "denied") return "denied"
    return "unavailable"
  } catch {
    return "unavailable"
  }
}

// En Android 12+ el permiso SCHEDULE_EXACT_ALARM es independiente del permiso de notificaciones.
// En web, en APKs viejos sin el método o ante cualquier fallo degrada sin lanzar excepciones.
export async function checkExactAlarmPermission(): Promise<ExactAlarmStatus> {
  if (!isNative()) return "unavailable"
  try {
    const { LocalNotifications } = await import("@capacitor/local-notifications")
    return await checkExactAlarmWith(LocalNotifications)
  } catch {
    return "unavailable"
  }
}

export async function openExactAlarmSettings(): Promise<void> {
  if (!isNative()) return
  try {
    const { LocalNotifications } = await import("@capacitor/local-notifications")
    if (typeof LocalNotifications.changeExactNotificationSetting !== "function") return
    await LocalNotifications.changeExactNotificationSetting()
  } catch {
    // No-op seguro si el APK no soporta el ajuste o el sistema rechaza abrirlo.
  }
}
