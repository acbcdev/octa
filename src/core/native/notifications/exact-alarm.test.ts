import { vi } from "vitest"

const mockCheckExactNotificationSetting = vi.fn()
const mockChangeExactNotificationSetting = vi.fn()

vi.mock("@capacitor/local-notifications", () => ({
  LocalNotifications: {
    checkExactNotificationSetting: mockCheckExactNotificationSetting,
    changeExactNotificationSetting: mockChangeExactNotificationSetting,
  },
}))

import {
  checkExactAlarmPermission,
  openExactAlarmSettings,
} from "@/core/native/notifications/exact-alarm"

function setNative(native: boolean) {
  ;(window as Window & { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor = native
    ? { isNativePlatform: () => true }
    : undefined
}

beforeEach(() => {
  vi.clearAllMocks()
  setNative(false)
})

afterEach(() => {
  setNative(false)
})

test("en web checkExactAlarmPermission devuelve unavailable y no llama al plugin", async () => {
  setNative(false)

  await expect(checkExactAlarmPermission()).resolves.toBe("unavailable")
  expect(mockCheckExactNotificationSetting).not.toHaveBeenCalled()
})

test("en web openExactAlarmSettings es no-op y no llama al plugin", async () => {
  setNative(false)

  await expect(openExactAlarmSettings()).resolves.toBeUndefined()
  expect(mockChangeExactNotificationSetting).not.toHaveBeenCalled()
})

test("en nativo checkExactAlarmPermission devuelve granted cuando exact_alarm es granted", async () => {
  setNative(true)
  mockCheckExactNotificationSetting.mockResolvedValue({ exact_alarm: "granted" })

  await expect(checkExactAlarmPermission()).resolves.toBe("granted")
  expect(mockCheckExactNotificationSetting).toHaveBeenCalledTimes(1)
})

test("en nativo checkExactAlarmPermission devuelve denied cuando exact_alarm es denied", async () => {
  setNative(true)
  mockCheckExactNotificationSetting.mockResolvedValue({ exact_alarm: "denied" })

  await expect(checkExactAlarmPermission()).resolves.toBe("denied")
})

test("en nativo checkExactAlarmPermission degrada a unavailable ante valores inesperados o rechazos", async () => {
  setNative(true)

  mockCheckExactNotificationSetting.mockResolvedValue({ exact_alarm: "prompt" })
  await expect(checkExactAlarmPermission()).resolves.toBe("unavailable")

  mockCheckExactNotificationSetting.mockRejectedValue(new Error("unsupported"))
  await expect(checkExactAlarmPermission()).resolves.toBe("unavailable")
})

test("en nativo openExactAlarmSettings invoca changeExactNotificationSetting y tolera rechazos", async () => {
  setNative(true)
  mockChangeExactNotificationSetting.mockResolvedValue({ exact_alarm: "granted" })

  await expect(openExactAlarmSettings()).resolves.toBeUndefined()
  expect(mockChangeExactNotificationSetting).toHaveBeenCalledTimes(1)

  mockChangeExactNotificationSetting.mockRejectedValue(new Error("unsupported"))
  await expect(openExactAlarmSettings()).resolves.toBeUndefined()
})
