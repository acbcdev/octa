import { fireEvent, screen, waitFor } from "@testing-library/react"
import { HabitTiles } from "@/habits/habit-tiles"
import { habit, habitLogRow, renderApp } from "@/test/harness"

// Doble click rápido sobre el chip: cada click es su propio evento y el onMutate resuelve el +1
// contra el cache, así que el DOM pasa a 2/3 sin frame intermedio con 1/3 pisado.
test("doble tap rápido en count: 0/3 → 2/3", async () => {
  const h = habit({ name: "Gym", metric: "count", target: 3, period: "day" })
  renderApp(<HabitTiles />, { habits: [h], habitLog: [] })
  await screen.findByText("Gym")

  const chip = () => screen.getAllByRole("button", { name: "Registrar Gym" })[0]
  fireEvent.click(chip())
  fireEvent.click(chip())

  // El número grande es la única fracción del tile (la etiqueta ya no la repite).
  await waitFor(() => expect(screen.getByText("/3").parentElement).toHaveTextContent("2/3"))
})

test("doble tap rápido en check: toggle 0→1→0", async () => {
  const h = habit({ name: "Meditar", metric: "check", target: 1, period: "day" })
  renderApp(<HabitTiles />, { habits: [h], habitLog: [] })
  await screen.findByText("Meditar")

  // Los tres superficies clickeables comparten aria-label; el [0] (el ícono) lleva aria-pressed.
  const chip = () => screen.getAllByRole("button", { name: "Registrar Meditar" })[0]
  fireEvent.click(chip())
  await waitFor(() => expect(chip()).toHaveAttribute("aria-pressed", "true"))
  fireEvent.click(chip())
  await waitFor(() => expect(chip()).toHaveAttribute("aria-pressed", "false"))
})

// Check cumplido: el hero (✓ grande) también togglea, y el label dice "hecho" en vez de otro ✓.
test("check: click en el hero marca y el label dice hecho", async () => {
  const h = habit({ name: "Leer", metric: "check", target: 1, period: "day" })
  renderApp(<HabitTiles />, { habits: [h], habitLog: [] })
  await screen.findByText("Leer")

  const hero = () => screen.getAllByRole("button", { name: "Registrar Leer" }).at(-1)!
  fireEvent.click(hero())
  await screen.findByText("hecho")
  expect(hero()).toHaveAttribute("aria-pressed", "true")
})

// Spec "Hábito": cumplido = bloque lleno + check verde — también en count/time, no solo check.
test("count cumplido muestra el check verde", async () => {
  const h = habit({ name: "Agua", metric: "count", target: 3 })
  renderApp(<HabitTiles />, {
    habits: [h],
    habitLog: [habitLogRow({ habit_id: h.id, amount: 3, target: 3 })],
  })
  const check = await screen.findByRole("img", { name: "cumplido" })
  expect(check.closest(".text-signal")).not.toBeNull()
})

// Spec "Hábito": pasado = número rojo. El nombre sigue en tinta.
test("bad pasado: número rojo, nombre en tinta", async () => {
  const h = habit({ name: "Azúcar", kind: "bad", metric: "count", target: 1 })
  renderApp(<HabitTiles />, {
    habits: [h],
    habitLog: [habitLogRow({ habit_id: h.id, amount: 3, target: 1 })],
  })
  const name = (await screen.findAllByText("Azúcar"))[0]
  expect(name.closest(".text-destructive")).toBeNull()
  expect(screen.getByText("3").closest(".text-destructive")).not.toBeNull()
})

// Consistencia Card ↔ List (issue 02): bad con techo 0 omite /0 y time pausado muestra reloj
// formateado en ambas vistas, con los mismos tonos ADR 0023.
test("Card y List coinciden en zeroCeiling (sin /0), time pausado (reloj) y tonos ADR 0023", async () => {
  const badZero = habit({ id: "b0", name: "Fumar", kind: "bad", metric: "count", target: 0 })
  const pausedTime = habit({
    id: "t1",
    name: "Leer",
    kind: "good",
    metric: "time",
    target: 25 * 60,
  })
  const doneCount = habit({ id: "c1", name: "Agua", kind: "good", metric: "count", target: 3 })

  renderApp(<HabitTiles />, {
    habits: [badZero, pausedTime, doneCount],
    habitLog: [
      habitLogRow({ habit_id: "b0", amount: 2, target: 0 }),
      habitLogRow({ habit_id: "t1", amount: 5 * 60, target: 25 * 60 }),
      habitLogRow({ habit_id: "c1", amount: 3, target: 3 }),
    ],
  })

  const assertBothViews = () => {
    // bad con target 0: nunca muestra /0, número en rojo (text-destructive).
    expect(screen.queryByText("/0")).toBeNull()
    expect(screen.getByText("2").closest(".text-destructive")).not.toBeNull()
    // time pausado: reloj formateado "05:00" + "/25 min".
    expect(screen.getByText("05:00")).toBeTruthy()
    expect(screen.getByText("/25 min")).toBeTruthy()
    // count cumplido: número en verde (text-signal).
    expect(screen.getByText("3").closest(".text-signal")).not.toBeNull()
  }

  await screen.findByText("Fumar")
  assertBothViews()

  // Cambiar a vista Lista y verificar exactamente las mismas señales y formatos.
  fireEvent.click(screen.getByRole("radio", { name: "lista" }))
  await screen.findByText("Fumar")
  assertBothViews()
})
