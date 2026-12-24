import { fireEvent, screen, waitFor } from "@testing-library/react"
import { vi } from "vitest"
import { renderApp } from "@/test/harness"

const mockPluginLoad = vi.fn()
const mockCheckExactNotificationSetting = vi.fn()
const mockChangeExactNotificationSetting = vi.fn()
const mockRequestPermissions = vi.fn()

vi.mock("@capacitor/local-notifications", () => {
  mockPluginLoad()
  return {
    LocalNotifications: {
      checkExactNotificationSetting: mockCheckExactNotificationSetting,
      changeExactNotificationSetting: mockChangeExactNotificationSetting,
      requestPermissions: mockRequestPermissions,
    },
  }
})

import { HabitsPage } from "@/settings/habits"

function setNative(native: boolean) {
  ;(window as Window & { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor = native
    ? { isNativePlatform: () => true }
    : undefined
}

beforeEach(() => {
  vi.clearAllMocks()
  localStorage.clear()
  setNative(false)
})

afterEach(() => {
  setNative(false)
})

describe("HabitsPage", () => {
  it("en web mantiene visible Sonido de hábitos, no muestra alarmas exactas ni carga plugins nativos", async () => {
    setNative(false)
    renderApp(<HabitsPage />)

    expect(screen.getByText("Sonido de hábitos")).toBeVisible()
    expect(screen.queryByText(/alarmas exactas/i)).not.toBeInTheDocument()
    expect(screen.queryByRole("region", { name: /alarmas exactas/i })).not.toBeInTheDocument()
    expect(screen.queryByText("Recordatorio diario")).not.toBeInTheDocument()

    await waitFor(() => {
      expect(mockPluginLoad).not.toHaveBeenCalled()
    })
    expect(mockCheckExactNotificationSetting).not.toHaveBeenCalled()
    expect(mockChangeExactNotificationSetting).not.toHaveBeenCalled()
  })

  it("en nativo oculta el selector Sonido de hábitos", async () => {
    setNative(true)
    mockCheckExactNotificationSetting.mockResolvedValue({ exact_alarm: "granted" })
    renderApp(<HabitsPage />)

    await waitFor(() => {
      expect(screen.getByText("Recordatorio diario")).toBeVisible()
    })
    expect(screen.queryByText("Sonido de hábitos")).not.toBeInTheDocument()
  })

  it("en nativo con exact_alarm denied muestra el aviso en voseo y abre ajustes con el recordatorio apagado o prendido sin bloquear el switch", async () => {
    setNative(true)
    mockCheckExactNotificationSetting.mockResolvedValue({ exact_alarm: "denied" })
    mockChangeExactNotificationSetting.mockResolvedValue({ exact_alarm: "granted" })
    mockRequestPermissions.mockResolvedValue({ display: "granted" })

    const { unmount } = renderApp(<HabitsPage />)

    await waitFor(() => {
      expect(screen.getByText("Alarma del Cronómetro")).toBeVisible()
    })
    expect(screen.getByText(/puede llegar con demora/i)).toBeVisible()

    const switchEl = screen.getByRole("switch", { name: "Activar recordatorio diario" })
    expect(switchEl).toHaveAttribute("aria-checked", "false")
    expect(switchEl).toBeEnabled()

    fireEvent.click(screen.getByRole("button", { name: /Abrir ajustes/i }))
    await waitFor(() => {
      expect(mockChangeExactNotificationSetting).toHaveBeenCalledTimes(1)
    })

    // También se muestra con el Recordatorio diario prendido y no bloquea el switch.
    fireEvent.click(switchEl)
    await waitFor(() => {
      expect(switchEl).toHaveAttribute("aria-checked", "true")
    })
    expect(screen.getByText(/puede llegar con demora/i)).toBeVisible()

    fireEvent.click(screen.getByRole("button", { name: /Abrir ajustes/i }))
    await waitFor(() => {
      expect(mockChangeExactNotificationSetting).toHaveBeenCalledTimes(2)
    })
    unmount()
  })

  it("en nativo no muestra el aviso cuando exact_alarm es granted o unavailable", async () => {
    setNative(true)
    mockCheckExactNotificationSetting.mockResolvedValue({ exact_alarm: "granted" })
    const { unmount } = renderApp(<HabitsPage />)

    await waitFor(() => {
      expect(mockCheckExactNotificationSetting).toHaveBeenCalledTimes(1)
    })
    expect(screen.queryByText(/puede llegar con demora/i)).not.toBeInTheDocument()
    unmount()

    mockCheckExactNotificationSetting.mockRejectedValue(new Error("unsupported"))
    renderApp(<HabitsPage />)

    await waitFor(() => {
      expect(mockCheckExactNotificationSetting).toHaveBeenCalledTimes(2)
    })
    expect(screen.queryByText(/puede llegar con demora/i)).not.toBeInTheDocument()
  })

  it("al volver a visibilityState visible re-consulta el permiso y oculta el aviso si pasó a granted", async () => {
    setNative(true)
    mockCheckExactNotificationSetting
      .mockResolvedValueOnce({ exact_alarm: "denied" })
      .mockResolvedValueOnce({ exact_alarm: "granted" })

    const visibilityGetter = vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible")

    try {
      const { unmount } = renderApp(<HabitsPage />)

      await waitFor(() => {
        expect(screen.getByText(/puede llegar con demora/i)).toBeVisible()
      })
      expect(mockCheckExactNotificationSetting).toHaveBeenCalledTimes(1)

      // Mientras está oculta no re-consulta.
      visibilityGetter.mockReturnValue("hidden")
      document.dispatchEvent(new Event("visibilitychange"))
      expect(mockCheckExactNotificationSetting).toHaveBeenCalledTimes(1)

      // Al volver a primer plano re-consulta y desaparece el aviso.
      visibilityGetter.mockReturnValue("visible")
      document.dispatchEvent(new Event("visibilitychange"))

      await waitFor(() => {
        expect(mockCheckExactNotificationSetting).toHaveBeenCalledTimes(2)
        expect(screen.queryByText(/puede llegar con demora/i)).not.toBeInTheDocument()
      })

      // Al desmontar limpia el listener.
      unmount()
      document.dispatchEvent(new Event("visibilitychange"))
      expect(mockCheckExactNotificationSetting).toHaveBeenCalledTimes(2)
    } finally {
      visibilityGetter.mockRestore()
    }
  })
})
