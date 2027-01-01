import type { Company } from "@/core/types/database"
import { appraise } from "@/investments/valuation"
import { company } from "@/test/investments"

const at = (price: number | null, data = company([1, 2, 3, 4, 5, 6, 7])) =>
  appraise({ price, splits: [], company: data })!

test("los dos lados de cada método usan el promedio de 3 años", () => {
  // Caja libre = EPS + 1: sus promedios de 3 años son 3, 4, 5, 6 y 7.
  const data = company([1, 2, 3, 4, 5, 6, 7], (y) => ({ cfo: y.cfo! + 100 }))

  // Ganancias: los cierres son 10 veces el promedio, y el último promedio es 6. Con la EPS de un solo
  // año en alguno de los lados daría 70 o 48.
  // Caja libre: cierre ÷ promedio = 20/3, 30/4, 40/5, 50/6, 60/7; la mediana es 8 y el promedio 7.
  expect(at(100, data)).toMatchObject({ earnings: 60, cashFlow: 56, fair: 58 })
})

test("con menos de 5 años de datos no es calculable", () => {
  expect(at(100, company([1, 2, 3, 4]))).toMatchObject({
    earnings: null,
    cashFlow: null,
    fair: null,
  })
  expect(at(100, company([1, 2, 3, 4, 5])).fair).toBe(40)
  // Se cuentan los años de cada método: sin capex en uno, la caja libre tiene 4.
  const data = company([1, 2, 3, 4, 5], (_, i) => (i === 0 ? { capex: null } : {}))
  expect(at(100, data)).toMatchObject({ earnings: 40, cashFlow: null, fair: null })
})

test("con un promedio de 3 años en cero o negativo no es calculable", () => {
  for (const eps of [
    [5, 5, 5, 5, 2, -1, -1],
    [5, 5, 5, 5, 1, -3, -3],
  ])
    expect(at(100, company(eps))).toMatchObject({ earnings: null, cashFlow: null, fair: null })
})

test("el promedio de 3 años no salta un año que falta", () => {
  const data = company([1, 2, 3, 4, 5, 6, 7])
  // Sin el año 2023, los tres últimos ya no son tres años seguidos.
  data.years.splice(4, 1)

  expect(at(100, data)).toMatchObject({ earnings: null, cashFlow: null })
})

test("un banco o una aseguradora usa solo ganancias", () => {
  const sinCapex = (sic: string) => company([1, 2, 3, 4, 5], () => ({ capex: null }), sic)

  for (const sic of ["6020", "6199", "6211", "6300", "6399"]) {
    const bank = at(100, sinCapex(sic))
    expect([sic, bank.earnings, bank.fair, "cashFlow" in bank]).toEqual([sic, 40, 40, false])
  }
  for (const sic of ["6200", "6400", "7389"])
    expect([sic, at(100, sinCapex(sic)).fair]).toEqual([sic, null])
})

test("en los límites de 0,8 y 1,2 del Valor razonable es Barata y Cara", () => {
  // Ganancias y caja libre dan 60.
  const verdict = (price: number) => at(price).margin?.verdict
  expect([48, 48.01, 60, 71.99, 72].map(verdict)).toEqual([
    "Barata",
    "Justa",
    "Justa",
    "Justa",
    "Cara",
  ])
  expect(at(75)).toMatchObject({ fair: 60, margin: { ratio: 0.25, verdict: "Cara" } })
  expect(at(75, company([1, 2, 3, 4])).margin).toBeNull()
})

test("sin 10-K, sin resultados todavía o sin precio no hay nada que valorar", () => {
  const data = company([1, 2, 3, 4, 5])
  const value = (price: number | null, of: Company | null) =>
    appraise({ price, splits: [], company: of })
  expect(value(100, null)).toBeNull()
  expect(value(100, { ...data, years: [] })).toBeNull()
  // Los splits llegan con el precio: sin él las cifras por acción podrían estar mal.
  expect(value(null, data)).toBeNull()
})

// Cumple las cinco condiciones: los primeros 3 años promedian 3 y los últimos 4.
const TEN = [3, 3, 3, 3, 3, 3, 3, 4, 4, 4]
const graham = (data = company(TEN), price = 15) =>
  Object.fromEntries(at(price, data).graham.map((c) => [c.id, [c.pass, c.value]]))

test("una empresa que cumple las cinco condiciones de Graham, cada una con su número", () => {
  expect(graham()).toEqual({
    positive: [true, 10],
    growth: [true, expect.closeTo(1 / 3)],
    liquidity: [true, 3],
    dividend: [true, 10],
    // P/E 15 ÷ 4 = 3,75 y P/B 15 ÷ 10 = 1,5.
    multiple: [true, 5.625],
  })
})

test("ganancias positivas: un año malo entre los últimos 10 falla; faltando años, sin dato", () => {
  const positive = (eps: number[]) => graham(company(eps)).positive
  // La pérdida de hace 11 años ya no cuenta.
  expect(positive([-1, ...TEN])).toEqual([true, 10])
  expect(positive([...TEN.slice(0, 9), -1])).toEqual([false, 9])
  expect(positive(TEN.slice(1))).toEqual([null, null])
  expect(positive([3, 3, -1, 3, 3])).toEqual([false, 4])
  // Y dice sobre cuántos años contó.
  expect(at(15, company([3, 3, -1, 3, 3])).graham[0].of).toBe(5)
  expect(at(15, company(TEN)).graham[0].of).toBe(10)
})

test("crecimiento: el promedio de los últimos 3 años contra el de hace 10", () => {
  const growth = (eps: number[]) => graham(company(eps)).growth
  expect(growth([...TEN.slice(0, 9), 3.97])[0]).toBe(false)
  // Partiendo de pérdidas no hay porcentaje que mostrar.
  expect(growth([-3, -3, -3, ...TEN.slice(3)])).toEqual([false, null])
  expect(growth(TEN.slice(1))).toEqual([null, null])
})

test("activos corrientes de al menos el doble que los pasivos, y sin balance no es una falla", () => {
  const liquidity = (assetsCurrent: number | null) =>
    graham(company(TEN, () => ({ assetsCurrent }))).liquidity
  expect(liquidity(200)).toEqual([true, 2])
  expect(liquidity(199)).toEqual([false, 1.99])
  expect(liquidity(null)).toEqual([null, null])
})

test("no pagar dividendos es una falla, no un dato que falta", () => {
  const data = company(TEN, () => ({ paysDividend: false, dividend: null }))
  expect(graham(data).dividend).toEqual([false, 0])
})

test("dividendos: un año sin pagar entre los últimos 10 falla; faltando años, sin dato", () => {
  const skip = (year: number) => (y: { end: string }) =>
    y.end.startsWith(`${year}`) ? { paysDividend: false, dividend: null } : {}
  const dividend = (eps: number[], year: number) => graham(company(eps, skip(year))).dividend
  // Hoy paga, pero en 2020 no.
  expect(dividend(TEN, 2020)).toEqual([false, 9])
  // El de hace 11 años ya no cuenta.
  expect(dividend([3, ...TEN], 2015)).toEqual([true, 10])
  expect(dividend(TEN.slice(1), 1900)).toEqual([null, null])
  expect(at(15, company(TEN)).graham[3].yield).toBeCloseTo(1 / 15)
})

test("si cada método da una etiqueta distinta, no hay etiqueta", () => {
  // Con la caja libre creciendo más rápido que las ganancias, los métodos se separan.
  const flat = company([4, 4, 4, 4, 4, 4, 4, 4, 4, 4], (_, i) => (i < 7 ? {} : { cfo: 900 }))
  expect(at(70, flat)).toMatchObject({ earnings: 40, cashFlow: 80, fair: 60 })
  // 70 es cara por ganancias y justa por caja libre; 45 es justa y barata.
  expect(at(70, flat).margin).toMatchObject({ verdict: null })
  expect(at(45, flat).margin).toMatchObject({ verdict: null })
  expect(at(30, flat).margin).toMatchObject({ verdict: "Barata" })
  expect(at(100, flat).margin).toMatchObject({ verdict: "Cara" })
})

test("P/E × P/B hasta 22,5; con pérdidas o patrimonio negativo falla", () => {
  // Con una EPS de 1 y un valor en libros de 10: 15 × 1,5 = 22,5.
  const flat = company(Array(10).fill(1))
  expect(graham(flat, 15).multiple).toEqual([true, 22.5])
  expect(graham(flat, 15.01).multiple[0]).toBe(false)

  const losses = company(Array(10).fill(-1), () => ({ equity: 1000 }))
  const negative = company(Array(10).fill(1), () => ({ equity: -1000 }))
  // Dos negativos darían un producto que pasa.
  const both = company(Array(10).fill(-1), () => ({ equity: -1000 }))
  for (const data of [losses, negative, both]) expect(graham(data).multiple).toEqual([false, null])

  expect(graham(company(TEN, () => ({ equity: null }))).multiple).toEqual([null, null])
})
