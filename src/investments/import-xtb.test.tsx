import { fireEvent, screen, waitFor, within } from "@testing-library/react"
import { Route, Routes } from "react-router-dom"
import { Investments } from "@/investments/investments"
import { db } from "@/test/investments"
import { renderApp } from "@/test/harness"
import { stubTrm, trm } from "@/test/trm"
import { xtbExport } from "@/test/xtb"

vi.mock("@/core/store", async () => {
  const { fakeStore } = await import("@/test/investments")
  return { store: fakeStore() }
})

stubTrm()

// Sólo estos días tienen una TRM publicada.
const TRM: Record<string, number> = { "2025-02-11": 4118, "2025-02-20": 4080.5 }

const ABC = { ticker: "ABC.US", name: "Abecé" }
const BUY = {
  ...ABC,
  type: "Stock purchase",
  time: "2025-02-11T15:30:00Z",
  amount: -25,
  comment: "OPEN BUY ABC.US 0.25 @ 100.00",
}
const DEPOSIT = {
  type: "Deposit",
  time: "2025-02-10T12:00:00Z",
  amount: 100,
  comment: "Pago 99887766",
}
const ROWS = [
  { ...ABC, type: "Dividend", time: "2025-02-20T09:00:00.120Z", amount: 0.8 },
  { ...ABC, type: "Withholding tax", time: "2025-02-20T09:00:00.345Z", amount: -0.24 },
  BUY,
  DEPOSIT,
]

beforeEach(() => {
  db.assets = []
  db.operations = []
  trm.rate = (day) => TRM[day]
})

function open() {
  renderApp(
    <Routes>
      <Route path="/investments/:assetId?" element={<Investments />} />
    </Routes>,
    {},
    { route: "/investments" },
  )
}

async function choose(file: File) {
  fireEvent.change(await screen.findByLabelText("Export de XTB"), { target: { files: [file] } })
  return screen.findByRole("dialog", { name: "Importar de XTB" })
}

async function close(dialog: HTMLElement) {
  fireEvent.keyDown(dialog, { key: "Escape", code: "Escape" })
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument())
}

// Según la versión de ICU, el mes sale "feb" o "feb.".
const texts = (list: HTMLElement) =>
  within(list)
    .getAllByRole("listitem")
    .map((li) => li.textContent.replace("feb.", "feb"))

test("muestra las Operaciones antes de guardar, y guarda esas mismas al confirmar", async () => {
  open()
  const dialog = within(await choose(xtbExport(ROWS)))

  expect(texts(await dialog.findByRole("list", { name: "Operaciones" }))).toEqual([
    "ABCDividendoUS$0,8020 feb 2025 · comisión US$0,24a $4.080,5",
    "ABCCompra0,25 × US$100,00US$25,0011 feb 2025a $4.118",
  ])
  expect(db.operations).toEqual([])
  expect(db.assets).toEqual([])

  fireEvent.click(dialog.getByRole("button", { name: "Importar" }))

  expect(await dialog.findByRole("status")).toHaveTextContent("2 creadas, 0 repetidas")
  expect(dialog.queryByRole("button", { name: "Importar" })).not.toBeInTheDocument()
  expect(db.assets).toMatchObject([{ kind: "stock", symbol: "ABC", name: "Abecé" }])
  // Sin Tasa de compra en el archivo, la TRM de ese día.
  expect(db.operations).toMatchObject([
    { type: "dividend", day: "2025-02-20", amount: 0.8, fee: 0.24, rate: 4080.5 },
    { type: "buy", day: "2025-02-11", quantity: 0.25, price: 100, fee: 0, rate: 4118 },
  ])
})

test("cerrar sin confirmar no guarda nada", async () => {
  open()
  const dialog = await choose(xtbExport(ROWS))
  await within(dialog).findByRole("button", { name: "Importar" })
  await close(dialog)
  expect(db.operations).toEqual([])
})

test("lo que no se importa se ve con su motivo, sin los datos de pago", async () => {
  open()
  const dialog = await choose(xtbExport([...ROWS, { ...BUY, ticker: "VOO.US", category: "ETF" }]))
  expect(texts(await within(dialog).findByRole("list", { name: "No se importan" }))).toEqual([
    "Depósito10 feb 2025 · no es compra, venta ni dividendo",
    "VOO.USCompra11 feb 2025 · ETF no se importa: sólo acciones de EE. UU. y crypto spot",
  ])
  expect(dialog).not.toHaveTextContent("99887766")
})

test("importar dos veces el mismo archivo no crea nada la segunda vez, y lo dice", async () => {
  open()
  for (const [result, repeated] of [
    ["2 creadas, 0 repetidas", 0],
    ["0 creadas, 2 repetidas", 2],
  ] as const) {
    const dialog = await choose(xtbExport(ROWS))
    fireEvent.click(await within(dialog).findByRole("button", { name: "Importar" }))
    expect(await within(dialog).findByRole("status")).toHaveTextContent(result)
    expect(within(dialog).queryAllByText("Repetida")).toHaveLength(repeated)
    await close(dialog)
  }
  expect(db.operations).toHaveLength(2)
})

test.each([
  ["un archivo que no es de XTB", new File(["hola"], "notas.xlsx"), "No es un export de XTB."],
  [
    "un día sin TRM",
    xtbExport([{ ...BUY, time: "2025-03-01T15:30:00Z" }]),
    /compra ABC 2025-03-01.*No se guardó ninguna fila/,
  ],
  ["un export sin Operaciones", xtbExport([DEPOSIT]), "No hay Operaciones para importar."],
])("%s muestra un error y no guarda nada", async (_, file, message) => {
  open()
  const dialog = within(await choose(file))
  expect(await dialog.findByRole("alert")).toHaveTextContent(message)
  expect(dialog.queryByRole("button", { name: "Importar" })).not.toBeInTheDocument()
  expect(db.operations).toEqual([])
})

test("si falla la primera fuente de TRM usa la segunda; con las dos caídas no importa ni usa la guardada", async () => {
  trm.down = ["datos.gov.co"]
  open()
  const first = await choose(xtbExport([BUY]))
  expect(await within(first).findByText("a $4.118")).toBeInTheDocument()
  await close(first)

  localStorage.setItem("octa:trm", JSON.stringify({ day: "2025-02-11", rate: 4118 }))
  trm.down = ["datos.gov.co", "vercel.app"]
  const second = await choose(xtbExport([BUY]))
  expect(await within(second).findByRole("alert")).toHaveTextContent(
    "No se pudo consultar la TRM de 2025-02-11",
  )
  expect(within(second).queryByRole("button", { name: "Importar" })).not.toBeInTheDocument()
})
