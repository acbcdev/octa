import { act, render, renderHook, screen } from "@testing-library/react"
import { useTheme } from "@/core/lib/hooks/use-theme"

const { isNativeMock, setSystemBarStyleMock } = vi.hoisted(() => ({
  isNativeMock: vi.fn(() => false),
  setSystemBarStyleMock: vi.fn(),
}))

vi.mock("@/core/lib/native", () => ({
  isNative: () => isNativeMock(),
}))

vi.mock("@/core/lib/native-shell", () => ({
  setSystemBarStyle: (...args: unknown[]) => setSystemBarStyleMock(...args),
}))

let meta: HTMLMetaElement
beforeEach(() => {
  isNativeMock.mockReset()
  isNativeMock.mockReturnValue(false)
  setSystemBarStyleMock.mockReset()
  localStorage.clear()
  document.documentElement.className = "dark"
  meta = document.createElement("meta")
  meta.name = "theme-color"
  document.head.append(meta)
})
afterEach(() => meta.remove())

test("sin nada guardado arranca oscuro, igual que el script del HTML", () => {
  const { result } = renderHook(() => useTheme())
  expect(result.current[0]).toBe(true)
})

test("lee lo guardado", () => {
  localStorage.setItem("bita-theme", "light")
  const { result } = renderHook(() => useTheme())
  expect(result.current[0]).toBe(false)
})

test("toggle cambia el valor, persiste bita-theme y mueve clase y theme-color", () => {
  const { result } = renderHook(() => useTheme())
  act(() => result.current[1]())
  expect(result.current[0]).toBe(false)
  expect(localStorage.getItem("bita-theme")).toBe("light")
  expect(document.documentElement).not.toHaveClass("dark")
  expect(meta.content).toBe("#f3f3f0")

  act(() => result.current[1]())
  expect(result.current[0]).toBe(true)
  expect(localStorage.getItem("bita-theme")).toBe("dark")
  expect(document.documentElement).toHaveClass("dark")
  expect(meta.content).toBe("#131315")
})

test("dos consumidores ven el mismo valor", () => {
  function Consumer({ id }: { id: string }) {
    const [dark, toggle] = useTheme()
    return <button onClick={toggle}>{`${id}:${dark}`}</button>
  }
  render(
    <>
      <Consumer id="a" />
      <Consumer id="b" />
    </>,
  )
  act(() => screen.getByText("a:true").click())
  expect(screen.getByText("a:false")).toBeInTheDocument()
  expect(screen.getByText("b:false")).toBeInTheDocument()
})

test("con View Transition aplica el cambio dentro del callback", () => {
  document.startViewTransition = vi.fn((update: () => void) => {
    update()
  }) as unknown as typeof document.startViewTransition
  vi.stubGlobal("matchMedia", () => ({ matches: false }))
  const { result } = renderHook(() => useTheme())
  act(() => result.current[1]())
  expect(document.startViewTransition).toHaveBeenCalled()
  expect(result.current[0]).toBe(false)
  Reflect.deleteProperty(document, "startViewTransition")
  vi.unstubAllGlobals()
})

test("un cambio desde otra pestaña mueve la clase y el valor", () => {
  const { result } = renderHook(() => useTheme())
  act(() => {
    localStorage.setItem("bita-theme", "light")
    window.dispatchEvent(new StorageEvent("storage", { key: "bita-theme", newValue: "light" }))
  })
  expect(result.current[0]).toBe(false)
  expect(document.documentElement).not.toHaveClass("dark")
  expect(meta.content).toBe("#f3f3f0")
})

test("un clear() desde otra pestaña (key null) vuelve al default oscuro", () => {
  localStorage.setItem("bita-theme", "light")
  document.documentElement.classList.remove("dark")
  const { result } = renderHook(() => useTheme())
  expect(result.current[0]).toBe(false)
  act(() => {
    localStorage.clear()
    window.dispatchEvent(new StorageEvent("storage", { key: null, newValue: null }))
  })
  expect(result.current[0]).toBe(true)
  expect(document.documentElement).toHaveClass("dark")
  expect(meta.content).toBe("#131315")
})

test("en web no invoca el puerto nativo al montar, alternar ni recibir storage", () => {
  isNativeMock.mockReturnValue(false)
  const { result } = renderHook(() => useTheme())
  act(() => result.current[1]())
  act(() => {
    localStorage.setItem("bita-theme", "dark")
    window.dispatchEvent(new StorageEvent("storage", { key: "bita-theme", newValue: "dark" }))
  })
  expect(setSystemBarStyleMock).not.toHaveBeenCalled()
})

test("en nativo sincroniza las barras del sistema al montar con el tema guardado", () => {
  isNativeMock.mockReturnValue(true)
  renderHook(() => useTheme())
  expect(setSystemBarStyleMock).toHaveBeenCalledWith(true)

  setSystemBarStyleMock.mockClear()
  localStorage.setItem("bita-theme", "light")
  renderHook(() => useTheme())
  expect(setSystemBarStyleMock).toHaveBeenCalledWith(false)
})

test("en nativo sincroniza las barras del sistema al alternar oscuro <-> claro", () => {
  isNativeMock.mockReturnValue(true)
  const { result } = renderHook(() => useTheme())
  setSystemBarStyleMock.mockClear()

  act(() => result.current[1]())
  expect(setSystemBarStyleMock).toHaveBeenCalledTimes(1)
  expect(setSystemBarStyleMock).toHaveBeenCalledWith(false)
  expect(meta.content).toBe("#f3f3f0")

  act(() => result.current[1]())
  expect(setSystemBarStyleMock).toHaveBeenCalledTimes(2)
  expect(setSystemBarStyleMock).toHaveBeenLastCalledWith(true)
  expect(meta.content).toBe("#131315")
})

test("en nativo sincroniza las barras del sistema ante eventos de storage", () => {
  isNativeMock.mockReturnValue(true)
  renderHook(() => useTheme())
  setSystemBarStyleMock.mockClear()

  act(() => {
    localStorage.setItem("bita-theme", "light")
    window.dispatchEvent(new StorageEvent("storage", { key: "bita-theme", newValue: "light" }))
  })
  expect(setSystemBarStyleMock).toHaveBeenCalledTimes(1)
  expect(setSystemBarStyleMock).toHaveBeenCalledWith(false)

  act(() => {
    localStorage.clear()
    window.dispatchEvent(new StorageEvent("storage", { key: null, newValue: null }))
  })
  expect(setSystemBarStyleMock).toHaveBeenCalledTimes(2)
  expect(setSystemBarStyleMock).toHaveBeenLastCalledWith(true)
})

test("en nativo sincroniza las barras del sistema al arrancar el módulo antes de montar useTheme", async () => {
  vi.resetModules()
  isNativeMock.mockReturnValue(true)
  localStorage.setItem("bita-theme", "light")

  await import("@/core/lib/hooks/use-theme")

  expect(setSystemBarStyleMock).toHaveBeenCalledTimes(1)
  expect(setSystemBarStyleMock).toHaveBeenCalledWith(false)
})
