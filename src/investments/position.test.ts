import { position, type Market } from "@/investments/position"
import type { Operation } from "@/core/types/database"

let n = 0
const base = (day: string, rate: number) => ({
  id: String(n++),
  user_id: "u",
  asset_id: "a",
  day,
  rate,
  currency: "USD" as const,
  fee: 0,
  reason: null,
  import_key: null,
  deleted_at: null,
  created_at: day,
})
const trade = (type: "buy" | "sell", day: string, quantity: number, price: number, rate = 4000) =>
  ({ ...base(day, rate), type, quantity, price, amount: null }) satisfies Operation
const dividend = (day: string, amount: number, rate = 4000) =>
  ({
    ...base(day, rate),
    type: "dividend" as const,
    quantity: null,
    price: null,
    amount,
  }) satisfies Operation

const market = (over: Partial<Market> = {}): Market => ({
  price: 100,
  trm: 4000,
  splits: [],
  ...over,
})
function complete(ops: Operation[], over?: Partial<Market>) {
  const p = position(ops, market(over))
  if (p.incomplete) throw new Error("historial incompleto")
  return p
}

test("costo promedio: 10 a 100 y 10 a 200, venta de 5 a 180 → US$150 realizados", () => {
  const p = complete([
    trade("buy", "2026-01-01", 10, 100),
    trade("buy", "2026-01-02", 10, 200),
    trade("sell", "2026-01-03", 5, 180),
  ])
  expect(p.realized.usd).toBeCloseTo(150)
  expect(p.quantity).toBe(15)
  // La venta no cambia el costo promedio restante.
  expect(p.cost.usd / p.quantity).toBeCloseTo(150)
})

test("en pesos: +370.000 del Activo y −300.000 del dólar dan +70.000", () => {
  const { unrealized } = complete([trade("buy", "2026-01-01", 10, 100)], { price: 110, trm: 3700 })
  expect(unrealized?.cop).toBeCloseTo(70_000)
  expect(unrealized?.asset).toBeCloseTo(370_000)
  expect(unrealized?.dollar).toBeCloseTo(-300_000)
})

test("una venta también separa lo que vino del dólar", () => {
  const { realized } = complete([
    trade("buy", "2026-01-01", 10, 100, 4000),
    trade("sell", "2026-02-01", 10, 110, 3700),
  ])
  expect(realized.asset).toBeCloseTo(370_000)
  expect(realized.dollar).toBeCloseTo(-300_000)
  expect(realized.cop).toBeCloseTo(70_000)
})

test("un split 4:1 multiplica la cantidad previa y deja igual el costo", () => {
  const ops = [trade("buy", "2020-01-01", 10, 400), trade("buy", "2020-08-31", 10, 100)]
  const p = complete(ops, { splits: [{ day: "2020-08-31", ratio: 4 }] })
  // La compra del día del split ya viene en unidades nuevas.
  expect(p.quantity).toBe(50)
  expect(p.cost.usd).toBe(5000)
  expect(ops[0].quantity).toBe(10)
})

test("los splits anteriores a una Operación no la cambian", () => {
  // `assets.splits` trae toda la historia, también la anterior a la primera compra.
  const ops = [trade("buy", "2024-01-02", 10, 100), trade("sell", "2024-06-03", 4, 150)]
  const splits = [
    { day: "2016-06-09", ratio: 7 },
    { day: "2020-08-31", ratio: 4 },
  ]
  expect(complete(ops, { splits })).toEqual(complete(ops))
  expect(complete(ops, { splits }).quantity).toBe(6)
})

test("vender más de lo comprado es historial incompleto", () => {
  const ops = [trade("buy", "2026-01-01", 1, 100), trade("sell", "2026-01-02", 2, 100)]
  expect(position(ops, market())).toEqual({ incomplete: true })
})

test("comprar y vender el mismo día no es historial incompleto", () => {
  const p = complete([trade("sell", "2026-01-01", 1, 110), trade("buy", "2026-01-01", 1, 100)])
  expect(p.quantity).toBe(0)
  expect(p.realized.usd).toBeCloseTo(10)
})

test("las comisiones suben el costo, bajan la venta y bajan el dividendo", () => {
  const p = complete([
    { ...trade("buy", "2026-01-01", 1, 100), fee: 2 },
    { ...trade("sell", "2026-01-02", 1, 110), fee: 3 },
    { ...dividend("2026-01-03", 5), fee: 1 },
  ])
  expect(p.realized.usd).toBeCloseTo(5)
  expect(p.dividends.usd).toBeCloseTo(4)
  expect(p.total?.usd).toBeCloseTo(9)
})

test("una compra en COP pasa a USD con su Tasa de compra", () => {
  const p = complete([{ ...trade("buy", "2026-01-01", 2, 400_000), currency: "COP" }])
  expect(p.cost).toEqual({ usd: 200, cop: 800_000 })
})

test("sin precio o sin TRM no hay valor ni ganancia, pero sí costo", () => {
  const ops = [trade("buy", "2026-01-01", 1, 100)]
  for (const missing of [{ price: null }, { trm: null }]) {
    const p = complete(ops, missing)
    expect(p).toMatchObject({ value: null, unrealized: null, total: null, quantity: 1 })
    expect(p.cost.usd).toBe(100)
  }
})

test("una posición cerrada conoce su ganancia aunque no haya precio, sin polvo de decimales", () => {
  const p = complete(
    [
      trade("buy", "2026-01-01", 0.1, 100),
      trade("buy", "2026-01-02", 0.2, 100),
      trade("sell", "2026-01-03", 0.3, 200),
    ],
    { price: null, trm: null },
  )
  expect(p.quantity).toBe(0)
  expect(p.cost).toEqual({ usd: 0, cop: 0 })
  expect(p.total?.usd).toBeCloseTo(30)
})

// Con millones de unidades el error de sumar decimales pasa de una milmillonésima.
test.each([
  { bought: [12000004.11, 7000006.33], sold: [19000010.44] },
  { bought: [12000008.22, 7000012.66], sold: [19000020.88] },
  // El error de la suma grande queda en el resto chico, y se ve al vender el último pedazo.
  { bought: [12000004.11, 7000006.33], sold: [19000010, 0.44] },
])("vender $sold de $bought cierra la posición", ({ bought, sold }) => {
  const p = complete([
    ...bought.map((quantity) => trade("buy", "2026-01-01", quantity, 1)),
    ...sold.map((quantity, i) => trade("sell", `2026-02-0${i + 1}`, quantity, 1)),
  ])
  expect(p.quantity).toBe(0)
  expect(p.cost).toEqual({ usd: 0, cop: 0 })
})

test("una unidad que sobra entre millones no es ruido", () => {
  const p = complete([
    trade("buy", "2026-01-01", 19_000_000, 1),
    trade("sell", "2026-01-02", 18_999_999.99999, 1),
  ])
  expect(p.quantity).toBeCloseTo(0.00001, 6)
})
