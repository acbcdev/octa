import { act, fireEvent, render, screen } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { MemoryRouter, Route, Routes } from "react-router-dom"
import { TooltipProvider } from "@/core/ui/tooltip"
import { Notebooks } from "@/notebooks/notebooks"

// Estado mutable para poder variar la cantidad de notebooks entre tests (mismo patrón que
// notebook.test.tsx).
const { state } = vi.hoisted(() => ({
  state: {
    notebooks: [
      { id: "c1", name: "Notebook móvil", status: "active", created_at: "2026-01-01" },
    ] as { id: string; name: string; status: string; created_at: string }[],
  },
}))

// El Store falso usa la derivación REAL (`derive.notebooksPage`) en vez de una reimplementación de
// la RPC escrita a mano acá.
vi.mock("@/core/store", () => ({
  store: {
    snapshot: async () => ({
      notebooks: state.notebooks,
      notes: [],
      reads: [],
      habits: [],
      habitLog: [],
    }),
    softDelete: async (_table: string, id: string) => {
      state.notebooks = state.notebooks.filter((n) => n.id !== id)
    },
  },
}))

function renderNotebooks(props?: { hotkeys?: boolean }) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const view = render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <TooltipProvider>
          <Notebooks {...props} />
        </TooltipProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  )
  return {
    ...view,
    rerenderWith(nextProps?: { hotkeys?: boolean }) {
      view.rerender(
        <QueryClientProvider client={qc}>
          <MemoryRouter>
            <TooltipProvider>
              <Notebooks {...nextProps} />
            </TooltipProvider>
          </MemoryRouter>
        </QueryClientProvider>,
      )
    },
  }
}

// Con Routes: para poder observar a dónde navega Enter (mismo patrón que notebook.test.tsx).
function renderNotebooksWithRoutes() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={["/notebooks"]}>
        <TooltipProvider>
          <Routes>
            <Route path="/notebooks" element={<Notebooks />} />
            <Route path="/notebook/:id" element={<p>Detalle de notebook</p>} />
          </Routes>
        </TooltipProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

// use-mobile.ts decide por window.innerWidth (ver src/test/setup.ts).
function setWidth(px: number) {
  Object.defineProperty(window, "innerWidth", { writable: true, configurable: true, value: px })
  window.dispatchEvent(new Event("resize"))
}

beforeEach(() => {
  state.notebooks = [
    { id: "c1", name: "Notebook móvil", status: "active", created_at: "2026-01-01" },
  ]
})

afterEach(() => setWidth(1024))

test("en viewport angosto la vista tabla no se renderiza, quedan las cards", async () => {
  setWidth(375)
  renderNotebooks()
  expect(await screen.findByText("Notebook móvil")).toBeInTheDocument()
  expect(screen.queryByRole("table")).not.toBeInTheDocument()
})

test("la vista default es cards y en desktop el toggle cambia a tabla", async () => {
  setWidth(1024)
  renderNotebooks()
  expect(await screen.findByText("Notebook móvil")).toBeInTheDocument()
  expect(screen.queryByRole("table")).not.toBeInTheDocument()

  fireEvent.click(screen.getByRole("radio", { name: "tabla" }))
  expect(screen.getByRole("table")).toBeInTheDocument()
})

test("J/K mueven la selección y Enter navega al notebook seleccionado", async () => {
  state.notebooks = [
    { id: "c1", name: "Notebook uno", status: "active", created_at: "2026-01-01" },
    { id: "c2", name: "Notebook dos", status: "active", created_at: "2026-01-02" },
  ]
  const { container } = renderNotebooksWithRoutes()
  await screen.findByText("Notebook uno")

  // El sort "recientes" desempata por created_at desc en la RPC — "Notebook dos" (2026-01-02) queda
  // primero que "Notebook uno" (2026-01-01), sin repasos que cambien el orden acá.
  // El cursor arranca oculto: la primera tecla sólo lo muestra, sin moverlo.
  expect(container.querySelector('[data-active="true"]')).toBeNull()
  fireEvent.keyDown(document, { code: "KeyK" })
  expect(container.querySelector('[data-active="true"]')?.textContent).toContain("Notebook dos")

  fireEvent.keyDown(document, { code: "KeyK" })
  expect(container.querySelector('[data-active="true"]')?.textContent).toContain("Notebook uno")

  fireEvent.keyDown(document, { code: "Enter" })
  await screen.findByText("Detalle de notebook")
})

test("E abre el editor inline del notebook seleccionado", async () => {
  renderNotebooks()
  await screen.findByText("Notebook móvil")

  fireEvent.keyDown(document, { code: "KeyE" })
  expect(screen.queryByLabelText("Nombre")).toBeNull() // sin cursor visible no actúa
  fireEvent.keyDown(document, { code: "KeyJ" })
  fireEvent.keyDown(document, { code: "KeyE" })
  expect(await screen.findByLabelText("Nombre")).toHaveValue("Notebook móvil")
})

test("Delete abre la confirmación de borrado del notebook seleccionado", async () => {
  renderNotebooks()
  await screen.findByText("Notebook móvil")

  fireEvent.keyDown(document, { code: "KeyJ" })
  fireEvent.keyDown(document, { code: "Backspace" })
  await screen.findByText("¿Borrar “Notebook móvil”?")
})

test('"/" enfoca el buscador', async () => {
  renderNotebooks()
  await screen.findByText("Notebook móvil")

  const search = screen.getByPlaceholderText("Buscar notebook…")
  expect(search).not.toHaveFocus()
  fireEvent.keyDown(document, { code: "Slash" })
  expect(search).toHaveFocus()
})

const many = (n: number) =>
  Array.from({ length: n }, (_, i) => ({
    id: `c${i}`,
    // created_at desc = "Notebook 0" primero, para que el orden de render sea el del índice.
    name: `Notebook ${i}`,
    status: "active",
    created_at: `2026-01-${String(n - i).padStart(2, "0")}`,
  }))

test("la página trae 12 filas y Siguiente pide la que sigue", async () => {
  state.notebooks = many(30)
  renderNotebooks()
  await screen.findByText("Notebook 0")

  expect(screen.queryByText("Notebook 12")).toBeNull()
  fireEvent.click(screen.getByRole("button", { name: "Página siguiente" }))

  await screen.findByText("Notebook 12")
  expect(screen.queryByText("Notebook 0")).toBeNull()
})

test("ir a la página 2 y volver por número", async () => {
  state.notebooks = many(30)
  renderNotebooks()
  await screen.findByText("Notebook 0")

  fireEvent.click(screen.getByRole("button", { name: "2" }))
  await screen.findByText("Notebook 12")

  fireEvent.click(screen.getByRole("button", { name: "1" }))
  await screen.findByText("Notebook 0")
})

test("buscar vuelve a la página 1 y el total sale del server", async () => {
  state.notebooks = many(30)
  renderNotebooks()
  await screen.findByText("Notebook 0")
  expect(screen.getByText("30 notebooks")).toBeInTheDocument()

  fireEvent.click(screen.getByRole("button", { name: "2" }))
  await screen.findByText("Notebook 12")

  // El debounce del buscador es de 300ms; findBy* espera hasta 1s.
  fireEvent.change(screen.getByPlaceholderText("Buscar notebook…"), {
    target: { value: "Notebook 1" },
  })
  await screen.findByText("11 notebooks") // Notebook 1 + Notebook 10..19
  expect(screen.queryByRole("navigation", { name: "paginación" })).toBeNull()
})

test("Enter en el buscador dispara la búsqueda sin esperar el debounce", async () => {
  state.notebooks = many(30)
  renderNotebooks()
  await screen.findByText("Notebook 0")

  const search = screen.getByPlaceholderText("Buscar notebook…")
  fireEvent.change(search, { target: { value: "Notebook 1" } })
  fireEvent.keyDown(search, { key: "Enter" })
  await screen.findByText("11 notebooks")
})

test("sin resultados, lo buscado se crea con ese nombre", async () => {
  renderNotebooks()
  await screen.findByText("Notebook móvil")

  fireEvent.change(screen.getByPlaceholderText("Buscar notebook…"), { target: { value: "zzz" } })
  await screen.findByText("Sin resultados.")
  fireEvent.click(screen.getByRole("button", { name: "Crear “zzz”" }))
  expect(await screen.findByLabelText("Nombre")).toHaveValue("zzz")
})

test('"n" abre el formulario inline de nuevo notebook', async () => {
  renderNotebooks()
  await screen.findByText("Notebook móvil")

  fireEvent.keyDown(document, { code: "KeyN" })
  expect(await screen.findByLabelText("Nombre")).toHaveValue("")
})

test("Escape en el buscador limpia el texto y desenfoca el input", async () => {
  renderNotebooks()
  await screen.findByText("Notebook móvil")

  const search = screen.getByPlaceholderText("Buscar notebook…")
  search.focus()
  fireEvent.change(search, { target: { value: "zzz" } })
  await screen.findByText("Sin resultados.")

  fireEvent.keyDown(search, { key: "Escape" })
  expect(search).toHaveValue("")
  expect(search).not.toHaveFocus()
  await screen.findByText("Notebook móvil")
})

test("tipear y volver al mismo texto antes del debounce no resetea página ni cursor", async () => {
  state.notebooks = many(30)
  const { container } = renderNotebooks()
  await screen.findByText("Notebook 0")

  fireEvent.click(screen.getByRole("button", { name: "2" }))
  await screen.findByText("Notebook 12")
  fireEvent.keyDown(document, { code: "KeyK" }) // muestra cursor en 0 (Notebook 12)
  fireEvent.keyDown(document, { code: "KeyK" }) // mueve a 1 (Notebook 13)
  expect(container.querySelector('[data-active="true"]')?.textContent).toContain("Notebook 13")

  const search = screen.getByPlaceholderText("Buscar notebook…")
  fireEvent.change(search, { target: { value: "x" } })
  fireEvent.change(search, { target: { value: "" } })
  await act(async () => {
    await new Promise((r) => setTimeout(r, 350))
  })

  // Sigue en página 2 con Notebook 13 seleccionado.
  expect(screen.getByText("Notebook 12")).toBeInTheDocument()
  expect(container.querySelector('[data-active="true"]')?.textContent).toContain("Notebook 13")
})

test("borrar el último notebook de la página 2 retrocede automáticamente a la página 1", async () => {
  state.notebooks = many(13) // 12 en página 1 + 1 en página 2 (Notebook 12)
  renderNotebooks()
  await screen.findByText("Notebook 0")

  fireEvent.click(screen.getByRole("button", { name: "2" }))
  await screen.findByText("Notebook 12")

  fireEvent.keyDown(document, { code: "KeyK" })
  fireEvent.keyDown(document, { code: "Delete" })
  await screen.findByText("¿Borrar “Notebook 12”?")
  fireEvent.click(screen.getByRole("button", { name: "Borrar" }))

  // Página 2 quedó vacía → clamp a página 1.
  await screen.findByText("Notebook 0")
  expect(screen.getByText("12 notebooks")).toBeInTheDocument()
})

test("borrar la última fila seleccionada de la página mantiene el cursor dentro de rango", async () => {
  state.notebooks = [
    { id: "c1", name: "Notebook uno", status: "active", created_at: "2026-01-01" },
    { id: "c2", name: "Notebook dos", status: "active", created_at: "2026-01-02" },
  ]
  const { container } = renderNotebooks()
  await screen.findByText("Notebook dos")

  // Orden: Notebook dos (0), Notebook uno (1). Seleccionamos el último (1).
  fireEvent.keyDown(document, { code: "KeyK" })
  fireEvent.keyDown(document, { code: "KeyK" })
  expect(container.querySelector('[data-active="true"]')?.textContent).toContain("Notebook uno")

  fireEvent.keyDown(document, { code: "Delete" })
  await screen.findByText("¿Borrar “Notebook uno”?")
  fireEvent.click(screen.getByRole("button", { name: "Borrar" }))

  await screen.findByText("1 notebook")
  // El cursor no desaparece ni apunta fuera de rango: queda sobre la nueva última fila.
  expect(container.querySelector('[data-active="true"]')?.textContent).toContain("Notebook dos")
})

test("J/K saltan de página al pasarse del borde y perder hotkeys oculta el cursor", async () => {
  state.notebooks = many(14) // 12 en pág 1, 2 en pág 2
  const { container, rerenderWith } = renderNotebooks({ hotkeys: true })
  await screen.findByText("Notebook 0")

  // Mostrar cursor y llegar al final de pág 1 (índice 11) + un K más salta a pág 2.
  fireEvent.keyDown(document, { code: "KeyK" })
  for (let i = 0; i < 12; i++) fireEvent.keyDown(document, { code: "KeyK" })
  await screen.findByText("Notebook 12")
  expect(container.querySelector('[data-active="true"]')?.textContent).toContain("Notebook 12")

  // J en índice 0 de pág 2 vuelve a pág 1.
  fireEvent.keyDown(document, { code: "KeyJ" })
  await screen.findByText("Notebook 0")

  // Perder hotkeys oculta el cursor inmediatamente.
  rerenderWith({ hotkeys: false })
  expect(container.querySelector('[data-active="true"]')).toBeNull()
})
