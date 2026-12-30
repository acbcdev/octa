import { importTool, planImport, type ImportDeps } from "@/investments/import"
import { readXtb } from "@/investments/xtb"
import { workbook, xtbExport, zip } from "@/test/xtb"

const ABC = { ticker: "ABC.US", name: "Abecé & Co" }
const BUY = {
  ...ABC,
  type: "Stock purchase",
  time: "2025-02-11T15:30:00Z",
  amount: -25,
  comment: "OPEN BUY ABC.US 0.25 @ 100.00",
}
const SELL = {
  ...ABC,
  type: "Stocks/ETF sale",
  time: "2025-03-04T20:59:59.500Z",
  amount: 24.2,
  comment: "CLOSE BUY 0.2 @ 121.00",
}
const DIVIDEND = { ...ABC, type: "Dividend", time: "2025-02-20T09:00:00.120Z", amount: 0.8 }
const TAX = { ...ABC, type: "Withholding tax", time: "2025-02-20T09:00:00.345Z", amount: -0.24 }
const DEPOSIT = {
  type: "Deposit",
  time: "2025-02-10T12:00:00Z",
  amount: 100,
  comment: "Pago 99887766 de Fulano",
}
const WITHDRAWAL = {
  type: "Withdrawal",
  time: "2025-03-10T12:00:00Z",
  amount: -40,
  comment: "Cuenta 11223344",
}

const COMMON = { instrument: "stock", symbol: "ABC.US", name: "Abecé & Co", currency: "USD" }

test("cada Operación sale con el día, la cantidad, el precio y la moneda del archivo", async () => {
  const { rows, skipped } = await readXtb(xtbExport([SELL, DIVIDEND, BUY]))
  expect(rows).toEqual([
    { ...COMMON, type: "sell", day: "2025-03-04", quantity: 0.2, price: 121 },
    { ...COMMON, type: "dividend", day: "2025-02-20", amount: 0.8 },
    { ...COMMON, type: "buy", day: "2025-02-11", quantity: 0.25, price: 100 },
  ])
  expect(skipped).toEqual([])
})

test("lee igual un archivo con los textos dentro de cada celda", async () => {
  expect(await readXtb(xtbExport([BUY, SELL], { inline: true }))).toEqual(
    await readXtb(xtbExport([BUY, SELL])),
  )
})

describe("retención", () => {
  test("es la comisión de su dividendo; un dividendo sin retención entra sin comisión", async () => {
    const other = { ticker: "XYZ.US", name: "Equis" }
    const { rows, skipped } = await readXtb(
      xtbExport([
        // La retención de otra acción a la misma hora no se mezcla.
        { ...TAX, ...other, amount: -9 },
        TAX,
        DIVIDEND,
        { ...DIVIDEND, ...other, amount: 30 },
        { ...DIVIDEND, time: "2025-05-20T09:00:00Z", amount: 0.9 },
      ]),
    )
    expect(rows).toMatchObject([
      { symbol: "ABC.US", day: "2025-02-20", amount: 0.8, fee: 0.24, fee_currency: "USD" },
      { symbol: "XYZ.US", day: "2025-02-20", amount: 30, fee: 9, fee_currency: "USD" },
      { symbol: "ABC.US", day: "2025-05-20", amount: 0.9 },
    ])
    expect(rows[2].fee).toBeUndefined()
    expect(skipped).toEqual([])
  })

  test("dos dividendos juntos de la misma acción no comparten retención", async () => {
    const later = (ms: number) => `2025-02-20T09:00:00.${ms}Z`
    const { rows } = await readXtb(
      xtbExport([
        { ...TAX, time: later(400), amount: -3 },
        { ...DIVIDEND, time: later(300), amount: 10 },
        { ...TAX, time: later(200), amount: -0.24 },
        { ...DIVIDEND, time: later(100), amount: 0.8 },
      ]),
    )
    expect(rows).toMatchObject([
      { amount: 10, fee: 3 },
      { amount: 0.8, fee: 0.24 },
    ])
  })

  test("sin un dividendo que la reciba, se muestra como no importada", async () => {
    const etf = { ticker: "VOO.US", category: "ETF" }
    const { rows, skipped } = await readXtb(
      xtbExport([
        DIVIDEND,
        { ...TAX, time: "2025-06-01T09:00:00Z" },
        // Una devolución no es una comisión.
        { ...TAX, amount: 0.24 },
        { ...DIVIDEND, ...etf },
        { ...TAX, ...etf },
      ]),
    )
    expect(rows).toHaveLength(1)
    expect(rows[0].fee).toBeUndefined()
    expect(skipped.map((s) => [s.type, s.symbol, s.reason])).toEqual([
      ["Retención", "ABC.US", "sin un dividendo importado"],
      ["Retención", "ABC.US", "sin un dividendo importado"],
      ["Dividendo", "VOO.US", expect.stringContaining("ETF no se importa")],
      ["Retención", "VOO.US", "sin un dividendo importado"],
    ])
  })
})

test("una orden ejecutada en partes suma la cantidad total", async () => {
  const { rows } = await readXtb(
    xtbExport([
      { ...BUY, amount: -100, comment: "OPEN BUY ABC.US 1/1.45 @ 100.00" },
      { ...BUY, amount: -45.23, comment: "OPEN BUY 0.45/1.45 @ 100.50" },
    ]),
  )
  expect(rows.map((r) => [r.quantity, r.price])).toEqual([
    [1, 100],
    [0.45, 100.5],
  ])
  expect(rows.reduce((sum, r) => sum + r.quantity!, 0)).toBeCloseTo(1.45, 8)
})

test("depósitos y retiros se importan sin guardar el comentario de pago", async () => {
  const { rows, skipped } = await readXtb(xtbExport([DEPOSIT, WITHDRAWAL]))
  expect(rows).toEqual([
    { type: "deposit", day: "2025-02-10", currency: "USD", amount: 100 },
    { type: "withdrawal", day: "2025-03-10", currency: "USD", amount: 40 },
  ])
  expect(skipped).toEqual([])
  expect(JSON.stringify({ rows, skipped })).not.toContain("99887766")
  expect(JSON.stringify({ rows, skipped })).not.toContain("11223344")
})

test("lo que no se importa sale con su motivo", async () => {
  const { rows, skipped } = await readXtb(
    xtbExport([
      { ...BUY, ticker: "VOO.US", category: "ETF" },
      { ...BUY, category: "CFD" },
      { ...BUY, category: "BOND" },
      { ...BUY, ticker: "SAP.DE" },
      { ...BUY, comment: "OPEN BUY" },
      { ...DIVIDEND, type: "Free funds interest" },
      BUY,
    ]),
  )
  expect(rows).toHaveLength(1)
  expect(skipped).toEqual([
    { type: "Compra", symbol: "VOO.US", day: "2025-02-11", reason: expect.stringMatching(/^ETF/) },
    { type: "Compra", symbol: "ABC.US", day: "2025-02-11", reason: expect.stringMatching(/^CFD/) },
    { type: "Compra", symbol: "ABC.US", day: "2025-02-11", reason: "BOND no se importa" },
    { type: "Compra", symbol: "SAP.DE", day: "2025-02-11", reason: expect.stringMatching(/\.US/) },
    { type: "Compra", symbol: "ABC.US", day: "2025-02-11", reason: "sin cantidad y precio" },
    {
      type: "Free funds interest",
      symbol: "ABC.US",
      day: "2025-02-20",
      reason: "no es compra, venta, dividendo, depósito ni retiro",
    },
  ])
})

test("un archivo que no es un export de XTB se rechaza", async () => {
  const bomb = `<workbook>${" ".repeat(21_000_000)}</workbook>`
  const dtd = `<!DOCTYPE x [<!ENTITY a "b">]><workbook><sheet name="&a;"/></workbook>`
  for (const file of [
    new File([], "vacio.xlsx"),
    new File(["Type,Ticker\nStock purchase,ABC.US"], "export.csv"),
    workbook({ Hoja1: [["Type"]] }),
    workbook({ "Cash Operations": [["Fecha", "Monto"]] }),
    new File([(await xtbExport([BUY]).arrayBuffer()).slice(0, 900)], "cortado.xlsx"),
    new File([zip({ "xl/workbook.xml": bomb })], "bomba.xlsx"),
    new File([zip({ "xl/workbook.xml": dtd })], "dtd.xlsx"),
  ])
    await expect(readXtb(file), file.name).rejects.toThrow("No es un export de XTB.")
})

describe("cuenta en otra moneda", () => {
  test("se rechaza por la moneda que dice el archivo, aunque sólo traiga dividendos", async () => {
    await expect(readXtb(xtbExport([DIVIDEND, TAX], { currency: "EUR" }))).rejects.toThrow(
      "La cuenta está en EUR: sólo se importan cuentas de XTB en USD.",
    )
  })

  test("si el archivo no la dice, se rechaza porque el monto no da cantidad × precio", async () => {
    const converted = [BUY, { ...BUY, amount: -23.1 }]
    await expect(readXtb(xtbExport(converted, { currency: null }))).rejects.toThrow(
      "Sólo se importan cuentas de XTB en USD: el monto de una compra de ABC.US no coincide con cantidad × precio.",
    )
    expect((await readXtb(xtbExport([BUY], { currency: null }))).rows).toHaveLength(1)
  })
})

test("el archivo y el MCP arman la misma clave de Importación", async () => {
  const deps = (saved: string[]): ImportDeps => ({
    rateOn: async () => 4000,
    save: async (batch) => {
      saved.push(...batch.map((op) => op.import_key))
      return []
    },
  })
  const { rows } = await readXtb(xtbExport([BUY, BUY, SELL, TAX, DIVIDEND, DEPOSIT]))
  const batch = await planImport("xtb", rows, async () => 4000)

  // Lo que un cliente del MCP arma al leer el mismo archivo.
  const viaMcp: string[] = []
  const stock = { instrument: "stock", symbol: "ABC.US", currency: "USD" }
  const buy = { ...stock, type: "buy", day: "2025-02-11", quantity: 0.25, price: 100 }
  await importTool.run(
    {
      broker: "xtb",
      operations: [
        buy,
        buy,
        { ...stock, type: "sell", day: "2025-03-04", quantity: 0.2, price: 121 },
        {
          ...stock,
          type: "dividend",
          day: "2025-02-20",
          amount: 0.8,
          fee: 0.24,
          fee_currency: "USD",
        },
        { type: "deposit", day: "2025-02-10", amount: 100, currency: "USD" },
      ],
    },
    deps(viaMcp),
  )
  expect(batch.map((op) => op.import_key)).toEqual(viaMcp)
  expect(viaMcp).toEqual([
    "xtb|2025-02-11|ABC|buy|0.25000000|25.00|1",
    "xtb|2025-02-11|ABC|buy|0.25000000|25.00|2",
    "xtb|2025-03-04|ABC|sell|0.20000000|24.20|1",
    "xtb|2025-02-20|ABC|dividend||0.80|1",
    "xtb|2025-02-10||deposit||100.00|1",
  ])
})
