import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import type { Habit } from "@/core/types/database"
import type { Snapshot } from "@/core/store/types"

const pluginMocks = {
  checkPermissions: vi.fn(),
  cancel: vi.fn(),
  createChannel: vi.fn(),
  deleteChannel: vi.fn(),
  schedule: vi.fn(),
}

const loadPluginFactory = vi.fn(() => ({ LocalNotifications: pluginMocks }))

vi.mock("@capacitor/local-notifications", () => loadPluginFactory())

const habit = (overrides: Partial<Habit> = {}): Habit => ({
  id: "h1",
  user_id: "u1",
  name: "Estudiar",
  icon: null,
  kind: "good",
  metric: "check",
  target: 1,
  period: "day",
  days: null,
  tracks: null,
  deleted_at: null,
  created_at: "2026-01-01T10:00:00.000Z",
  ...overrides,
})

const snapshot: Snapshot = {
  notebooks: [],
  notes: [],
  reads: [],
  habits: [habit()],
  habitLog: [],
  assets: [],
  operations: [],
  saved: [],
  due: [],
  goals: [],
  goalLog: [],
  accounts: [],
  movements: [],
}

function setNative(native: boolean) {
  const win = window as Window & { Capacitor?: { isNativePlatform: () => boolean } }
  if (native) {
    win.Capacitor = { isNativePlatform: () => true }
  } else {
    delete win.Capacitor
  }
}

describe("syncDailyReminders", () => {
  beforeEach(() => {
    vi.resetModules()
    vi.clearAllMocks()
    pluginMocks.checkPermissions.mockResolvedValue({ display: "granted" })
    pluginMocks.cancel.mockResolvedValue(undefined)
    pluginMocks.createChannel.mockResolvedValue(undefined)
    pluginMocks.deleteChannel.mockResolvedValue(undefined)
    pluginMocks.schedule.mockResolvedValue({ notifications: [] })
    setNative(true)
  })

  afterEach(() => {
    setNative(false)
  })

  it("creates reminders_v2 with octa_reminder.wav, deletes legacy reminders, and schedules inexact notifications", async () => {
    const { syncDailyReminders } = await import("./reminder-scheduler")
    const now = new Date(2026, 11, 22, 10, 0)

    await syncDailyReminders(snapshot, { enabled: true, time: "20:00" }, now)

    expect(pluginMocks.deleteChannel).toHaveBeenCalledWith({ id: "reminders" })
    expect(pluginMocks.createChannel).toHaveBeenCalledWith({
      id: "reminders_v2",
      name: "Recordatorios",
      importance: 4,
      vibration: true,
      sound: "octa_reminder.wav",
    })
    expect(pluginMocks.schedule).toHaveBeenCalledTimes(1)
    const { notifications } = pluginMocks.schedule.mock.calls[0][0]
    expect(notifications).toHaveLength(7)
    expect(
      notifications.every(
        (n: { channelId: string; isExactNotification?: boolean }) =>
          n.channelId === "reminders_v2" && n.isExactNotification === false,
      ),
    ).toBe(true)
  })

  it("tolerates deleteChannel rejection when migrating from v1", async () => {
    pluginMocks.deleteChannel.mockRejectedValueOnce(new Error("channel not found"))
    const { syncDailyReminders } = await import("./reminder-scheduler")
    const now = new Date(2026, 11, 22, 10, 0)

    await syncDailyReminders(snapshot, { enabled: true, time: "20:00" }, now)

    expect(pluginMocks.deleteChannel).toHaveBeenCalledWith({ id: "reminders" })
    expect(pluginMocks.createChannel).toHaveBeenCalledTimes(1)
    expect(pluginMocks.schedule).toHaveBeenCalledTimes(1)
  })

  it("tolerates missing deleteChannel on older APKs", async () => {
    const original = pluginMocks.deleteChannel
    ;(pluginMocks as { deleteChannel?: typeof pluginMocks.deleteChannel }).deleteChannel = undefined
    try {
      const { syncDailyReminders } = await import("./reminder-scheduler")
      const now = new Date(2026, 11, 22, 10, 0)

      await syncDailyReminders(snapshot, { enabled: true, time: "20:00" }, now)

      expect(pluginMocks.createChannel).toHaveBeenCalledTimes(1)
      expect(pluginMocks.schedule).toHaveBeenCalledTimes(1)
    } finally {
      pluginMocks.deleteChannel = original
    }
  })

  it("cancels existing reminder IDs before scheduling replacements without duplicating", async () => {
    const { syncDailyReminders } = await import("./reminder-scheduler")
    const now = new Date(2026, 11, 22, 10, 0)

    await syncDailyReminders(snapshot, { enabled: true, time: "20:00" }, now)
    await syncDailyReminders(snapshot, { enabled: true, time: "21:00" }, now)

    const expectedCancel = {
      notifications: [2000, 2001, 2002, 2003, 2004, 2005, 2006].map((id) => ({ id })),
    }
    expect(pluginMocks.cancel).toHaveBeenNthCalledWith(1, expectedCancel)
    expect(pluginMocks.cancel).toHaveBeenNthCalledWith(2, expectedCancel)
    expect(pluginMocks.schedule).toHaveBeenCalledTimes(2)
    expect(pluginMocks.createChannel).toHaveBeenCalledTimes(1)
  })

  it("cancels all reminders and does not schedule when disabled", async () => {
    const { syncDailyReminders } = await import("./reminder-scheduler")
    const now = new Date(2026, 11, 22, 10, 0)

    await syncDailyReminders(snapshot, { enabled: false, time: "20:00" }, now)

    expect(pluginMocks.cancel).toHaveBeenCalledWith({
      notifications: [2000, 2001, 2002, 2003, 2004, 2005, 2006].map((id) => ({ id })),
    })
    expect(pluginMocks.createChannel).not.toHaveBeenCalled()
    expect(pluginMocks.schedule).not.toHaveBeenCalled()
  })

  it("does not invoke .then when LocalNotifications is a Capacitor Proxy", async () => {
    const thenTrap = vi.fn(() => {
      throw new Error('should not invoke "LocalNotifications.then()"')
    })
    const proxy = new Proxy(pluginMocks, {
      get(target, prop) {
        if (prop === "then") return thenTrap
        return Reflect.get(target, prop)
      },
    })
    loadPluginFactory.mockReturnValueOnce({ LocalNotifications: proxy })

    const { syncDailyReminders } = await import("./reminder-scheduler")
    const now = new Date(2026, 11, 22, 10, 0)

    await syncDailyReminders(snapshot, { enabled: true, time: "20:00" }, now)

    expect(thenTrap).not.toHaveBeenCalled()
    expect(pluginMocks.schedule).toHaveBeenCalledTimes(1)
  })

  it("is a no-op on web without loading the plugin", async () => {
    setNative(false)
    const { syncDailyReminders } = await import("./reminder-scheduler")
    const now = new Date(2026, 11, 22, 10, 0)

    await syncDailyReminders(snapshot, { enabled: true, time: "20:00" }, now)

    expect(loadPluginFactory).not.toHaveBeenCalled()
    expect(pluginMocks.cancel).not.toHaveBeenCalled()
    expect(pluginMocks.createChannel).not.toHaveBeenCalled()
    expect(pluginMocks.schedule).not.toHaveBeenCalled()
  })
})

describe("syncDueReminders", () => {
  beforeEach(() => {
    vi.resetModules()
    vi.clearAllMocks()
    pluginMocks.checkPermissions.mockResolvedValue({ display: "granted" })
    setNative(true)
  })
  afterEach(() => setNative(false))

  it("replaces only its own IDs, and keeps what was scheduled while there is no snapshot", async () => {
    const { syncDueReminders } = await import("./reminder-scheduler")
    const now = new Date(2027, 0, 1, 10, 0)
    await syncDueReminders(undefined, now)
    expect(pluginMocks.cancel).not.toHaveBeenCalled()

    const passport = {
      id: "d",
      user_id: "u",
      name: "Pasaporte",
      day: "2027-03-01",
      cycle: null,
      amount: null,
      currency: null,
      remind_days: 30,
      deleted_at: null,
      created_at: "2027-01-01T00:00:00Z",
    }
    await syncDueReminders({ ...snapshot, due: [passport] }, now)
    const ids = pluginMocks.cancel.mock.calls[0][0].notifications.map((n: { id: number }) => n.id)
    expect([Math.min(...ids), Math.max(...ids)]).toEqual([3000, 3059])
    expect(pluginMocks.schedule.mock.calls[0][0].notifications).toEqual([
      expect.objectContaining({ id: 3000, title: "Pasaporte", body: "Vence en 30 días." }),
    ])

    // Deleted: its pending notification goes away.
    await syncDueReminders(snapshot, now)
    expect(pluginMocks.cancel).toHaveBeenCalledTimes(2)
    expect(pluginMocks.schedule).toHaveBeenCalledTimes(1)
  })
})
