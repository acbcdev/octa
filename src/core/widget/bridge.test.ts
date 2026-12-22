import { beforeEach, describe, expect, it, vi } from "vitest"
import type { WidgetSummary } from "./summary"

const isNativeMock = vi.fn(() => false)
const registerPluginMock = vi.fn()

vi.mock("@/core/lib/native", () => ({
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

  it("no crashea si el APK viejo no tiene el plugin o tira error", async () => {
    const setSummary = vi.fn().mockRejectedValue(new Error("unimplemented"))
    isNativeMock.mockReturnValue(true)
    registerPluginMock.mockReturnValue({ setSummary })

    const { setWidgetSummary } = await import("./bridge")
    await expect(setWidgetSummary(sampleSummary)).resolves.toBeUndefined()
  })
})
