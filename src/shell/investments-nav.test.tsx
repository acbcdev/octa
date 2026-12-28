import { focusManager } from "@tanstack/react-query"
import { fireEvent, screen, waitFor, within } from "@testing-library/react"
import { useLocation } from "react-router-dom"
import { App } from "@/app"
import { renderApp } from "@/test/harness"
import { db, market } from "@/test/investments"

vi.mock("@/core/store", async () => {
  const { fakeStore } = await import("@/test/investments")
  return {
    store: {
      ...fakeStore(),
      auth: {
        getUser: async () => ({ email: "ana@example.com" }),
        onChange: () => () => {},
      },
    },
  }
})

// El shell escribe la barra de estado del navegador: jsdom no trae el <meta> de index.html.
beforeAll(() => {
  const meta = document.createElement("meta")
  meta.name = "theme-color"
  document.head.append(meta)
})
beforeEach(() => {
  db.assets = []
  db.operations = []
})

function Where() {
  const { pathname, search } = useLocation()
  return <output data-testid="where">{pathname + search}</output>
}

const where = () => screen.getByTestId("where")
const open = (route = "/") =>
  renderApp(
    <>
      <App />
      <Where />
    </>,
    {},
    { route },
  )
// La pantalla carga lazy: bajo la suite completa el import supera el timeout default.
const onScreen = () =>
  screen.findByRole("heading", { level: 1, name: "Inversiones" }, { timeout: 5000 })

test("el sidebar lleva a Inversiones, sin badge con cuenta", async () => {
  open()
  const link = await screen.findByRole("link", { name: "Inversiones" })
  expect(screen.queryByText("Requiere cuenta")).not.toBeInTheDocument()

  fireEvent.click(link)
  await onScreen()
  expect(where()).toHaveTextContent("/inversiones")
  expect(link).toHaveAttribute("aria-current", "page")
})

test("abrir octa pide los precios viejos, y volver pasados 15 minutos también", async () => {
  const asked: boolean[] = []
  market.refresh = async (force) => {
    asked.push(force)
    return { updated: 0, failed: [] }
  }
  const leaveAndReturn = () => {
    focusManager.setFocused(false)
    focusManager.setFocused(true)
  }
  // En Hoy: no hace falta entrar a Inversiones.
  open()
  await waitFor(() => expect(asked).toEqual([false]))
  leaveAndReturn()

  const opened = Date.now()
  const clock = vi.spyOn(Date, "now").mockReturnValue(opened + 16 * 60_000)
  leaveAndReturn()
  // false = sólo lo que tenga más de 15 minutos; el servidor decide.
  await waitFor(() => expect(asked).toEqual([false, false]))
  clock.mockRestore()
  focusManager.setFocused(undefined)
})

test("⌘K lleva a Inversiones", async () => {
  open()
  await screen.findByRole("link", { name: "Inversiones" })
  fireEvent.keyDown(document.body, { key: "k", code: "KeyK", metaKey: true, ctrlKey: true })

  const palette = await screen.findByRole("dialog")
  fireEvent.click(within(palette).getByRole("option", { name: "Inversiones" }))
  await onScreen()
  expect(where()).toHaveTextContent("/inversiones")
})

test("en Inversiones, N agrega un Activo en vez de crear un notebook", async () => {
  open("/inversiones")
  await onScreen()
  fireEvent.keyDown(document.body, { key: "n", code: "KeyN" })

  expect(await screen.findByRole("dialog", { name: "Agregar activo" })).toBeInTheDocument()
  expect(where().textContent).toBe("/inversiones")
})

describe("en mobile", () => {
  const width = window.innerWidth
  beforeEach(() => {
    window.innerWidth = 390
  })
  afterEach(() => {
    window.innerWidth = width
  })

  test("el menú lleva a Inversiones", async () => {
    open()
    fireEvent.click(await screen.findByRole("button", { name: "Abrir menú" }))
    const menu = await screen.findByRole("dialog", { name: "Menú" })
    fireEvent.click(within(menu).getByRole("link", { name: "Inversiones" }))

    await onScreen()
    expect(where()).toHaveTextContent("/inversiones")
  })
})
