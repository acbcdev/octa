import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { MemoryRouter } from "react-router-dom"
import { TooltipProvider } from "@/core/ui/tooltip"
import { NoteActions } from "@/notes/note-actions"
import type { Note, TiptapDoc } from "@/core/types/database"

const { softDelete, noteVersions, restoreNoteVersion } = vi.hoisted(() => ({
  softDelete: vi.fn(() => Promise.resolve()),
  noteVersions: vi.fn(async (): Promise<{ id: string; created_at: string }[]> => []),
  restoreNoteVersion: vi.fn(async (_id: string) => {}),
}))

// El test afirma la operación de dominio ("borrá esta nota"), no cómo se escribe el soft delete.
// Que `deleted_at` sea la forma de borrar es cosa del adapter, y ahí es donde se testea.
vi.mock("@/core/store", () => ({
  store: {
    softDelete,
    noteVersions,
    restoreNoteVersion,
    snapshot: async () => ({ notebooks: [], notes: [], reads: [], habits: [], habitLog: [] }),
  },
}))

const doc: TiptapDoc = {
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text: "hola" }] }],
}
const note = { id: "n1", title: "Mi nota", notebook_id: "c1", content: doc } as Note

function renderActions(props: Partial<React.ComponentProps<typeof NoteActions>> = {}) {
  const onDeleted = vi.fn()
  const onConfirmingChange = vi.fn()
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <MemoryRouter>
        <TooltipProvider>
          <NoteActions
            note={note}
            content={() => doc}
            confirming={false}
            onConfirmingChange={onConfirmingChange}
            onDeleted={onDeleted}
            {...props}
          />
        </TooltipProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  )
  return { onDeleted, onConfirmingChange }
}

// Radix abre el menú con pointerdown; en jsdom es más estable por teclado (ver notebook.test.tsx).
function openMenu() {
  fireEvent.keyDown(screen.getByRole("button", { name: "Acciones de la nota" }), { key: "Enter" })
}

test("copiar manda el doc en vivo al clipboard", async () => {
  const writeText = vi.fn(() => Promise.resolve())
  vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } })
  renderActions()

  openMenu()
  // Anclado: "Copiar link" también matchea "Copiar".
  fireEvent.click(await screen.findByRole("menuitem", { name: /^Copiar$/ }))
  await waitFor(() => expect(writeText).toHaveBeenCalledWith("hola"))
})

test("borrar nota pide confirmación y recién ahí hace el soft delete", async () => {
  const { onConfirmingChange } = renderActions()

  openMenu()
  fireEvent.click(await screen.findByRole("menuitem", { name: "Borrar nota" }))
  // El item solo pide abrir el confirm: no toca la DB.
  expect(onConfirmingChange).toHaveBeenCalledWith(true)
  expect(softDelete).not.toHaveBeenCalled()
})

test("confirmar borra la nota y avisa al call site", async () => {
  const { onDeleted } = renderActions({ confirming: true })

  fireEvent.click(await screen.findByRole("button", { name: "Borrar" }))
  await waitFor(() => expect(onDeleted).toHaveBeenCalled())
  expect(softDelete).toHaveBeenCalledWith("notes", "n1")
})

test("las versiones se listan por fecha y elegir una la restaura", async () => {
  noteVersions.mockResolvedValueOnce([
    { id: "v2", created_at: "2026-05-11T15:30:00" },
    { id: "v1", created_at: "2026-05-10T09:00:00" },
  ])
  renderActions()

  openMenu()
  fireEvent.keyDown(await screen.findByRole("menuitem", { name: "Restaurar versión" }), {
    key: "ArrowRight",
  })
  const [newest, oldest] = await screen.findAllByRole("menuitem", { name: /2026/ })
  expect(newest.textContent).toMatch(/11/)
  fireEvent.click(oldest)
  await waitFor(() => expect(restoreNoteVersion).toHaveBeenCalledWith("v1"))
  expect(noteVersions).toHaveBeenCalledWith("n1")
})

test("sin versiones el menú no cambia", async () => {
  renderActions()

  openMenu()
  await screen.findByRole("menuitem", { name: "Borrar nota" })
  await waitFor(() => expect(noteVersions).toHaveBeenCalled())
  expect(screen.queryByRole("menuitem", { name: "Restaurar versión" })).toBeNull()
})
