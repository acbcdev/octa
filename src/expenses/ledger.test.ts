import type { Account, Movement } from "@/core/types/database"
import { amountText, localCurrency, money, parseAmount, shiftMonth } from "@/expenses/format"
import {
  balances,
  categories,
  impliedRate,
  incomeCategories,
  matching,
  projectedBalance,
  summary,
  topMerchants,
  totalByCurrency,
  usualCategory,
} from "@/expenses/ledger"
import { account, movement } from "@/test/expenses"

test.each([
  ["25.000", 25_000],
  ["25,000", 25_000],
  ["1.234.567", 1_234_567],
  ["25.000,50", 25_000.5],
  ["25,000.50", 25_000.5],
  ["12,5", 12.5],
  ["12.50", 12.5],
  ["1 200", 1200],
  ["25000", 25_000],
  ["", null],
  ["-5", null],
  ["abc", null],
])("parseAmount(%j) = %j", (text, value) => expect(parseAmount(text)).toBe(value))

test("lo que se ve al abrir un monto vuelve a ser el mismo monto", () => {
  for (const n of [25_000, 0.5, 12.25, 1_234_567.8, 999]) expect(parseAmount(amountText(n))).toBe(n)
})

test("cada moneda se distingue, y los decimales salen sólo si hay", () => {
  const plain = (text: string) => text.replace(/\s/gu, " ")
  expect(plain(money(25_000, "COP"))).toBe("$25.000")
  expect(plain(money(-12.5, "USD"))).toBe("−US$12,50")
  expect(money(0.1 + 0.2 - 0.3, "USD")).not.toContain("−")
  expect(localCurrency("es-CO")).toBe("COP")
  expect(localCurrency("es")).toBe("USD")
  expect(shiftMonth("2027-01", -1)).toBe("2026-12")
})

const bank = account({ id: "bank", cards: ["1234"], initial: 100_000 })
const savings = account({ id: "savings", created_at: "2026-02-01T00:00:00Z" })
const dollars = account({ id: "usd", currency: "USD", created_at: "2026-03-01T00:00:00Z" })
const sumsOf = (accounts: Account[], movements: Movement[]) =>
  Object.fromEntries(balances(accounts, movements).map((b) => [b.account.id, b.sums]))

test("el saldo parte del inicial: el gasto resta, el ingreso suma y la transferencia mueve", () => {
  expect(
    sumsOf(
      [bank, savings, dollars],
      [
        movement({ account_id: "bank", amount: 30_000 }),
        movement({ account_id: "bank", type: "income", amount: 5000 }),
        movement({
          account_id: "bank",
          type: "transfer",
          to_account_id: "savings",
          amount: 20_000,
        }),
        movement({
          account_id: "bank",
          type: "transfer",
          to_account_id: "usd",
          amount: 40_000,
          to_amount: 10,
          to_currency: "USD",
        }),
        // Sin cuenta: no toca ninguna.
        movement({ amount: 999 }),
      ],
    ),
  ).toEqual({ bank: [["COP", 15_000]], savings: [["COP", 20_000]], usd: [["USD", 10]] })
})

test("una compra en otra moneda queda aparte en el saldo, sin convertir", () => {
  expect(
    sumsOf([bank], [movement({ account_id: "bank", amount: 12, currency: "USD" })]).bank,
  ).toEqual([
    ["COP", 100_000],
    ["USD", -12],
  ])
})

test("un pago sin cuenta elegida es de la Cuenta que tiene esa tarjeta", () => {
  const paid = movement({ card: "1234", amount: 1000 })
  expect(sumsOf([bank], [paid]).bank).toEqual([["COP", 99_000]])
  expect(matching([paid, movement({ card: "9999" })], [bank], { account: "bank" })).toEqual([paid])
})

test("el resumen separa monedas y no cuenta las transferencias", () => {
  expect(
    summary([
      movement({ amount: 10, category: "Comida" }),
      movement({ amount: 30, category: "Casa" }),
      movement({ amount: 5, category: "Comida" }),
      movement({ amount: 7 }),
      movement({ amount: 100, type: "income" }),
      movement({ amount: 999, type: "transfer", account_id: "a", to_account_id: "b" }),
      movement({ amount: 3, currency: "USD" }),
    ]),
  ).toEqual([
    {
      currency: "COP",
      spent: 52,
      income: 100,
      categories: [
        { category: "Casa", amount: 30 },
        { category: "Comida", amount: 15 },
        { category: null, amount: 7 },
      ],
    },
    { currency: "USD", spent: 3, income: 0, categories: [{ category: null, amount: 3 }] },
  ])
})

test("la categoría de un comercio es la última que se le puso", () => {
  const past = [
    movement({ description: "Éxito", category: "Casa", day: "2026-12-01" }),
    movement({ description: "éxito ", category: "Mercado", day: "2026-12-20" }),
    movement({ description: "Éxito", day: "2026-12-25" }),
  ]
  expect(usualCategory("ÉXITO", past)).toBe("Mercado")
  expect(usualCategory("Otro", past)).toBeNull()
  expect(categories([...past, movement({ category: "Casa" })])).toEqual(["Casa", "Mercado"])
})

test("totalByCurrency consolida por moneda, incomeCategories y topMerchants agrupan correctamente", () => {
  const rows = balances(
    [bank, savings, dollars],
    [movement({ account_id: "savings", type: "income", amount: 50_000 })],
  )
  expect(totalByCurrency(rows)).toEqual([
    ["COP", 150_000],
    ["USD", 0],
  ])

  const list = [
    movement({ type: "income", amount: 5_000_000, category: "Sueldo" }),
    movement({ type: "income", amount: 500_000, category: "Freelance" }),
    movement({ type: "expense", amount: 40_000, description: "Carulla", category: "Mercado" }),
    movement({ type: "expense", amount: 60_000, description: "carulla ", category: "Mercado" }),
    movement({ type: "expense", amount: 20_000, description: "Uber", category: "Transporte" }),
  ]
  expect(incomeCategories(list, "COP")).toEqual([
    { category: "Sueldo", amount: 5_000_000 },
    { category: "Freelance", amount: 500_000 },
  ])
  expect(topMerchants(list, "COP")).toEqual([
    { name: "Carulla", amount: 100_000, count: 2, category: "Mercado" },
    { name: "Uber", amount: 20_000, count: 1, category: "Transporte" },
  ])
  expect(impliedRate(800_000, "COP", 200, "USD")?.replace(/\s/gu, " ")).toBe("1 USD ≈ $4.000")
  expect(impliedRate(100, "COP", 100, "COP")).toBeNull()
  expect(projectedBalance(rows, "bank", "COP", "expense", 25_000, null)).toEqual({
    current: 100_000,
    next: 75_000,
  })
})
