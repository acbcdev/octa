import { act, fireEvent, screen, waitFor } from "@testing-library/react"
import { setStored } from "@/core/hooks/use-stored"
import { Review } from "@/review/review"
import { habit, note, notebook, renderApp } from "@/test/harness"
import type { Snapshot } from "@/core/store/types"

vi.mock("@/core/store", async () => {
  const { localStore } = await import("@/core/store/local-store")
  return { store: { ...localStore(), mode: "supabase" } }
})
vi.mock("@/core/editor", () => ({ Editor: () => <div /> }))
vi.stubGlobal(
  "IntersectionObserver",
  class {
    observe() {}
    disconnect() {}
  },
)

const seed = {
  notebooks: [notebook({ id: "c1", name: "Cálculo" })],
  notes: [note({ id: "n1", title: "Nota uno", notebook_id: "c1" })],
  habits: [habit({ id: "h1", name: "Gym" })],
} as unknown as Partial<Snapshot>

beforeEach(() => localStorage.removeItem("octa:home-layout"))
afterEach(() => localStorage.removeItem("octa:home-layout"))

const order = () =>
  [...document.querySelectorAll<HTMLElement>("[data-widget]")].map((el) => el.dataset.widget)
const open = async () => {
  renderApp(<Review />, seed)
  fireEvent.click(await screen.findByRole("button", { name: "Organizar" }))
}

test("las flechas mueven un widget, conservan el foco y el orden queda al salir", async () => {
  await open()
  const grip = screen.getByRole("button", { name: "Mover Notebooks, 6 de 6" })
  grip.focus()
  for (let i = 0; i < 4; i++) fireEvent.keyDown(grip, { key: "ArrowUp" })
  expect(screen.getByRole("button", { name: "Mover Notebooks, 2 de 6" })).toHaveFocus()
  fireEvent.click(screen.getByRole("button", { name: "Listo" }))
  expect(order()).toEqual(["repaso", "notebooks", "habitos", "guardados", "fechas", "inversiones"])
  expect(screen.queryByRole("button", { name: /^Mover/ })).toBeNull()
})

test("quitar, volver a mostrar y restablecer", async () => {
  await open()
  expect(screen.queryByRole("button", { name: "Restablecer" })).toBeNull()
  fireEvent.click(screen.getByRole("button", { name: "Quitar Hábitos" }))
  expect(order()).toEqual(["repaso", "guardados", "fechas", "inversiones", "notebooks"])
  fireEvent.click(screen.getByRole("button", { name: "Mostrar Hábitos" }))
  expect(order()).toEqual(["repaso", "habitos", "guardados", "fechas", "inversiones", "notebooks"])
  fireEvent.click(screen.getByRole("button", { name: "Medio ancho: Hábitos" }))
  expect(screen.getByRole("button", { name: "Ancho completo: Hábitos" })).toBeInTheDocument()
  fireEvent.click(screen.getByRole("button", { name: "Restablecer" }))
  expect(screen.getByRole("button", { name: "Medio ancho: Hábitos" })).toBeInTheDocument()
})

test("con Repaso quitado, Enter no abre una nota que no se ve", async () => {
  await open()
  // Organizando tampoco.
  fireEvent.keyDown(document, { code: "Enter" })
  fireEvent.click(screen.getByRole("button", { name: "Quitar Repaso" }))
  fireEvent.click(screen.getByRole("button", { name: "Listo" }))
  fireEvent.keyDown(document, { code: "Enter" })
  await waitFor(() => expect(order()).not.toContain("repaso"))
  expect(screen.queryByRole("dialog")).toBeNull()
})

test("crear un notebook muestra su formulario aunque la lista esté quitada", async () => {
  const hidden = '[{"id":"notebooks","hidden":true}]'
  const { unmount } = renderApp(<Review />, seed)
  act(() => setStored("octa:home-layout", hidden))
  await screen.findByRole("heading", { name: /Hábitos/ })
  expect(screen.queryByRole("heading", { name: "Notebooks" })).toBeNull()
  unmount()

  renderApp(<Review />, seed, { route: "/?new=1" })
  act(() => setStored("octa:home-layout", hidden))
  await screen.findByRole("heading", { name: "Notebooks" })
})
