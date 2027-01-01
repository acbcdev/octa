import { readPayment, toMovement } from "@/expenses/wallet"
import { account, movement } from "@/test/expenses"

test.each([
  ["$25.000 con Visa •••• 1234", 25_000, null, "1234"],
  ["$25,000.00 with Visa •••• 1234", 25_000, null, "1234"],
  ["COP 25.000 con Mastercard ••1234", 25_000, "COP", "1234"],
  ["COP 25.000,00 con Mastercard ··1234", 25_000, "COP", "1234"],
  ["US$12.50 with Visa ••1234", 12.5, "USD", "1234"],
  ["12,50 € con Visa •••• 1234", 12.5, "EUR", "1234"],
  ["12,50\u00a0€ con Visa •••• 1234", 12.5, "EUR", "1234"],
  ["MX$1,200.00 con BBVA …1234", 1200, "MXN", "1234"],
  ["R$ 9,90 com Nubank •••• 1234", 9.9, "BRL", "1234"],
  ["Pagaste $8.900", 8900, null, null],
])("lee %j", (text, amount, currency, card) =>
  expect(readPayment({ title: "Éxito", text })).toEqual({
    type: "expense",
    amount,
    currency,
    merchant: "Éxito",
    card,
  }),
)

test("el comercio puede venir abajo y el monto en el título", () =>
  expect(readPayment({ title: "$8.900 con Visa •••• 1234", text: "Juan Valdez" })).toMatchObject({
    amount: 8900,
    merchant: "Juan Valdez",
    card: "1234",
  }))

test("un reembolso entra como ingreso", () =>
  expect(
    readPayment({ title: "Éxito", text: "Reembolso de $5.000 en Visa •••• 1234" }),
  ).toMatchObject({ type: "income", amount: 5000 }))

test.each([
  ["Visa •••• 1234 lista para pagar", "Acerca el teléfono al lector"],
  ["Éxito", "Pago rechazado: $25.000 con Visa •••• 1234"],
  ["Store", "$5.00 declined with Visa •••• 1234"],
  ["Vuelo AV 204", "Embarque en la puerta 12 a las 10:30"],
  ["Tarjeta de transporte", "Agrega tu tarjeta en 2 minutos"],
])("no es un pago: %j / %j", (title, text) => expect(readPayment({ title, text })).toBeNull())

const notice = {
  key: "k",
  title: "Éxito",
  text: "$25.000 con Visa •••• 1234",
  at: new Date(2027, 0, 1, 23, 50).getTime(),
}

test("el Movimiento sale con la cuenta de la tarjeta, su moneda, el día local y la categoría de siempre", () => {
  const snap = {
    accounts: [account({ id: "a", cards: ["1234"], currency: "MXN" }), account({ id: "b" })],
    movements: [movement({ description: "éxito", category: "Mercado" })],
  }
  expect(toMovement(notice, snap)).toMatchObject({
    account_id: "a",
    currency: "MXN",
    day: "2027-01-01",
    category: "Mercado",
    description: "Éxito",
    capture_key: "k",
  })
})

test("sin una cuenta con esa tarjeta queda sin cuenta, en la moneda de siempre", () =>
  expect(toMovement(notice, { accounts: [account()], movements: [] })).toMatchObject({
    account_id: null,
    card: "1234",
    currency: "COP",
  }))
