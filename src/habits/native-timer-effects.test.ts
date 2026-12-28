import { allReminderIds } from "@/core/native/notifications/reminder-plan"
import {
  createNativeTimerEffects,
  TIMER_ALARM_CHANNEL_ID,
  TIMER_ALARM_ID,
  TIMER_ALARM_LEGACY_CHANNEL_ID,
  TIMER_ALARM_SOUND,
  type NativeTimerPlugin,
} from "@/habits/native-timer-effects"
import type { TimerCommand } from "@/habits/habit-timer"
import { habit } from "@/test/harness"

const NOW = 1_800_000_000_000

function timeHabit(over: Partial<Parameters<typeof habit>[0]> = {}) {
  return habit({
    id: "h1",
    name: "Leer",
    kind: "good",
    metric: "time",
    target: 25 * 60,
    period: "day",
    created_at: "2026-08-01T12:00:00Z",
    ...over,
  })
}

function fakePlugin(
  over: Partial<{
    display: "granted" | "denied" | "prompt"
    requestDisplay: "granted" | "denied" | "prompt"
    exactAlarm: "granted" | "denied" | "prompt"
    omitDeleteChannel: boolean
    omitCheckExact: boolean
  }> = {},
) {
  const calls: string[] = []
  const display = over.display ?? "granted"
  const requestDisplay = over.requestDisplay ?? "granted"
  const exactAlarm = over.exactAlarm ?? "granted"

  const plugin: NativeTimerPlugin = {
    createChannel: vi.fn(async () => {
      calls.push("createChannel")
    }),
    checkPermissions: vi.fn(async () => {
      calls.push("checkPermissions")
      return { display }
    }),
    requestPermissions: vi.fn(async () => {
      calls.push("requestPermissions")
      return { display: requestDisplay }
    }),
    schedule: vi.fn(async () => {
      calls.push("schedule")
      return { notifications: [{ id: TIMER_ALARM_ID }] }
    }),
    cancel: vi.fn(async () => {
      calls.push("cancel")
    }),
  }

  if (!over.omitDeleteChannel) {
    plugin.deleteChannel = vi.fn(async () => {
      calls.push("deleteChannel")
    })
  }

  if (!over.omitCheckExact) {
    plugin.checkExactNotificationSetting = vi.fn(async () => {
      calls.push("checkExactNotificationSetting")
      return { exact_alarm: exactAlarm }
    })
  }

  return { plugin, calls }
}

function fakeRunning() {
  return {
    show: vi.fn(async () => {}),
    hide: vi.fn(async () => {}),
    takeActions: vi.fn(async () => ({ actions: [] as TimerCommand[] })),
    addListener: vi.fn(async (_event: "timerAction", _listener: () => void) => ({
      remove: vi.fn(async () => {}),
    })),
  }
}

async function flush() {
  await Promise.resolve()
  await Promise.resolve()
  await new Promise((r) => setTimeout(r, 0))
}

test("onStart con deadline cancela la alarma previa, limpia canal v1, crea timer_v2 con sonido y programa exacta cuando está concedida", async () => {
  const { plugin, calls } = fakePlugin({ display: "granted", exactAlarm: "granted" })
  const notify = vi.fn()
  const fx = createNativeTimerEffects({ loadPlugin: async () => plugin, notify })
  const deadline = NOW + 13 * 60 * 1000

  fx.onStart(timeHabit({ name: "Meditar" }), deadline, NOW)
  await flush()

  expect(TIMER_ALARM_CHANNEL_ID).toBe("timer_v2")
  expect(TIMER_ALARM_LEGACY_CHANNEL_ID).toBe("timer")
  expect(TIMER_ALARM_SOUND).toBe("octa_timer.wav")
  expect(allReminderIds()).not.toContain(TIMER_ALARM_ID)
  expect(calls).toEqual([
    "cancel",
    "deleteChannel",
    "createChannel",
    "checkPermissions",
    "checkExactNotificationSetting",
    "schedule",
  ])
  expect(plugin.cancel).toHaveBeenCalledWith({ notifications: [{ id: TIMER_ALARM_ID }] })
  expect(plugin.deleteChannel).toHaveBeenCalledWith({ id: "timer" })
  expect(plugin.createChannel).toHaveBeenCalledWith(
    expect.objectContaining({
      id: "timer_v2",
      name: "Timer",
      sound: "octa_timer.wav",
    }),
  )
  expect(plugin.requestPermissions).not.toHaveBeenCalled()
  expect(plugin.schedule).toHaveBeenCalledWith({
    notifications: [
      expect.objectContaining({
        id: TIMER_ALARM_ID,
        title: "Octa",
        body: expect.stringContaining("Meditar"),
        channelId: "timer_v2",
        isExactNotification: true,
        schedule: { at: new Date(deadline), allowWhileIdle: true },
      }),
    ],
  })
  expect(notify).not.toHaveBeenCalled()
})

test("onStart degrada a isExactNotification=false cuando el permiso está denied, unavailable o falla", async () => {
  const deadline = NOW + 60_000

  const denied = fakePlugin({ exactAlarm: "denied" })
  createNativeTimerEffects({ loadPlugin: async () => denied.plugin, notify: vi.fn() }).onStart(
    timeHabit(),
    deadline,
    NOW,
  )
  await flush()
  expect(denied.plugin.schedule).toHaveBeenCalledWith({
    notifications: [expect.objectContaining({ isExactNotification: false, channelId: "timer_v2" })],
  })

  const unexpected = fakePlugin({ exactAlarm: "prompt" })
  createNativeTimerEffects({ loadPlugin: async () => unexpected.plugin, notify: vi.fn() }).onStart(
    timeHabit(),
    deadline,
    NOW,
  )
  await flush()
  expect(unexpected.plugin.schedule).toHaveBeenCalledWith({
    notifications: [expect.objectContaining({ isExactNotification: false, channelId: "timer_v2" })],
  })

  const missing = fakePlugin({ omitCheckExact: true, omitDeleteChannel: true })
  createNativeTimerEffects({ loadPlugin: async () => missing.plugin, notify: vi.fn() }).onStart(
    timeHabit(),
    deadline,
    NOW,
  )
  await flush()
  expect(missing.plugin.schedule).toHaveBeenCalledWith({
    notifications: [expect.objectContaining({ isExactNotification: false, channelId: "timer_v2" })],
  })

  const failing = fakePlugin()
  failing.plugin.deleteChannel = vi.fn(async () => {
    throw new Error("no legacy channel")
  })
  failing.plugin.checkExactNotificationSetting = vi.fn(async () => {
    throw new Error("unsupported")
  })
  createNativeTimerEffects({ loadPlugin: async () => failing.plugin, notify: vi.fn() }).onStart(
    timeHabit(),
    deadline,
    NOW,
  )
  await flush()
  expect(failing.plugin.createChannel).toHaveBeenCalledTimes(1)
  expect(failing.plugin.schedule).toHaveBeenCalledWith({
    notifications: [expect.objectContaining({ isExactNotification: false, channelId: "timer_v2" })],
  })
})

test("onStart con deadline=null cancela cualquier alarma previa y no programa nada", async () => {
  const { plugin } = fakePlugin()
  const fx = createNativeTimerEffects({ loadPlugin: async () => plugin, notify: vi.fn() })

  fx.onStart(timeHabit(), null, NOW)
  await flush()

  expect(plugin.cancel).toHaveBeenCalledWith({ notifications: [{ id: TIMER_ALARM_ID }] })
  expect(plugin.schedule).not.toHaveBeenCalled()
  expect(plugin.createChannel).not.toHaveBeenCalled()
})

test("arrancar otro hábito cancela la alarma del anterior antes de programar la nueva con el mismo ID fijo", async () => {
  const { plugin, calls } = fakePlugin()
  const fx = createNativeTimerEffects({ loadPlugin: async () => plugin, notify: vi.fn() })
  const d1 = NOW + 10 * 60 * 1000
  const d2 = NOW + 20 * 60 * 1000

  fx.onStart(timeHabit({ id: "h1", name: "Leer" }), d1, NOW)
  fx.onStart(timeHabit({ id: "h2", name: "Correr" }), d2, NOW)
  await flush()

  expect(calls).toEqual([
    "cancel",
    "deleteChannel",
    "createChannel",
    "checkPermissions",
    "checkExactNotificationSetting",
    "schedule",
    "cancel",
    "deleteChannel",
    "createChannel",
    "checkPermissions",
    "checkExactNotificationSetting",
    "schedule",
  ])
  expect(plugin.schedule).toHaveBeenLastCalledWith({
    notifications: [
      expect.objectContaining({
        id: TIMER_ALARM_ID,
        body: expect.stringContaining("Correr"),
        schedule: { at: new Date(d2), allowWhileIdle: true },
      }),
    ],
  })
})

test("onStart pide permiso si no está otorgado y no programa si el usuario lo deniega", async () => {
  const { plugin } = fakePlugin({ display: "prompt", requestDisplay: "denied" })
  const fx = createNativeTimerEffects({ loadPlugin: async () => plugin, notify: vi.fn() })

  fx.onStart(timeHabit(), NOW + 60_000, NOW)
  await flush()

  expect(plugin.checkPermissions).toHaveBeenCalledTimes(1)
  expect(plugin.requestPermissions).toHaveBeenCalledTimes(1)
  expect(plugin.schedule).not.toHaveBeenCalled()
})

test("onStart programa cuando el permiso pasa de prompt a granted", async () => {
  const { plugin } = fakePlugin({ display: "prompt", requestDisplay: "granted" })
  const fx = createNativeTimerEffects({ loadPlugin: async () => plugin, notify: vi.fn() })
  const deadline = NOW + 60_000

  fx.onStart(timeHabit(), deadline, NOW)
  await flush()

  expect(plugin.requestPermissions).toHaveBeenCalledTimes(1)
  expect(plugin.schedule).toHaveBeenCalledWith({
    notifications: [
      expect.objectContaining({
        id: TIMER_ALARM_ID,
        schedule: { at: new Date(deadline), allowWhileIdle: true },
      }),
    ],
  })
})

test("onCancel cancela la alarma activa con el ID fijo", async () => {
  const { plugin } = fakePlugin()
  const fx = createNativeTimerEffects({ loadPlugin: async () => plugin, notify: vi.fn() })

  fx.onCancel()
  await flush()

  expect(plugin.cancel).toHaveBeenCalledWith({ notifications: [{ id: TIMER_ALARM_ID }] })
})

test("onFinish muestra solo el toast con el mismo texto que web y no programa ni cancela notificaciones", async () => {
  const { plugin } = fakePlugin()
  const notify = vi.fn()
  const fx = createNativeTimerEffects({ loadPlugin: async () => plugin, notify })

  fx.onFinish(timeHabit({ name: "Leer" }), 25 * 60)
  await flush()

  expect(notify).toHaveBeenCalledTimes(1)
  expect(notify).toHaveBeenCalledWith("Leer — 25 min listos")
  expect(plugin.schedule).not.toHaveBeenCalled()
  expect(plugin.cancel).not.toHaveBeenCalled()
  expect(plugin.createChannel).not.toHaveBeenCalled()
})

test("default loader no invoca .then cuando LocalNotifications es un Proxy de Capacitor", async () => {
  const { plugin } = fakePlugin()
  const thenTrap = vi.fn(() => {
    throw new Error('should not invoke "LocalNotifications.then()"')
  })
  const proxy = new Proxy(plugin, {
    get(target, prop) {
      if (prop === "then") return thenTrap
      return Reflect.get(target, prop)
    },
  })
  vi.resetModules()
  vi.doMock("@capacitor/local-notifications", () => ({ LocalNotifications: proxy }))
  const win = window as Window & { Capacitor?: { isNativePlatform: () => boolean } }
  win.Capacitor = { isNativePlatform: () => true }
  try {
    const { createNativeTimerEffects: createFresh } = await import("@/habits/native-timer-effects")
    const fx = createFresh({ notify: vi.fn() })
    fx.onStart(timeHabit({ name: "Leer" }), NOW + 60_000, NOW)
    await flush()
    expect(thenTrap).not.toHaveBeenCalled()
    expect(plugin.schedule).toHaveBeenCalledTimes(1)
  } finally {
    delete win.Capacitor
    vi.doUnmock("@capacitor/local-notifications")
    vi.resetModules()
  }
})

test("si el plugin falta o falla en un APK viejo, no crashea y operaciones posteriores siguen funcionando", async () => {
  const loadMissing = vi.fn(async () => null)
  const fxMissing = createNativeTimerEffects({ loadPlugin: loadMissing, notify: vi.fn() })

  expect(() => fxMissing.onStart(timeHabit(), NOW + 60_000, NOW)).not.toThrow()
  expect(() => fxMissing.onCancel()).not.toThrow()
  await flush()

  const { plugin } = fakePlugin()
  plugin.schedule = vi.fn(async () => {
    throw new Error("plugin error")
  })
  const fxErr = createNativeTimerEffects({ loadPlugin: async () => plugin, notify: vi.fn() })

  fxErr.onStart(timeHabit(), NOW + 60_000, NOW)
  fxErr.onCancel()
  await flush()

  expect(plugin.schedule).toHaveBeenCalledTimes(1)
  expect(plugin.cancel).toHaveBeenCalledTimes(2)
})

test("play shows the running notification; pause and finish hide it", async () => {
  const { plugin } = fakePlugin()
  const running = fakeRunning()
  const fx = createNativeTimerEffects({
    loadPlugin: async () => plugin,
    loadRunning: async () => running,
    notify: vi.fn(),
  })

  fx.onStart(timeHabit({ name: "Leer" }), null, NOW - 90_000)
  await flush()
  expect(running.show).toHaveBeenCalledWith({
    habitId: "h1",
    title: "Leer",
    since: NOW - 90_000,
    deadline: undefined,
  })

  fx.onCancel()
  fx.onFinish(timeHabit(), 60)
  await flush()
  expect(running.hide).toHaveBeenCalledTimes(2)
})

test("notification taps reach the handler: pending ones first, then each new one", async () => {
  const pause: TimerCommand = { action: "pause", habitId: "h1", at: NOW }
  const resume: TimerCommand = { action: "resume", habitId: "h1", at: NOW + 1000 }
  const running = fakeRunning()
  running.takeActions
    .mockResolvedValueOnce({ actions: [pause] })
    .mockResolvedValueOnce({ actions: [resume] })
  const handler = vi.fn()
  createNativeTimerEffects({ loadRunning: async () => running }).onCommands?.(handler)
  await flush()
  running.addListener.mock.calls[0]?.[1]()
  await flush()

  expect(handler.mock.calls).toEqual([[[pause]], [[resume]]])
})

test("an APK without the notification buttons reports nothing pending", async () => {
  const running = fakeRunning()
  running.takeActions.mockRejectedValue(new Error("not implemented"))
  const handler = vi.fn()
  createNativeTimerEffects({ loadRunning: async () => running }).onCommands?.(handler)
  await flush()

  expect(handler).toHaveBeenCalledExactlyOnceWith([])
})
