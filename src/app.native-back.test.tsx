import { act, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { BrowserRouter, useLocation } from "react-router-dom"
import { App } from "@/app"
import { store } from "@/core/store"
import type { AuthUser } from "@/core/store/types"
import { TooltipProvider } from "@/core/ui/tooltip"
import { note, notebook, seedSnapshot } from "@/test/harness"
import type { Snapshot } from "@/core/store/types"

const { isNativeMock, onNativeBackMock, minimizeNativeAppMock, setSystemBarStyleMock } = vi.hoisted(
  () => ({
    isNativeMock: vi.fn<() => boolean>(() => true),
    onNativeBackMock: vi.fn<(handler: () => void) => () => void>(),
    minimizeNativeAppMock: vi.fn<() => Promise<void>>(),
    setSystemBarStyleMock: vi.fn<() => Promise<void>>(),
  }),
)

let triggerBack: (() => void) | null = null

vi.mock("@/core/native/platform", () => ({
  isNative: () => isNativeMock(),
}))

vi.mock("@/core/native/shell", () => ({
  onNativeBack: (handler: () => void) => {
    triggerBack = handler
    return onNativeBackMock(handler)
  },
  minimizeNativeApp: () => minimizeNativeAppMock(),
  setSystemBarStyle: () => setSystemBarStyleMock(),
}))

vi.mock("@/core/native/widget/bridge", () => ({
  consumePendingWidgetRoute: vi.fn().mockResolvedValue(null),
  setWidgetSummary: vi.fn().mockResolvedValue(undefined),
}))

vi.mock("@/core/native/notifications/reminder-scheduler", () => ({
  syncDailyReminders: vi.fn().mockResolvedValue(undefined),
  syncDueReminders: vi.fn().mockResolvedValue(undefined),
  checkReminderPermission: vi.fn().mockResolvedValue("granted"),
}))

function LocationProbe() {
  const { pathname, search } = useLocation()
  return <output data-testid="location">{`${pathname}${search}`}</output>
}

const TEST_USER: AuthUser = { email: "user@octa.dev" }

function setViewport(mobile: boolean) {
  Object.defineProperty(window, "innerWidth", {
    writable: true,
    configurable: true,
    value: mobile ? 390 : 1280,
  })
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: mobile && query.includes("max-width"),
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }))
}

function renderBrowserApp(seed: Partial<Snapshot> = {}, initialRoute = "/") {
  localStorage.clear()
  seedSnapshot(seed)
  window.history.replaceState({ idx: 0 }, "", initialRoute)
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={qc}>
      <BrowserRouter>
        <TooltipProvider>
          <App />
          <LocationProbe />
        </TooltipProvider>
      </BrowserRouter>
    </QueryClientProvider>,
  )
}

function pressBack() {
  expect(triggerBack).not.toBeNull()
  act(() => {
    triggerBack?.()
  })
}

beforeAll(() => {
  const meta = document.createElement("meta")
  meta.name = "theme-color"
  document.head.append(meta)
  document.documentElement.requestFullscreen = vi
    .fn()
    .mockRejectedValue(
      new Error("sin gesto"),
    ) as unknown as typeof document.documentElement.requestFullscreen
})

beforeEach(() => {
  triggerBack = null
  isNativeMock.mockReset().mockReturnValue(true)
  onNativeBackMock.mockReset().mockReturnValue(() => {})
  minimizeNativeAppMock.mockReset().mockResolvedValue(undefined)
  setSystemBarStyleMock.mockReset().mockResolvedValue(undefined)
  setViewport(false)
  vi.spyOn(store.auth, "getUser").mockResolvedValue(TEST_USER)
  vi.spyOn(store.auth, "onChange").mockReturnValue(() => {})
})

afterEach(() => {
  vi.restoreAllMocks()
})

test("con overlay de Shell abierto (Cheatsheet) Atrás lo cierra sin cambiar de ruta ni minimizar", async () => {
  renderBrowserApp({}, "/")
  await waitFor(() => expect(triggerBack).not.toBeNull())

  fireEvent.keyDown(document.body, { key: "/", code: "Slash", metaKey: true, ctrlKey: true })
  await waitFor(() =>
    expect(document.querySelector('[role="dialog"][data-state="open"]')).not.toBeNull(),
  )

  pressBack()

  await waitFor(() =>
    expect(document.querySelector('[role="dialog"][data-state="open"]')).toBeNull(),
  )
  expect(screen.getByTestId("location")).toHaveTextContent("/")
  expect(minimizeNativeAppMock).not.toHaveBeenCalled()
})

test("con NoteDialog en Repaso y confirmación AlertDialog apilados, Atrás cierra en orden LIFO", async () => {
  const nb = notebook({ id: "nb1", name: "Física" })
  const n1 = note({ id: "n1", notebook_id: "nb1", title: "Leyes de Newton" })
  renderBrowserApp({ notebooks: [nb], notes: [n1] }, "/")
  await waitFor(() => expect(triggerBack).not.toBeNull())

  // Abrir NoteDialog haciendo click en la nota de Repaso
  const card = await screen.findByRole("button", { name: /Leyes de Newton/ })
  fireEvent.click(card)
  const actionsBtn = await screen.findByRole("button", { name: "Acciones de la nota" })

  // Abrir AlertDialog de confirmación (Borrar nota) encima del NoteDialog
  fireEvent.pointerDown(actionsBtn, { button: 0, ctrlKey: false })
  fireEvent.click(actionsBtn)
  fireEvent.click(await screen.findByRole("menuitem", { name: "Borrar nota" }))
  await waitFor(() => expect(screen.getByRole("alertdialog")).toBeVisible())

  // Primer Atrás: cierra solo el AlertDialog; NoteDialog sigue abierto
  pressBack()
  await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull())
  expect(screen.getByRole("button", { name: "Abrir nota en foco" })).toBeVisible()
  expect(minimizeNativeAppMock).not.toHaveBeenCalled()

  // Segundo Atrás: cierra el NoteDialog; sigue en Hoy sin minimizar
  pressBack()
  await waitFor(() =>
    expect(screen.queryByRole("button", { name: "Abrir nota en foco" })).toBeNull(),
  )
  expect(screen.getByTestId("location")).toHaveTextContent("/")
  expect(minimizeNativeAppMock).not.toHaveBeenCalled()
})

test("con sidebar mobile abierto, Atrás cierra el sidebar sin cambiar de ruta ni minimizar", async () => {
  setViewport(true)
  renderBrowserApp({}, "/")
  await waitFor(() => expect(triggerBack).not.toBeNull())

  fireEvent.click(await screen.findByRole("button", { name: "Abrir menú" }))
  await waitFor(() => expect(screen.getByRole("dialog", { name: "Menú" })).toBeVisible())

  pressBack()

  await waitFor(() => expect(screen.queryByRole("dialog", { name: "Menú" })).toBeNull())
  expect(screen.getByTestId("location")).toHaveTextContent("/")
  expect(minimizeNativeAppMock).not.toHaveBeenCalled()
})

test("con panel del Agente abierto, Atrás cierra el panel sin cambiar de ruta ni minimizar", async () => {
  renderBrowserApp({}, "/")
  await waitFor(() => expect(triggerBack).not.toBeNull())

  fireEvent.click(await screen.findByRole("button", { name: "Abrir Agente" }))
  await waitFor(() => expect(screen.queryByRole("button", { name: "Abrir Agente" })).toBeNull())

  pressBack()

  await waitFor(() => expect(screen.getByRole("button", { name: "Abrir Agente" })).toBeVisible())
  expect(screen.getByTestId("location")).toHaveTextContent("/")
  expect(minimizeNativeAppMock).not.toHaveBeenCalled()
})

test("con drawer de Notas y Agente abierto en Notebook mobile, Atrás cierra el drawer sin navegar", async () => {
  setViewport(true)
  const nb = notebook({ id: "nb1", name: "Física" })
  const n1 = note({ id: "n1", notebook_id: "nb1", title: "Cinemática" })
  renderBrowserApp({ notebooks: [nb], notes: [n1] }, "/notebook/nb1/n1")
  await waitFor(() => expect(triggerBack).not.toBeNull())

  fireEvent.click(await screen.findByRole("button", { name: "Agente" }))
  await waitFor(() => expect(screen.getByText("Notas y Agente")).toBeInTheDocument())

  pressBack()

  await waitFor(() => expect(screen.queryByText("Notas y Agente")).toBeNull())
  expect(screen.getByTestId("location")).toHaveTextContent("/notebook/nb1/n1")
  expect(minimizeNativeAppMock).not.toHaveBeenCalled()
})

test("sin overlays y con modo foco activo, primer Atrás sale de foco y segundo Atrás retrocede sin volver a ?focus=1", async () => {
  const nb = notebook({ id: "nb1", name: "Física" })
  const n1 = note({ id: "n1", notebook_id: "nb1", title: "Óptica" })
  renderBrowserApp({ notebooks: [nb], notes: [n1] }, "/")
  await waitFor(() => expect(triggerBack).not.toBeNull())

  // Navegar desde Hoy al notebook (crea historial interno idx > 0 y abre su nota)
  // El sidebar y la card enlazan al mismo notebook: el primero es el del sidebar.
  fireEvent.click((await screen.findAllByRole("link", { name: /Física/ }))[0]!)
  await waitFor(() => expect(screen.getByTestId("location")).toHaveTextContent("/notebook/nb1/n1"))

  // Entrar en modo foco via paleta
  fireEvent.keyDown(document.body, { key: "k", code: "KeyK", metaKey: true, ctrlKey: true })
  fireEvent.click(await screen.findByText("Focus mode"))
  await waitFor(() =>
    expect(screen.getByTestId("location")).toHaveTextContent("/notebook/nb1/n1?focus=1"),
  )

  // Primer Atrás: sale del modo foco sin cambiar de pantalla
  pressBack()
  await waitFor(() => {
    const loc = screen.getByTestId("location").textContent ?? ""
    expect(loc).toMatch(/^\/notebook\/nb1/)
    expect(loc).not.toContain("focus=1")
  })
  expect(minimizeNativeAppMock).not.toHaveBeenCalled()

  // Segundo Atrás: vuelve a Hoy sin reingresar a ?focus=1
  pressBack()
  await waitFor(() => expect(screen.getByTestId("location")).toHaveTextContent("/"))
  expect(minimizeNativeAppMock).not.toHaveBeenCalled()
})

test("en ruta hija con historial interno (idx > 0), Atrás retrocede a la pantalla anterior", async () => {
  const nb = notebook({ id: "nb1", name: "Física" })
  renderBrowserApp({ notebooks: [nb] }, "/")
  await waitFor(() => expect(triggerBack).not.toBeNull())

  // Navegar a /notebook/nb1 desde Hoy (idx pasa a 1)
  // El sidebar y la card enlazan al mismo notebook: el primero es el del sidebar.
  fireEvent.click((await screen.findAllByRole("link", { name: /Física/ }))[0]!)
  await waitFor(() => expect(screen.getByTestId("location")).toHaveTextContent("/notebook/nb1"))

  pressBack()

  await waitFor(() => expect(screen.getByTestId("location")).toHaveTextContent("/"))
  expect(minimizeNativeAppMock).not.toHaveBeenCalled()
})

test("en ruta hija sin historial previo (idx === 0, cold start por deep link), Atrás navega a Hoy con replace", async () => {
  const nb = notebook({ id: "nb1", name: "Física" })
  renderBrowserApp({ notebooks: [nb] }, "/notebook/nb1")
  await waitFor(() => expect(triggerBack).not.toBeNull())
  await waitFor(() => expect(screen.getByTestId("location")).toHaveTextContent("/notebook/nb1"))

  pressBack()

  await waitFor(() => expect(screen.getByTestId("location")).toHaveTextContent("/"))
  expect((window.history.state as { idx?: number } | null)?.idx ?? 0).toBe(0)
  expect(minimizeNativeAppMock).not.toHaveBeenCalled()
})

test("en Hoy (/) sin overlays ni modo foco, Atrás llama a minimizeNativeApp", async () => {
  renderBrowserApp({}, "/")
  await waitFor(() => expect(triggerBack).not.toBeNull())

  pressBack()

  expect(minimizeNativeAppMock).toHaveBeenCalledTimes(1)
  expect(screen.getByTestId("location")).toHaveTextContent("/")
})
