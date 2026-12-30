import {
  linesOf,
  nextAsk,
  parseCsv,
  parseDay,
  parseNumber,
  planFor,
  readFile,
  rememberPlan,
  setColumn,
  type Plan,
  type Source,
} from "@/investments/broker-file"
import { importKeys, planImport, type ImportRow } from "@/investments/import"
import { workbook, xtbExport } from "@/test/xtb"

beforeEach(() => localStorage.clear())

type TableSource = Extract<Source, { kind: "table" }>
const read = async (text: string, name = "trades.csv") =>
  (await readFile(new File([text], name))) as TableSource

// Contesta cada pregunta con la opción que tiene esa etiqueta.
function answer(source: TableSource, answers: string[], plan = planFor(source)): Plan {
  for (const label of answers) {
    const ask = nextAsk(source, plan)!
    plan = ask.options.find((o) => o.label === label)!.next
  }
  return plan
}

const HEADER = "Trade Date,Symbol,Description,Action,Qty,Price,Commission,Net Amount,Currency"
const TRADES = `${HEADER}
10/02/2026,AAPL,Apple Inc,REINV,0.0013,201.10,0,-0.26,USD
08/11/2026,MSFT,Microsoft Corp,DIV,,,0.11,0.37,USD
08/05/2026,SAP.DE,SAP SE,BUY,0.2,241.80,0.50,-48.86,EUR
07/07/2026,BRK.B,Berkshire Hathaway,SELL,0.1,488.90,0.35,48.54,USD
03/02/2026,,ACH DEPOSIT,DEPOSIT,,,,500.00,USD`

describe("números", () => {
  test.each([
    ["0,123", ".", 0.123],
    ["1.2E-2", ".", 0.012],
    ["1,234.56", ".", 1234.56],
    ["1.234,56", ".", 1234.56],
    ["1,234,567", ".", 1234567],
    ["12,5", ".", 12.5],
    // Ambiguos: los decide el resto del archivo.
    ["1,234", ".", 1234],
    ["1,234", ",", 1.234],
    ["1.234", ".", 1.234],
    ["1.234", ",", 1234],
    ["US$478.20", ".", 478.2],
    ["(57.73)", ".", -57.73],
    ["-57.73", ".", -57.73],
    ["0.005BTC", ".", 0.005],
    ["", ".", undefined],
  ] as const)("%s con decimal %s es %s", (text, decimal, value) => {
    expect(parseNumber(text, decimal)).toBe(value)
  })

  test("un archivo con coma decimal se lee entero con coma decimal", async () => {
    const source = await read(
      "Fecha;Símbolo;Tipo;Cantidad;Precio\n2026-03-04;AAPL;Compra;1,234;201,4\n2026-03-05;AAPL;Compra;2,5;1.201,40",
    )
    expect(linesOf(source, planFor(source)).map((l) => [l.row?.quantity, l.row?.price])).toEqual([
      [1.234, 201.4],
      [2.5, 1201.4],
    ])
  })
})

test.each([
  ["2026-03-04", false, "2026-03-04"],
  ["2026-03-04 15:30:00", false, "2026-03-04"],
  ["03/04/2026", false, "2026-03-04"],
  ["03/04/2026", true, "2026-04-03"],
  ["46085.5", false, "2026-03-04"],
  ["31/02/2026", true, null],
  ["ayer", false, null],
] as const)("la fecha %s (día primero: %s) es %s", (text, dayFirst, day) => {
  expect(parseDay(text, dayFirst)).toBe(day)
})

test("un CSV con comillas, punto y coma o tabulaciones se separa en celdas", () => {
  expect(parseCsv('\uFEFFa,b\r\n"1,5","x\ny"')).toEqual([
    ["a", "b"],
    ["1,5", "x\ny"],
  ])
  expect(parseCsv("a;b\n1,5;2")).toEqual([
    ["a", "b"],
    ["1,5", "2"],
  ])
  expect(parseCsv("a\tb")).toEqual([["a", "b"]])
})

test("pregunta de a uno lo que no puede adivinar, y con eso salen las filas", async () => {
  const source = await read(TRADES)
  let plan = planFor(source)
  const asked = [
    ["¿Qué día es 10/02/2026?", 2, "2 oct 2026"],
    ["¿Qué es REINV?", 1, "Compra"],
    ["¿De qué broker es?", 0, "ARQ"],
  ] as const
  for (const [title, more, label] of asked) {
    const ask = nextAsk(source, plan)!
    expect(ask).toMatchObject({ title, more })
    plan = ask.options.find((o) => o.label.replace(".", "") === label)!.next
  }
  expect(nextAsk(source, plan)).toBeNull()

  const usd = { instrument: "stock", currency: "USD" }
  const lines = linesOf(source, plan)
  expect(lines.flatMap((l) => l.row ?? [])).toMatchObject([
    { ...usd, symbol: "AAPL.US", type: "buy", day: "2026-10-02", quantity: 0.0013, price: 201.1 },
    { ...usd, symbol: "MSFT.US", type: "dividend", day: "2026-08-11", amount: 0.37, fee: 0.11 },
    { ...usd, symbol: "BRK.B.US", type: "sell", day: "2026-07-07", quantity: 0.1, fee: 0.35 },
    { type: "deposit", day: "2026-03-02", amount: 500, currency: "USD" },
  ])
  expect(lines.flatMap((l) => (l.problem ? [[l.symbol, l.problem]] : []))).toEqual([
    ["SAP.DE", "EUR no se importa"],
  ])
})

test("si el encabezado no dice cuál es el precio, ofrece sólo las columnas que podrían serlo", async () => {
  const source = await read(
    "Date,Ticker,Name,Side,Shares,Px,Last\n2026-12-04,MSFT,Microsoft,BUY,0.12,478.20,516.46",
  )
  const ask = nextAsk(source, planFor(source))!
  expect(ask.title).toBe("¿Cuál es el precio?")
  expect(ask.options.map((o) => [o.label, o.hint])).toEqual([
    ["Px", "478.20"],
    ["Last", "516.46"],
  ])
  expect(linesOf(source, ask.options[0].next)[0].row).toMatchObject({ price: 478.2 })
})

test("si el archivo no trae el dato, lo dice y no ofrece ninguna columna", async () => {
  const source = await read("Date,Ticker,Side,Shares\n2026-03-15,COST,BUY,1")
  expect(nextAsk(source, planFor(source))).toMatchObject({
    title: "El archivo no trae el precio",
    options: [],
  })
})

test("cambiar una columna conserva lo ya respondido", async () => {
  const source = await read(TRADES)
  const day = source.headers.indexOf("Trade Date")
  const plan = answer(source, [nextAsk(source, planFor(source))!.options[1].label, "Compra", "ARQ"])

  const same = setColumn(plan, source, day, "day")
  expect([same.dayFirst, same.verbs.get("REINV")]).toEqual([false, "buy"])

  // Al sacar y volver a poner la columna, los valores que ya se conocían no se preguntan de nuevo.
  const type = source.headers.indexOf("Action")
  const moved = setColumn(plan, source, type, "type")
  expect(nextAsk(source, moved)).toBeNull()
})

test("de un par de crypto sale la moneda y en qué se pagó; la comisión en otra cosa no se importa", async () => {
  const source = await read(
    "Date,Pair,Side,Price,Executed,Amount,Fee\n2026-03-04 10:00:00,BTCUSDT,BUY,60000,0.005BTC,300USDT,0.3USDT\n2026-03-05 10:00:00,ETHUSDT,BUY,3000,0.1ETH,300USDT,0.0001ETH",
  )
  const plan = planFor(source)
  expect(plan.kind).toBe("crypto")
  const [btc, eth] = linesOf(source, plan)
  expect(btc.row).toMatchObject({
    instrument: "crypto",
    symbol: "BTC",
    currency: "USDT",
    quantity: 0.005,
    fee: 0.3,
    fee_currency: "USDT",
  })
  expect(eth.problem).toMatch(/^comisión en ETH/)
})

test("el siguiente archivo del mismo broker no vuelve a preguntar, salvo un valor nuevo", async () => {
  const first = await read(TRADES)
  const day = nextAsk(first, planFor(first))!.options[1].label
  rememberPlan(first, answer(first, [day, "Compra", "ARQ"]))

  const next = await read(`${TRADES}\n04/05/2026,AAPL,Apple Inc,BUY,1,200,0,-200,USD`)
  expect(nextAsk(next, planFor(next))).toBeNull()

  const unseen = await read(`${TRADES}\n04/05/2026,AAPL,Apple Inc,SPLIT,1,200,0,-200,USD`)
  expect(nextAsk(unseen, planFor(unseen))).toMatchObject({ title: "¿Qué es SPLIT?", more: 0 })
})

test("un .xlsx de otro broker se lee como tabla, esté en la hoja que esté", async () => {
  const source = await readFile(
    workbook({
      Resumen: [["Cuenta", "000"]],
      Movimientos: [
        ["Informe", "2026"],
        ["Fecha", "Ticker", "Tipo", "Cantidad", "Precio"],
        [46085, "AAPL", "Compra", 0.5, 201.4],
      ],
    }),
  )
  expect(linesOf(source, planFor(source))[0].row).toMatchObject({
    symbol: "AAPL.US",
    day: "2026-03-04",
    quantity: 0.5,
    price: 201.4,
  })
})

test("un export de XTB se reconoce solo y no pregunta nada", async () => {
  const source = await readFile(
    xtbExport([
      {
        ticker: "ABC.US",
        type: "Stock purchase",
        time: "2025-02-11T15:30:00Z",
        amount: -25,
        comment: "OPEN BUY ABC.US 0.25 @ 100.00",
      },
    ]),
  )
  expect(source.kind).toBe("xtb")
  expect(planFor(source).broker).toBe("XTB")
  expect(linesOf(source, planFor(source))).toMatchObject([{ symbol: "ABC", label: "Compra" }])
})

test.each([
  ["un PDF", new File(["%PDF"], "movimientos.pdf"), "No se pudo leer movimientos.pdf."],
  ["un .xlsx roto", new File(["hola"], "notas.xlsx"), "No se pudo leer notas.xlsx."],
  ["una tabla de otra cosa", new File(["a,b\n1,2"], "x.csv"), "No hay una tabla con Operaciones."],
  ["sólo el encabezado", new File([HEADER], "x.csv"), "El archivo no tiene filas."],
  [
    "una cuenta de XTB en euros",
    xtbExport([], { currency: "EUR" }),
    "La cuenta está en EUR: sólo se importan cuentas de XTB en USD.",
  ],
])("%s se rechaza con su motivo", async (_, file, message) => {
  await expect(readFile(file)).rejects.toThrow(message)
})

describe("lo ya importado", () => {
  const buy: ImportRow = {
    instrument: "stock",
    symbol: "ABC.US",
    type: "buy",
    day: "2026-03-04",
    quantity: 1,
    price: 100,
    currency: "USD",
  }

  test("la clave de la vista previa es la misma que se guarda", async () => {
    const rows = [buy, buy, { ...buy, symbol: "BRK-B.US" }]
    const batch = await planImport("arq", rows, async () => 4000)
    expect(batch.map((op) => op.import_key)).toEqual(importKeys("arq", rows))
  })

  test("de dos compras idénticas con una ya importada, se guarda la otra", async () => {
    const [first, second] = importKeys("arq", [buy, buy])
    const batch = await planImport("arq", [buy, buy], async () => 4000, new Set([first]))
    expect(batch.map((op) => op.import_key)).toEqual([second])
  })

  test("no consulta la tasa de lo ya importado, ni más de ocho días a la vez", async () => {
    const rows = Array.from({ length: 20 }, (_, i) => ({
      ...buy,
      day: `2026-03-${String(i + 1).padStart(2, "0")}`,
    }))
    const days: string[] = []
    let running = 0
    let most = 0
    const rateOn = async (day: string) => {
      days.push(day)
      most = Math.max(most, ++running)
      await Promise.resolve()
      running--
      return 4000
    }
    const batch = await planImport("arq", rows, rateOn, new Set(importKeys("arq", [rows[0]])))
    expect(batch).toHaveLength(19)
    expect(days).toHaveLength(19)
    expect(days).not.toContain(rows[0].day)
    expect(most).toBeLessThanOrEqual(8)
  })
})
