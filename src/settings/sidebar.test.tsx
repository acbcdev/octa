import { act, fireEvent, screen, waitFor, within } from "@testing-library/react"
import { App } from "@/app"
import { SidebarPage } from "@/settings/sidebar"
import { notebook, renderApp } from "@/test/harness"

const KEY = "octa:sidebar"
// Después de renderizar: renderApp limpia localStorage.
const save = (raw: string) =>
  act(() => {
    localStorage.setItem(KEY, raw)
    window.dispatchEvent(new Event(KEY))
  })
const names = (list: string) =>
  within(screen.getByRole("list", { name: list }))
    .getAllByRole("switch")
    .map((s) => s.getAttribute("aria-label"))

beforeAll(() => {
  const meta = document.createElement("meta")
  meta.name = "theme-color"
  document.head.append(meta)
})

test("sin nada guardado, o con JSON roto, todo se ve en el orden de siempre", () => {
  renderApp(<SidebarPage />)
  save("{roto")
  expect(names("Accesos")).toEqual(["Nuevo notebook", "Buscar", "Chat", "Inversiones", "Gastos"])
  expect(names("Listas")).toEqual(["Fijado", "Activos", "Recientes", "Chats"])
  for (const s of screen.getAllByRole("switch")) expect(s).toBeChecked()
})

test("un acceso que no estaba cuando se guardó aparece visible y al final", () => {
  renderApp(<SidebarPage />)
  save(
    JSON.stringify({
      items: [
        { id: "investments", visible: false },
        { id: "ya-no-existe", visible: true },
        { id: "new", visible: true },
      ],
    }),
  )
  expect(names("Accesos")).toEqual(["Inversiones", "Nuevo notebook", "Buscar", "Chat", "Gastos"])
  expect(screen.getByRole("switch", { name: "Inversiones" })).not.toBeChecked()
  expect(screen.getByRole("switch", { name: "Chat" })).toBeChecked()
})

test("↑/↓ en el asa ordena y conserva el foco", () => {
  renderApp(<SidebarPage />)
  const handle = screen.getByRole("button", { name: "Mover Inversiones" })
  handle.focus()
  fireEvent.keyDown(handle, { key: "ArrowUp" })
  fireEvent.keyDown(handle, { key: "ArrowUp" })
  expect(names("Accesos")).toEqual(["Nuevo notebook", "Inversiones", "Buscar", "Chat", "Gastos"])
  expect(handle).toHaveFocus()
})

test("en mobile se ordena sólo lo del drawer, sin perder lo demás", () => {
  const width = window.innerWidth
  window.innerWidth = 390
  renderApp(<SidebarPage />)
  expect(names("Accesos")).toEqual(["Nuevo notebook", "Inversiones", "Gastos"])
  expect(screen.queryByRole("button", { name: "Flotante" })).not.toBeInTheDocument()
  fireEvent.keyDown(screen.getByRole("button", { name: "Mover Inversiones" }), { key: "ArrowUp" })
  const { items } = JSON.parse(localStorage.getItem(KEY)!)
  expect(items.map((i: { id: string }) => i.id)).toEqual([
    "investments",
    "search",
    "chat",
    "new",
    "expenses",
  ])
  window.innerWidth = width
})

test("el sidebar y G>1 siguen el orden y lo oculto de Ajustes", async () => {
  const active = notebook({ id: "a", name: "Física", status: "active" })
  const done = notebook({ id: "d", name: "Historia", status: "done" })
  renderApp(<App />, { notebooks: [active, done] }, { route: "/investments" })
  const sidebar = () => document.querySelector<HTMLElement>('[data-slot="sidebar"]')!
  await waitFor(() => expect(within(sidebar()).getByText("Física")).toBeInTheDocument())

  fireEvent.click(within(sidebar()).getByRole("button", { name: "Recientes" }))
  save(
    JSON.stringify({
      style: "floating",
      closed: "icons",
      items: [{ id: "chat", visible: false }],
      groups: [
        { id: "recent", visible: true },
        { id: "active", visible: true },
      ],
    }),
  )
  expect(sidebar()).toHaveAttribute("data-variant", "floating")
  expect(within(sidebar()).queryByRole("button", { name: "Chat" })).not.toBeInTheDocument()
  const links = within(sidebar())
    .getAllByRole("link")
    .map((l) => l.getAttribute("href"))
  expect(links.filter((h) => h?.startsWith("/notebook/"))).toEqual(["/notebook/d", "/notebook/a"])

  fireEvent.keyDown(document.body, { key: "g", code: "KeyG" })
  fireEvent.keyDown(document.body, { key: "1", code: "Digit1" })
  await waitFor(() =>
    expect(sidebar().querySelector('a[href="/notebook/d"]')).toHaveAttribute(
      "aria-current",
      "page",
    ),
  )
})
