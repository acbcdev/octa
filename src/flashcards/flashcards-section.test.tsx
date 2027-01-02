import { fireEvent, screen, waitFor, within } from "@testing-library/react"
import { afterEach, expect, test, vi } from "vitest"
import { markdownToDoc } from "@/core/lib/tiptap-markdown"
import { store as appStore } from "@/core/store"
import { Flashcards } from "@/flashcards/flashcards-section"
import { note, renderApp } from "@/test/harness"

vi.mock("@/core/store", async () => {
  const { localStore } = await import("@/core/store/local-store")
  return { store: localStore() }
})

afterEach(() => {
  vi.restoreAllMocks()
  localStorage.removeItem("octa:flashcard-style")
})

const card = (id: string, title: string, answer: string, created_at: string) =>
  note({
    id,
    title,
    kind: "flashcard",
    notebook_id: null,
    content: markdownToDoc(answer),
    created_at,
  })
const TWO = {
  notes: [
    card("a", "¿Capital de Perú?", "Lima", "2026-01-01T00:00:00Z"),
    card("b", "¿Capital de Chile?", "Santiago", "2026-01-02T00:00:00Z"),
  ],
}
const button = (name: string | RegExp) => screen.findByRole("button", { name })

const style = async (name: string) => fireEvent.click(await screen.findByRole("radio", { name }))

test.each(["carta", "mazo", "foco"])(
  "%s: F abre y muestra la respuesta, → la da por sabida; al terminar se cierra",
  async (name) => {
    const { store } = renderApp(<Flashcards />, TWO)
    await button(/Repasar/)
    fireEvent.keyDown(document, { key: "f", code: "KeyF" })
    const dialog = await screen.findByRole("dialog")
    await style(name)
    expect(screen.queryByText("Lima")).toBeNull()
    fireEvent.keyDown(dialog, { key: "f" })
    await within(dialog).findByText("Lima")
    const known = await button("La sabía")
    expect(known).toHaveFocus()
    fireEvent.keyDown(known, { key: "ArrowRight" })

    const show = await button(/Ver respuesta/)
    expect(within(dialog).getAllByText("¿Capital de Chile?").length).toBeGreaterThan(0)
    expect(screen.queryByText("Santiago")).toBeNull()
    await waitFor(() => expect(show).toHaveFocus())
    fireEvent.click(show)
    await within(dialog).findByText("Santiago")
    fireEvent.click(await button("La sabía"))
    await screen.findByText("Nada por repasar hoy.")
    expect(screen.queryByRole("dialog")).toBeNull()
    await waitFor(async () =>
      expect((await store.snapshot()).reads.map((r) => [r.note_id, r.grade])).toEqual([
        ["a", "correcto"],
        ["b", "correcto"],
      ]),
    )
  },
)

test("la única que queda, si no se supo, vuelve tapada; el estilo elegido se recuerda", async () => {
  renderApp(<Flashcards />, { notes: [TWO.notes[0]] })
  fireEvent.click(await button(/Repasar/))
  await style("foco")
  fireEvent.click(await button(/Ver respuesta/))
  fireEvent.click(await button(/No la sabía/))
  await button(/Ver respuesta/)
  expect(screen.queryByText("Lima")).toBeNull()

  fireEvent.click(await button("Cerrar"))
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
  fireEvent.click(await button(/Repasar/))
  expect(await screen.findByRole("radio", { name: "foco" })).toBeChecked()
})

test("crear deja el formulario listo para otra; si falla, lo escrito sigue", async () => {
  const { store } = renderApp(<Flashcards />)
  fireEvent.click(await button("Todas las flashcards"))
  fireEvent.click(await button("Nueva"))
  const question = await screen.findByRole("textbox", { name: "Pregunta" })
  const answer = screen.getByRole("textbox", { name: "Respuesta" })
  const create = screen.getByRole("button", { name: "Crear" })
  expect(create).toBeDisabled()

  const save = vi.spyOn(appStore, "save").mockRejectedValueOnce(new Error("sin red"))
  fireEvent.change(question, { target: { value: "¿2 + 2?" } })
  fireEvent.change(answer, { target: { value: "4" } })
  fireEvent.click(create)
  await waitFor(() => expect(save).toHaveBeenCalled())
  await waitFor(() => expect(create).toBeEnabled())
  expect(question).toHaveValue("¿2 + 2?")

  fireEvent.click(create)
  await waitFor(() => expect(question).toHaveValue(""))
  expect(question).toHaveFocus()
  expect((await store.snapshot()).notes).toEqual([
    expect.objectContaining({ title: "¿2 + 2?", kind: "flashcard", notebook_id: null }),
  ])
})

test("desde Todas se edita y se borra", async () => {
  const { store } = renderApp(<Flashcards />, TWO)
  fireEvent.click(await button("Todas las flashcards"))
  const list = await screen.findByRole("dialog")
  fireEvent.click(within(list).getByRole("button", { name: "¿Capital de Perú?" }))
  const answer = await screen.findByRole("textbox", { name: "Respuesta" })
  expect(answer).toHaveValue("Lima")
  fireEvent.change(answer, { target: { value: "Lima, desde 1535" } })
  fireEvent.click(await button("Guardar"))
  fireEvent.click(await button("¿Capital de Perú?"))
  expect(await screen.findByRole("textbox", { name: "Respuesta" })).toHaveValue("Lima, desde 1535")

  fireEvent.click(await button("Borrar"))
  const confirm = await screen.findByRole("alertdialog")
  fireEvent.click(within(confirm).getByRole("button", { name: "Borrar" }))
  await waitFor(async () => expect((await store.snapshot()).notes.map((n) => n.id)).toEqual(["b"]))
})

test("Enter y las flechas de la sección no llegan a los atajos de Repaso", async () => {
  renderApp(<Flashcards />, TWO)
  const show = await button(/Repasar/)
  const reached = vi.fn()
  document.addEventListener("keydown", reached)
  for (const key of ["Enter", "ArrowLeft", "ArrowRight"]) fireEvent.keyDown(show, { key })
  document.removeEventListener("keydown", reached)
  expect(reached).not.toHaveBeenCalled()
})
