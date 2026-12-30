import { fireEvent, screen, waitFor, within } from "@testing-library/react"
import { Route, Routes } from "react-router-dom"
import { toast, Toaster } from "sonner"
import { onMutationError } from "@/core/lib/report"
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
const TRM: Record<string, number> = {
  "2025-02-10": 4100,
  "2025-02-11": 4118,
  "2025-02-20": 4080.5,
}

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
  toast.dismiss()
  db.assets = []
  db.operations = []
  trm.rate = (day) => TRM[day]
})

const CSV_HEADER = "Trade Date,Symbol,Action,Qty,Price,Currency"
const csv = (...rows: string[]) => new File([[CSV_HEADER, ...rows].join("\n")], "trades.csv")
const REINVESTED = "10/02/2026,AAPL,REINV,0.5,200,USD"
const BOUGHT = "03/04/2026,MSFT,BUY,1,400,USD"

function open() {
  const { qc } = renderApp(
    <>
      <Routes>
        <Route path="/investments/:assetId?" element={<Investments />} />
      </Routes>
      <Toaster />
    </>,
    {},
    { route: "/investments" },
  )
  // Como en main.tsx: una mutation que falla avisa con un toast.
  qc.getMutationCache().config.onError = onMutationError
}

async function pick(file: File) {
  fireEvent.change(await screen.findByLabelText("Archivo del broker"), {
    target: { files: [file] },
  })
}

async function choose(file: File) {
  await pick(file)
  return screen.findByRole("dialog", { name: "Importar" })
}

const closed = () => waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument())
const importButton = (dialog: HTMLElement) =>
  within(dialog).getByRole("button", { name: "Importar" })
const click = (dialog: HTMLElement, name: string | RegExp) =>
  fireEvent.click(within(dialog).getByRole("button", { name }))

async function importAll(dialog: HTMLElement) {
  fireEvent.click(importButton(dialog))
  await closed()
}

const groups = (dialog: HTMLElement) =>
  within(within(dialog).getByRole("radiogroup", { name: "Operaciones" }))
    .getAllByRole("radio")
    .map((g) => g.textContent)

// Según la versión de ICU, el mes sale "feb" o "feb.".
const rowsOf = (dialog: HTMLElement) =>
  within(dialog)
    .getAllByRole("row")
    .slice(1)
    .map((row) =>
      within(row)
        .getAllByRole("cell")
        .map((c) => c.textContent.replace("feb.", "feb")),
    )

test("sin Activos, soltar el archivo en la página abre la importación", async () => {
  open()
  const title = await screen.findByRole("heading", { name: "Traé tus inversiones" })
  const dataTransfer = { types: ["Files"], files: [xtbExport(ROWS)] }

  fireEvent.dragOver(title, { dataTransfer })
  expect(title).toHaveTextContent("Soltalo.")
  fireEvent.drop(title, { dataTransfer })

  await screen.findByRole("dialog", { name: "Importar" })
  expect(title).toHaveTextContent("Traé tus inversiones")
})

test("muestra cuántas Operaciones son nuevas antes de guardar, y guarda esas mismas al confirmar", async () => {
  open()
  const dialog = await choose(xtbExport(ROWS))

  expect(groups(dialog)).toEqual(["Nuevas3", "Ya importadas0", "No se importan0"])
  expect(within(dialog).getByRole("status")).toHaveTextContent(
    "1 compra · 1 dividendo · 1 depósito",
  )
  expect(rowsOf(dialog)).toEqual([
    ["20 feb 2025", "ABC", "Dividendo", "", "", "$0,24", "$0,80"],
    ["11 feb 2025", "ABC", "Compra", "0,25", "$100,00", "", "$25,00"],
    ["10 feb 2025", "", "Depósito", "", "", "", "$100,00"],
  ])
  expect(dialog).not.toHaveTextContent("99887766")
  expect(db.operations).toEqual([])
  expect(db.assets).toEqual([])

  await importAll(dialog)

  expect(await screen.findByText("3 Operaciones importadas")).toBeInTheDocument()
  expect(db.assets).toMatchObject([{ kind: "stock", symbol: "ABC", name: "Abecé" }])
  // Sin Tasa de compra en el archivo, la TRM de ese día.
  expect(db.operations).toMatchObject([
    { type: "dividend", day: "2025-02-20", amount: 0.8, fee: 0.24, rate: 4080.5 },
    { type: "buy", day: "2025-02-11", quantity: 0.25, price: 100, fee: 0, rate: 4118 },
    { type: "deposit", asset_id: null, day: "2025-02-10", amount: 100, fee: 0, rate: 4100 },
  ])
})

test("cerrar sin confirmar no guarda nada", async () => {
  open()
  const dialog = await choose(xtbExport(ROWS))
  fireEvent.keyDown(dialog, { key: "Escape", code: "Escape" })
  await closed()
  expect(db.operations).toEqual([])
})

test("lo que no se importa se ve con su motivo, sin los datos de pago", async () => {
  open()
  const dialog = await choose(xtbExport([...ROWS, { ...BUY, ticker: "VOO.US", category: "ETF" }]))
  fireEvent.click(within(dialog).getByRole("radio", { name: /^No se importan/ }))
  expect(rowsOf(dialog).map((cells) => [cells[2], cells.at(-1)])).toEqual([
    ["Compra", "ETF no se importa: sólo acciones de EE. UU. y crypto spot"],
  ])
  expect(dialog).not.toHaveTextContent("99887766")
})

test("al volver a subir un archivo más largo separa lo nuevo, y sólo guarda eso", async () => {
  open()
  await importAll(await choose(xtbExport([BUY])))
  const dialog = await choose(
    xtbExport([BUY, BUY, DEPOSIT, { ...BUY, ticker: "VOO.US", category: "ETF" }]),
  )
  expect(groups(dialog)).toEqual(["Nuevas2", "Ya importadas1", "No se importan1"])
  await importAll(dialog)
  expect(db.operations).toHaveLength(3)

  const again = await choose(xtbExport([BUY, BUY, DEPOSIT]))
  expect(groups(again)).toEqual(["Nuevas0", "Ya importadas3", "No se importan0"])
  expect(within(again).getByRole("status")).toHaveTextContent("Nada nuevo para importar")
  expect(importButton(again)).toBeDisabled()
})

test("una Operación importada y borrada sale como ya importada: la base no la vuelve a crear", async () => {
  open()
  await importAll(await choose(xtbExport([BUY])))
  db.operations[0].deleted_at = "2026-01-01"
  expect(groups(await choose(xtbExport([BUY])))[1]).toBe("Ya importadas1")
})

test("de un archivo desconocido pregunta lo que falta, y la próxima vez no pregunta nada", async () => {
  trm.rate = () => 4000
  open()
  const dialog = await choose(csv(REINVESTED, BOUGHT))
  expect(within(dialog).getByRole("alert")).toHaveTextContent("¿Qué día es 10/02/2026?")
  expect(importButton(dialog)).toBeDisabled()

  click(dialog, /^2 oct/)
  expect(within(dialog).getByRole("alert")).toHaveTextContent("¿Qué es REINV?")
  click(dialog, "Compra")
  expect(within(dialog).getByRole("alert")).toHaveTextContent("¿De qué broker es?")
  const broker = within(dialog).getByRole("combobox", { name: "Broker" })
  fireEvent.change(broker, { target: { value: " Schwab " } })
  fireEvent.keyDown(broker, { key: "Enter" })

  expect(groups(dialog)[0]).toBe("Nuevas2")
  await importAll(dialog)
  expect(db.operations).toMatchObject([
    { type: "buy", day: "2026-10-02", quantity: 0.5, price: 200 },
    { type: "buy", day: "2026-03-04", quantity: 1, price: 400 },
  ])
  expect(db.operations[0].import_key).toMatch(/^schwab\|/)

  const next = await choose(csv("11/02/2026,AAPL,SELL,0.5,210,USD", REINVESTED, BOUGHT))
  expect(within(next).queryByRole("alert")).not.toBeInTheDocument()
  expect(groups(next)).toEqual(["Nuevas1", "Ya importadas2", "No se importan0"])
})

test("un archivo que no se puede leer avisa con un toast y no abre el dialog", async () => {
  open()
  await pick(new File(["hola"], "notas.xlsx"))
  expect(await screen.findByText("No se pudo leer notas.xlsx.")).toBeInTheDocument()
  expect(screen.getByRole("button", { name: "Elegir otro" })).toBeInTheDocument()
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
})

test("cambiar a un archivo que no se puede leer deja el que estaba", async () => {
  open()
  const dialog = await choose(xtbExport(ROWS))
  fireEvent.change(within(dialog).getByLabelText("Cambiar archivo"), {
    target: { files: [new File([""], "x.pdf")] },
  })
  expect(await screen.findByText("No se pudo leer x.pdf.")).toBeInTheDocument()
  expect(groups(dialog)[0]).toBe("Nuevas3")
})

test("si falla el guardado avisa, no guarda nada y se puede reintentar sin empezar de nuevo", async () => {
  trm.down = ["datos.gov.co", "vercel.app"]
  // La TRM guardada es de otro momento: no se usa.
  localStorage.setItem("octa:trm", JSON.stringify({ day: "2025-02-11", rate: 4118 }))
  open()
  const dialog = await choose(xtbExport([BUY]))
  fireEvent.click(importButton(dialog))
  expect(await screen.findByText(/No se pudo consultar la TRM de 2025-02-11/)).toBeInTheDocument()
  expect(db.operations).toEqual([])

  // Con una sola fuente caída, la otra alcanza.
  trm.down = ["datos.gov.co"]
  await waitFor(() => expect(importButton(dialog)).toBeEnabled())
  await importAll(dialog)
  expect(db.operations).toMatchObject([{ rate: 4118 }])
})
