import { act, fireEvent, screen, waitFor, within } from "@testing-library/react"
import { setStored } from "@/core/hooks/use-stored"
import type { Snapshot } from "@/core/store/types"
import { Review } from "@/review/review"
import { goal, habit, note, notebook, renderApp } from "@/test/harness"

vi.mock("@/core/store", async () => {
  const { localStore } = await import("@/core/store/local-store")
  return { store: localStore() }
})
vi.mock("@/core/editor", () => ({ Editor: () => <div /> }))
vi.stubGlobal(
  "IntersectionObserver",
  class {
    observe() {}
    disconnect() {}
  },
)

const reset = () => localStorage.removeItem("octa:home-layout")
beforeEach(reset)
afterEach(reset)

const add = (name: string) => screen.findByRole("button", { name })
const sections = () => screen.queryAllByRole("heading", { level: 2 }).map((h) => h.textContent)
const field = () => screen.findByRole("textbox", { name: "Guardar para ver luego" })

test("sin datos, Hoy sólo ofrece qué agregar: ni secciones, ni Repaso, ni Organizar", async () => {
  renderApp(<Review />)
  const title = await screen.findByRole("heading", { level: 1, name: "¿Por dónde empezás?" })
  const names = within(title.parentElement!)
    .getAllByRole("button")
    .map((b) => b.textContent)
  // El modo local no tiene Inversiones.
  expect(names).toEqual(["Notebook", "Hábito", "Meta", "Ver luego", "Suscripción"])
  expect(sections()).toEqual([])
  expect(screen.queryByRole("button", { name: "Organizar" })).toBeNull()
})

test("Ver luego muestra su campo; Esc vacío lo saca, guardar lo deja", async () => {
  renderApp(<Review />)
  fireEvent.click(await add("Ver luego"))
  await waitFor(async () => expect(await field()).toHaveFocus())
  expect(screen.queryByRole("button", { name: "Ver luego" })).toBeNull()

  fireEvent.change(await field(), { target: { value: "Una ch" } })
  fireEvent.keyDown(await field(), { key: "Escape" })
  expect(await field()).toHaveValue("Una ch")
  fireEvent.change(await field(), { target: { value: "" } })
  fireEvent.keyDown(await field(), { key: "Escape" })
  await add("Ver luego")
  expect(sections()).toEqual([])

  fireEvent.keyDown(document, { code: "KeyV" })
  fireEvent.change(await field(), { target: { value: "Una charla" } })
  fireEvent.keyDown(await field(), { key: "Enter" })
  await screen.findByText("Una charla")
  expect(sections()).toEqual(["Ver luego"])
  await add("Meta")
})

test("cancelar un alta no deja la sección; crear la saca de la fila", async () => {
  renderApp(<Review />)
  fireEvent.click(await add("Suscripción"))
  fireEvent.click(
    within(await screen.findByRole("dialog")).getByRole("button", { name: "Cancelar" }),
  )
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
  expect(sections()).toEqual([])

  fireEvent.click(await add("Meta"))
  fireEvent.change(await screen.findByLabelText("Nombre"), { target: { value: "Viaje" } })
  fireEvent.change(screen.getByLabelText("Monto"), { target: { value: "500" } })
  fireEvent.click(screen.getByRole("button", { name: "Crear" }))
  await screen.findByText("Viaje")
  expect(sections()).toEqual([expect.stringMatching(/^Metas/)])
  expect(screen.queryByRole("button", { name: "Meta" })).toBeNull()
})

test("Repaso aparece con la primera nota, no con el notebook", async () => {
  const notebooks = [notebook({ id: "c1", name: "Rust" })]
  const { unmount } = renderApp(<Review />, { notebooks })
  await screen.findByText("Rust")
  expect(sections()).toEqual(["Notebooks"])
  // Lo que falta se ofrece antes que las secciones: al final no se ve.
  const row = await add("Hábito")
  const list = screen.getByRole("heading", { name: "Notebooks" })
  expect(row.compareDocumentPosition(list)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
  unmount()

  const notes = [note({ notebook_id: "c1", title: "Ownership" })] as unknown as Snapshot["notes"]
  renderApp(<Review />, { notebooks, notes })
  await screen.findByText("Ownership")
  expect(sections()).toContain("Repaso")
})

test("lo que se quitó con Organizar no se ofrece, y Organizar sigue para volver a mostrarlo", async () => {
  renderApp(<Review />)
  await add("Hábito")
  act(() => setStored("octa:home-layout", '[{"id":"habitos","hidden":true}]'))
  await add("Meta")
  expect(screen.queryByRole("button", { name: "Hábito" })).toBeNull()
  expect(screen.getByRole("button", { name: "Organizar" })).toBeInTheDocument()
})

test("una sección con datos pero nada que mostrar lo dice en una línea", async () => {
  renderApp(<Review />, {
    habits: [habit({ tracks: "reads" })],
    goals: [goal({ start_day: "2020-01-01", end_day: "2020-12-31" })],
  })
  await screen.findByText("Ninguna en curso.")
  // La meta de lectura no es un hábito de la tira.
  await add("Hábito")
  expect(sections()).toEqual(["Metas"])
})
