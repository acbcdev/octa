import { act, fireEvent, render, screen } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { SkillsSettings } from "@/agent/skills-settings"
import { BUILTIN_SKILLS } from "@/core/agent/skills"
import { store } from "@/core/store"

vi.mock("sonner", () => ({ toast: { error: vi.fn() } }))

const explicar = BUILTIN_SKILLS.find((s) => s.name === "explicar")!

beforeEach(() => {
  localStorage.clear()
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

test("Esc en el modo grande lo cierra sin dejar pasar el evento a Ajustes", () => {
  setup()
  // Stand-in del listener de Radix: `document` en fase de captura.
  const radix = vi.fn()
  document.addEventListener("keydown", radix, { capture: true })
  open("explicar")
  fireEvent.keyDown(document.body, { key: "Escape" })
  expect(screen.queryByLabelText("Nombre del skill")).toBeNull()
  expect(radix).not.toHaveBeenCalled()

  // Ya en la lista, Esc le toca a Ajustes.
  fireEvent.keyDown(document.body, { key: "Escape" })
  expect(radix).toHaveBeenCalledTimes(1)
  document.removeEventListener("keydown", radix, { capture: true })
})
