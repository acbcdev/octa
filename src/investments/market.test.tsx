import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { MemoryRouter, Route, Routes } from "react-router-dom"
import { TooltipProvider } from "@/core/ui/tooltip"
import { shortDay, timeText } from "@/investments/format"
import { Investments } from "@/investments/investments"
import { asset, buy, db, market, shown } from "@/test/investments"
import { renderApp } from "@/test/harness"
import { stubTrm, trm } from "@/test/trm"

vi.mock("@/core/store", async () => {
  const { fakeStore } = await import("@/test/investments")
  return { store: fakeStore() }
})

stubTrm()

const reset = () => {
  db.assets = []
  db.operations = []
  market.refresh = async () => ({ updated: 0, failed: [] })
}
beforeEach(reset)
afterEach(() => {
  reset()
  vi.useRealTimers()
})

// Hora local: la pantalla muestra la hora del navegador.
const AT = new Date("2026-03-10T14:42").toISOString()
const LATER = new Date("2026-03-11T09:05").toISOString()
const priced = (over: Parameters<typeof asset>[0]) =>
  asset({ price_currency: "USD", price_source: "Alpaca", price_at: AT, ...over })

const routes = (
  <Routes>
    <Route path="/investments/:assetId?" element={<Investments />} />
  </Routes>
)
const open = (route = "/investments") => renderApp(routes, {}, { route })

// Cerrar octa y abrirla de nuevo en el mismo navegador: `open` borra lo guardado.
function reopen(route: string) {
  cleanup()
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={[route]}>
        <TooltipProvider>{routes}</TooltipProvider>
      </MemoryRouter>
    </QueryClientProvider>,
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
  trm.rate = () => 3700
  open()

  const nav = await list()
  const row = (name: RegExp) => within(nav).getByRole("button", { name })
  expect(row(/Apple/)).toHaveTextContent("+$100,00+COP$70.000")
  expect(row(/Coca-Cola/)).toHaveTextContent("+$40,00+COP$100.000")
  expect(row(/Todo/)).toHaveTextContent("$1.300,00+$140,00")
  expect(within(nav).getByText("En pesos").nextElementSibling).toHaveTextContent("+COP$170.000")

  const total = within(screen.getByRole("region", { name: "Todo" }))
  const line = (name: RegExp) => total.getByRole("row", { name })
  expect(line(/Valor/)).toHaveTextContent("$1.300,00COP$4.810.000")
  expect(line(/Ganancia/)).toHaveTextContent("+$140,00+COP$170.000")
  expect(line(/Por el precio/)).toHaveTextContent("+COP$518.000")
  expect(line(/Por el dólar/)).toHaveTextContent("−COP$348.000")
})

const refreshButton = () => screen.findByRole("button", { name: /Actualizar precios/ })

test("la cabecera muestra la hora de los precios, y el botón pide todo y trae lo nuevo", async () => {
  db.assets = [priced({ id: "a", name: "Apple", price: 110 })]
  db.operations = [buy("a", 10, 100)]
  trm.rate = () => 3700
  const asked: boolean[] = []
  market.refresh = async (force) => {
    asked.push(force)
    if (!force) return { updated: 0, failed: [] }
    Object.assign(db.assets[0], { price: 120, price_at: LATER })
    return { updated: 1, failed: [] }
  }
  open()

  const button = await refreshButton()
  expect(button).toHaveTextContent(shown(timeText(AT)))
  // Al abrir pide sólo lo viejo.
  expect(asked).toEqual([false])

  fireEvent.click(button)
  await waitFor(() => expect(button).toHaveTextContent(shown(timeText(LATER))))
  expect(asked).toEqual([false, true])
  const nav = await list()
  expect(within(nav).getByRole("button", { name: /Apple/ })).toHaveTextContent("+$200,00")

  // La TRM también: la vuelve a pedir aunque ya tenga la de hoy.
  trm.rate = () => 3800
  fireEvent.click(button)
  await waitFor(() =>
    expect(screen.getByRole("region", { name: "Todo" })).toHaveTextContent("TRM COP$3.800"),
  )
})

test("la hora de los precios se ve una sola vez, en la cabecera", async () => {
  db.assets = [priced({ id: "a", name: "Apple", price: 110 })]
  db.operations = [buy("a", 10, 100)]
  trm.rate = () => 3700.5
  open("/investments/a")

  const apple = await screen.findByRole("region", { name: "Apple" })
  expect(await refreshButton()).toHaveTextContent(shown(timeText(AT)))
  expect(document.body.textContent!.match(/\d?\d:\d\d/g)).toEqual(["2:42"])
  // La de cada uno queda al pasar el mouse, con su fuente.
  expect(within(apple).getByTitle(`Alpaca · ${shown(timeText(AT))}`)).toHaveTextContent("$110,00")
  // La TRM es del día: sin fecha si es la de hoy.
  expect(await within(apple).findByTitle("Superfinanciera")).toHaveTextContent(
    /^TRM COP\$3\.700,5$/,
  )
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
  trm.rate = () => 3700
  // La función responde, pero Alpaca no: no toca el precio guardado.
  market.refresh = async () => ({ updated: 0, failed: ["Apple"] })
  open("/investments/a")

  expect(await screen.findByRole("alert")).toHaveTextContent("No se actualizó: Apple.")
  const apple = screen.getByRole("region", { name: "Apple" })
  const unchanged = async () => {
    expect(apple).toHaveTextContent("$110,00")
    expect(within(apple).getByRole("row", { name: /Ganancia/ })).toHaveTextContent("+$100,00")
    expect(await refreshButton()).toHaveTextContent(shown(timeText(AT)))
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

// Mediodía en Colombia. Los precios son de las 14:42 del 10.
const noon = (day: string) => vi.setSystemTime(new Date(`${day}T17:00:00Z`))

function held() {
  db.assets = [priced({ id: "a", name: "Apple", price: 110 })]
  db.operations = [buy("a", 10, 100)]
  trm.rate = () => 3700
}

test("si las dos fuentes de la TRM fallan, sigue la última buena, con su día y el error", async () => {
  noon("2026-03-09")
  held()
  open("/investments/a")
  const apple = await screen.findByRole("region", { name: "Apple" })
  await within(apple).findByText("TRM COP$3.700")

  noon("2026-03-12")
  trm.down = ["datos.gov.co", "vercel.app"]
  reopen("/investments/a")

  expect(await screen.findByRole("alert")).toHaveTextContent("No se actualizó: TRM.")
  const again = screen.getByRole("region", { name: "Apple" })
  expect(again).toHaveTextContent(`TRM COP$3.700 del ${shown(shortDay("2026-03-09T12:00"))}`)
  expect(within(again).getByRole("row", { name: /Valor/ })).toHaveTextContent("COP$4.070.000")
  // La TRM es el dato más viejo.
  expect(await refreshButton()).toHaveTextContent(shown(shortDay("2026-03-09T12:00")))

  // Una compra necesita la tasa de su día: la guardada no sirve.
  fireEvent.click(screen.getByRole("button", { name: "Operación" }))
  await act(() => new Promise((resolve) => setTimeout(resolve, 20)))
  expect(screen.getByLabelText("COP por dólar")).toHaveValue(null)

  // Vuelve la segunda fuente: el botón la trae y el aviso se va.
  trm.down = ["datos.gov.co"]
  trm.rate = () => 3800
  fireEvent.click(await refreshButton())
  await within(again).findByText("TRM COP$3.800")
  expect(screen.queryByRole("alert")).not.toBeInTheDocument()
  expect(await refreshButton()).toHaveTextContent(shown(timeText(AT)))
})

test("sin TRM ni guardada, las cifras en COP quedan vacías, nunca en cero", async () => {
  held()
  trm.down = ["datos.gov.co", "vercel.app"]
  market.refresh = async () => ({ updated: 0, failed: ["Apple"] })
  open("/investments/a")

  expect(await screen.findByRole("alert")).toHaveTextContent("No se actualizó: Apple, TRM.")
  const apple = screen.getByRole("region", { name: "Apple" })
  for (const name of [/Valor/, /Sin vender/, /Ganancia/])
    expect(within(apple).getByRole("row", { name }).textContent).not.toMatch(/\d/)
  expect(apple).not.toHaveTextContent("TRM")

  market.refresh = async () => {
    throw new Error("sin red")
  }
  fireEvent.click(await refreshButton())
  await waitFor(() =>
    expect(screen.getByRole("alert")).toHaveTextContent(
      "No se actualizaron los precios ni la TRM.",
    ),
  )
})

test("pide la TRM del día en Colombia una vez por día, y sólo si hay Operaciones", async () => {
  // Ya es el 11 en UTC, pero sigue siendo el 10 en Colombia.
  vi.setSystemTime(new Date("2026-03-11T02:00:00Z"))
  held()
  const asked = vi.fn((_day: string) => 3700)
  trm.rate = asked
  const { operations } = db
  db.operations = []
  open("/investments/a")
  await screen.findByRole("region", { name: "Apple" })
  await waitFor(async () => expect(await refreshButton()).toBeEnabled())
  expect(asked).not.toHaveBeenCalled()

  db.operations = operations
  reopen("/investments/a")
  await screen.findByText("TRM COP$3.700")
  reopen("/investments/a")
  await screen.findByText("TRM COP$3.700")
  expect(asked.mock.calls).toEqual([["2026-03-10"]])
})
