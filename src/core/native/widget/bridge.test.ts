import { beforeEach, describe, expect, it, vi } from "vitest"
import type { WidgetSummary } from "./summary"

const isNativeMock = vi.fn(() => false)
const registerPluginMock = vi.fn()

vi.mock("@/core/native/platform", () => ({
  isNative: () => isNativeMock(),
}))

vi.mock("@capacitor/core", () => ({
  registerPlugin: (...args: unknown[]) => registerPluginMock(...args),
}))

const sampleSummary: WidgetSummary = {
  day: "2026-12-22",
  updatedAt: "2026-12-22T10:00:00.000Z",
  habits: { met: 1, total: 2, items: [] },
  stats: {
    days: [],
    fullDays: 0,
    totalDays: 14,
    avgPct: 0,
    todayPct: 0,
    todayMet: 1,
    todayTotal: 2,
  },
  review: { today: 2, goal: 3, streak: 1, met: false, pct: 67 },
  notebooks: [],
}

describe("setWidgetSummary", () => {
  beforeEach(() => {
    vi.resetModules()
    isNativeMock.mockReset()
    registerPluginMock.mockReset()
  })

  it("en web no carga ni invoca el puente nativo", async () => {
    isNativeMock.mockReturnValue(false)
    const { setWidgetSummary } = await import("./bridge")
    await setWidgetSummary(sampleSummary)
    expect(registerPluginMock).not.toHaveBeenCalled()
  })

  it("en nativo serializa el resumen y lo pasa a WidgetBridge.setSummary", async () => {
    const setSummary = vi.fn().mockResolvedValue(undefined)
    isNativeMock.mockReturnValue(true)
    registerPluginMock.mockReturnValue({ setSummary })

    const { setWidgetSummary } = await import("./bridge")
    await setWidgetSummary(sampleSummary, { "lucide:Book": "data:image/png;base64,AAA" })

    expect(registerPluginMock).toHaveBeenCalledWith("WidgetBridge")
    expect(setSummary).toHaveBeenCalledWith({
      json: JSON.stringify({
        ...sampleSummary,
        icons: { "lucide:Book": "data:image/png;base64,AAA" },
      }),
    })
  })

  it("no se cuelga cuando registerPlugin devuelve un Proxy de Capacitor que intercepta .then", async () => {
    const setSummary = vi.fn().mockResolvedValue(undefined)
    const consumePendingRoute = vi.fn().mockResolvedValue({ route: "/notebook/n1" })
    const thenTrap = vi.fn(() => {
      throw new Error('should not invoke "WidgetBridge.then()"')
    })
    const capacitorProxy = new Proxy(
      {},
      {
        get(_, prop) {
          if (prop === "setSummary") return setSummary
          if (prop === "consumePendingRoute") return consumePendingRoute
          if (prop === "then") return thenTrap
          return () => Promise.reject(new Error(`unimplemented: ${String(prop)}`))
        },
      },
    )
    isNativeMock.mockReturnValue(true)
    registerPluginMock.mockReturnValue(capacitorProxy)

    const { setWidgetSummary, consumePendingWidgetRoute } = await import("./bridge")
    await setWidgetSummary(sampleSummary)
    const route = await consumePendingWidgetRoute()

    expect(thenTrap).not.toHaveBeenCalled()
    expect(setSummary).toHaveBeenCalledTimes(1)
    expect(route).toBe("/notebook/n1")
  })

  it("no crashea si el APK viejo no tiene el plugin o tira error", async () => {
    const setSummary = vi.fn().mockRejectedValue(new Error("unimplemented"))
    isNativeMock.mockReturnValue(true)
    registerPluginMock.mockReturnValue({ setSummary })

    const { setWidgetSummary } = await import("./bridge")
    await expect(setWidgetSummary(sampleSummary)).resolves.toBeUndefined()
  })
})
