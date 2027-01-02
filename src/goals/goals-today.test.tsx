import { fireEvent, screen, waitFor, within } from "@testing-library/react"
import { dayKey } from "@/core/lib/day-key"
import { store as appStore } from "@/core/store"
import { Goals } from "@/goals/goals-today"
import { goal, goalLogRow, habit, habitLogRow, renderApp } from "@/test/harness"

vi.mock("@/core/store", async () => {
  const { localStore } = await import("@/core/store/local-store")
  return { store: localStore() }
})

afterEach(() => vi.restoreAllMocks())

const today = dayKey(new Date())
const year = today.slice(0, 4)
const thisYear = { start_day: `${year}-01-01`, end_day: `${year}-12-31` }
const button = (name: string | RegExp) => screen.findByRole("button", { name })
const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } })

test("sin hábitos, el alta arranca en Ahorro y guarda la meta hasta fin de año", async () => {
  const { store } = renderApp(<Goals />, {}, { route: "/?goal=new" })
  await screen.findByLabelText("Nombre")
  expect(screen.queryByRole("radio", { name: "Hábito" })).toBeNull()
  type("Nombre", "  Fondo de emergencia ")
  type("Monto", "5000")
  fireEvent.click(await button("Crear"))
  await button("Fondo de emergencia")
  await waitFor(async () =>
    expect((await store.snapshot()).goals).toEqual([
      expect.objectContaining({
        name: "Fondo de emergencia",
        target: 5000,
        unit: "USD",
        habit_id: null,
        start_day: today,
        end_day: `${year}-12-31`,
      }),
    ]),
  )
})

test("con un hábito de tiempo, la meta va en horas y cuenta desde enero", async () => {
  const { store } = renderApp(
    <Goals />,
    {
      habits: [habit({ id: "h", name: "Leer", metric: "time" })],
      habitLog: [habitLogRow({ habit_id: "h", day: today, amount: 7200, target: 1500 })],
    },
    { route: "/?goal=new" },
  )
  await screen.findByLabelText("Nombre")
  type("Nombre", "Leer más")
  type("Horas", "100")
  fireEvent.click(await button("Crear"))
  await screen.findByText("2 h")
  await waitFor(async () =>
    expect((await store.snapshot()).goals[0]).toMatchObject({
      target: 360_000,
      unit: "time",
      habit_id: "h",
      start_day: `${year}-01-01`,
    }),
  )
  // El avance se registra en el hábito, no acá.
  expect(screen.queryByRole("button", { name: /^Sumar/ })).toBeNull()
})

test("en una meta que se cuenta, + suma uno", async () => {
  const { store } = renderApp(<Goals />, {
    goals: [goal({ id: "g", name: "Libros", target: 12, ...thisYear })],
  })
  fireEvent.click(await button("Sumar a Libros"))
  await screen.findByText("8%")
  await waitFor(async () =>
    expect((await store.snapshot()).goalLog).toEqual([
      expect.objectContaining({ goal_id: "g", amount: 1, day: today }),
    ]),
  )
})

test("en ahorro, + pide el monto; un retiro resta y un avance se puede borrar", async () => {
  renderApp(<Goals />, {
    goals: [goal({ id: "g", name: "Viaje", unit: "EUR", target: 1000, ...thisYear })],
    goalLog: [goalLogRow({ goal_id: "g", amount: 600, day: today })],
  })
  fireEvent.click(await button("Sumar a Viaje"))
  const dialog = within(await screen.findByRole("dialog"))
  fireEvent.click(dialog.getByRole("radio", { name: "Retiro" }))
  type("Monto en EUR", "100")
  fireEvent.click(dialog.getByRole("button", { name: "Agregar" }))
  expect(await dialog.findAllByText("50%")).toHaveLength(2)
  expect(dialog.getAllByRole("listitem")).toHaveLength(2)
  fireEvent.click(dialog.getByRole("button", { name: /^Borrar −EUR 100/ }))
  fireEvent.click(
    within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Borrar" }),
  )
  expect(await dialog.findAllByText("60%")).toHaveLength(2)
  await waitFor(() => {
    const rows = JSON.parse(localStorage.getItem("bita-local:goal_log")!)
    expect(rows.filter((r: { deleted_at: string | null }) => r.deleted_at)).toHaveLength(1)
  })
})

test("editar cambia nombre, cantidad y fechas, sin tocar de dónde sale el avance", async () => {
  const { store } = renderApp(<Goals />, {
    goals: [goal({ id: "g", name: "Libros", target: 12, ...thisYear })],
  })
  fireEvent.click(await button("Libros"))
  fireEvent.click(await button("Editar meta"))
  expect(screen.queryByRole("radio")).toBeNull()
  type("Cantidad", "20")
  fireEvent.click(await button("Guardar"))
  await waitFor(async () =>
    expect((await store.snapshot()).goals[0]).toMatchObject({
      name: "Libros",
      target: 20,
      unit: "count",
      ...thisYear,
    }),
  )
})

test("borrar una meta pide confirmación y es un borrado lógico", async () => {
  renderApp(<Goals />, { goals: [goal({ name: "Libros", ...thisYear })] })
  fireEvent.click(await button("Libros"))
  fireEvent.click(await button("Borrar meta"))
  fireEvent.click(
    within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Borrar" }),
  )
  await waitFor(() => expect(screen.queryByText("Libros")).toBeNull())
  await waitFor(() =>
    expect(JSON.parse(localStorage.getItem("bita-local:goals")!)[0].deleted_at).toEqual(
      expect.any(String),
    ),
  )
})

test("si no se pudo guardar, el avance vuelve a lo que era", async () => {
  renderApp(<Goals />, { goals: [goal({ name: "Libros", target: 2, ...thisYear })] })
  const add = await button("Sumar a Libros")
  let fail = (_: Error) => {}
  vi.spyOn(appStore, "save").mockReturnValue(new Promise((_, reject) => (fail = reject)))
  fireEvent.click(add)
  await screen.findByText("50%")
  fail(new Error("sin red"))
  await screen.findByText("0%")
})

test("las pasadas salen de Hoy y quedan en Pasadas dentro de Todas", async () => {
  renderApp(<Goals />, {
    goals: [
      goal({ name: "Vieja", start_day: "2020-01-01", end_day: "2020-12-31" }),
      goal({ name: "Libros", ...thisYear }),
    ],
  })
  await button("Libros")
  expect(screen.queryByText("Vieja")).toBeNull()
  fireEvent.click(await button("Ver todas las metas"))
  const dialog = within(await screen.findByRole("dialog"))
  fireEvent.click(dialog.getByRole("radio", { name: "Pasadas" }))
  await dialog.findByRole("option", { name: /Vieja/ })
  expect(dialog.queryByRole("button", { name: "Sumar a Vieja" })).toBeNull()
})

test("vista lista y Todas permiten alternar metas desde el modal maestro-detalle", async () => {
  renderApp(<Goals />, {
    goals: [
      goal({ id: "g1", name: "Libros", target: 12, ...thisYear }),
      goal({ id: "g2", name: "Ahorro", unit: "USD", target: 5000, ...thisYear }),
    ],
  })
  await button("Libros")
  fireEvent.click(screen.getByRole("radio", { name: "lista" }))
  expect(await button("Ahorro")).toBeInTheDocument()
  fireEvent.click(await button("Ver todas las metas"))
  const dialog = within(await screen.findByRole("dialog"))
  fireEvent.click(dialog.getByRole("option", { name: /Ahorro/ }))
  expect(dialog.getByRole("heading", { name: "Ahorro" })).toBeInTheDocument()
})

test("?goal=new abre el alta", async () => {
  renderApp(<Goals />, {}, { route: "/?goal=new" })
  await screen.findByPlaceholderText("Nombre de la meta")
  fireEvent.click(await button("Cancelar"))
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
})

test("Número pide una cantidad aunque el primer hábito sea el de lectura", async () => {
  const habits = [habit({ id: "h", name: "Leer notas", tracks: "reads" })]
  renderApp(<Goals />, { habits }, { route: "/?goal=new" })
  await screen.findByLabelText("Notas")
  fireEvent.click(screen.getByRole("radio", { name: "Número" }))
  expect(screen.getByLabelText("Cantidad")).toBeInTheDocument()
})
