import { fireEvent, screen, within } from "@testing-library/react"
import { Route, Routes } from "react-router-dom"
import { Investments } from "@/investments/investments"
import { investmentTools } from "@/investments/investments.tools"
import { trmOn } from "@/investments/trm"
import { asset, buy, company, db, dividend, sell } from "@/test/investments"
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
}
beforeEach(reset)
afterEach(reset)

const AT = "2026-03-10T14:42:00.000Z"
const priced = (price: number, source: string, over: Parameters<typeof asset>[0]) =>
  asset({ price, price_currency: "USD", price_source: source, price_at: AT, ...over })

function tool(name: string, args: Record<string, unknown> = {}) {
  const data = { assets: db.assets, operations: db.operations }
  return investmentTools.find((t) => t.name === name)!.run(data, args, trmOn)
}

const block = (text: string, symbol: string) =>
  text.match(new RegExp(`<activo simbolo="${symbol}"[^>]*>\\n[\\s\\S]*?\\n</activo>`))![0]

// El renglón de la tool que empieza con ese título.
const line = (text: string, title: string) =>
  text.split("\n").find((l) => l.startsWith(`${title}: `)) ?? ""

// La tabla del detalle: título de cada fila → celdas USD y COP.
function table(name: string) {
  const rows = within(screen.getByRole("region", { name })).getAllByRole("row")
  return new Map(
    rows.slice(1).map((row) => {
      const [usd, cop] = [...row.querySelectorAll("td")].map((td) => td.textContent ?? "")
      return [row.querySelector("th")!.textContent, { usd, cop }]
    }),
  )
}

function expectSame(rows: ReturnType<typeof table>, text: string, titles: string[]) {
  for (const title of titles) {
    const { usd, cop } = rows.get(title)!
    expect(usd).not.toBe("")
    expect(line(text, title)).toContain(`${usd} · ${cop}`)
  }
}

test("las cifras y los resultados de la tool son los de la pantalla", async () => {
  trm.rate = () => 4100
  db.assets = [
    priced(50_000, "Binance", { id: "b", symbol: "BTC", name: "Bitcoin", kind: "crypto" }),
    priced(87, "Alpaca", {
      id: "a",
      name: "Apple",
      company: company([1, 2, 3, 4, 5, 6, 7], (y) => ({ cfo: y.cfo! + 100 })),
    }),
  ]
  db.operations = [
    buy("b", 0.5, 40_000, { reason: "Reserva" }),
    sell("b", 0.1, 45_000, { day: "2026-02-01", rate: 4200 }),
    buy("a", 10, 100),
    sell("a", 4, 150, { day: "2026-02-01", rate: 4200 }),
    dividend("a", 5, { day: "2026-02-10" }),
  ]

  renderApp(
    <Routes>
      <Route path="/investments/:assetId?" element={<Investments />} />
    </Routes>,
    {},
    { route: "/investments/todo" },
  )
  const nav = await screen.findByRole("navigation", { name: "Activos" })
  const open = async (name: string) => {
    fireEvent.click(within(nav).getByRole("button", { name: new RegExp(name) }))
    return screen.findByRole("region", { name })
  }
  const portfolio = await tool("get_portfolio")

  // Todo: con una acción en la mano, el total no lleva valor ni ganancia.
  const total = portfolio.slice(portfolio.indexOf("\nTotal\n"), portfolio.indexOf("<activo"))
  expectSame(table("Todo"), total, ["Costo", "Vendido", "Dividendos"])
  for (const title of ["Valor", "Sin vender", "Ganancia"]) expect(line(total, title)).toBe("")

  const bitcoin = await open("Bitcoin")
  const btc = block(portfolio, "BTC")
  const rows = table("Bitcoin")
  expectSame(rows, btc, ["Costo", "Valor", "Sin vender", "Vendido", "Ganancia"])
  expect(line(btc, "Ganancia")).toContain(
    `por el precio ${rows.get("Por el precio")!.cop}, por el dólar ${rows.get("Por el dólar")!.cop}`,
  )
  expect(bitcoin).toHaveTextContent("$50.000,00")
  expect(line(btc, "Precio")).toContain("$50.000,00")
  expect(bitcoin).toHaveTextContent(line(btc, "Posición").replace("Posición: ", ""))
  expect(screen.getByRole("button", { name: /Compra/ })).toHaveTextContent("Reserva")
  expect(btc).toContain("<razon>\nReserva\n</razon>")

  const apple = await open("Apple")
  const aapl = block(portfolio, "AAPL")
  expect(apple).toHaveTextContent(line(aapl, "Posición").replace("Posición: ", ""))
  expectSame(table("Apple"), aapl, ["Costo", "Vendido", "Dividendos"])

  const appraisal = await tool("get_company", { symbol: "AAPL" })
  const value = within(apple).getByRole("region", { name: "Valor razonable" })
  const label = value.querySelector("[aria-current]")!.textContent
  expect(line(appraisal, "Etiqueta")).toBe(`Etiqueta: ${label}`)
  const graham = within(apple).getByRole("region", { name: "Chequeo Graham" })
  expect(graham).toHaveTextContent(line(appraisal, "Chequeo Graham").replace(": ", ""))
  const checks = within(graham).getAllByRole("listitem")
  expect(checks).toHaveLength(5)
  for (const check of checks) {
    const title = check.querySelector("span")!.textContent!
    // Sin dato no lleva ícono con etiqueta: lo dice el texto de la fila.
    const result =
      within(check).queryByRole("img")?.getAttribute("aria-label") ??
      check.lastElementChild!.textContent!
    expect(appraisal).toContain(`\n- ${title}: ${result.toLowerCase()}\n`)
  }
})
