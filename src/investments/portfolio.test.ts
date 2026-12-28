import { portfolio } from "@/investments/portfolio"
import { asset, buy, sell } from "@/test/investments"

const names = (holdings: { asset: { name: string } }[]) => holdings.map((h) => h.asset.name)

test("separa lo que se tiene, lo vendido y lo que se sigue sin haber comprado", () => {
  const apple = asset({ id: "a", name: "Apple" })
  const intel = asset({ id: "i", name: "Intel", symbol: "INTC" })
  const costco = asset({ id: "c", name: "Costco", symbol: "COST" })
  const { holdings, watched } = portfolio(
    [intel, costco, apple],
    [buy("i", 2, 20), sell("i", 2, 45), buy("a", 8, 200)],
    null,
  )
  expect(names(holdings)).toEqual(["Apple", "Intel"])
  expect(watched.map((a) => a.name)).toEqual(["Costco"])
})

test("las Operaciones de un Activo borrado no cuentan", () => {
  // El soft delete del Activo no borra sus Operaciones: el Snapshot las sigue trayendo.
  const { holdings, total } = portfolio(
    [asset({ id: "a" })],
    [buy("a", 1, 100), buy("borrado", 5, 999)],
    null,
  )
  expect(holdings).toHaveLength(1)
  expect(total.cost.usd).toBe(100)
})

test("sin precio no hay valor ni ganancia, nunca cero, pero el costo suma", () => {
  const { total } = portfolio(
    [asset({ id: "a" }), asset({ id: "k", symbol: "KO" })],
    [buy("a", 1, 100), buy("k", 2, 50)],
    null,
  )
  expect(total).toMatchObject({ value: null, unrealized: null, total: null, open: true })
  expect(total.cost.usd).toBe(200)
})

test("una ganancia ya realizada no tapa que falta el precio de lo que se tiene", () => {
  const { total, excluded } = portfolio(
    [asset({ id: "a" }), asset({ id: "i", name: "Intel", symbol: "INTC" })],
    [buy("a", 1, 100), buy("i", 1, 20), sell("i", 1, 45)],
    null,
  )
  expect(total).toMatchObject({ value: null, total: null })
  expect(total.realized.usd).toBeCloseTo(25)
  expect(excluded).toEqual([])
})

test("con todo vendido la ganancia se conoce sin precio", () => {
  const { total } = portfolio([asset({ id: "a" })], [buy("a", 1, 20), sell("a", 1, 45)], null)
  expect(total.open).toBe(false)
  expect(total.total?.usd).toBeCloseTo(25)
})

test("seguir Activos sin Operaciones no es una ganancia de cero", () => {
  const { total } = portfolio([asset({ id: "a" })], [], null)
  expect(total).toMatchObject({ value: null, total: null })
})

test("el total es la suma de sus filas y nombra las que deja afuera", () => {
  const priced = (id: string, name: string, price: number | null) =>
    asset({ id, name, symbol: name, price })
  const { total, excluded } = portfolio(
    [
      priced("a", "Apple", 110),
      priced("k", "Coca-Cola", 110),
      priced("g", "Alphabet", 300),
      priced("m", "Microsoft", null),
    ],
    [buy("a", 10, 100), buy("k", 10, 100), sell("g", 1, 300), buy("m", 1, 500)],
    3700,
  )
  // El ejemplo del spec (US$1.000 a 4.000, sube 10%, dólar a 3.700 → +70.000 COP), dos veces.
  expect(total.total?.cop).toBeCloseTo(140_000)
  expect(total.total?.asset).toBeCloseTo(740_000)
  expect(total.total?.dollar).toBeCloseTo(-600_000)
  expect(total.value).toEqual({ usd: 2200, cop: 8_140_000 })
  // Ganancia sobre lo invertido.
  expect(total.bought).toEqual({ usd: 2000, cop: 8_000_000 })
  expect(excluded).toEqual(["Alphabet", "Microsoft"])
})
