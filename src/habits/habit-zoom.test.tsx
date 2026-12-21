// Integración de HabitZoomHost y dueño único de overlays (ShellOverlay) vía renderApp(<App />) +
// localStore(), mockeando únicamente Fullscreen y WakeLock en el borde DOM.
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react"
import { App } from "@/app"
import { habit, habitLogRow, notebook, renderApp } from "@/test/harness"

vi.mock("@/core/store", async () => {
  const { localStore } = await import("@/core/store/local-store")
  return { store: localStore() }
})

beforeAll(() => {
  if (!document.querySelector('meta[name="theme-color"]')) {
    const meta = document.createElement("meta")
    meta.name = "theme-color"
    document.head.append(meta)
  }
})

type FullscreenMock = {
  requestFullscreen: ReturnType<typeof vi.fn>
  exitFullscreen: ReturnType<typeof vi.fn>
  setFullscreenElement: (el: Element | null) => void
  restore: () => void
}

function mockFullscreen(initialElement: Element | null = null): FullscreenMock {
  let fsEl: Element | null = initialElement
  const origFsEl = Object.getOwnPropertyDescriptor(document, "fullscreenElement")
  const origReq = Object.getOwnPropertyDescriptor(document.documentElement, "requestFullscreen")
  const origExit = Object.getOwnPropertyDescriptor(document, "exitFullscreen")

  Object.defineProperty(document, "fullscreenElement", {
    configurable: true,
    get: () => fsEl,
  })

  const requestFullscreen = vi.fn(() => {
    fsEl = document.documentElement
    return Promise.resolve()
  })
  const exitFullscreen = vi.fn(() => {
    fsEl = null
    return Promise.resolve()
  })

  Object.defineProperty(document.documentElement, "requestFullscreen", {
    configurable: true,
    writable: true,
    value: requestFullscreen,
  })
  Object.defineProperty(document, "exitFullscreen", {
    configurable: true,
    writable: true,
    value: exitFullscreen,
  })

  return {
    requestFullscreen,
    exitFullscreen,
    setFullscreenElement(el) {
      fsEl = el
    },
    restore() {
      if (origFsEl) Object.defineProperty(document, "fullscreenElement", origFsEl)
      else delete (document as { fullscreenElement?: Element | null }).fullscreenElement
      if (origReq) Object.defineProperty(document.documentElement, "requestFullscreen", origReq)
      else delete (document.documentElement as { requestFullscreen?: unknown }).requestFullscreen
      if (origExit) Object.defineProperty(document, "exitFullscreen", origExit)
      else delete (document as { exitFullscreen?: unknown }).exitFullscreen
    },
  }
}

function mockWakeLock(impl?: () => Promise<WakeLockSentinel>) {
  const release = vi.fn(() => Promise.resolve())
  const sentinel = { release } as unknown as WakeLockSentinel
  const request = vi.fn(impl ?? (() => Promise.resolve(sentinel)))
  const orig = Object.getOwnPropertyDescriptor(navigator, "wakeLock")
  Object.defineProperty(navigator, "wakeLock", {
    configurable: true,
    value: { request },
  })
  return {
    request,
    release,
    sentinel,
    restore() {
      if (orig) Object.defineProperty(navigator, "wakeLock", orig)
      else delete (navigator as { wakeLock?: unknown }).wakeLock
    },
  }
}

let cleanups: Array<() => void> = []

afterEach(() => {
  for (const fn of cleanups.toReversed()) fn()
  cleanups = []
  vi.restoreAllMocks()
})

test("Todos y Nuevo en HabitTiles abren el HabitsDialog único de ShellOverlay (⌘K lo reemplaza)", async () => {
  const h = habit({ id: "h1", name: "Leer", metric: "time", target: 30 * 60 })
  renderApp(<App />, { habits: [h], habitLog: [] })

  fireEvent.click(await screen.findByRole("button", { name: "Ver todos los hábitos" }))
  await screen.findByRole("dialog", { name: /^Hábitos/ })
  expect(document.querySelectorAll('[role="dialog"][data-state="open"]')).toHaveLength(1)

  // Invariante de un solo modal: ⌘K reemplaza HabitsDialog en vez de abrirse encima.
  fireEvent.keyDown(document.body, { key: "k", code: "KeyK", metaKey: true, ctrlKey: true })
  await screen.findByPlaceholderText(/Buscar acción/i)
  expect(screen.queryByRole("dialog", { name: /^Hábitos/ })).toBeNull()
  expect(document.querySelectorAll('[role="dialog"][data-state="open"]')).toHaveLength(1)

  // Cerrar ⌘K y abrir "Nuevo" desde la tira.
  fireEvent.keyDown(document.body, { key: "k", code: "KeyK", metaKey: true, ctrlKey: true })
  await waitFor(() =>
    expect(document.querySelectorAll('[role="dialog"][data-state="open"]')).toHaveLength(0),
  )

  fireEvent.click(screen.getByRole("button", { name: "Nuevo hábito" }))
  await screen.findByRole("dialog", { name: /^Hábitos/ })
  expect(screen.getByPlaceholderText(/Nombre del hábito/i)).toBeInTheDocument()

  // ⌘K también reemplaza el dialog abierto con "Nuevo".
  fireEvent.keyDown(document.body, { key: "k", code: "KeyK", metaKey: true, ctrlKey: true })
  await screen.findByPlaceholderText(/Buscar acción/i)
  expect(screen.queryByRole("dialog", { name: /^Hábitos/ })).toBeNull()
  expect(document.querySelectorAll('[role="dialog"][data-state="open"]')).toHaveLength(1)
})

test("Card y Lista abren el mismo HabitZoomHost con estado coherente y respetan la invariante de modal único", async () => {
  const h = habit({ id: "h1", name: "Leer", metric: "time", target: 30 * 60 })
  renderApp(<App />, {
    habits: [h],
    habitLog: [habitLogRow({ habit_id: "h1", amount: 5 * 60, target: 30 * 60 })],
  })

  // 1. Abrir desde Card (HabitTile).
  fireEvent.click(await screen.findByRole("button", { name: "Ampliar Leer" }))
  const zoomFromCard = await screen.findByRole("dialog", { name: /^Leer.*pausado$/ })
  expect(zoomFromCard).toHaveTextContent("05:00/30 min")
  fireEvent.keyDown(zoomFromCard, { key: "Escape" })
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())

  // 2. Cambiar a vista Lista (HabitListRow) y abrir el mismo HabitZoomHost.
  fireEvent.click(screen.getByRole("radio", { name: "lista" }))
  fireEvent.click(await screen.findByRole("button", { name: "Ampliar Leer" }))
  const zoomFromList = await screen.findByRole("dialog", { name: /^Leer.*pausado$/ })
  expect(zoomFromList).toHaveTextContent("05:00/30 min")

  // Reanudar desde dentro del zoom actualiza el estado en vivo (pasa de pausado a corriendo).
  fireEvent.click(within(zoomFromList).getByRole("button", { name: "Reanudar Leer" }))
  await screen.findByRole("dialog", { name: "Leer" })

  // ⌘K reemplaza HabitZoom (invariante de un solo modal en ShellOverlay).
  fireEvent.keyDown(document.body, { key: "k", code: "KeyK", metaKey: true, ctrlKey: true })
  await screen.findByPlaceholderText(/Buscar acción/i)
  expect(screen.queryByRole("dialog", { name: "Leer" })).toBeNull()
  expect(document.querySelectorAll('[role="dialog"][data-state="open"]')).toHaveLength(1)
})

test("MiniTimer del sidebar abre HabitZoomHost con el hábito activo y ⌘/ lo reemplaza", async () => {
  const nb = notebook({ id: "nb1", name: "Física" })
  const h = habit({ id: "h1", name: "Leer", metric: "time", target: 30 * 60 })
  renderApp(
    <App />,
    {
      notebooks: [nb],
      habits: [h],
      habitLog: [habitLogRow({ habit_id: "h1", amount: 10 * 60, target: 30 * 60 })],
    },
    { route: "/notebook/nb1" },
  )

  fireEvent.click(await screen.findByRole("button", { name: "Ampliar Leer" }))
  const zoom = await screen.findByRole("dialog", { name: /^Leer.*pausado$/ })
  expect(zoom).toHaveTextContent("10:00/30 min")

  // ⌘/ (Cheatsheet) reemplaza HabitZoom.
  fireEvent.keyDown(document.body, { key: "/", code: "Slash", metaKey: true, ctrlKey: true })
  await waitFor(() => expect(screen.queryByRole("dialog", { name: /^Leer/ })).toBeNull())
  expect(document.querySelectorAll('[role="dialog"][data-state="open"]')).toHaveLength(1)
})

test("HabitZoomHost gestiona Fullscreen y WakeLock limpiamente al abrir, cerrar y salir con fullscreenchange", async () => {
  const fs = mockFullscreen(null)
  const wl = mockWakeLock()
  cleanups.push(fs.restore, wl.restore)

  const h = habit({ id: "h1", name: "Leer", metric: "time", target: 30 * 60 })
  renderApp(<App />, {
    habits: [h],
    habitLog: [habitLogRow({ habit_id: "h1", amount: 5 * 60, target: 30 * 60 })],
  })

  // Abrir: solicita Fullscreen y WakeLock.
  fireEvent.click(await screen.findByRole("button", { name: "Ampliar Leer" }))
  const zoom = await screen.findByRole("dialog", { name: /^Leer/ })
  await waitFor(() => expect(fs.requestFullscreen).toHaveBeenCalledTimes(1))
  await waitFor(() => expect(wl.request).toHaveBeenCalledWith("screen"))

  // Cerrar con Esc: sale de Fullscreen y libera WakeLock.
  fireEvent.keyDown(zoom, { key: "Escape" })
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
  expect(fs.exitFullscreen).toHaveBeenCalledTimes(1)
  expect(wl.release).toHaveBeenCalledTimes(1)

  // Reabrir y simular salida de fullscreen del browser (fullscreenchange → null).
  fireEvent.click(screen.getByRole("button", { name: "Ampliar Leer" }))
  await screen.findByRole("dialog", { name: /^Leer/ })
  await waitFor(() => expect(fs.requestFullscreen).toHaveBeenCalledTimes(2))

  act(() => {
    fs.setFullscreenElement(null)
    document.dispatchEvent(new Event("fullscreenchange"))
  })
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
  expect(wl.release).toHaveBeenCalledTimes(2)
})

test("WakeLock guard: si HabitZoom cierra antes de que resuelva wakeLock.request, libera el sentinel sin leak", async () => {
  let resolveLock!: (s: WakeLockSentinel) => void
  const release = vi.fn(() => Promise.resolve())
  const sentinel = { release } as unknown as WakeLockSentinel
  const wl = mockWakeLock(
    () =>
      new Promise<WakeLockSentinel>((res) => {
        resolveLock = res
      }),
  )
  cleanups.push(wl.restore)

  const h = habit({ id: "h1", name: "Leer", metric: "time", target: 30 * 60 })
  renderApp(<App />, { habits: [h], habitLog: [] })

  fireEvent.click(await screen.findByRole("button", { name: "Ampliar Leer" }))
  const zoom = await screen.findByRole("dialog", { name: /^Leer/ })
  expect(wl.request).toHaveBeenCalledWith("screen")

  // Cerrar antes de que la promesa de WakeLock resuelva.
  fireEvent.keyDown(zoom, { key: "Escape" })
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
  expect(release).not.toHaveBeenCalled()

  // Al resolver después del cierre, el sentinel se libera de inmediato.
  await act(async () => {
    resolveLock(sentinel)
    await Promise.resolve()
  })
  expect(release).toHaveBeenCalledTimes(1)
})

test("Fullscreen guard: si ya había fullscreen activo (Focus Mode), cerrar HabitZoom no llama exitFullscreen", async () => {
  const fs = mockFullscreen(null)
  const wl = mockWakeLock()
  cleanups.push(fs.restore, wl.restore)

  const h = habit({ id: "h1", name: "Leer", metric: "time", target: 30 * 60 })
  renderApp(<App />, { habits: [h], habitLog: [] })

  const zoomBtn = await screen.findByRole("button", { name: "Ampliar Leer" })
  // Simula fullscreen ya activo antes de abrir HabitZoom (ej. Focus Mode ?focus=1).
  fs.setFullscreenElement(document.documentElement)
  fs.requestFullscreen.mockClear()
  fs.exitFullscreen.mockClear()

  fireEvent.click(zoomBtn)
  const zoom = await screen.findByRole("dialog", { name: /^Leer/ })
  expect(fs.requestFullscreen).not.toHaveBeenCalled()

  fireEvent.keyDown(zoom, { key: "Escape" })
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
  expect(fs.exitFullscreen).not.toHaveBeenCalled()
  expect(document.fullscreenElement).toBe(document.documentElement)
})

test("HabitZoomHost se cierra automáticamente si el hábito desaparece mientras está abierto", async () => {
  const wl = mockWakeLock()
  cleanups.push(wl.restore)

  const h = habit({ id: "h1", name: "Leer", metric: "time", target: 30 * 60 })
  const { store, qc } = renderApp(<App />, { habits: [h], habitLog: [] })

  fireEvent.click(await screen.findByRole("button", { name: "Ampliar Leer" }))
  await screen.findByRole("dialog", { name: /^Leer/ })
  await waitFor(() => expect(wl.request).toHaveBeenCalledTimes(1))

  // Archivar/borrar el hábito mientras HabitZoomHost está abierto.
  await act(async () => {
    await store.softDelete("habits", "h1")
    await qc.invalidateQueries({ queryKey: ["snapshot"] })
  })

  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
  expect(wl.release).toHaveBeenCalledTimes(1)
})
