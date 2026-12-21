import { useState } from "react"
import { act, fireEvent, render, screen } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { toast } from "sonner"
import { SkillsSettings } from "@/agent/skills-settings"
import { BUILTIN_SKILLS } from "@/core/agent/skills"
import { store } from "@/core/store"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/core/ui/dialog"

vi.mock("sonner", () => ({ toast: { error: vi.fn() } }))

const explicar = BUILTIN_SKILLS.find((s) => s.name === "explicar")!

beforeEach(() => {
  localStorage.clear()
  vi.clearAllMocks()
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
})

function setup() {
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      {/* Ajustes monta esto dentro de un DialogContent; acá alcanza con el contenedor. */}
      <SkillsSettings />
    </QueryClientProvider>,
  )
}

const open = (name: string) => fireEvent.click(screen.getByText(`/${name}`))
const setDescription = (value: string) =>
  fireEvent.change(screen.getByLabelText("Descripción del skill"), { target: { value } })
const advance = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))

test("editar un built-in crea UN override y los autosaves siguientes lo editan (sin duplicar)", async () => {
  setup()
  open("explicar")
  setDescription("primera")
  await advance(800)

  const [first] = await store.skills.list()
  expect(first).toMatchObject({
    name: "explicar",
    description: "primera",
    prompt: explicar.prompt,
  })

  setDescription("segunda")
  await advance(800)

  const rows = await store.skills.list()
  expect(rows).toHaveLength(1)
  expect(rows[0]).toMatchObject({
    id: first.id,
    name: "explicar",
    description: "segunda",
  })
})

test("un skill nuevo no toca el Store mientras no tenga prompt", async () => {
  setup()
  fireEvent.click(screen.getByRole("button", { name: /Nuevo$/ }))
  fireEvent.change(screen.getByLabelText("Nombre del skill"), { target: { value: "poema" } })
  await advance(1100)

  expect(await store.skills.list()).toEqual([])
  expect(screen.getByText(/falta el prompt/)).toBeTruthy()
})

test("autosave usa el id devuelto por save sin listar el Store de más", async () => {
  setup()
  await act(async () => {})
  const listSpy = vi.spyOn(store.skills, "list")

  open("explicar")
  setDescription("primera")
  await advance(800)

  // Solo la invalidación de React Query vuelve a listar (no rowOf ni fresh).
  expect(listSpy).toHaveBeenCalledTimes(1)
  listSpy.mockRestore()
})

test("Restaurar de fábrica descarta el autosave pendiente: no reescribe el override", async () => {
  setup()
  open("explicar")
  setDescription("primera")
  await advance(800)
  expect(await store.skills.list()).toHaveLength(1)

  setDescription("segunda")
  fireEvent.pointerDown(screen.getByLabelText("Acciones del skill"), { button: 0, ctrlKey: false })
  await act(async () => {})
  fireEvent.click(screen.getByText("Restaurar de fábrica"))
  await advance(1100)

  expect(await store.skills.list()).toEqual([])
  expect(screen.getByLabelText("Descripción del skill")).toHaveValue(explicar.description)

  // Volver a editar tras restaurar crea un override limpio (sin reusar el id borrado).
  setDescription("tercera")
  await advance(800)
  expect(await store.skills.list()).toMatchObject([{ name: "explicar", description: "tercera" }])
})

test("Esc en el modo grande dentro de un Dialog real cierra el editor sin cerrar Ajustes", async () => {
  function SettingsDialogHarness() {
    const [dialogOpen, setDialogOpen] = useState(true)
    return (
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
          <DialogContent>
            <DialogTitle>Ajustes</DialogTitle>
            <DialogDescription>Configuración de skills</DialogDescription>
            <SkillsSettings />
          </DialogContent>
        </Dialog>
      </QueryClientProvider>
    )
  }

  render(<SettingsDialogHarness />)
  expect(screen.getByRole("dialog")).toBeInTheDocument()

  open("explicar")
  expect(screen.getByLabelText("Nombre del skill")).toBeInTheDocument()

  // Editar para que aparezca el menú ··· y probar Esc con menú flotante abierto.
  setDescription("editado")
  await advance(800)
  fireEvent.pointerDown(screen.getByLabelText("Acciones del skill"), { button: 0, ctrlKey: false })
  await act(async () => {})
  expect(screen.getByRole("menu")).toBeInTheDocument()

  // Esc con menú abierto: no cierra el editor ni el Dialog.
  fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" })
  expect(screen.getByLabelText("Nombre del skill")).toBeInTheDocument()
  expect(screen.getByRole("dialog")).toBeInTheDocument()

  // Esc sin menú abierto: sale del modo grande, el Dialog de Ajustes sigue abierto.
  fireEvent.keyDown(document.body, { key: "Escape" })
  expect(screen.queryByLabelText("Nombre del skill")).toBeNull()
  expect(screen.getByRole("dialog")).toBeInTheDocument()

  // Esc en la lista de Skills: ahora sí cierra el Dialog de Ajustes.
  fireEvent.keyDown(document.body, { key: "Escape" })
  expect(screen.queryByRole("dialog")).toBeNull()
})

test("si falla store.skills.save limpia 'guardando…', muestra el error y se limpia al volver a editar", async () => {
  const saveSpy = vi.spyOn(store.skills, "save").mockRejectedValueOnce({ message: "fallo de red" })
  setup()
  open("explicar")
  setDescription("fallida")
  expect(screen.getByText(/guardando…/)).toBeInTheDocument()

  await advance(800)

  expect(toast.error).toHaveBeenCalledWith("fallo de red")
  expect(screen.queryByText(/guardando…/)).toBeNull()
  const errEl = screen.getByText(/fallo de red/)
  expect(errEl).toHaveClass("text-destructive")

  // Al editar de nuevo se limpia el error y vuelve a "guardando…".
  setDescription("reintento")
  expect(screen.getByText(/guardando…/)).toBeInTheDocument()

  await advance(800)
  expect(screen.getByText(/autosave activado · guardado/)).toBeInTheDocument()
  saveSpy.mockRestore()
})

test("SkillNote no renderiza eyebrow 'Skill ·', alinea acciones con justify-end y enfoca el prompt una sola vez", async () => {
  setup()
  fireEvent.click(screen.getByRole("button", { name: /Nuevo$/ }))

  expect(screen.queryByText(/Skill ·/)).toBeNull()
  const menuBtn = screen.getByLabelText("Acciones del skill")
  expect(menuBtn.parentElement).toHaveClass("justify-end")
  expect(menuBtn.parentElement).not.toHaveClass("justify-between")

  const pm = document.querySelector<HTMLElement>(".ProseMirror")!
  const focusSpy = vi.spyOn(pm, "focus")
  // Click en zona vacía dentro de la nota (cabecera fuera de botones/inputs).
  fireEvent.click(menuBtn.parentElement!)
  expect(focusSpy).toHaveBeenCalledTimes(1)
  focusSpy.mockRestore()
})
