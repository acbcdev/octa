import { toast } from "sonner"
import { isNative } from "@/core/native/platform"
import { checkExactAlarmWith } from "@/core/native/notifications/exact-alarm"
import type { LocalNotificationsPlugin } from "@capacitor/local-notifications"
import type { TimerEffects } from "@/habits/habit-timer"

// ID fijo y canal propio para la Alarma del Cronómetro (ADR 0029).
// Un solo timer a la vez → un solo ID, distinto de los IDs del Recordatorio diario (2000..2006).
export const TIMER_ALARM_ID = 9001
export const TIMER_ALARM_CHANNEL_ID = "timer_v2"
export const TIMER_ALARM_LEGACY_CHANNEL_ID = "timer"
export const TIMER_ALARM_SOUND = "octa_timer.wav"

export type NativeTimerPlugin = Pick<
  LocalNotificationsPlugin,
  "createChannel" | "checkPermissions" | "requestPermissions" | "schedule" | "cancel"
> &
  Partial<Pick<LocalNotificationsPlugin, "deleteChannel" | "checkExactNotificationSetting">>

export type NativeTimerDeps = {
  loadPlugin: () => Promise<NativeTimerPlugin | null>
  notify: (message: string) => void
}

// Boxed to avoid returning Capacitor's Proxy directly from an async function: JS thenable
// assimilation would call `LocalNotifications.then()` and hang the promise.
async function loadDefaultPlugin(): Promise<{ plugin: NativeTimerPlugin } | null> {
  if (!isNative()) return null
  try {
    const { LocalNotifications } = await import("@capacitor/local-notifications")
    return { plugin: LocalNotifications }
  } catch {
    return null
  }
}

export function createNativeTimerEffects(deps: Partial<NativeTimerDeps> = {}): TimerEffects {
  const customLoad = deps.loadPlugin
  const loadBox = customLoad
    ? async () => {
        const plugin = await customLoad()
        return plugin ? { plugin } : null
      }
    : loadDefaultPlugin
  const notify = deps.notify ?? ((message: string) => toast.success(message))

  // Cola secuencial: TimerEffects es síncrono, así garantizamos que cancelar siempre corre antes
  // de programar el siguiente timer y un cancel posterior nunca queda pisado por un schedule lento.
  let queue: Promise<void> = Promise.resolve()

  const enqueue = (task: (plugin: NativeTimerPlugin) => Promise<void>) => {
    queue = queue.then(async () => {
      try {
        const box = await loadBox()
        if (!box) return
        await task(box.plugin)
      } catch {
        // Un APK viejo sin el plugin o un error de permiso no debe romper el flujo del cronómetro.
      }
    })
  }

  return {
    onStart(habit, deadline) {
      enqueue(async (plugin) => {
        await plugin.cancel({ notifications: [{ id: TIMER_ALARM_ID }] })
        if (deadline === null) return

        if (typeof plugin.deleteChannel === "function") {
          try {
            await plugin.deleteChannel({ id: TIMER_ALARM_LEGACY_CHANNEL_ID })
          } catch {
            // Canal v1 inexistente o APK sin soporte: no debe impedir crear el canal v2.
          }
        }

        await plugin.createChannel({
          id: TIMER_ALARM_CHANNEL_ID,
          name: "Timer",
          description: "Alarma cuando termina un cronómetro",
          importance: 4,
          sound: TIMER_ALARM_SOUND,
        })

        const perm = await plugin.checkPermissions()
        const display =
          perm.display === "granted" ? "granted" : (await plugin.requestPermissions()).display
        if (display !== "granted") return

        // En Capacitor 9+, `isExactNotification` es true por defecto y abre Ajustes si falta el
        // permiso. Solo se marca true cuando ya está concedido; sino degrada en silencio.
        const isExactNotification = (await checkExactAlarmWith(plugin)) === "granted"

        await plugin.schedule({
          notifications: [
            {
              id: TIMER_ALARM_ID,
              title: "Octa",
              body: `Terminó el cronómetro de ${habit.name}.`,
              channelId: TIMER_ALARM_CHANNEL_ID,
              isExactNotification,
              schedule: {
                at: new Date(deadline),
                allowWhileIdle: true,
              },
            },
          ],
        })
      })
    },

    onCancel() {
      enqueue(async (plugin) => {
        await plugin.cancel({ notifications: [{ id: TIMER_ALARM_ID }] })
      })
    },

    onFinish(habit, totalSeconds) {
      // En nativo el sonido y la notificación ya los dispara la alarma local una sola vez.
      // Al llegar al finish (o si la app se abre tarde), sólo mostramos el toast.
      const mins = Math.round(totalSeconds / 60)
      notify(`${habit.name} — ${mins} min listos`)
    },
  }
}

export const nativeTimerEffects: TimerEffects = createNativeTimerEffects()
