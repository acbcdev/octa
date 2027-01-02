import { fireEvent, screen, waitFor, within } from "@testing-library/react"
import { todayKey } from "@/core/lib/day"
import { Expenses } from "@/expenses/expenses"
import { shiftMonth } from "@/expenses/format"
import { account, movement } from "@/test/expenses"
import { renderApp } from "@/test/harness"

vi.mock("@/core/store", async () => {
  const { localStore } = await import("@/core/store/local-store")
  return { store: localStore() }
})

const today = todayKey()
const month = today.slice(0, 7)
const plain = (el: HTMLElement) => el.textContent!.replace(/\s/gu, " ")
const type = (name: string, value: string) =>
  fireEvent.change(screen.getByRole("textbox", { name }), { target: { value } })
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }))

test("sin nada cargado, el primer gasto se agrega con N: 25.000 son veinticinco mil", async () => {
  const { store } = renderApp(<Expenses />)
  await screen.findByRole("heading", { level: 2 })
  fireEvent.keyDown(document, { key: "n", code: "KeyN" })
  await screen.findByRole("dialog")
  expect(screen.getByRole("button", { name: "Guardar" })).toBeDisabled()
  type("Monto", "25.000")
  type("Descripción", "Almuerzo")
  click("Comida")
  click("Guardar")
  const row = await screen.findByRole("button", { name: /^Almuerzo/ })
  expect(plain(row)).toContain("25.000")
  await waitFor(async () =>
    expect((await store.snapshot()).movements).toEqual([
      expect.objectContaining({
        type: "expense",
        amount: 25_000,
        day: today,
        category: "Comida",
        account_id: null,
        capture_key: null,
      }),
    ]),
  )
})

test("una cuenta nueva que debe muestra su saldo negativo", async () => {
  const { store } = renderApp(<Expenses />, { accounts: [account({ id: "a", name: "Banco" })] })
  await screen.findByRole("button", { name: /^Banco/ })
  click("Nueva cuenta")
  await screen.findByRole("dialog")
  type("Nombre", "Visa")
  type("Saldo inicial", "-200.000")
  type("Últimos 4 de la tarjeta", "123")
  expect(screen.getByRole("button", { name: "Guardar" })).toBeDisabled()
  type("Últimos 4 de la tarjeta", "1234, 5678")
  click("Guardar")
  expect(plain(await screen.findByRole("button", { name: /^Visa/ }))).toContain("−$200.000")
  await waitFor(async () =>
    expect((await store.snapshot()).accounts[1]).toMatchObject({
      initial: -200_000,
      cards: ["1234", "5678"],
    }),
  )
})

test("el mes, la cuenta y la categoría filtran la lista", async () => {
  renderApp(<Expenses />, {
    accounts: [account({ id: "a", name: "Banco" }), account({ id: "b", name: "Efectivo" })],
    movements: [
      movement({ day: today, description: "Pan", category: "Comida", account_id: "a" }),
      movement({ day: today, description: "Bus", category: "Transporte", account_id: "b" }),
      movement({ day: `${shiftMonth(month, -1)}-10`, description: "Arriendo", account_id: "a" }),
    ],
  })
  await screen.findByRole("button", { name: /^Pan/ })
  const shown = () =>
    ["Pan", "Bus", "Arriendo"].filter((n) =>
      screen.queryByRole("button", { name: new RegExp(`^${n}`) }),
    )
  expect(shown()).toEqual(["Pan", "Bus"])
  click(/^Banco/)
  expect(shown()).toEqual(["Pan"])
  click(/^Banco/)
  click(/^Transporte/)
  expect(shown()).toEqual(["Bus"])
  // Otro mes puede no tener esa categoría: se ve entero.
  fireEvent.keyDown(document, { key: "ArrowLeft", code: "ArrowLeft" })
  expect(shown()).toEqual(["Arriendo"])
  fireEvent.keyDown(document, { key: "ArrowRight", code: "ArrowRight" })
  expect(shown()).toEqual(["Pan", "Bus"])
  expect(screen.getByRole("button", { name: "Mes siguiente" })).toBeDisabled()
})

test("borrar un movimiento pide confirmación y es un borrado lógico", async () => {
  renderApp(<Expenses />, { movements: [movement({ day: today, description: "Pan" })] })
  fireEvent.click(await screen.findByRole("button", { name: /^Pan/ }))
  await screen.findByRole("dialog")
  click("Borrar movimiento")
  fireEvent.click(
    within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Borrar" }),
  )
  await waitFor(() => expect(screen.queryByRole("button", { name: /^Pan/ })).toBeNull())
  const rows = JSON.parse(localStorage.getItem("bita-local:movements")!)
  expect(rows[0].deleted_at).toEqual(expect.any(String))
})

test("editar un movimiento de una cuenta borrada no le quita su cuenta", async () => {
  const { store } = renderApp(<Expenses />, {
    movements: [movement({ day: today, description: "Pan", account_id: "borrada" })],
  })
  fireEvent.click(await screen.findByRole("button", { name: /^Pan/ }))
  await screen.findByRole("dialog")
  type("Monto", "3000")
  click("Guardar")
  await waitFor(async () =>
    expect((await store.snapshot()).movements[0]).toMatchObject({
      amount: 3000,
      account_id: "borrada",
    }),
  )
})

test("la categoría de siempre se pone sola al escribir el mismo comercio", async () => {
  renderApp(<Expenses />, {
    movements: [movement({ day: today, description: "Éxito", category: "Mercado" })],
  })
  await screen.findByRole("button", { name: /^Éxito/ })
  click("Movimiento")
  await screen.findByRole("dialog")
  type("Descripción", "éxito")
  fireEvent.blur(screen.getByRole("textbox", { name: "Descripción" }))
  expect(screen.getByRole("textbox", { name: "Categoría" })).toHaveValue("Mercado")
})

test("editar la categoría de un pago viejo no le quita la tarjeta a su cuenta de ahora", async () => {
  const { store } = renderApp(<Expenses />, {
    accounts: [account({ id: "a", name: "Banco" }), account({ id: "b", cards: ["1234"] })],
    movements: [movement({ day: today, description: "Pan", account_id: "a", card: "1234" })],
  })
  fireEvent.click(await screen.findByRole("button", { name: /^Pan/ }))
  await screen.findByRole("dialog")
  type("Categoría", "Comida")
  click("Guardar")
  await waitFor(async () =>
    expect((await store.snapshot()).movements[0]).toMatchObject({ category: "Comida" }),
  )
  // El aprendizaje de tarjetas se guarda después del Movimiento.
  await new Promise((r) => setTimeout(r, 20))
  expect((await store.snapshot()).accounts.map((a) => a.cards)).toEqual([[], ["1234"]])
})

test("el primer gasto sale de la primera cuenta", async () => {
  const { store } = renderApp(<Expenses />, {
    accounts: [account({ id: "a", name: "Banco" }), account({ id: "b", name: "Efectivo" })],
  })
  await screen.findByRole("button", { name: /^Banco/ })
  click(/^Movimiento/)
  await screen.findByRole("dialog")
  type("Monto", "10")
  click("Guardar")
  await waitFor(async () =>
    expect((await store.snapshot()).movements.map((m) => m.account_id)).toEqual(["a"]),
  )
})

test("buscar movimientos filtra por descripción y muestra el impacto de saldo en el formulario", async () => {
  renderApp(<Expenses />, {
    accounts: [account({ id: "a", name: "Banco", initial: 500_000 })],
    movements: [
      movement({
        day: today,
        description: "Carulla",
        category: "Mercado",
        account_id: "a",
        amount: 50_000,
      }),
      movement({
        day: today,
        description: "Uber",
        category: "Transporte",
        account_id: "a",
        amount: 20_000,
      }),
    ],
  })
  await screen.findByRole("button", { name: /^Carulla/ })
  type("Buscar movimientos", "uber")
  expect(screen.queryByRole("button", { name: /^Carulla/ })).toBeNull()
  expect(screen.getByRole("button", { name: /^Uber/ })).toBeInTheDocument()

  click(/^Movimiento/)
  const dialog = await screen.findByRole("dialog")
  type("Monto", "30.000")
  expect(plain(dialog)).toContain("Banco: $430.000 → $400.000")
})
