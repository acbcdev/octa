import { fireEvent, screen } from "@testing-library/react"
import { Review } from "@/review/review"
import { renderApp } from "@/test/harness"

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

test("sin datos, cada sección de Hoy lo dice; al guardar algo, su vacío se va", async () => {
  renderApp(<Review />)
  for (const text of [
    "Sin notas todavía.",
    "Sin flashcards.",
    "Sin hábitos.",
    "Nada por ver.",
    "Sin suscripciones ni fechas.",
    "Sin metas.",
    "Sin notebooks.",
  ])
    expect(await screen.findByText(text)).toBeInTheDocument()

  const field = screen.getByRole("textbox", { name: "Guardar para ver luego" })
  fireEvent.change(field, { target: { value: "Una charla" } })
  fireEvent.keyDown(field, { key: "Enter" })
  await screen.findByText("Una charla")
  expect(screen.queryByText("Nada por ver.")).toBeNull()
  expect(screen.getByText("Sin metas.")).toBeInTheDocument()
})
