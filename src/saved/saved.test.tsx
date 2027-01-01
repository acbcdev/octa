import { act, fireEvent, screen, waitFor, within } from "@testing-library/react"
import { Saved } from "@/saved/saved"
import { store as appStore } from "@/core/store"
import { renderApp } from "@/test/harness"
import type { SavedItem } from "@/core/types/database"

vi.mock("@/core/store", async () => {
  const { localStore } = await import("@/core/store/local-store")
  return { store: localStore() }
})

afterEach(() => vi.restoreAllMocks())

const saved = (over: Partial<SavedItem>): SavedItem => ({
  id: crypto.randomUUID(),
  user_id: "u",
  text: "Algo",
  image: null,
  seen_at: null,
  deleted_at: null,
  created_at: "2026-12-01T00:00:00Z",
  ...over,
})
const field = () => screen.findByRole("textbox", { name: "Guardar para ver luego" })

test("Enter guarda lo escrito y vacía el campo; Shift+Enter y el campo vacío no guardan", async () => {
  const { store } = renderApp(<Saved />)
  const input = await field()
  fireEvent.keyDown(input, { key: "Enter" })
  fireEvent.change(input, { target: { value: "  Una idea\ncon dos líneas " } })
  fireEvent.keyDown(input, { key: "Enter", shiftKey: true })
  expect((await store.snapshot()).saved).toHaveLength(0)
  fireEvent.keyDown(input, { key: "Enter" })
  await screen.findByRole("button", { name: /^Una idea/ })
  expect(input).toHaveValue("")
  await waitFor(async () =>
    expect((await store.snapshot()).saved).toEqual([
      expect.objectContaining({ text: "Una idea\ncon dos líneas", image: null, seen_at: null }),
    ]),
  )
})

test("si no se pudo guardar, lo escrito vuelve al campo", async () => {
  renderApp(<Saved />)
  const input = await field()
  vi.spyOn(appStore, "save").mockRejectedValue(new Error("sin red"))
  fireEvent.change(input, { target: { value: "Una idea" } })
  fireEvent.keyDown(input, { key: "Enter" })
  expect(input).toHaveValue("")
  await waitFor(() => expect(input).toHaveValue("Una idea"))
  expect(screen.queryByRole("listitem")).toBeNull()
})

test("un link va directo a su sitio; un texto se abre entero con sus links", async () => {
  renderApp(<Saved />, {
    saved: [
      saved({ text: "Charla https://ejemplo.com/x", created_at: "2026-12-02T00:00:00Z" }),
      saved({ text: "Primera\nhttps://a.com\nhttps://b.com" }),
    ],
  })
  const link = await screen.findByRole("link", { name: /Charla/ })
  expect(link).toHaveAttribute("href", "https://ejemplo.com/x")
  expect(link).toHaveAttribute("target", "_blank")
  fireEvent.click(screen.getByRole("button", { name: /^Primera/ }))
  const dialog = await screen.findByRole("dialog")
  expect(within(dialog).getAllByRole("link")).toHaveLength(2)
})

test("pegar una imagen la guarda con lo escrito como pie", async () => {
  const { store } = renderApp(<Saved />)
  const input = await field()
  fireEvent.change(input, { target: { value: "Consejos" } })
  const image = new File(["x"], "captura.png", { type: "image/png" })
  // Con texto en el portapapeles (Word, Excel) se pega el texto.
  fireEvent.paste(input, { clipboardData: { files: [image], getData: () => "texto" } })
  expect((await store.snapshot()).saved).toHaveLength(0)
  fireEvent.paste(input, { clipboardData: { files: [image], getData: () => "" } })
  await waitFor(async () =>
    expect((await store.snapshot()).saved).toEqual([
      expect.objectContaining({
        text: "Consejos",
        image: expect.stringMatching(/^data:image\/png/),
      }),
    ]),
  )
})

test("si la imagen no sube, no se guarda nada y el texto sigue en el campo", async () => {
  const { store } = renderApp(<Saved />)
  const input = await field()
  vi.spyOn(appStore, "uploadNoteImage").mockRejectedValue(new Error("muy grande"))
  fireEvent.change(input, { target: { value: "Consejos" } })
  await act(async () => {
    fireEvent.change(screen.getByLabelText("Imagen"), {
      target: { files: [new File(["x"], "a.png", { type: "image/png" })] },
    })
  })
  expect(input).toHaveValue("Consejos")
  expect((await store.snapshot()).saved).toHaveLength(0)
})

test("marcar como visto lo pasa a Vistos, y desde ahí vuelve", async () => {
  const { store } = renderApp(<Saved />, { saved: [saved({ text: "Uno" })] })
  fireEvent.click(await screen.findByRole("button", { name: "Marcar como visto Uno" }))
  await waitFor(() => expect(screen.queryByRole("listitem")).toBeNull())
  fireEvent.click(screen.getByRole("radio", { name: "Vistos" }))
  fireEvent.click(await screen.findByRole("button", { name: "Volver a pendientes Uno" }))
  // Sin vistos no hay pestañas: se ven los pendientes.
  await screen.findByRole("button", { name: "Marcar como visto Uno" })
  expect(screen.queryByRole("radio")).toBeNull()
  await waitFor(async () => expect((await store.snapshot()).saved[0].seen_at).toBeNull())
})

test("borrar pide confirmación y es un borrado lógico", async () => {
  renderApp(<Saved />, { saved: [saved({ text: "Uno" })] })
  fireEvent.click(await screen.findByRole("button", { name: "Borrar Uno" }))
  expect(screen.getAllByText("Uno")).not.toHaveLength(0)
  fireEvent.click(
    within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Borrar" }),
  )
  await waitFor(() => expect(screen.queryByRole("listitem")).toBeNull())
  const rows = JSON.parse(localStorage.getItem("bita-local:saved_items")!)
  expect(rows[0].deleted_at).toEqual(expect.any(String))
})

test("muestra los 6 más nuevos y el resto al pedirlo", async () => {
  renderApp(<Saved />, {
    saved: Array.from({ length: 8 }, (_, i) =>
      saved({ text: `Cosa ${i}`, created_at: `2026-12-0${i + 1}T00:00:00Z` }),
    ),
  })
  const first = await screen.findAllByRole("listitem")
  expect(first).toHaveLength(6)
  expect(first[0]).toHaveTextContent("Cosa 7")
  fireEvent.click(screen.getByRole("button", { name: "Ver 2 más" }))
  expect(screen.getAllByRole("listitem")).toHaveLength(8)
})

test("Enter y las flechas en los botones del campo no llegan a los atajos de Repaso", async () => {
  renderApp(<Saved />)
  fireEvent.change(await field(), { target: { value: "Una idea" } })
  const reached = vi.fn()
  document.addEventListener("keydown", reached)
  for (const name of ["Guardar", "Guardar una imagen"])
    for (const key of ["Enter", "ArrowLeft", "ArrowRight"])
      fireEvent.keyDown(screen.getByRole("button", { name }), { key })
  document.removeEventListener("keydown", reached)
  expect(reached).not.toHaveBeenCalled()
})

test("V y ?save=1 llevan al campo", async () => {
  const { unmount } = renderApp(<Saved />)
  const input = await field()
  fireEvent.keyDown(document, { key: "v", code: "KeyV" })
  expect(input).toHaveFocus()
  unmount()
  renderApp(<Saved />, {}, { route: "/?save=1" })
  const again = await field()
  await waitFor(() => expect(again).toHaveFocus())
})
