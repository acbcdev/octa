import { useState } from "react"
import { act, fireEvent, screen, waitFor } from "@testing-library/react"
import { useLocation } from "react-router-dom"
import { AgentSurface } from "@/agent/agent-ui"
import { useAgentUi } from "@/agent/agent-ui-context"
import { CommandPalette, type PaletteOverlay } from "@/shell/command-palette"
import { useSidebarCollapsed } from "@/core/hooks/use-sidebar-collapsed"
import { togglePinnedNotebook } from "@/notebooks/pinned-notebooks"
import type { Snapshot } from "@/core/store/types"
import { note, notebook, renderApp } from "@/test/harness"

function LocationProbe() {
  const { pathname, search } = useLocation()
  return <output data-testid="location">{pathname + search}</output>
}

function StateProbe() {
  const [collapsed] = useSidebarCollapsed()
  const { open: agentOpen } = useAgentUi()
  return (
    <>
      <output data-testid="sidebar-collapsed">{String(collapsed)}</output>
      <output data-testid="agent-open">{String(agentOpen)}</output>
    </>
  )
}

function PaletteHost({
  onClose,
  onOverlay,
  onEnterFocus,
  unmountOnClose = false,
}: {
  onClose: () => void
  onOverlay: (overlay: PaletteOverlay) => void
  onEnterFocus: () => void
  unmountOnClose?: boolean
}) {
  const [open, setOpen] = useState(true)
  return (
    <AgentSurface onOpenSettings={() => onOverlay("settings")}>
      {open && (
        <CommandPalette
          onClose={() => {
            onClose()
            if (unmountOnClose) setOpen(false)
          }}
          onOverlay={onOverlay}
          onEnterFocus={onEnterFocus}
        />
      )}
      <button type="button" onClick={() => setOpen(true)}>
        reopen-palette
      </button>
      <LocationProbe />
      <StateProbe />
    </AgentSurface>
  )
}

function setup(
  seed: Partial<Snapshot> = {},
  opts: { route?: string; unmountOnClose?: boolean; pinIds?: string[] } = {},
) {
  const onClose = vi.fn()
  const onOverlay = vi.fn<(overlay: PaletteOverlay) => void>()
  const onEnterFocus = vi.fn()

  const rendered = renderApp(
    <PaletteHost
      onClose={onClose}
      onOverlay={onOverlay}
      onEnterFocus={onEnterFocus}
      unmountOnClose={opts.unmountOnClose}
    />,
    seed,
    { route: opts.route },
  )

  if (opts.pinIds?.length) {
    act(() => {
      for (const id of opts.pinIds!) togglePinnedNotebook(id)
    })
  }

  return {
    ...rendered,
    onClose,
    onOverlay,
    onEnterFocus,
    input: () => screen.getByPlaceholderText(/Buscar acción/),
  }
}

beforeAll(() => {
  const meta = document.createElement("meta")
  meta.name = "theme-color"
  document.head.append(meta)
})

beforeEach(() => {
  document.documentElement.classList.add("dark")
})

test("navega a Notebooks, Notebooks fijados (con atajo G 1) y Notes (en notebook y sueltas)", async () => {
  const nbActive = notebook({ id: "nb-active", name: "Álgebra" })
  const nbPinned = notebook({ id: "nb-pinned", name: "Física" })
  const nInNb = note({ id: "n1", notebook_id: "nb-pinned", title: "Hooks en React" })
  const nStandalone = note({ id: "n2", notebook_id: null, title: "Nota suelta" })

  const { input, onClose } = setup(
    { notebooks: [nbActive, nbPinned], notes: [nInNb, nStandalone] },
    { pinIds: ["nb-pinned"] },
  )

  // Notebook fijado aparece primero en los saltos → recibe atajo G 1
  const pinnedItem = await screen.findByText("Física")
  const pinnedOption = pinnedItem.closest('[role="option"]')
  expect(pinnedOption).toHaveTextContent("G")
  expect(pinnedOption).toHaveTextContent("1")

  // Orden invertido de palabras y búsqueda por grupo "notas"
  fireEvent.change(input(), { target: { value: "react hooks" } })
  expect(screen.getByText("Hooks en React")).toBeInTheDocument()
  expect(screen.queryByText("Álgebra")).not.toBeInTheDocument()

  fireEvent.change(input(), { target: { value: "notas" } })
  expect(screen.getByText("Hooks en React")).toBeInTheDocument()
  expect(screen.getByText("Nota suelta")).toBeInTheDocument()

  // Seleccionar con teclado navega a la nota dentro del notebook y cierra
  fireEvent.change(input(), { target: { value: "Hooks en React" } })
  fireEvent.keyDown(input(), { key: "Enter" })
  expect(onClose).toHaveBeenCalled()
  await waitFor(() =>
    expect(screen.getByTestId("location")).toHaveTextContent("/notebook/nb-pinned/n1"),
  )

  // Seleccionar nota suelta navega a /note/:id
  fireEvent.change(input(), { target: { value: "Nota suelta" } })
  fireEvent.click(screen.getByText("Nota suelta"))
  await waitFor(() => expect(screen.getByTestId("location")).toHaveTextContent("/note/n2"))

  // Seleccionar notebook navega a /notebook/:id
  fireEvent.change(input(), { target: { value: "Álgebra" } })
  fireEvent.click(screen.getByText("Álgebra"))
  await waitFor(() =>
    expect(screen.getByTestId("location")).toHaveTextContent("/notebook/nb-active"),
  )

  // Nuevo notebook navega a /?new=1
  fireEvent.change(input(), { target: { value: "Nuevo notebook" } })
  fireEvent.click(screen.getByText("Nuevo notebook"))
  await waitFor(() => expect(screen.getByTestId("location")).toHaveTextContent("/?new=1"))
})

test("crea una Note real solo dentro de un notebook y navega aunque la paleta se desmonte", async () => {
  const nb = notebook({ id: "nb1", name: "Cálculo" })

  // En el home no existe el comando "Nueva nota"
  const home = setup({ notebooks: [nb] }, { route: "/" })
  fireEvent.change(home.input(), { target: { value: "Nueva nota" } })
  expect(screen.getByText(/Sin resultados/)).toBeInTheDocument()
  home.unmount()

  // Dentro de un notebook sí existe, crea la nota en localStore y navega tras desmontarse
  const { input, onClose, store } = setup(
    { notebooks: [nb] },
    { route: "/notebook/nb1", unmountOnClose: true },
  )
  await screen.findByText("Cálculo")

  fireEvent.change(input(), { target: { value: "Nueva nota" } })
  fireEvent.click(screen.getByText("Nueva nota"))

  expect(onClose).toHaveBeenCalled()
  await waitFor(async () => {
    const snap = await store.snapshot()
    expect(snap.notes).toHaveLength(1)
    expect(screen.getByTestId("location")).toHaveTextContent(`/notebook/nb1/${snap.notes[0]!.id}`)
  })
})

test("cambia tema, colapsa sidebar y alterna el Agente", async () => {
  const { input } = setup({}, { unmountOnClose: true })

  // Tema: arranca oscuro → Tema claro
  fireEvent.change(input(), { target: { value: "Tema claro" } })
  fireEvent.click(screen.getByText("Tema claro"))
  expect(document.documentElement.classList.contains("dark")).toBe(false)

  // Reabrir y volver a oscuro
  fireEvent.click(screen.getByText("reopen-palette"))
  fireEvent.change(input(), { target: { value: "Tema oscuro" } })
  fireEvent.click(screen.getByText("Tema oscuro"))
  expect(document.documentElement.classList.contains("dark")).toBe(true)

  // Sidebar: arranca expandido → Colapsar sidebar
  fireEvent.click(screen.getByText("reopen-palette"))
  expect(screen.getByTestId("sidebar-collapsed")).toHaveTextContent("false")
  fireEvent.change(input(), { target: { value: "Colapsar sidebar" } })
  fireEvent.click(screen.getByText("Colapsar sidebar"))
  expect(screen.getByTestId("sidebar-collapsed")).toHaveTextContent("true")

  // Agente: arranca cerrado → Abrir Agente → Cerrar Agente
  fireEvent.click(screen.getByText("reopen-palette"))
  expect(screen.getByTestId("agent-open")).toHaveTextContent("false")
  fireEvent.change(input(), { target: { value: "Abrir Agente" } })
  fireEvent.click(screen.getByText("Abrir Agente"))
  expect(screen.getByTestId("agent-open")).toHaveTextContent("true")

  fireEvent.click(screen.getByText("reopen-palette"))
  fireEvent.change(input(), { target: { value: "Cerrar Agente" } })
  fireEvent.click(screen.getByText("Cerrar Agente"))
  expect(screen.getByTestId("agent-open")).toHaveTextContent("false")
})

test("Focus mode aparece solo con una nota abierta y delega en onEnterFocus", () => {
  const onHome = setup({}, { route: "/" })
  fireEvent.change(onHome.input(), { target: { value: "Focus mode" } })
  expect(screen.getByText(/Sin resultados/)).toBeInTheDocument()
  onHome.unmount()

  const onNote = setup({}, { route: "/notebook/nb1/n1" })
  fireEvent.change(onNote.input(), { target: { value: "Focus mode" } })
  fireEvent.click(screen.getByText("Focus mode"))
  expect(onNote.onClose).toHaveBeenCalled()
  expect(onNote.onEnterFocus).toHaveBeenCalled()
})

test("abre los overlays del Shell vía onOverlay", () => {
  const { input, onOverlay, onClose } = setup()

  const cases: [string, PaletteOverlay][] = [
    ["Nuevo hábito", "habits-new"],
    ["Hábitos", "habits-list"],
    ["Atajos de teclado", "cheat"],
    ["Ajustes", "settings"],
  ]

  for (const [label, expected] of cases) {
    fireEvent.change(input(), { target: { value: label } })
    fireEvent.click(screen.getByText(label))
    expect(onOverlay).toHaveBeenCalledWith(expected)
  }
  expect(onClose).toHaveBeenCalledTimes(cases.length)
})

test("sin query muestra las últimas 5 notas y al buscar corta en 50 resultados", async () => {
  const notes = Array.from({ length: 60 }, (_, i) =>
    note({ id: `n-${i}`, notebook_id: null, title: `Apunte ${i}`, position: i }),
  )
  const { input } = setup({ notes })

  // Sin query: últimas 5 notas (Apunte 55..59), no las anteriores
  await screen.findByText("Apunte 59")
  expect(screen.getByText("Apunte 55")).toBeInTheDocument()
  expect(screen.queryByText("Apunte 54")).not.toBeInTheDocument()

  // Con query: tope de 50 resultados
  fireEvent.change(input(), { target: { value: "apunte" } })
  const options = screen.getAllByRole("option")
  expect(options).toHaveLength(50)

  // Sin resultados avisa en vez de mostrar lista vacía
  fireEvent.change(input(), { target: { value: "zzz-inexistente" } })
  expect(screen.getByText(/Sin resultados/)).toBeInTheDocument()
})
