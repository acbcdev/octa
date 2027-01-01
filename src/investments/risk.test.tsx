import { screen, within } from "@testing-library/react"
import { Route, Routes } from "react-router-dom"
import type { Company, Split } from "@/core/types/database"
import { Investments } from "@/investments/investments"
import { portfolio, weights } from "@/investments/portfolio"
import { companyRisk, deepestDrop } from "@/investments/risk"
import { InvestmentsToday } from "@/investments/today"
import { asset, buy, company, db, market, sell } from "@/test/investments"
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
  market.drawdown = async () => null
}
beforeEach(reset)
afterEach(reset)

test("la mayor caída va de un máximo al cierre más bajo que le sigue, no al mínimo de todos", () => {
  // El mínimo (10) es anterior al máximo; de 100 a 40 cae 60%, y de 120 a 60 sólo 50%.
  const closes = [10, 100, 70, 40, 120, 60, 130].map((n, i): [string, number] => [`d${i}`, n])
  expect(deepestDrop(closes)).toEqual({
    drop: expect.closeTo(60),
    from: "d1",
    to: "d3",
    since: "d0",
  })
  expect(deepestDrop([["d0", 5]])).toMatchObject({ drop: 0, since: "d0" })
  expect(deepestDrop([])).toBeNull()
})

const risk = (data: Company, splits: Split[] = []) =>
  companyRisk({ price: 100, splits, company: data })!
const SIX = [5, 5, 5, 5, 5, 5]

test("la deuda se mide en años de caja libre, promedio de 3 años", () => {
  // Caja libre de 500 en cada año, salvo el último: 200. El promedio es 400.
  const debt = (value: number | null | undefined, cfo = 300) =>
    risk(company(SIX, (_, i) => (i === 5 ? { debt: value, cfo } : {}))).debtYears
  expect(debt(1000)).toBe(2.5)
  expect(debt(0)).toBe(0)
  // Quema caja: no hay con qué pagarla.
  expect(debt(1000, -5000)).toBe(Infinity)
  // Las filas traídas antes de este dato no lo tienen.
  expect([debt(null), debt(undefined)]).toEqual([null, null])

  const bank = risk(company(SIX, () => ({ debt: 1000 }), "6021"))
  expect("debtYears" in bank).toBe(false)
  expect(bank.dilution).toBe(0)
})

test("las acciones de hace 5 años se comparan en acciones de hoy", () => {
  const shares = (from: number, to: number) =>
    company(SIX, (y, i) => ({ shares: { val: i === 5 ? to : from, filed: y.eps!.filed } }))
  expect(risk(shares(100, 120)).dilution).toBeCloseTo(0.2)
  expect(risk(shares(100, 90)).dilution).toBeCloseTo(-0.1)
  // Un split 4:1 antes del último 10-K no es una emisión.
  expect(risk(shares(100, 400), [{ day: "2025-08-01", ratio: 4 }]).dilution).toBeCloseTo(0)
  expect(risk(company(SIX.slice(1))).dilution).toBeNull()
})

const priced = (price: number, over: Parameters<typeof asset>[0]) =>
  asset({
    price,
    price_currency: "USD",
    price_source: "x",
    price_at: "2026-03-10T14:42:00.000Z",
    ...over,
  })

test("el peso cuenta sólo lo que se tiene y tiene precio", () => {
  const assets = [
    priced(100, { id: "a" }),
    priced(300, { id: "b", symbol: "B" }),
    priced(900, { id: "sold", symbol: "S" }),
    asset({ id: "unpriced", symbol: "U" }),
  ]
  const operations = [
    buy("a", 1, 1),
    buy("b", 1, 1),
    buy("sold", 1, 1),
    sell("sold", 1, 1, { day: "2026-02-01" }),
    buy("unpriced", 1, 1),
  ]
  expect([...weights(portfolio(assets, operations, 4000).holdings)]).toEqual(
    expect.arrayContaining([
      ["a", 25],
      ["b", 75],
    ]),
  )
  expect(weights(portfolio(assets, operations, 4000).holdings).size).toBe(2)
})

const open = (id: string) =>
  renderApp(
    <>
      <InvestmentsToday />
      <Routes>
        <Route path="/investments/:assetId?" element={<Investments />} />
      </Routes>
    </>,
    {},
    { route: `/investments/${id}` },
  )
const riskOf = async (name: string) =>
  within(await screen.findByRole("region", { name })).findByRole("region", { name: "Riesgo" })
const row = (region: HTMLElement, title: string | RegExp) =>
  within(region).getByText(title).closest("div")

test("el detalle muestra peso, caída, deuda y acciones; el peso es el mismo que en Hoy", async () => {
  market.drawdown = async () => ({
    drop: 38.52,
    from: "2018-10-03",
    to: "2019-01-03",
    since: "2016-01-04",
  })
  db.assets = [
    priced(100, { id: "a", name: "Apple", company: company(SIX, () => ({ debt: 1000 })) }),
    priced(300, { id: "b", name: "Bitcoin", symbol: "BTC", kind: "crypto" }),
  ]
  db.operations = [buy("a", 1, 50), buy("b", 1, 50)]
  open("a")

  const apple = await riskOf("Apple")
  expect(await within(apple).findByText("Mayor caída desde 2016")).toBeInTheDocument()
  expect(row(apple, "Mayor caída desde 2016")).toHaveTextContent("−38,5%")
  // Newer ICU versions abbreviate es-CO months with a period ("oct."), older ones without.
  expect(apple).toHaveTextContent(/3 oct\.? 2018 – 3 ene\.? 2019/)
  expect(row(apple, "Peso en el portafolio")).toHaveTextContent("25%")
  expect(row(apple, "Deuda de largo plazo")).toHaveTextContent("2 años de caja libre")
  expect(row(apple, "Acciones en circulación, 5 años")).toHaveTextContent("+0%")

  const today = screen.getByRole("region", { name: /^Inversiones/ })
  expect(within(today).getByRole("link", { name: /Apple/ })).toHaveTextContent("25%")
})

test("una crypto muestra peso y caída; si la historia falla, lo dice", async () => {
  market.drawdown = async () => {
    throw new Error("502")
  }
  db.assets = [priced(300, { id: "b", name: "Bitcoin", symbol: "BTC", kind: "crypto" })]
  db.operations = [buy("b", 1, 50)]
  open("b")

  const bitcoin = await riskOf("Bitcoin")
  expect(await within(bitcoin).findByText("No se pudo traer")).toBeInTheDocument()
  expect(row(bitcoin, "Peso en el portafolio")).toHaveTextContent("100%")
  expect(within(bitcoin).queryByText(/Deuda|Acciones/)).not.toBeInTheDocument()
})
