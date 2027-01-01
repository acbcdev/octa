import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { MemoryRouter, Route, Routes } from "react-router-dom"
import { TooltipProvider } from "@/core/ui/tooltip"
import { Notebook } from "@/notebooks/notebook"

const { softDelete, save, state } = vi.hoisted(() => ({
  softDelete: vi.fn(() => Promise.resolve()),
  save: vi.fn((_entity: string, _input: unknown) => Promise.resolve()),
  state: {
    notes: [
      {
        id: "n1",
        title: "Nota 1",
        content: { type: "doc" },
        notebook_id: "c1",
        kind: "note",
        position: 0,
        created_at: "2026-01-01",
      },
    ] as Record<string, unknown>[],
    reads: [] as { note_id: string; read_at: string; grade: string | null }[],
  },
}))

// Store falso: un notebook con (o sin, según el test) notas. Con el seam angosto es un snapshot y
// tres escrituras — antes era un builder de supabase-js imitado a mano.
vi.mock("@/core/store", () => ({
  store: {
    snapshot: async () => ({
      notebooks: [{ id: "c1", name: "Notebook", status: "active", created_at: "2026-01-01" }],
      notes: state.notes,
      reads: state.reads,
      habits: [],
      habitLog: [],
    }),
    note: async (id: string) => state.notes.find((n) => n.id === id),
    save,
    softDelete,
  },
}))

vi.mock("@/core/editor", () => ({ Editor: () => <div data-testid="editor" /> }))

function renderNotebook() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={["/notebook/c1"]}>
        <TooltipProvider>
          <Routes>
            <Route
              path="/notebook/:id"
              element={<Notebook focus={false} onToggleFocus={() => {}} />}
            />
            <Route
              path="/notebook/:id/:noteId"
              element={<Notebook focus={false} onToggleFocus={() => {}} />}
            />
          </Routes>
        </TooltipProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  softDelete.mockClear()
  state.reads = []
  state.notes = [
    {
      id: "n1",
      title: "Nota 1",
      content: { type: "doc" },
      notebook_id: "c1",
      kind: "note",
      created_at: "2026-01-01",
      position: 0,
    },
  ]
})

// Radix abre el menú con pointerdown, no con click; en jsdom es más estable dispararlo por
// teclado (Enter en el trigger), que es el mismo camino que usa alguien navegando con tab.
function openNotebookMenu() {
  fireEvent.keyDown(screen.getByRole("button", { name: "Acciones del notebook" }), { key: "Enter" })
}

// Qué se afirma acá cambió con el seam: que el menú dispara la operación del dominio para ESTE

// Borrar es soft delete (deleted_at, ADR 0002) y va detrás de una confirmación: el menú se
// desmonta al elegir el item, así que el AlertDialog vive fuera del DropdownMenu.
test("Borrar notebook pide confirmación antes de tocar la DB", async () => {
  renderNotebook()
  await screen.findByText("Notebook")

  openNotebookMenu()
  fireEvent.click(await screen.findByRole("menuitem", { name: /Borrar notebook/ }))
  await screen.findByRole("alertdialog")
  expect(softDelete).not.toHaveBeenCalled()

  fireEvent.click(screen.getByRole("button", { name: "Borrar" }))
  await waitFor(() => expect(softDelete).toHaveBeenCalledWith("notebooks", "c1"))
})

// Editar es el header inline (sin dialog): el nombre se guarda al salir, no por tecla; vacío vuelve.
test("el nombre del header se edita inline y se guarda al confirmar", async () => {
  renderNotebook()
  const name = await screen.findByLabelText("Nombre del notebook")
  expect(name).toHaveValue("Notebook")
  save.mockClear()

  fireEvent.change(name, { target: { value: "Notebook renombrado" } })
  expect(save).not.toHaveBeenCalled()
  fireEvent.keyDown(name, { key: "Enter" })
  fireEvent.blur(name)
  await waitFor(() =>
    expect(save).toHaveBeenCalledWith("notebooks", { id: "c1", name: "Notebook renombrado" }),
  )
})

test("vaciar el nombre del header no guarda y vuelve al anterior", async () => {
  renderNotebook()
  const name = await screen.findByLabelText("Nombre del notebook")
  save.mockClear()

  fireEvent.change(name, { target: { value: "   " } })
  fireEvent.blur(name)
  expect(save).not.toHaveBeenCalled()
  expect(name).toHaveValue("Notebook")
})

// En mobile la nota ocupa la pantalla y el índice es un bottom sheet (prototype notebook-mobile,
// "Hoja"): la pastilla de la MobileBar lo abre, elegir una nota lo cierra y navega a ella.
test("en mobile, el índice vive en un sheet que abre la pastilla y cierra al elegir", async () => {
  state.notes = ["Nota 1", "Nota 2"].map((title, position) => ({
    id: `n${position + 1}`,
    title,
    content: { type: "doc" },
    notebook_id: "c1",
    kind: "note",
    created_at: "2026-01-01",
    position,
  }))
  Object.defineProperty(window, "innerWidth", { writable: true, configurable: true, value: 375 })
  try {
    // El slot lo pone la MobileBar de App; acá se simula.
    const slot = document.createElement("div")
    slot.id = "mobile-bar-slot"
    document.body.append(slot)
    renderNotebook()

    // Cerrado: el índice no está en el DOM, sólo la pastilla con la posición.
    const pill = await screen.findByRole("button", { name: "Ver todas las notas" })
    expect(pill).toHaveTextContent("1 / 2")
    expect(screen.queryByPlaceholderText("Buscar nota…")).not.toBeInTheDocument()

    fireEvent.click(pill)
    fireEvent.click(await screen.findByRole("button", { name: /Nota 2/ }))

    await waitFor(() =>
      expect(screen.queryByPlaceholderText("Buscar nota…")).not.toBeInTheDocument(),
    )
    expect(await screen.findByRole("button", { name: "Ver todas las notas" })).toHaveTextContent(
      "2 / 2",
    )
    slot.remove()
  } finally {
    Object.defineProperty(window, "innerWidth", { writable: true, configurable: true, value: 1024 })
  }
})

// Selección inicial: al entrar sin noteId se abre la nota
// con `updated_at` máximo — pero el índice NO se reordena: la lista queda por `position`.
test("entrar al notebook abre la última editada, sin reordenar el índice", async () => {
  state.notes = [
    {
      id: "n1",
      title: "Primera",
      content: { type: "doc" },
      notebook_id: "c1",
      kind: "note",
      created_at: "2026-01-01",
      updated_at: "2026-01-01",
      position: 0,
    },
    {
      id: "n2",
      title: "Editada ayer",
      content: { type: "doc" },
      notebook_id: "c1",
      kind: "note",
      created_at: "2026-01-02",
      updated_at: "2026-06-01",
      position: 1,
    },
  ]
  const { container } = renderNotebook()

  // La nota abierta es la última editada (n2), no la primera del orden.
  await waitFor(() =>
    expect(container.querySelector('[data-active="true"]')?.textContent).toContain("Editada ayer"),
  )
  // Y el índice conserva el orden por position: Primera arriba, Editada ayer abajo.
  const rows = [...container.querySelectorAll("[data-active]")]
  expect(rows.map((r) => r.textContent)).toEqual([
    expect.stringContaining("Primera"),
    expect.stringContaining("Editada ayer"),
  ])
})

// alt+j / alt+k (ADR 0024): forzado (enableOnContentEditable) para navegar entre notas con el
// foco adentro del editor. No mod+: ⌘K es la palette.
test("alt+k / alt+j mueven entre notas del notebook", async () => {
  state.notes = [
    {
      id: "n1",
      title: "Nota 1",
      content: { type: "doc" },
      notebook_id: "c1",
      kind: "note",
      created_at: "2026-01-01",
      position: 0,
    },
    {
      id: "n2",
      title: "Nota 2",
      content: { type: "doc" },
      notebook_id: "c1",
      kind: "note",
      created_at: "2026-01-01",
      position: 1,
    },
  ]
  const { container } = renderNotebook()
  await screen.findByText("Nota 1")

  fireEvent.keyDown(document, { code: "KeyK", altKey: true })
  await waitFor(() =>
    expect(container.querySelector('[data-active="true"]')?.textContent).toContain("Nota 2"),
  )

  fireEvent.keyDown(document, { code: "KeyJ", altKey: true })
  await waitFor(() =>
    expect(container.querySelector('[data-active="true"]')?.textContent).toContain("Nota 1"),
  )
})

// Regla v2 (ADR 0017): los bare j/k murieron — las letras escriben en el editor. Un j accidental
// con el índice enfocado no debe mover la selección (el type-to-focus del editor embebido hace
// su trabajo; con el editor mockeado acá, lo único verificable es que NO navega).
test("j bare ya no mueve la selección", async () => {
  state.notes = [
    {
      id: "n1",
      title: "Nota 1",
      content: { type: "doc" },
      notebook_id: "c1",
      kind: "note",
      created_at: "2026-01-01",
      position: 0,
    },
    {
      id: "n2",
      title: "Nota 2",
      content: { type: "doc" },
      notebook_id: "c1",
      kind: "note",
      created_at: "2026-01-01",
      position: 1,
    },
  ]
  const { container } = renderNotebook()
  await screen.findByText("Nota 1")

  fireEvent.keyDown(document, { code: "KeyJ" })
  await new Promise((r) => setTimeout(r, 50))

  expect(container.querySelector('[data-active="true"]')?.textContent).toContain("Nota 1")
})

// Variant E: la celda derecha de cada fila muestra frescura (días desde el último repaso) y queda
// vacía para las nunca repasadas — el diagnóstico de "¿qué hace cuánto que no repaso?" es el
// trabajo del sidebar, el repaso en sí vive en Home/Repaso.
test("el índice muestra frescura por nota y celda vacía para las nunca repasadas", async () => {
  state.notes = [
    {
      id: "n1",
      title: "Recién",
      content: { type: "doc" },
      notebook_id: "c1",
      kind: "note",
      created_at: "2026-01-01",
      position: 0,
    },
    {
      id: "n2",
      title: "Nunca",
      content: { type: "doc" },
      notebook_id: "c1",
      kind: "note",
      created_at: "2026-01-01",
      position: 1,
    },
  ]
  // Relativo al now real: la frescura se calcula contra Date.now(), no contra un now inyectado.
  state.reads = [
    { note_id: "n1", read_at: new Date(Date.now() - 2 * 86_400_000).toISOString(), grade: null },
  ]
  renderNotebook()
  // La frescura es un dot; el rótulo vive en su aria-label (y en el tooltip al hover).
  expect(await screen.findByLabelText("Repasada hace 2d")).toBeInTheDocument()
  // Sin repaso no hay dot: una sola marca para las dos notas, y nada de "sin leer".
  expect(screen.getAllByLabelText(/^Repasada/)).toHaveLength(1)
  expect(screen.queryByText(/sin leer/)).not.toBeInTheDocument()
})

test("la búsqueda filtra el índice por título", async () => {
  state.notes = [
    {
      id: "n1",
      title: "Sesgo cognitivo",
      content: { type: "doc" },
      notebook_id: "c1",
      kind: "note",
      created_at: "2026-01-01",
      position: 0,
    },
    {
      id: "n2",
      title: "Falacia naturalista",
      content: { type: "doc" },
      notebook_id: "c1",
      kind: "note",
      created_at: "2026-01-01",
      position: 1,
    },
  ]
  renderNotebook()
  await screen.findByText("Falacia naturalista")

  fireEvent.change(screen.getByPlaceholderText("Buscar nota…"), { target: { value: "sesgo" } })
  expect(screen.getAllByText("Sesgo cognitivo").length).toBeGreaterThan(0)
  await waitFor(() => expect(screen.queryByText("Falacia naturalista")).not.toBeInTheDocument())
})

// El menú por nota (NoteActions) vive en la fila: el trigger abre, las acciones ya se testean en
// note-actions.test.tsx.
test("el menú ⋯ de la fila abre las acciones de la nota", async () => {
  renderNotebook()
  await screen.findByText("Nota 1")

  fireEvent.keyDown(screen.getAllByRole("button", { name: "Acciones de la nota" })[0], {
    key: "Enter",
  })
  expect(await screen.findByRole("menuitem", { name: "Focus" })).toBeInTheDocument()
})

test("below lg the note index starts closed and the Agent stays one click away", async () => {
  const width = window.innerWidth
  window.innerWidth = 900
  try {
    renderNotebook()
    expect(await screen.findByRole("button", { name: "Mostrar panel" })).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Ir a Agente" })).toBeInTheDocument()
    fireEvent.click(screen.getByRole("button", { name: "Mostrar panel" }))
    expect(screen.getByRole("button", { name: "Ocultar panel" })).toBeInTheDocument()
  } finally {
    window.innerWidth = width
  }
})
