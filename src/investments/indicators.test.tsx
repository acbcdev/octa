import { fireEvent, screen, within } from "@testing-library/react"
import { Route, Routes } from "react-router-dom"
import type { MarketSeries } from "@/core/store/types"
import { change } from "@/investments/format"
import { INDICATORS, RANGES, read } from "@/investments/indicators"
import { Investments } from "@/investments/investments"
import { renderApp } from "@/test/harness"
import { asset, buy, db, market } from "@/test/investments"
import { stubTrm } from "@/test/trm"

vi.mock("@/core/store", async () => {
  const { fakeStore } = await import("@/test/investments")
  return { store: fakeStore() }
})

stubTrm()

// Un cierre por día corrido, el último el 10 de marzo de 2026.
const daily = (values: number[]) =>
  values.map((value, i): [string, number] => [
    new Date(Date.UTC(2026, 2, 10 - (values.length - 1 - i))).toISOString().slice(0, 10),
    value,
  ])
const flat = (n: number, value: number) => Array.from({ length: n }, () => value)
const reading = (id: MarketSeries["id"], values: number[]) =>
  read(
    Object.values(INDICATORS)
      .flat()
      .find((i) => i.id === id)!,
    daily(values),
  )!

test("compara con el cierre anterior, con hace un año y con el promedio de 200 días", () => {
  // Hace 400 días valía 50; los últimos 199 días 100, y hoy 110.
  const r = reading("sp500", [...flat(200, 50), ...flat(199, 100), 110])
  expect(r.change).toBeCloseTo(10)
  expect(r.rangeChange).toBeCloseTo(120)
  expect(r.days).toHaveLength(366)
  expect(r.days.at(-1)).toEqual({ day: "2026-03-10", value: 110, average: 100.05, drop: 0 })
})

test("sin un año de historia no inventa el cambio ni el promedio", () => {
  const r = reading("btc", [100, 90])
  expect([r.rangeChange, r.days.at(-1)!.average]).toEqual([null, null])
  expect(reading("btc", [100]).change).toBeNull()
  expect(read(INDICATORS.general[0], [])).toBeNull()
})

test("un cambio que se redondea a cero no lleva signo", () => {
  expect([change(-0.01), change(0.001, true), change(-1.26)]).toEqual(["0%", "0 pts", "−1,3%"])
})

test("la tasa cambia en puntos, no en porcentaje", () => {
  expect(reading("bond", [4, 4.25]).change).toBeCloseTo(0.25)
})

test.each([
  ["sp500", [100, 91], "Cerca del máximo"],
  ["sp500", [100, 90], "Corrección"],
  ["nasdaq", [100, 80], "Mercado bajista"],
  // El máximo es el del último año: uno más viejo no cuenta.
  ["sp500", [200, ...flat(366, 100)], "Cerca del máximo"],
  ["vix", [19.9], "Calma"],
  ["vix", [20], "Tensión"],
  ["vix", [30], "Miedo"],
  ["dollar", [120], null],
  ["greed", [25], "Miedo extremo"],
  ["greed", [46], "Miedo"],
  ["greed", [54], "Neutral"],
  ["greed", [75], "Codicia"],
  ["greed", [76], "Codicia extrema"],
] as const)("%s %# se lee como %s", (id, values, note) => {
  expect(reading(id, [...values]).note).toBe(note)
})

const SERIES: MarketSeries[] = [
  { id: "sp500", points: daily([...flat(400, 6000), 6060]) },
  { id: "nasdaq", points: daily([20_000, 19_800]) },
  { id: "nikkei", points: daily([50_000]) },
  { id: "gold", points: daily([4000]) },
  { id: "oil", points: daily([60]) },
  { id: "vix", points: daily([20, 25]) },
  { id: "bond", points: daily([4, 4.1]) },
  { id: "dollar", points: daily([120]) },
]

beforeEach(() => {
  db.assets = [asset({ id: "a", price: 150 })]
  db.operations = [buy("a", 10, 100)]
  market.series = async () => SERIES
})
afterEach(() => {
  market.series = async () => []
})

const open = (route = "/investments") =>
  renderApp(
    <Routes>
      <Route path="/investments/:assetId?" element={<Investments />} />
    </Routes>,
    {},
    { route },
  )
const panel = async () => within(await screen.findByRole("region", { name: "Mercado" }))

test("la lista resume el mercado igual que el detalle, y lo abre", async () => {
  open()
  const entry = await screen.findByRole("button", { name: /^Mercado.*S&P 500/ })
  expect(entry).toHaveTextContent("MercadoS&P 500 +1%Tensión")
  fireEvent.click(entry)

  const detail = await panel()
  expect(detail.getByRole("button", { name: /^S&P 500/ })).toHaveTextContent(
    "S&P 5006.060,00Último día +1%1 año +1%Cerca del máximo",
  )
  expect(detail.getByRole("button", { name: /^VIX/ })).toHaveTextContent(
    "25,00Último día +25%1 año Tensión",
  )
  expect(detail.getByRole("button", { name: /^Bono/ })).toHaveTextContent(
    "4,10%Último día +0,1 pts",
  )
  // Un solo cierre: no hay cambio que mostrar.
  expect(detail.getByRole("button", { name: /^Dólar global/ })).not.toHaveTextContent("%")
  expect(screen.queryByRole("region", { name: "Todo" })).not.toBeInTheDocument()
})

test("el color es sólo de lo que se gana o se pierde", async () => {
  open("/investments/mercado")
  const detail = await panel()
  const figure = async (name: RegExp, text: string) =>
    within(await detail.findByRole("button", { name })).getByText(text)
  expect(await figure(/^Nasdaq/, "−1%")).toHaveClass("text-destructive")
  expect(await figure(/^VIX/, "+25%")).not.toHaveClass("text-signal")
})

test("elegir un indicador dibuja su último año", async () => {
  open("/investments/mercado")
  const detail = await panel()
  expect(await detail.findByRole("img", { name: /, 1 año:/ })).toHaveAccessibleName(
    /^S&P 500, 1 año: 6\.060,00 el .*, promedio de 200 días 6\.000,30$/,
  )
  fireEvent.click(detail.getByRole("button", { name: /^Oro/ }))
  expect(detail.getByRole("img", { name: /, 1 año:/ })).toHaveAccessibleName(
    /^Oro, 1 año: \$4\.000,00/,
  )
})

test("lo que no llega se nombra y el resto se ve", async () => {
  market.series = async () => SERIES.filter((s) => s.id !== "vix")
  open("/investments/mercado")
  const detail = await panel()
  expect(await detail.findByRole("alert")).toHaveTextContent("No se actualizó: VIX.")
  expect(detail.getByRole("button", { name: /^S&P 500/ })).toBeInTheDocument()
})

test("si la función market falla se dice y no se dibuja nada", async () => {
  market.series = async () => {
    throw new Error("La función market está desactualizada")
  }
  open("/investments/mercado")
  const detail = await panel()
  expect(await detail.findByRole("alert")).toHaveTextContent("No se actualizó el mercado.")
  expect(detail.queryByRole("img")).not.toBeInTheDocument()
})

const choose = async (view: string) =>
  fireEvent.click((await panel()).getByRole("radio", { name: view }))

test("los sectores van del que más subió al que menos, en el plazo que se elija", async () => {
  const asked: string[] = []
  market.series = async (group) => {
    asked.push(group)
    if (group !== "sectors") return SERIES
    return [
      { id: "tech", points: daily([100, 100, ...flat(364, 150), 149]) },
      { id: "autos", points: daily([100, 100, ...flat(364, 100), 110]) },
      { id: "btc", points: daily([100, 100, ...flat(364, 60), 61]) },
    ]
  }
  open("/investments/mercado")
  const detail = await panel()
  await detail.findByRole("button", { name: /^S&P 500/ })
  // Lo que no se abrió no se pide.
  expect(asked).toEqual(["general"])
  await choose("Sectores")

  await detail.findByRole("button", { name: /^Autos/ })
  const order = () =>
    detail.getAllByRole("listitem").map((li) => li.textContent!.split("Último día")[0])
  expect(order()).toEqual(["Tecnología", "Autos", "Cripto (Bitcoin)"])
  fireEvent.click(detail.getByRole("button", { name: "Ordenar por último día" }))
  expect(order()).toEqual(["Autos", "Cripto (Bitcoin)", "Tecnología"])
})

test("la codicia de cripto cambia en puntos y nombra su fuente", async () => {
  market.series = async (group) =>
    group === "crypto" ? [{ id: "greed", points: daily([30, 19]) }] : SERIES
  open("/investments/mercado")
  await choose("Cripto")
  expect(
    await (await panel()).findByRole("button", { name: /^Miedo y codicia/ }),
  ).toHaveTextContent("Miedo y codicia19Último día −11 pts1 año Miedo extremo · Alternative.me")
})

test("la caída del gráfico es la que da la etiqueta, y cada día mira sus doce meses", () => {
  const r = reading("sp500", [200, ...flat(366, 100), 85])
  expect(r.days[0].drop).toBe(-50)
  expect(r.days.at(-1)!.drop).toBe(-15)
  expect(r.note).toBe("Corrección")
})

test("la comparación parte de hace un año, da lo mismo que la tabla y deja afuera lo que no es precio", async () => {
  open("/investments/mercado")
  const detail = await panel()
  const chart = await detail.findByRole("img", { name: /^Comparación/ })
  expect(chart).toHaveAccessibleName(/S&P 500 \+1%/)
  expect(chart).not.toHaveAccessibleName(/VIX|Bono/)
  expect(detail.getByRole("img", { name: /^S&P 500, caída/ })).toBeInTheDocument()
  // El VIX no tiene un máximo del que caerse.
  fireEvent.click(detail.getByRole("button", { name: /^VIX/ }))
  expect(detail.queryByRole("img", { name: /caída/ })).not.toBeInTheDocument()
})

test("cuenta los días de miedo y de codicia del último año, sin perder ninguno", async () => {
  // Un día por cada borde de las cinco clases.
  const edges = [0, 25, 26, 46, 47, 54, 55, 75, 76, 100]
  market.series = async (group) =>
    group === "crypto" ? [{ id: "greed", points: daily(edges) }] : SERIES
  open("/investments/mercado")
  await choose("Cripto")
  const detail = await panel()
  for (const name of ["Codicia extrema", "Codicia", "Neutral", "Miedo", "Miedo extremo"])
    expect((await detail.findByText(name, { selector: "dt" })).parentElement).toHaveTextContent(
      `${name}2`,
    )
})

test("cada rango mide desde su comienzo, y la etiqueta sigue mirando doce meses", () => {
  // 31 de marzo menos un mes: febrero no tiene 31.
  const points: MarketSeries["points"] = [
    ["2021-03-31", 50],
    ["2025-09-30", 200],
    ["2026-02-27", 80],
    ["2026-03-02", 90],
    ["2026-03-31", 100],
  ]
  const at = (i: number) => read(INDICATORS.general[0], points, RANGES[i])!
  expect(RANGES.map((_, i) => at(i).rangeChange)).toEqual([25, -50, -50, 100, 100])
  expect(at(0).days.map((p) => p.day)).toEqual(["2026-03-02", "2026-03-31"])
  expect(at(0).note).toBe("Mercado bajista")
})

test("cambiar el rango cambia el gráfico, la tabla y la comparación, y sigue al cambiar de vista", async () => {
  market.series = async (group) =>
    group === "general"
      ? [
          { id: "sp500", points: daily([...flat(400, 50), ...flat(60, 100), 110]) },
          { id: "nasdaq", points: daily([...flat(400, 50), ...flat(60, 100), 120]) },
        ]
      : [{ id: "greed", points: daily([...flat(100, 80), ...flat(20, 10)]) }]
  open("/investments/mercado")
  const detail = await panel()
  expect(await detail.findByRole("button", { name: /^S&P 500/ })).toHaveTextContent("1 año +120%")
  await choose("1 mes")
  expect(detail.getByRole("button", { name: /^S&P 500/ })).toHaveTextContent("1 mes +10%")
  expect(detail.getByRole("img", { name: /^S&P 500, 1 mes:/ })).toBeInTheDocument()
  expect(detail.getByRole("img", { name: /^Comparación/ })).toHaveAccessibleName(
    "Comparación en 1 mes: Nasdaq +20%, S&P 500 +10%, Promedio +15%",
  )
  await choose("Cripto")
  expect(
    (await detail.findByText("Codicia extrema", { selector: "dt" })).parentElement,
  ).toHaveTextContent("Codicia extrema9")
})

test("el promedio de la comparación arrastra el último cierre si una serie no operó ese día", async () => {
  market.series = async () => [
    {
      id: "sp500",
      points: [
        ["2026-03-09", 100],
        ["2026-03-10", 110],
      ],
    },
    {
      id: "nasdaq",
      points: [
        ["2026-03-09", 100],
        ["2026-03-11", 130],
      ],
    },
  ]
  open("/investments/mercado")
  const detail = await panel()
  expect(await detail.findByRole("img", { name: /^Comparación/ })).toHaveAccessibleName(
    "Comparación en 1 año: Nasdaq +30%, S&P 500 +10%, Promedio +20%",
  )
})

test("mientras carga, la forma de la vista ocupa su lugar y se va cuando llegan los datos", async () => {
  let arrive = (_: MarketSeries[]) => {}
  market.series = () => new Promise((resolve) => (arrive = resolve))
  open("/investments/mercado")
  const region = await screen.findByRole("region", { name: "Mercado" })
  const blocks = () => region.querySelectorAll("[data-slot=skeleton]").length
  expect(blocks()).toBeGreaterThan(INDICATORS.general.length)
  arrive(SERIES)
  await within(region).findByRole("button", { name: /^S&P 500/ })
  expect(blocks()).toBe(0)
})
