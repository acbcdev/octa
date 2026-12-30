import { portfolio } from "@/investments/portfolio"
import { asset, buy, deposit, dividend, sell, withdrawal } from "@/test/investments"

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

test("depósitos y retiros calculan Depositado y Efectivo libre, y sin ellos quedan null", () => {
  const a = asset({ id: "a", price: 110 })
  const withoutCash = portfolio([a], [buy("a", 1, 100)], 4000)
  expect(withoutCash.total.deposited).toBeNull()
  expect(withoutCash.total.cash).toBeNull()

  const { total, cashFlows } = portfolio(
    [a],
    [
      deposit(1000, { day: "2026-01-01", rate: 4000 }),
      withdrawal(100, { day: "2026-01-02", rate: 4200 }),
      buy("a", 5, 100, { day: "2026-01-03", rate: 4000 }),
      sell("a", 2, 120, { day: "2026-01-04", rate: 4100 }),
      dividend("a", 10, { day: "2026-01-05", rate: 4100 }),
      buy("a", 6, 105, { day: "2026-01-06", rate: 4100 }),
    ],
    3500,
  )
  expect(cashFlows).toHaveLength(2)
  // Depositado neto: 1000 - 100 = 900 USD; 4.000.000 - 420.000 = 3.580.000 COP.
  expect(total.deposited).toEqual({ usd: 900, cop: 3_580_000 })
  // Costo abierto (9 acciones): 3×100 + 6×105 = 930 > 900 depositados (por reinversión).
  expect(total.cost.usd).toBeCloseTo(930)
  // Efectivo: 1000 - 100 - 500 + 240 + 10 - 630 = 20 USD → 70.000 COP a TRM 3500.
  expect(total.cash?.usd).toBeCloseTo(20)
  expect(total.cash?.cop).toBeCloseTo(70_000)
})

test("con depósitos, las compras en dólares usan la tasa promedio depositada", () => {
  const { holdings } = portfolio(
    [asset({ id: "a", price: 100 })],
    [
      deposit(100, { day: "2026-01-01", rate: 4000 }),
      deposit(300, { day: "2026-01-02", rate: 4400 }),
      deposit(100, { day: "2026-03-01", rate: 9000 }),
      buy("a", 1, 100, { day: "2026-02-01", rate: 5000 }),
    ],
    4000,
  )
  const p = holdings[0].position
  expect(!p.incomplete && p.cost.cop).toBe(430_000)
})

test("por broker: las partes suman el total y la venta a mano descuenta de quien compró", () => {
  const { brokers, total } = portfolio(
    [asset({ id: "a", price: 30 })],
    [
      buy("a", 2, 10, { day: "2026-01-01", import_key: "xtb|1" }),
      buy("a", 1, 20, { day: "2026-02-01", import_key: "arq|1" }),
      sell("a", 2.5, 25, { day: "2026-03-01" }),
    ],
    4000,
  )
  expect(brokers.map((b) => b.name)).toEqual(["ARQ", "XTB"])
  const quantities = brokers.map(({ holdings: [{ position }] }) =>
    position.incomplete ? null : position.quantity,
  )
  expect(quantities).toEqual([0.5, 0])
  expect(brokers.reduce((sum, b) => sum + b.total.total!.cop, 0)).toBe(total.total!.cop)
})

test("por broker: lo cargado a mano sin venta queda en A mano", () => {
  const { brokers } = portfolio([asset({ id: "a", price: 30 })], [buy("a", 1, 10)], 4000)
  expect(brokers.map((b) => b.name)).toEqual(["A mano"])
})
