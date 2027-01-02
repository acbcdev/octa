import { focusManager } from "@tanstack/react-query"
import { fireEvent, screen, waitFor, within } from "@testing-library/react"
import { useLocation } from "react-router-dom"
import { App } from "@/app"
import { habit, notebook, renderApp } from "@/test/harness"
import { stubTrm, trm } from "@/test/trm"
import { asset, buy, db, market } from "@/test/investments"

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

stubTrm()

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
  expect(where()).toHaveTextContent("/investments")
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

test("sin ninguna fuente de TRM octa abre igual", async () => {
  db.assets = [asset({ id: "a", name: "Apple" })]
  db.operations = [buy("a", 1, 100)]
  trm.down = ["datos.gov.co", "vercel.app"]
  open()
  const main = await screen.findByRole("main")
  const section = await within(main).findByRole("region", { name: /^Inversiones/ })
  expect(await within(section).findByRole("alert")).toHaveTextContent("No se actualizó: TRM.")
  expect(section).toHaveTextContent("Apple")
})

test("⌘K lleva a Inversiones", async () => {
  open()
  await screen.findByRole("link", { name: "Inversiones" })
  fireEvent.keyDown(document.body, { key: "k", code: "KeyK", metaKey: true, ctrlKey: true })

  const palette = await screen.findByRole("dialog")
  fireEvent.click(within(palette).getByRole("option", { name: /^Inversiones/ }))
  await onScreen()
  expect(where()).toHaveTextContent("/investments")
})

test("en Inversiones, N agrega un Activo en vez de crear un notebook", async () => {
  open("/investments")
  await onScreen()
  fireEvent.keyDown(document.body, { key: "n", code: "KeyN" })

  expect(await screen.findByRole("dialog", { name: "Agregar activo" })).toBeInTheDocument()
  expect(where().textContent).toBe("/investments")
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
    expect(where()).toHaveTextContent("/investments")
  })
})

test("en mobile, la barra superior dice Inversiones al pasar por la sección", async () => {
  const width = window.innerWidth
  window.innerWidth = 390
  db.assets = [asset({ id: "a", name: "Apple" })]
  db.operations = [buy("a", 1, 100)]
  db.habits = [habit()]
  db.notebooks = [notebook()]
  // jsdom no hace layout: una cabecera "ya pasó" si está en la lista, y si no queda abajo.
  const passed: string[] = []
  const layout = vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (
    this: Element,
  ) {
    const section = this.getAttribute("data-section")
    const top = section && !passed.includes(section) ? 2000 : 0
    return { top, bottom: this.tagName === "MAIN" ? 800 : 56 } as DOMRect
  })
  open()

  const main = await screen.findByRole("main")
  await within(main).findByRole("region", { name: /^Inversiones/ })
  const title = () => main.querySelector(":scope > header > span")
  for (const [section, name] of [
    ["habitos", "Hábitos"],
    ["inversiones", "Inversiones"],
    ["notebooks", "Notebooks"],
  ]) {
    passed.push(section)
    fireEvent.scroll(main)
    expect(title()).toHaveTextContent(name)
  }
  layout.mockRestore()
  window.innerWidth = width
  db.habits = []
  db.notebooks = []
})
