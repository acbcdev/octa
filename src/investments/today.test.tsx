import { setStored } from "@/core/hooks/use-stored"
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { MemoryRouter, Route, Routes } from "react-router-dom"
import { store } from "@/core/store"
import { Investments } from "@/investments/investments"
import { InvestmentsToday } from "@/investments/today"
import { Review } from "@/review/review"
import { asset, buy, db, dividend, market, sell } from "@/test/investments"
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
afterEach(reset)

// Hora local: la sección muestra la hora del navegador.
const AT = new Date("2026-03-10T14:42").toISOString()
const priced = (over: Parameters<typeof asset>[0]) =>
  asset({ price_currency: "USD", price_source: "Alpaca", price_at: AT, ...over })

const open = () => renderApp(<InvestmentsToday />)
const section = () => screen.findByRole("region", { name: /^Inversiones/ })

test("la cabecera dice cuántos Activos hay, y el título y Todos abren Inversiones", async () => {
  db.assets = [
    asset({ id: "a", name: "Apple" }),
    asset({ id: "k", name: "Coca-Cola", symbol: "KO" }),
    // Seguido sin comprar: no cuenta.
    asset({ id: "c", name: "Costco", symbol: "COST" }),
  ]
  db.operations = [buy("a", 1, 100), buy("k", 1, 50)]
  open()

  const region = within(await section())
  const title = region.getByRole("link", { name: /^Inversiones ?2 activos$/ })
  expect(title).toHaveAttribute("href", "/investments")
  expect(region.getByRole("link", { name: "Todos" })).toHaveAttribute("href", "/investments")
})

const absent = async () => {
  // La sección sale del Snapshot: esperar a que llegue antes de afirmar que no está.
  await act(() => new Promise((resolve) => setTimeout(resolve, 20)))
  expect(screen.queryByRole("region", { name: /^Inversiones/ })).not.toBeInTheDocument()
  expect(document.querySelector("[data-slot=skeleton]")).toBeNull()
}

test("sin Operaciones no aparece, aunque se sigan Activos", async () => {
  db.assets = [asset({ id: "c", name: "Costco" })]
  open()
  await absent()
})

test("en modo local no aparece", async () => {
  db.assets = [asset({ id: "a" })]
  db.operations = [buy("a", 1, 100)]
  const local = store as { mode: string }
  local.mode = "local"
  open()
  await absent()
  local.mode = "supabase"
})

// 10 a $100 con el dólar a 4.000; se venden 4 a $150 (a 3.900) y entra un dividendo de $20 (a
// 3.800). Hoy: 6 acciones a $110 con la TRM a 3.700. A mano:
//   Activo sin vender  (660 − 600) × 3.700        = +222.000
//   Dólar sin vender   600 × 3.700 − 2.400.000    = −180.000
//   Vendido            600 × 3.900 − 1.600.000    = +740.000
//   Dividendos         20 × 3.800                 =  +76.000
//   Ganancia                                      = +858.000 sobre 4.000.000 invertidos (21,5%)
function fourLines() {
  db.assets = [priced({ id: "a", name: "Apple", price: 110 })]
  db.operations = [
    buy("a", 10, 100),
    sell("a", 4, 150, { day: "2026-02-01", rate: 3900 }),
    dividend("a", 20, { day: "2026-03-01", rate: 3800 }),
  ]
  trm.rate = () => 3700
}

const summary = async () => within(await section()).getByRole("group", { name: "Total" })
const value = (region: HTMLElement, term: string) =>
  within(region).getByText(term, { selector: "dt" }).nextElementSibling!

test("muestra ganancia y valor en USD y COP, y el porcentaje, con el color de la ganancia en USD", async () => {
  fourLines()
  open()

  const total = await summary()
  const gain = within(total).getByText("+$280,00")
  expect(gain).toHaveClass("text-signal")
  const cop = within(total).getByText("+COP$858.000")
  expect(cop.closest(".text-signal, .text-destructive")).toBeNull()
  expect(total).toHaveTextContent("+28%")
  expect(value(total, "Valor")).toHaveTextContent("$660,00COP$2.442.000")
})

test("con COP como moneda principal va en rojo si se pierde en COP aunque en USD se gane", async () => {
  // $1.000 a 4.000, sube 1% y el dólar baja a 3.700 → +$10 y −263.000 pesos.
  db.assets = [priced({ id: "a", name: "Apple", price: 101 })]
  db.operations = [buy("a", 10, 100)]
  trm.rate = () => 3700
  open()
  setStored("bita-currency", "cop")

  const total = await summary()
  expect(within(total).getByText("−$263.000")).toHaveClass("text-destructive")
  expect(within(total).getByText("+US$10,00").closest(".text-signal")).toBeNull()
})

const pesos = (text: string) => Number(text.replace("−", "-").replace(/[^\d-]/g, ""))
const LINES = ["Activo sin vender", "Dólar sin vender", "Vendido", "Dividendos"]

test("las líneas del desglose suman la ganancia total", async () => {
  fourLines()
  open()

  const total = await summary()
  const lines = LINES.map((term) => value(total, term).textContent!)
  expect(lines).toEqual(["+COP$222.000", "−COP$180.000", "+COP$740.000", "+COP$76.000"])
  const sum = lines.reduce((n, line) => n + pesos(line), 0)
  expect(sum).toBe(
    pesos(within(total).getByText(/^[+−]COP\$/, { selector: "p > span" }).textContent!),
  )
})

// Cifras con fracciones de peso: redondeadas una por una, las líneas no daban el total.
test.each([
  { state: "con acciones en la mano", sold: 4 },
  { state: "con todo vendido", sold: 10 },
])("las líneas suman la ganancia también con fracciones de peso, $state", async ({ sold }) => {
  db.assets = [priced({ id: "a", name: "Apple", price: 110.000018 })]
  db.operations = [
    buy("a", 10, 100),
    sell("a", sold, 150, { day: "2026-02-01", rate: 3900.00027 }),
    dividend("a", 20, { day: "2026-03-01", rate: 3800.02 }),
  ]
  trm.rate = () => 3700.0007
  open()

  const total = await summary()
  const sum = LINES.flatMap((term) => within(total).queryByText(term, { selector: "dt" }) ?? [])
    .map((title) => pesos(title.nextElementSibling!.textContent!))
    .reduce((a, b) => a + b, 0)
  expect(sum).toBe(
    pesos(within(total).getByText(/^[+−]COP\$/, { selector: "p > span" }).textContent!),
  )
})

test("una línea en cero no aparece", async () => {
  // Comprado a la TRM de hoy: ni dólar, ni ventas, ni dividendos.
  db.assets = [priced({ id: "a", name: "Apple", price: 110 })]
  db.operations = [buy("a", 10, 100, { rate: 3700 })]
  trm.rate = () => 3700
  open()

  const total = await summary()
  expect(value(total, "Activo sin vender")).toHaveTextContent("+COP$370.000")
  for (const term of ["Dólar sin vender", "Vendido", "Dividendos"])
    expect(within(total).queryByText(term)).not.toBeInTheDocument()
})

test("ganancia, valor, Vendido y Dividendos son los de la pantalla Inversiones", async () => {
  fourLines()
  // Una segunda fila, para que el total no sea el de un solo Activo.
  db.assets.push(priced({ id: "k", name: "Coca-Cola", symbol: "KO", price: 50 }))
  db.operations.push(
    buy("k", 4, 40),
    sell("k", 1, 70, { day: "2026-02-10", rate: 3950 }),
    dividend("k", 5, { day: "2026-03-05", rate: 3750 }),
  )
  renderApp(
    <>
      <InvestmentsToday />
      <Investments />
    </>,
  )

  const today = await summary()
  const screenTotal = within(screen.getByRole("region", { name: "Todo" }))
  // La fila de la pantalla es "USD COP"; en la sección el desglose es en COP.
  const cells = (name: string) =>
    within(screenTotal.getByRole("row", { name: new RegExp(`^${name}`) }))
      .getAllByRole("cell")
      .map((cell) => cell.textContent)

  expect(cells("Ganancia")).toEqual([
    value(today, "Ganancia").textContent,
    within(today).getByText(/^[+−]COP\$/, { selector: "p > span" }).textContent,
  ])
  expect(cells("Valor").join("")).toBe(value(today, "Valor").textContent!)
  expect(cells("Vendido")[1]).toBe(value(today, "Vendido").textContent)
  expect(cells("Dividendos")[1]).toBe(value(today, "Dividendos").textContent)
})

// Una unidad de cada uno, comprada a $10 con la TRM de hoy (4.000). El valor total es $1.000.
function sevenAssets() {
  const worth = { Gap: 20, Apple: 400, Ford: 30, Costco: 150, eBay: 50, Broadcom: 250, Disney: 100 }
  db.assets = Object.entries(worth).map(([name, price]) =>
    priced({ id: name, symbol: name, name, price }),
  )
  db.operations = db.assets.map((a) => buy(a.id, 1, 10))
  // Vendido del todo: cuenta como Activo, pero no vale nada hoy.
  db.assets.push(priced({ id: "i", symbol: "INTC", name: "Intel", price: 30 }))
  db.operations.push(buy("i", 1, 10), sell("i", 1, 20, { day: "2026-02-01" }))
  trm.rate = () => 4000
}

const rows = async () => within(await section()).getAllByRole("listitem")

test("lista los 5 Activos de mayor valor y junta el resto en 'N más'", async () => {
  sevenAssets()
  open()

  expect((await rows()).map((row) => row.textContent)).toEqual([
    "Apple$400,00+$390,0040%",
    "Broadcom$250,00+$240,0025%",
    "Costco$150,00+$140,0015%",
    "Disney$100,00+$90,0010%",
    "eBay$50,00+$40,005%",
    "2 más5%",
  ])
  expect(screen.getByRole("link", { name: /^Inversiones ?8 activos$/ })).toBeInTheDocument()
  // En mobile la fila no muestra el valor.
  expect(screen.getByText("$400,00")).toHaveClass("max-md:hidden")
})

test("la barra reparte el valor total por Activo, sin color", async () => {
  sevenAssets()
  open()

  await section()
  const bar = document.querySelector("[data-slot=allocation]")!
  const parts = [...bar.children] as HTMLElement[]
  const shares = parts.map((part) => Number(part.style.flexGrow))
  for (const [i, share] of [0.4, 0.25, 0.15, 0.1, 0.05, 0.05].entries())
    expect(shares[i]).toBeCloseTo(share)
  expect(shares).toHaveLength(6)
  // Sólo tinta sobre la card (ADR 0023).
  for (const part of parts) expect(part.getAttribute("style")).toContain("var(--foreground)")
})

test("tocar un Activo abre su detalle en Inversiones", async () => {
  fourLines()
  renderApp(
    <Routes>
      <Route path="/" element={<InvestmentsToday />} />
      <Route path="/investments/:assetId?" element={<Investments />} />
    </Routes>,
  )

  fireEvent.click(within(await section()).getByRole("link", { name: /^Apple/ }))

  const detail = await screen.findByRole("region", { name: "Apple" })
  expect(within(detail).getByRole("row", { name: /Ganancia/ })).toHaveTextContent("+COP$858.000")
})

test("sin precios lista cantidad y costo promedio, sin totales ni barra ni ceros", async () => {
  const names = ["Apple", "Broadcom", "Costco", "Disney", "eBay", "Ford"]
  db.assets = names.map((name) => asset({ id: name, symbol: name, name }))
  // Cada uno cuesta menos que el anterior.
  db.operations = names.flatMap((name, i) => [buy(name, 2, 100 - i), buy(name, 2, 200 - i)])
  open()

  const region = await section()
  expect((await rows()).map((row) => row.textContent)).toEqual([
    "Apple4 a $150,00",
    "Broadcom4 a $149,00",
    "Costco4 a $148,00",
    "Disney4 a $147,00",
    "eBay4 a $146,00",
    "1 más",
  ])
  expect(within(region).queryByRole("group", { name: "Total" })).not.toBeInTheDocument()
  expect(region.querySelector("[data-slot=allocation]")).toBeNull()
  expect(region).not.toHaveTextContent("COP$0")
  expect(region).not.toHaveTextContent("%")
})

const LATER = new Date("2026-03-11T09:05").toISOString()
const refreshButton = async () =>
  within(await section()).getByRole("button", { name: /Actualizar precios/ })

test("la cabecera muestra la hora de los precios, y el botón pide todo y trae lo nuevo", async () => {
  fourLines()
  const asked: boolean[] = []
  market.refresh = async (force) => {
    asked.push(force)
    if (!force) return { updated: 0, failed: [] }
    Object.assign(db.assets[0], { price: 120, price_at: LATER })
    return { updated: 1, failed: [] }
  }
  open()

  const button = await refreshButton()
  expect(button).toHaveTextContent("10 mar., 2:42 p.m.")
  fireEvent.click(button)
  await waitFor(() => expect(button).toHaveTextContent("11 mar., 9:05 a.m."))
  expect(asked.at(-1)).toBe(true)
  // 6 acciones a $10 más, con la TRM a 3.700.
  expect(value(await summary(), "Ganancia")).toHaveTextContent("+$340,00")
})

test("si la actualización falla, la cabecera alerta y muestra la fecha de los últimos precios", async () => {
  // Precios de hoy: sin fallo sólo se ve la hora.
  const today = new Date()
  today.setHours(0, 5, 0, 0)
  const at = today.toISOString()
  const date = today.toLocaleDateString("es-CO", { day: "numeric", month: "short" })
  fourLines()
  db.assets[0].price_at = at
  trm.rate = () => 3700
  open()

  const button = await refreshButton()
  expect(button.textContent).toBe("Actualizar precios12:05 a.m.")
  expect(within(await section()).queryByRole("alert")).not.toBeInTheDocument()

  market.refresh = async () => ({ updated: 0, failed: ["Apple"] })
  fireEvent.click(button)
  expect(await within(await section()).findByRole("alert")).toHaveTextContent(
    "No se actualizó: Apple.",
  )
  expect(button.textContent).toBe(`Actualizar precios${date.replace(" de ", " ")}`)
  // Los números siguen siendo los del último precio.
  expect(value(await summary(), "Ganancia")).toHaveTextContent("+$280,00")

  // Sólo falla la TRM: el mismo aviso.
  market.refresh = async () => ({ updated: 0, failed: [] })
  trm.down = ["datos.gov.co", "vercel.app"]
  fireEvent.click(button)
  await waitFor(async () =>
    expect(within(await section()).getByRole("alert")).toHaveTextContent("No se actualizó: TRM."),
  )
  expect(value(await summary(), "Ganancia")).toHaveTextContent("+$280,00")
  trm.down = []

  market.refresh = async () => {
    throw new Error("sin red")
  }
  fireEvent.click(button)
  await waitFor(async () =>
    expect(within(await section()).getByRole("alert")).toHaveTextContent(
      "No se actualizaron los precios.",
    ),
  )

  market.refresh = async () => ({ updated: 0, failed: [] })
  fireEvent.click(button)
  await waitFor(async () =>
    expect(within(await section()).queryByRole("alert")).not.toBeInTheDocument(),
  )
  expect(button.textContent).toBe("Actualizar precios12:05 a.m.")
})

test("un Activo con historial incompleto queda fuera del total y se nombra al lado", async () => {
  fourLines()
  db.assets.push(priced({ id: "g", symbol: "GOOGL", name: "Alphabet", price: 300 }))
  // Se vendió más de lo comprado.
  db.operations.push(buy("g", 1, 100), sell("g", 2, 300, { day: "2026-02-01" }))
  open()

  const total = await summary()
  expect(total).toHaveTextContent("sin Alphabet")
  expect(value(total, "Ganancia")).toHaveTextContent("+$280,00")
  expect(value(total, "Valor")).toHaveTextContent("COP$2.442.000")
  expect((await rows()).map((row) => row.textContent)).toEqual(["Apple$660,00+$280,00100%"])
  expect(screen.getByRole("link", { name: /^Inversiones ?2 activos$/ })).toBeInTheDocument()
})

test("mientras carga muestra un skeleton con la forma de la sección", async () => {
  sevenAssets()
  open()
  await section()
  // La carga anterior dejó la forma; la próxima todavía no trae el Snapshot.
  const sample = localStorage.getItem("octa:sample")!
  cleanup()

  const pending = vi.spyOn(store, "snapshot").mockReturnValue(new Promise(() => {}))
  const loading = (ui: React.ReactNode) => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter>{ui}</MemoryRouter>
      </QueryClientProvider>,
    )
    return document.querySelector("[data-slot=investments-skeleton]")
  }
  localStorage.setItem("octa:sample", sample)
  // Ocho Activos: cinco filas y "N más".
  expect(loading(<InvestmentsToday />)!.querySelectorAll("li")).toHaveLength(6)
  cleanup()
  // Y en el skeleton de todo Hoy.
  expect(loading(<Review />)).not.toBeNull()
  cleanup()
  // Quien no tiene Inversiones no ve un hueco que después desaparece.
  localStorage.removeItem("octa:sample")
  expect(loading(<InvestmentsToday />)).toBeNull()
  pending.mockRestore()
})

test("en Hoy va entre Hábitos y Notebooks", async () => {
  fourLines()
  renderApp(<Review />)

  await section()
  const headings = screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)
  const at = (name: string) => headings.findIndex((text) => text!.startsWith(name))
  expect(at("Inversiones")).toBe(at("Hábitos") + 1)
  expect(at("Notebooks")).toBe(at("Inversiones") + 1)
})

test("Enter sobre un link de la sección es del link, no del atajo de Repaso", async () => {
  fourLines()
  // El Shell pone cada pantalla dentro de <main>.
  renderApp(
    <main>
      <Review />
    </main>,
  )
  const link = within(await section()).getByRole("link", { name: /^Apple/ })
  const enter = { key: "Enter", code: "Enter" }

  // fireEvent devuelve false si alguien hizo preventDefault: el browser no abriría el link.
  link.focus()
  expect(fireEvent.keyDown(link, enter)).toBe(true)
  // Fuera de un link Enter sigue siendo de Repaso.
  link.blur()
  expect(fireEvent.keyDown(document.body, enter)).toBe(false)
})

test("no muestra el cambio del día: la sección es sólo esto", async () => {
  fourLines()
  open()

  await summary()
  expect((await section()).textContent).toBe(
    "Inversiones1 activo" +
      "Actualizar precios10 mar., 2:42 p.m.Todos" +
      "Ganancia+$280,00+COP$858.000+28%" +
      "Activo sin vender+COP$222.000Dólar sin vender−COP$180.000Vendido+COP$740.000Dividendos+COP$76.000" +
      "Valor$660,00COP$2.442.000" +
      "Apple$660,00+$280,00100%",
  )
})
