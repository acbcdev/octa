import {
  createNativeTimerEffects,
  TIMER_ALARM_CHANNEL_ID,
  TIMER_ALARM_ID,
  type NativeTimerPlugin,
} from "@/habits/native-timer-effects"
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
  }> = {},
) {
  const calls: string[] = []
  const display = over.display ?? "granted"
  const requestDisplay = over.requestDisplay ?? "granted"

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

  return { plugin, calls }
}

async function flush() {
  await Promise.resolve()
  await Promise.resolve()
  await new Promise((r) => setTimeout(r, 0))
}

test("onStart con deadline cancela la alarma previa, crea canal Timer y programa en ese instante exacto", async () => {
  const { plugin, calls } = fakePlugin({ display: "granted" })
  const notify = vi.fn()
  const fx = createNativeTimerEffects({ loadPlugin: async () => plugin, notify })
  const deadline = NOW + 13 * 60 * 1000

  fx.onStart(timeHabit({ name: "Meditar" }), deadline)
  await flush()

  expect(calls).toEqual(["cancel", "createChannel", "checkPermissions", "schedule"])
  expect(plugin.cancel).toHaveBeenCalledWith({ notifications: [{ id: TIMER_ALARM_ID }] })
  expect(plugin.createChannel).toHaveBeenCalledWith(
    expect.objectContaining({ id: TIMER_ALARM_CHANNEL_ID, name: "Timer" }),
  )
  expect(plugin.requestPermissions).not.toHaveBeenCalled()
  expect(plugin.schedule).toHaveBeenCalledWith({
    notifications: [
      expect.objectContaining({
        id: TIMER_ALARM_ID,
        title: "Octa",
        body: expect.stringContaining("Meditar"),
        channelId: TIMER_ALARM_CHANNEL_ID,
        schedule: { at: new Date(deadline), allowWhileIdle: true },
      }),
    ],
  })
  expect(notify).not.toHaveBeenCalled()
})

test("onStart con deadline=null cancela cualquier alarma previa y no programa nada", async () => {
  const { plugin } = fakePlugin()
  const fx = createNativeTimerEffects({ loadPlugin: async () => plugin, notify: vi.fn() })

  fx.onStart(timeHabit(), null)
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

  fx.onStart(timeHabit({ id: "h1", name: "Leer" }), d1)
  fx.onStart(timeHabit({ id: "h2", name: "Correr" }), d2)
  await flush()

  expect(calls).toEqual([
    "cancel",
    "createChannel",
    "checkPermissions",
    "schedule",
    "cancel",
    "createChannel",
    "checkPermissions",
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

  fx.onStart(timeHabit(), NOW + 60_000)
  await flush()

  expect(plugin.checkPermissions).toHaveBeenCalledTimes(1)
  expect(plugin.requestPermissions).toHaveBeenCalledTimes(1)
  expect(plugin.schedule).not.toHaveBeenCalled()
})

test("onStart programa cuando el permiso pasa de prompt a granted", async () => {
  const { plugin } = fakePlugin({ display: "prompt", requestDisplay: "granted" })
  const fx = createNativeTimerEffects({ loadPlugin: async () => plugin, notify: vi.fn() })
  const deadline = NOW + 60_000

  fx.onStart(timeHabit(), deadline)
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

test("si el plugin falta o falla en un APK viejo, no crashea y operaciones posteriores siguen funcionando", async () => {
  const loadMissing = vi.fn(async () => null)
  const fxMissing = createNativeTimerEffects({ loadPlugin: loadMissing, notify: vi.fn() })

  expect(() => fxMissing.onStart(timeHabit(), NOW + 60_000)).not.toThrow()
  expect(() => fxMissing.onCancel()).not.toThrow()
  await flush()

  const { plugin } = fakePlugin()
  plugin.schedule = vi.fn(async () => {
    throw new Error("plugin error")
  })
  const fxErr = createNativeTimerEffects({ loadPlugin: async () => plugin, notify: vi.fn() })

  fxErr.onStart(timeHabit(), NOW + 60_000)
  fxErr.onCancel()
  await flush()

  expect(plugin.schedule).toHaveBeenCalledTimes(1)
  expect(plugin.cancel).toHaveBeenCalledTimes(2)
})
