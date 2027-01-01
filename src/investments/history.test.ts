import { costHistory, trades } from "@/investments/history"
import { portfolio } from "@/investments/portfolio"
import { asset, buy, deposit, dividend, sell } from "@/test/investments"

const TRM = 4100

test("el último punto del costo es el costo del total, en las dos monedas", () => {
  const assets = [
    asset({ id: "a", price: 50, splits: [{ day: "2026-02-15", ratio: 4 }] }),
    asset({ id: "b", symbol: "MSFT", name: "Microsoft", price: 300 }),
    asset({ id: "x", symbol: "INTC", name: "Intel" }),
  ]
  const data = portfolio(
    assets,
    [
      deposit(5000, { day: "2026-01-01", rate: 3900 }),
      deposit(1000, { day: "2026-02-10", rate: 4300 }),
      buy("a", 10, 100, { day: "2026-01-05", fee: 2 }),
      buy("b", 2, 250, { day: "2026-02-20", rate: 4050 }),
      buy("b", 1, 1_000_000, { day: "2026-02-21", currency: "COP", rate: 4000 }),
      sell("a", 8, 60, { day: "2026-03-01" }),
      dividend("a", 5, { day: "2026-03-02" }),
      // Sin precio: el total no lo suma, el gráfico tampoco.
      buy("x", 3, 20, { day: "2026-01-02" }),
    ],
    TRM,
  )

  const points = costHistory(data)
  expect(points[0].day).toBe("2026-01-05")
  expect(points.at(-1)!.cost.usd).toBeCloseTo(data.total.cost.usd, 6)
  expect(points.at(-1)!.cost.cop).toBeCloseTo(data.total.cost.cop, 2)
})

test("el costo sube con cada compra y baja con cada venta, un punto por día", () => {
  const { holdings, cashFlows, total } = portfolio(
    [asset({ id: "a", price: 30 }), asset({ id: "b", symbol: "MSFT", price: 30 })],
    [
      buy("a", 10, 10, { day: "2026-01-01" }),
      buy("b", 1, 50, { day: "2026-01-01" }),
      sell("a", 5, 20, { day: "2026-02-01" }),
    ],
    TRM,
  )
  expect(costHistory({ holdings, cashFlows, total }).map((p) => [p.day, p.cost.usd])).toEqual([
    ["2026-01-01", 150],
    ["2026-02-01", 100],
  ])
})

test("sin ningún precio el costo se dibuja igual; un historial incompleto queda afuera", () => {
  const data = portfolio(
    [asset({ id: "a" }), asset({ id: "b", symbol: "MSFT" })],
    [buy("a", 1, 10), sell("b", 1, 10)],
    null,
  )
  expect(costHistory(data).map((p) => p.cost.usd)).toEqual([10])
})

test("compras y ventas en dólares y en acciones de hoy, sin dividendos", () => {
  const rows = trades(
    [
      sell("a", 4, 60, { day: "2026-03-01" }),
      buy("a", 1, 400_000, { day: "2026-01-01", currency: "COP", rate: 4000 }),
      dividend("a", 5),
    ],
    [{ day: "2026-02-01", ratio: 4 }],
  )
  expect(rows.map(({ type, quantity, price }) => [type, quantity, price])).toEqual([
    ["buy", 4, 25],
    ["sell", 4, 60],
  ])
})
