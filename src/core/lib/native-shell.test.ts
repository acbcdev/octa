import { beforeEach, describe, expect, it, vi } from "vitest"

const isNativeMock = vi.fn(() => false)
const setStyleMock = vi.fn()
const coreFactoryMock = vi.fn()
const addListenerMock = vi.fn()
const minimizeAppMock = vi.fn()
const appFactoryMock = vi.fn()

vi.mock("@/core/lib/native", () => ({
  isNative: () => isNativeMock(),
}))

vi.mock("@capacitor/core", () => coreFactoryMock())
vi.mock("@capacitor/app", () => appFactoryMock())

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

describe("onNativeBack y minimizeNativeApp", () => {
  beforeEach(() => {
    vi.resetModules()
    isNativeMock.mockReset()
    addListenerMock.mockReset()
    minimizeAppMock.mockReset()
    appFactoryMock.mockReset()
    appFactoryMock.mockReturnValue({
      App: {
        addListener: addListenerMock,
        minimizeApp: minimizeAppMock,
      },
    })
  })

  it("en web onNativeBack y minimizeNativeApp son no-op sin cargar @capacitor/app", async () => {
    isNativeMock.mockReturnValue(false)
    const { onNativeBack, minimizeNativeApp } = await import("@/core/lib/native-shell")

    const unsub = onNativeBack(vi.fn())
    await expect(minimizeNativeApp()).resolves.toBeUndefined()
    unsub()

    expect(appFactoryMock).not.toHaveBeenCalled()
    expect(addListenerMock).not.toHaveBeenCalled()
    expect(minimizeAppMock).not.toHaveBeenCalled()
  })

  it("en nativo onNativeBack registra backButton, invoca handler y desuscribe al limpiar", async () => {
    isNativeMock.mockReturnValue(true)
    const remove = vi.fn().mockResolvedValue(undefined)
    let captured: (() => void) | undefined
    addListenerMock.mockImplementation((_event: string, cb: () => void) => {
      captured = cb
      return Promise.resolve({ remove })
    })
    const { onNativeBack } = await import("@/core/lib/native-shell")

    const handler = vi.fn()
    const unsub = onNativeBack(handler)
    await vi.waitFor(() =>
      expect(addListenerMock).toHaveBeenCalledWith("backButton", expect.any(Function)),
    )

    captured?.()
    expect(handler).toHaveBeenCalledTimes(1)

    unsub()
    await vi.waitFor(() => expect(remove).toHaveBeenCalledTimes(1))
  })

  it("en nativo onNativeBack remueve el listener aunque se desmonte antes de resolver addListener", async () => {
    isNativeMock.mockReturnValue(true)
    const remove = vi.fn().mockResolvedValue(undefined)
    let resolveListener!: (handle: { remove: () => Promise<void> }) => void
    addListenerMock.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveListener = resolve
        }),
    )
    const { onNativeBack } = await import("@/core/lib/native-shell")

    const handler = vi.fn()
    const unsub = onNativeBack(handler)
    await vi.waitFor(() => expect(addListenerMock).toHaveBeenCalledTimes(1))

    // Desmonta antes de que addListener resuelva
    unsub()
    resolveListener({ remove })

    await vi.waitFor(() => expect(remove).toHaveBeenCalledTimes(1))
  })

  it("en nativo onNativeBack no invoca handler si se disparó después del cleanup", async () => {
    isNativeMock.mockReturnValue(true)
    const remove = vi.fn().mockResolvedValue(undefined)
    let captured: (() => void) | undefined
    addListenerMock.mockImplementation((_event: string, cb: () => void) => {
      captured = cb
      return Promise.resolve({ remove })
    })
    const { onNativeBack } = await import("@/core/lib/native-shell")

    const handler = vi.fn()
    const unsub = onNativeBack(handler)
    await vi.waitFor(() => expect(captured).toBeDefined())

    unsub()
    captured?.()
    expect(handler).not.toHaveBeenCalled()
  })

  it("en nativo onNativeBack tolera método ausente o errores sin lanzar", async () => {
    isNativeMock.mockReturnValue(true)
    appFactoryMock.mockReturnValue({ App: {} })
    const { onNativeBack } = await import("@/core/lib/native-shell")

    const unsub = onNativeBack(vi.fn())
    await Promise.resolve()
    expect(() => unsub()).not.toThrow()

    vi.resetModules()
    appFactoryMock.mockReturnValue({
      App: { addListener: vi.fn().mockRejectedValue(new Error("unimplemented")) },
    })
    const mod2 = await import("@/core/lib/native-shell")
    const unsub2 = mod2.onNativeBack(vi.fn())
    await Promise.resolve()
    expect(() => unsub2()).not.toThrow()
  })

  it("en nativo minimizeNativeApp llama a App.minimizeApp y tolera método ausente o error", async () => {
    isNativeMock.mockReturnValue(true)
    minimizeAppMock.mockResolvedValue(undefined)
    const { minimizeNativeApp } = await import("@/core/lib/native-shell")

    await minimizeNativeApp()
    expect(minimizeAppMock).toHaveBeenCalledTimes(1)

    minimizeAppMock.mockRejectedValueOnce(new Error("unimplemented"))
    await expect(minimizeNativeApp()).resolves.toBeUndefined()

    vi.resetModules()
    appFactoryMock.mockReturnValue({ App: {} })
    const mod2 = await import("@/core/lib/native-shell")
    await expect(mod2.minimizeNativeApp()).resolves.toBeUndefined()
  })
})
