import { fireEvent, render, screen } from "@testing-library/react"
import { vi } from "vitest"

const notifications = vi.fn()
const exact = vi.fn()

vi.mock("@capacitor/local-notifications", () => ({
  LocalNotifications: { checkPermissions: notifications, checkExactNotificationSetting: exact },
}))

import { PERMISSION_INTRO_KEY, PermissionIntro } from "@/shell/permission-intro"

const w = window as Window & { Capacitor?: { isNativePlatform: () => boolean } }

beforeEach(() => {
  w.Capacitor = { isNativePlatform: () => true }
  localStorage.clear()
  notifications.mockResolvedValue({ display: "prompt" })
  exact.mockResolvedValue({ exact_alarm: "denied" })
})
afterEach(() => {
  w.Capacitor = undefined
})

test("asks for missing permissions once", async () => {
  const first = render(<PermissionIntro />)
  expect(await screen.findAllByRole("button", { name: "Permitir" })).toHaveLength(2)
  fireEvent.click(screen.getByRole("button", { name: "Ahora no" }))
  expect(localStorage.getItem(PERMISSION_INTRO_KEY)).toBe("1")
  first.unmount()

  render(<PermissionIntro />)
  expect(screen.queryByText("Permisos")).not.toBeInTheDocument()
})

test("stays closed when everything is granted", async () => {
  notifications.mockResolvedValue({ display: "granted" })
  exact.mockResolvedValue({ exact_alarm: "granted" })
  render(<PermissionIntro />)
  await vi.waitFor(() => expect(exact).toHaveBeenCalled())
  expect(screen.queryByText("Permisos")).not.toBeInTheDocument()
})
