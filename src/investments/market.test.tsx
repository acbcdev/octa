import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react"
import { Route, Routes } from "react-router-dom"
import { Investments } from "@/investments/investments"
import { asset, buy, db, market } from "@/test/investments"
import { renderApp } from "@/test/harness"

vi.mock("@/core/store", async () => {
  const { fakeStore } = await import("@/test/investments")
  return { store: fakeStore() }
})

const reset = () => {
  db.assets = []
  db.operations = []
  db.trm = null
  market.refresh = async () => ({ updated: 0, failed: [] })
}
beforeEach(reset)
afterEach(reset)

// Hora local: la pantalla muestra la hora del navegador.
const AT = new Date("2026-03-10T14:42").toISOString()
const LATER = new Date("2026-03-11T09:05").toISOString()
const priced = (over: Parameters<typeof asset>[0]) =>
  asset({ price_currency: "USD", price_source: "Alpaca", price_at: AT, ...over })
const trm = (rate: number, fetched_at = AT) => ({
  user_id: "u",
  rate,
  source: "datos.gov.co",
  fetched_at,
})

function open(route = "/investments") {
  renderApp(
    <Routes>
      <Route path="/investments/:assetId?" element={<Investments />} />
    </Routes>,
    {},
    { route },
  )
}

const list = () => screen.findByRole("navigation", { name: "Activos" })

test("el total del portafolio es la suma de sus filas, en USD y COP, con lo que vino del dólar", async () => {
  db.assets = [
    priced({ id: "a", name: "Apple", price: 110 }),
    priced({ id: "k", name: "Coca-Cola", symbol: "KO", price: 50 }),
  ]
  // Compradas a 4.000 pesos el dólar.
  db.operations = [buy("a", 10, 100), buy("k", 4, 40)]
  db.trm = trm(3700)
  open()

  const nav = await list()
  const row = (name: RegExp) => within(nav).getByRole("button", { name })
  expect(row(/Apple/)).toHaveTextContent("+$70.000+US$100,00")
  expect(row(/Coca-Cola/)).toHaveTextContent("+$100.000+US$40,00")
  expect(row(/Todo/)).toHaveTextContent("+$170.000+US$140,00")

  const total = within(screen.getByRole("region", { name: "Todo" }))
  const line = (name: RegExp) => total.getByRole("row", { name })
  expect(line(/Valor/)).toHaveTextContent("US$1.300,00$4.810.000")
  expect(line(/Ganancia/)).toHaveTextContent("+US$140,00+$170.000")
  expect(line(/Del activo/)).toHaveTextContent("+$518.000")
  expect(line(/Del dólar/)).toHaveTextContent("−$348.000")
})

const refreshButton = () => screen.findByRole("button", { name: /Actualizar precios/ })

test("la cabecera muestra la hora de los precios, y el botón pide todo y trae lo nuevo", async () => {
  db.assets = [priced({ id: "a", name: "Apple", price: 110 })]
  db.operations = [buy("a", 10, 100)]
  db.trm = trm(3700)
  const asked: boolean[] = []
  market.refresh = async (force) => {
    asked.push(force)
    if (!force) return { updated: 0, failed: [] }
    Object.assign(db.assets[0], { price: 120, price_at: LATER })
    db.trm = trm(3700, LATER)
    return { updated: 2, failed: [] }
  }
  open()

  const button = await refreshButton()
  expect(button).toHaveTextContent("10 mar., 14:42")
  // Al abrir pide sólo lo viejo.
  expect(asked).toEqual([false])

  fireEvent.click(button)
  await waitFor(() => expect(button).toHaveTextContent("11 mar., 09:05"))
  expect(asked).toEqual([false, true])
  const nav = await list()
  expect(within(nav).getByRole("button", { name: /Apple/ })).toHaveTextContent("+US$200,00")
})

test("la hora de los precios se ve una sola vez, en la cabecera", async () => {
  db.assets = [priced({ id: "a", name: "Apple", price: 110 })]
  db.operations = [buy("a", 10, 100)]
  db.trm = trm(3700.5, LATER)
  open("/investments/a")

  const apple = await screen.findByRole("region", { name: "Apple" })
  // La cabecera dice la del dato más viejo: todo lo demás es por lo menos así de nuevo.
  expect(await refreshButton()).toHaveTextContent("10 mar., 14:42")
  expect(document.body.textContent!.match(/\d\d:\d\d/g)).toEqual(["14:42"])
  // La de cada uno queda al pasar el mouse, con su fuente.
  expect(within(apple).getByTitle("Alpaca · 10 mar., 14:42")).toHaveTextContent("US$110,00")
  const rate = within(apple).getByTitle("datos.gov.co · 11 mar., 09:05")
  expect(rate).toHaveTextContent("TRM $3.700,5")
})

test("sin ningún precio la cabecera lo dice; sin Activos no hay nada que actualizar", async () => {
  db.assets = [asset({ id: "a", name: "Apple" })]
  open()
  expect(await refreshButton()).toHaveTextContent("Sin precios")

  cleanup()
  db.assets = []
  open()
  await screen.findByRole("button", { name: "Agregar activo" })
  await waitFor(() => expect(document.querySelector("[data-slot=skeleton]")).toBeNull())
  expect(screen.queryByRole("button", { name: /Actualizar precios/ })).not.toBeInTheDocument()
})

test("si la fuente falla, queda el precio anterior con su hora y se ve el error", async () => {
  db.assets = [priced({ id: "a", name: "Apple", price: 110 })]
  db.operations = [buy("a", 10, 100)]
  db.trm = trm(3700)
  // La función responde, pero Alpaca no: no toca el precio guardado.
  market.refresh = async () => ({ updated: 0, failed: ["Apple"] })
  open("/investments/a")

  expect(await screen.findByRole("alert")).toHaveTextContent("No se actualizó: Apple.")
  const apple = screen.getByRole("region", { name: "Apple" })
  const unchanged = async () => {
    expect(apple).toHaveTextContent("US$110,00")
    expect(within(apple).getByRole("row", { name: /Ganancia/ })).toHaveTextContent("+US$100,00")
    expect(await refreshButton()).toHaveTextContent("10 mar., 14:42")
  }
  await unchanged()

  // Y si no responde ni la función.
  market.refresh = async () => {
    throw new Error("sin red")
  }
  fireEvent.click(await refreshButton())
  await waitFor(() =>
    expect(screen.getByRole("alert")).toHaveTextContent("No se actualizaron los precios."),
  )
  await unchanged()

  // Cuando vuelve a responder, el aviso se va.
  market.refresh = async () => ({ updated: 0, failed: [] })
  fireEvent.click(await refreshButton())
  await waitFor(() => expect(screen.queryByRole("alert")).not.toBeInTheDocument())
})
