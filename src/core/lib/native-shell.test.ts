import { beforeEach, describe, expect, it, vi } from "vitest"

const isNativeMock = vi.fn(() => false)
const setStyleMock = vi.fn()
const coreFactoryMock = vi.fn()

vi.mock("@/core/lib/native", () => ({
  isNative: () => isNativeMock(),
}))

vi.mock("@capacitor/core", () => coreFactoryMock())

describe("setSystemBarStyle", () => {
  beforeEach(() => {
    vi.resetModules()
    isNativeMock.mockReset()
    setStyleMock.mockReset()
    coreFactoryMock.mockReset()
    coreFactoryMock.mockReturnValue({
      SystemBars: { setStyle: setStyleMock },
      SystemBarsStyle: { Dark: "DARK", Light: "LIGHT", Default: "DEFAULT" },
    })
  })

  it("en web es no-op y no carga ni invoca plugins nativos", async () => {
    isNativeMock.mockReturnValue(false)
    const { setSystemBarStyle } = await import("@/core/lib/native-shell")

    await expect(setSystemBarStyle(true)).resolves.toBeUndefined()
    expect(coreFactoryMock).not.toHaveBeenCalled()
    expect(setStyleMock).not.toHaveBeenCalled()
  })

  it("en nativo aplica estilo DARK para tema oscuro sin filtrar barra", async () => {
    isNativeMock.mockReturnValue(true)
    setStyleMock.mockResolvedValue(undefined)
    const { setSystemBarStyle } = await import("@/core/lib/native-shell")

    await setSystemBarStyle(true)

    expect(setStyleMock).toHaveBeenCalledTimes(1)
    expect(setStyleMock).toHaveBeenCalledWith({ style: "DARK" })
    expect(setStyleMock.mock.calls[0][0]).not.toHaveProperty("bar")
  })

  it("en nativo aplica estilo LIGHT para tema claro sin filtrar barra", async () => {
    isNativeMock.mockReturnValue(true)
    setStyleMock.mockResolvedValue(undefined)
    const { setSystemBarStyle } = await import("@/core/lib/native-shell")

    await setSystemBarStyle(false)

    expect(setStyleMock).toHaveBeenCalledTimes(1)
    expect(setStyleMock).toHaveBeenCalledWith({ style: "LIGHT" })
    expect(setStyleMock.mock.calls[0][0]).not.toHaveProperty("bar")
  })

  it("en nativo tolera excepciones del plugin sin lanzar error", async () => {
    isNativeMock.mockReturnValue(true)
    setStyleMock.mockRejectedValue(new Error("unimplemented"))
    const { setSystemBarStyle } = await import("@/core/lib/native-shell")

    await expect(setSystemBarStyle(true)).resolves.toBeUndefined()
  })

  it("en nativo tolera plugin o método ausente en APKs anteriores", async () => {
    isNativeMock.mockReturnValue(true)
    coreFactoryMock.mockReturnValue({ SystemBars: {} })
    const { setSystemBarStyle } = await import("@/core/lib/native-shell")

    await expect(setSystemBarStyle(false)).resolves.toBeUndefined()
  })
})
