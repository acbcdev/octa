import { act, fireEvent, screen, waitFor } from "@testing-library/react"
import { useEffect } from "react"
import { useLocation } from "react-router-dom"
import { App } from "@/app"
import { store } from "@/core/store"
import type { AuthUser } from "@/core/store/types"
import { notebook, renderApp } from "@/test/harness"

const { isNativeMock, consumePendingWidgetRouteMock, setWidgetSummaryMock } = vi.hoisted(() => ({
  isNativeMock: vi.fn<() => boolean>(() => false),
  consumePendingWidgetRouteMock: vi.fn<() => Promise<string | null>>(),
  setWidgetSummaryMock: vi.fn<() => Promise<void>>(),
}))

vi.mock("@/core/native/platform", () => ({
  isNative: () => isNativeMock(),
}))

vi.mock("@/core/native/widget/bridge", () => ({
  consumePendingWidgetRoute: () => consumePendingWidgetRouteMock(),
  setWidgetSummary: () => setWidgetSummaryMock(),
}))

vi.mock("@/core/native/notifications/reminder-scheduler", () => ({
  syncDailyReminders: vi.fn().mockResolvedValue(undefined),
  syncDueReminders: vi.fn().mockResolvedValue(undefined),
  checkReminderPermission: vi.fn().mockResolvedValue("granted"),
}))

function LocationProbe({ onLocation }: { onLocation?: (fullPath: string) => void }) {
  const { pathname, search } = useLocation()
  const full = `${pathname}${search}`
  useEffect(() => onLocation?.(full), [full, onLocation])
  return <output data-testid="location">{full}</output>
}

const TEST_USER: AuthUser = { email: "user@octa.dev" }

beforeAll(() => {
  const meta = document.createElement("meta")
  meta.name = "theme-color"
  document.head.append(meta)
})

beforeEach(() => {
  isNativeMock.mockReset().mockReturnValue(true)
  consumePendingWidgetRouteMock.mockReset().mockResolvedValue(null)
  setWidgetSummaryMock.mockReset().mockResolvedValue(undefined)
})

afterEach(() => {
  vi.restoreAllMocks()
})

test("sin sesión activa, un deep link en warm start redirige a /login?next=<ruta>", async () => {
  vi.spyOn(store.auth, "getUser").mockResolvedValue(null)
  vi.spyOn(store.auth, "onChange").mockReturnValue(() => {})

  renderApp(
    <>
      <App />
      <LocationProbe />
    </>,
  )

  await waitFor(() => expect(screen.getByTestId("location")).toHaveTextContent("/login?next=%2F"))

  act(() => {
    window.dispatchEvent(new CustomEvent("octa:navigate", { detail: "/notebook/nb1" }))
  })

  await waitFor(() =>
    expect(screen.getByTestId("location")).toHaveTextContent("/login?next=%2Fnotebook%2Fnb1"),
  )
})

test("sin sesión activa, un deep link recibido mientras loading está activo no se descarta", async () => {
  let resolveAuth!: (u: AuthUser | null) => void
  vi.spyOn(store.auth, "getUser").mockImplementation(
    () =>
      new Promise<AuthUser | null>((resolve) => {
        resolveAuth = resolve
      }),
  )
  vi.spyOn(store.auth, "onChange").mockReturnValue(() => {})

  renderApp(
    <>
      <App />
      <LocationProbe />
    </>,
  )

  act(() => {
    window.dispatchEvent(new CustomEvent("octa:navigate", { detail: "/notebook/nb1" }))
  })

  act(() => {
    resolveAuth(null)
  })

  await waitFor(() =>
    expect(screen.getByTestId("location")).toHaveTextContent("/login?next=%2Fnotebook%2Fnb1"),
  )
})

test("sin sesión activa, una ruta pendiente en cold start redirige a /login?next=<ruta> y tras login aterriza directo sin pasar por Hoy", async () => {
  const nb = notebook({ id: "nb1", name: "Física" })
  consumePendingWidgetRouteMock.mockResolvedValue("/notebook/nb1")

  let notifyAuth!: (u: AuthUser | null) => void
  vi.spyOn(store.auth, "getUser").mockResolvedValue(null)
  vi.spyOn(store.auth, "onChange").mockImplementation((cb) => {
    notifyAuth = cb
    return () => {}
  })

  const visitedAfterLogin: string[] = []
  let loggedIn = false

  renderApp(
    <>
      <App />
      <LocationProbe
        onLocation={(loc) => {
          if (loggedIn) visitedAfterLogin.push(loc)
        }}
      />
    </>,
    { notebooks: [nb] },
  )

  await waitFor(() =>
    expect(screen.getByTestId("location")).toHaveTextContent("/login?next=%2Fnotebook%2Fnb1"),
  )

  loggedIn = true
  act(() => {
    notifyAuth(TEST_USER)
  })

  await waitFor(() => expect(screen.getByTestId("location")).toHaveTextContent("/notebook/nb1"))
  expect(visitedAfterLogin).not.toContain("/")
})

test("con sesión activa, un deep link en warm start cierra cualquier overlay abierto y navega directo", async () => {
  const nb = notebook({ id: "nb1", name: "Física" })
  vi.spyOn(store.auth, "getUser").mockResolvedValue(TEST_USER)
  vi.spyOn(store.auth, "onChange").mockReturnValue(() => {})

  renderApp(
    <>
      <App />
      <LocationProbe />
    </>,
    { notebooks: [nb] },
  )

  await waitFor(() => expect(document.querySelector('[data-slot="sidebar"]')).not.toBeNull())

  // Abrir un overlay real (Cheatsheet via ⌘/)
  fireEvent.keyDown(document.body, { key: "/", code: "Slash", metaKey: true, ctrlKey: true })
  await waitFor(() =>
    expect(document.querySelector('[role="dialog"][data-state="open"]')).not.toBeNull(),
  )

  act(() => {
    window.dispatchEvent(new CustomEvent("octa:navigate", { detail: "/notebook/nb1" }))
  })

  await waitFor(() => expect(screen.getByTestId("location")).toHaveTextContent("/notebook/nb1"))
  await waitFor(() =>
    expect(document.querySelector('[role="dialog"][data-state="open"]')).toBeNull(),
  )
})

test("con sesión activa, una ruta pendiente en cold start navega directamente al destino", async () => {
  const nb = notebook({ id: "nb1", name: "Física" })
  consumePendingWidgetRouteMock.mockResolvedValue("/notebook/nb1")
  vi.spyOn(store.auth, "getUser").mockResolvedValue(TEST_USER)
  vi.spyOn(store.auth, "onChange").mockReturnValue(() => {})

  renderApp(
    <>
      <App />
      <LocationProbe />
    </>,
    { notebooks: [nb] },
  )

  await waitFor(() => expect(screen.getByTestId("location")).toHaveTextContent("/notebook/nb1"))
})

test("el deep link /habits abre el dialog de hábitos sobre Hoy", async () => {
  consumePendingWidgetRouteMock.mockResolvedValue("/habits")
  vi.spyOn(store.auth, "getUser").mockResolvedValue(TEST_USER)
  vi.spyOn(store.auth, "onChange").mockReturnValue(() => {})

  renderApp(
    <>
      <App />
      <LocationProbe />
    </>,
  )

  expect(await screen.findByRole("dialog", { name: "Hábitos" })).toBeInTheDocument()
  await waitFor(() => expect(screen.getByTestId("location").textContent).toBe("/"))
  expect(screen.getByRole("dialog", { name: "Hábitos" })).toBeInTheDocument()
})

test("en web no registra listener ni consume ruta pendiente nativa", async () => {
  isNativeMock.mockReturnValue(false)
  consumePendingWidgetRouteMock.mockResolvedValue("/notebook/nb1")
  vi.spyOn(store.auth, "getUser").mockResolvedValue(TEST_USER)
  vi.spyOn(store.auth, "onChange").mockReturnValue(() => {})

  renderApp(
    <>
      <App />
      <LocationProbe />
    </>,
  )

  await waitFor(() => expect(document.querySelector('[data-slot="sidebar"]')).not.toBeNull())

  act(() => {
    window.dispatchEvent(new CustomEvent("octa:navigate", { detail: "/notebook/nb1" }))
  })

  expect(consumePendingWidgetRouteMock).not.toHaveBeenCalled()
  expect(screen.getByTestId("location")).toHaveTextContent("/")
})

test("rutas inválidas (sin / inicial o protocol-relative //) se ignoran de forma segura", async () => {
  consumePendingWidgetRouteMock.mockResolvedValue("https://evil.example/phish")
  vi.spyOn(store.auth, "getUser").mockResolvedValue(TEST_USER)
  vi.spyOn(store.auth, "onChange").mockReturnValue(() => {})

  renderApp(
    <>
      <App />
      <LocationProbe />
    </>,
  )

  await waitFor(() => expect(document.querySelector('[data-slot="sidebar"]')).not.toBeNull())

  for (const bad of ["https://evil.example", "//evil.example/notebook/1", "notebook/nb1", ""]) {
    act(() => {
      window.dispatchEvent(new CustomEvent("octa:navigate", { detail: bad }))
    })
  }

  expect(screen.getByTestId("location")).toHaveTextContent("/")
})
