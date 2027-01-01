import { cleanup, fireEvent, screen, within } from "@testing-library/react"
import { Route, Routes } from "react-router-dom"
import { Investments } from "@/investments/investments"
import { asset, buy, company, db } from "@/test/investments"
import { renderApp } from "@/test/harness"
import { stubTrm } from "@/test/trm"

vi.mock("@/core/store", async () => {
  const { fakeStore } = await import("@/test/investments")
  return { store: fakeStore() }
})

stubTrm()

const reset = () => {
  db.assets = []
  db.operations = []
}
beforeEach(reset)
afterEach(reset)

const priced = (price: number, over: Parameters<typeof asset>[0]) =>
  asset({
    price,
    price_currency: "USD",
    price_source: "Alpaca",
    price_at: "2026-03-10T14:42:00.000Z",
    ...over,
  })

// Ganancias 60 y caja libre 56: el Valor razonable es 58.
const DATA = company([1, 2, 3, 4, 5, 6, 7], (y) => ({ cfo: y.cfo! + 100 }))

function open(route = "/investments") {
  renderApp(
    <Routes>
      <Route path="/investments/:assetId?" element={<Investments />} />
    </Routes>,
    {},
    { route },
  )
}

const detail = (name: string) => screen.findByRole("region", { name })
const row = (title: string) => screen.getByText(title).closest("li, div") as HTMLElement

test("el detalle muestra los dos métodos, su promedio, el margen y el Chequeo Graham", async () => {
  db.assets = [priced(87, { id: "a", name: "Apple", company: DATA })]
  db.operations = [buy("a", 10, 100)]
  open("/investments/a")

  const apple = await detail("Apple")
  const value = within(apple).getByRole("region", { name: "Valor razonable" })
  expect(value).toHaveTextContent("Valor razonable$58,00")
  expect(row("Por ganancias")).toHaveTextContent("$60,00")
  expect(row("Por caja libre")).toHaveTextContent("$56,00")
  expect(row("Precio")).toHaveTextContent("50% por encima")

  const graham = within(apple).getByRole("region", { name: "Chequeo Graham" })
  expect(graham).toHaveTextContent("Chequeo Graham1 de 5")
  const check = (title: string) => {
    const item = row(title)
    return [within(item).queryByRole("img")?.getAttribute("aria-label"), item.textContent]
  }
  expect(check("P/E × P/B ≤ 22,5")).toEqual(["Falla", "P/E × P/B ≤ 22,5126,15"])
  expect(check("Activos corrientes ≥ 2× pasivos")).toEqual([
    "Cumple",
    "Activos corrientes ≥ 2× pasivos3×",
  ])
  // Con 7 años no se sabe si ganó 10 seguidos: no cuenta como falla.
  // Lo dice el texto; un ícono con la misma etiqueta lo haría oír dos veces.
  expect(check("Ganancias 10 años seguidos")).toEqual([
    undefined,
    "Ganancias 10 años seguidossin dato",
  ])
  expect(within(graham).getAllByRole("listitem")).toHaveLength(5)
})

test("la etiqueta del portafolio y la del detalle son la misma", async () => {
  db.assets = [
    priced(40, { id: "a", name: "Apple", company: DATA }),
    priced(60, { id: "k", name: "Coca-Cola", symbol: "KO", company: DATA }),
    // Sin comprar: también se valora.
    priced(90, { id: "v", name: "Visa", symbol: "V", company: DATA }),
  ]
  db.operations = [buy("a", 1, 40), buy("k", 1, 60)]
  open("/investments/todo")

  const nav = await screen.findByRole("navigation", { name: "Activos" })
  for (const [name, label] of [
    ["Apple", "Barata"],
    ["Coca-Cola", "Justa"],
    ["Visa", "Cara"],
  ]) {
    const button = within(nav).getByRole("button", { name: new RegExp(name) })
    expect(button).toHaveTextContent(label)
    fireEvent.click(button)
    const value = within(await detail(name)).getByRole("region", { name: "Valor razonable" })
    expect(value.querySelector("[aria-current]")).toHaveTextContent(label)
  }
})

test("si los métodos no coinciden no hay etiqueta, y cada uno muestra la suya", async () => {
  // Por ganancias vale 40 y por caja libre 80.
  const data = company(Array(10).fill(4), (_, i) => (i < 7 ? {} : { cfo: 900 }))
  db.assets = [priced(45, { id: "a", name: "Apple", company: data })]
  open("/investments/a")

  const value = within(await detail("Apple")).getByRole("region", { name: "Valor razonable" })
  expect(value.querySelector("[aria-current]")).toBeNull()
  expect(row("Por ganancias")).toHaveTextContent("$40,00 · Justa")
  expect(row("Por caja libre")).toHaveTextContent("$80,00 · Barata")
  const nav = screen.getByRole("navigation", { name: "Activos" })
  expect(within(nav).getByRole("button", { name: /Apple/ })).not.toHaveTextContent(
    /Barata|Justa|Cara/,
  )
})

test("una crypto muestra Posición y Operaciones, sin valoración", async () => {
  db.assets = [priced(50_000, { id: "b", name: "Bitcoin", symbol: "BTC", kind: "crypto" })]
  db.operations = [buy("b", 0.5, 40_000)]
  open("/investments/b")

  const bitcoin = await detail("Bitcoin")
  expect(within(bitcoin).getByRole("row", { name: /Ganancia/ })).toBeInTheDocument()
  expect(screen.getByRole("button", { name: /Compra/ })).toBeInTheDocument()
  expect(screen.queryByText(/Valor razonable|Chequeo Graham|Sin datos/)).not.toBeInTheDocument()
})

test("sin 10-K dice sin datos; sin historia suficiente, no calculable; un banco no usa caja libre", async () => {
  const short = company([1, 2, 3, 4])
  db.assets = [
    priced(40, { id: "a", name: "Arm", company: { ...DATA, years: [] } }),
    priced(40, { id: "s", name: "Snowflake", symbol: "SNOW", company: short }),
    priced(40, { id: "j", name: "JPMorgan", symbol: "JPM", company: { ...DATA, sic: "6021" } }),
  ]

  open("/investments/a")
  const arm = await detail("Arm")
  expect(arm).toHaveTextContent("Sin datos de la empresa.")
  expect(within(arm).queryByRole("region")).not.toBeInTheDocument()

  cleanup()
  open("/investments/s")
  const snowflake = await detail("Snowflake")
  const value = within(snowflake).getByRole("region", { name: "Valor razonable" })
  expect(value).toHaveTextContent("Valor razonableNo calculable")
  expect(row("Por ganancias")).toHaveTextContent("No calculable")
  expect(screen.queryByText("Precio")).not.toBeInTheDocument()
  expect(within(value).queryByText(/Barata|Justa|Cara/)).not.toBeInTheDocument()
  const nav = screen.getByRole("navigation", { name: "Activos" })
  expect(within(nav).getByRole("button", { name: /Snowflake/ })).not.toHaveTextContent(
    /Barata|Justa|Cara/,
  )

  cleanup()
  open("/investments/j")
  const bank = within(await detail("JPMorgan")).getByRole("region", { name: "Valor razonable" })
  expect(bank).toHaveTextContent("Valor razonable$60,00")
  expect(screen.queryByText("Por caja libre")).not.toBeInTheDocument()
})
