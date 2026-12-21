import { fireEvent, screen, waitFor } from "@testing-library/react"
import { Route, Routes } from "react-router-dom"
import { Notebook } from "@/notebooks/notebook"
import { NotebookEditCard } from "@/notebooks/notebook-edit-card"
import { note, notebook, renderApp } from "@/test/harness"
import { useEffect } from "react"
import type { TiptapDoc } from "@/core/types/database"

const editorMounts = vi.fn()
let lastOnChange: ((doc: TiptapDoc) => void) | undefined

vi.mock("@/core/components/editor", () => ({
  Editor: ({ onChange }: { onChange: (doc: TiptapDoc) => void }) => {
    lastOnChange = onChange
    useEffect(() => {
      editorMounts()
    }, [])
    return <div data-testid="editor-probe" />
  },
}))

function renderNotebookRoute(
  seed: Parameters<typeof renderApp>[1],
  initialEntry = "/notebook/nb-1",
) {
  return renderApp(
    <Routes>
      <Route path="/notebook/:id" element={<Notebook focus={false} onToggleFocus={() => {}} />} />
      <Route
        path="/notebook/:id/:noteId"
        element={<Notebook focus={false} onToggleFocus={() => {}} />}
      />
    </Routes>,
    seed,
    { route: initialEntry },
  )
}

beforeEach(() => {
  editorMounts.mockClear()
  lastOnChange = undefined
})

test("renombrar la nota activa desde el índice actualiza el título sin remontar el Editor ni perder ediciones pendientes (<800ms)", async () => {
  const nb = notebook({ id: "nb-1", name: "Filosofía" })
  const n1 = note({ id: "n1", notebook_id: "nb-1", title: "Original", position: 0 })
  const { store } = renderNotebookRoute({ notebooks: [nb], notes: [n1] }, "/notebook/nb-1/n1")

  const titleInput = await screen.findByLabelText("Título")
  expect(titleInput).toHaveValue("Original")
  expect(editorMounts).toHaveBeenCalledTimes(1)

  // Edición pendiente del cuerpo (<800ms antes del autosave).
  const editedDoc: TiptapDoc = {
    type: "doc",
    content: [{ type: "paragraph", content: [{ type: "text", text: "Borrador sin guardar" }] }],
  }
  lastOnChange?.(editedDoc)

  // Renombrar desde el índice (doble click + Enter).
  fireEvent.doubleClick(screen.getByRole("button", { name: /Original/ }))
  const renameInput = await screen.findByLabelText("Renombrar nota")
  fireEvent.change(renameInput, { target: { value: "Renombrada" } })
  fireEvent.keyDown(renameInput, { key: "Enter" })
  fireEvent.blur(renameInput)

  await waitFor(() => expect(titleInput).toHaveValue("Renombrada"))
  // El Editor NO se remontó.
  expect(editorMounts).toHaveBeenCalledTimes(1)

  // Cuando corre el autosave (800ms), persiste el título NUEVO y el cuerpo pendiente.
  await waitFor(
    async () => {
      const saved = await store.note("n1")
      expect(saved.title).toBe("Renombrada")
      expect(saved.content).toEqual(editedDoc)
    },
    { timeout: 2000 },
  )
})

test("nota fantasma en notebook vacío crea una sola nota con el título final y siembra cache", async () => {
  const nb = notebook({ id: "nb-1", name: "Vacío" })
  const { store } = renderNotebookRoute({ notebooks: [nb], notes: [] })

  const ghostInput = await screen.findByLabelText("Título de la primera nota")
  fireEvent.change(ghostInput, { target: { value: "P" } })
  fireEvent.change(ghostInput, { target: { value: "" } })
  fireEvent.change(ghostInput, { target: { value: "Primera idea" } })

  const titleInput = await screen.findByLabelText("Título")
  await waitFor(() => expect(titleInput).toHaveValue("Primera idea"))

  const snap = await store.snapshot()
  expect(snap.notes).toHaveLength(1)
  expect(snap.notes[0].title).toBe("Primera idea")
})

test("alt+j / alt+k recorren sólo las notas visibles del filtro", async () => {
  const nb = notebook({ id: "nb-1", name: "Lógica" })
  const notes = [
    note({ id: "n1", notebook_id: "nb-1", title: "Alpha uno", position: 0 }),
    note({ id: "n2", notebook_id: "nb-1", title: "Beta dos", position: 1 }),
    note({ id: "n3", notebook_id: "nb-1", title: "Alpha tres", position: 2 }),
  ]
  const { container } = renderNotebookRoute({ notebooks: [nb], notes }, "/notebook/nb-1/n1")
  await screen.findByText("Beta dos")

  fireEvent.change(screen.getByPlaceholderText("Buscar nota…"), { target: { value: "alpha" } })
  await waitFor(() => expect(screen.queryByText("Beta dos")).not.toBeInTheDocument())

  fireEvent.keyDown(document, { code: "KeyK", altKey: true })
  await waitFor(() =>
    expect(container.querySelector('[data-active="true"]')?.textContent).toContain("Alpha tres"),
  )

  fireEvent.keyDown(document, { code: "KeyJ", altKey: true })
  await waitFor(() =>
    expect(container.querySelector('[data-active="true"]')?.textContent).toContain("Alpha uno"),
  )
})

test("NotebookHeader y NotebookEditCard comparten exactamente las mismas sugerencias de fuente y área", async () => {
  const nb1 = notebook({ id: "nb-1", name: "Libro A", source: "MIT", area: "Sistemas" })
  const nb2 = notebook({ id: "nb-2", name: "Libro B", source: "Coursera", area: "Diseño" })

  renderApp(
    <>
      <Routes>
        <Route path="/notebook/:id" element={<Notebook focus={false} onToggleFocus={() => {}} />} />
        <Route
          path="/notebook/:id/:noteId"
          element={<Notebook focus={false} onToggleFocus={() => {}} />}
        />
      </Routes>
      <NotebookEditCard notebook={null} onClose={() => {}} />
    </>,
    { notebooks: [nb1, nb2], notes: [note({ id: "n1", notebook_id: "nb-1", title: "N1" })] },
    { route: "/notebook/nb-1/n1" },
  )

  await screen.findByLabelText("Nombre del notebook")

  const openOptions = (inputId: string) => {
    const input = document.getElementById(inputId)!
    fireEvent.focus(input)
    const opts = [...screen.getAllByRole("option")].map((o) => o.textContent)
    fireEvent.keyDown(input, { key: "Escape" })
    return opts
  }

  expect(openOptions("nb-1-source")).toEqual(["MIT", "Coursera"])
  expect(openOptions("new-source")).toEqual(openOptions("nb-1-source"))
  expect(openOptions("nb-1-area")).toEqual(["Sistemas", "Diseño"])
  expect(openOptions("new-area")).toEqual(openOptions("nb-1-area"))
})
