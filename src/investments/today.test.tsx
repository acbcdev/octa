import { setStored } from "@/core/hooks/use-stored"
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { MemoryRouter, Route, Routes } from "react-router-dom"
import { store } from "@/core/store"
import { shortDay, timeText } from "@/investments/format"
import { Investments } from "@/investments/investments"
import { InvestmentsToday } from "@/investments/today"
import { Review } from "@/review/review"
import { asset, buy, db, dividend, market, sell, shown } from "@/test/investments"
import { goal, habit, note, notebook, renderApp } from "@/test/harness"
import { stubTrm, trm } from "@/test/trm"
import type { Snapshot } from "@/core/store/types"

vi.mock("@/core/store", async () => {
  const { fakeStore } = await import("@/test/investments")
  return { store: fakeStore() }
})

stubTrm()

const reset = () => {
  db.assets = []
  db.operations = []
  Object.assign(db, { notebooks: [], notes: [], habits: [], saved: [], due: [], goals: [] })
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

test("sin ningún Activo no se dibuja; ?asset=1 compra el primero y aparece", async () => {
  renderApp(<InvestmentsToday />, {}, { route: "/?asset=1" })
  const dialog = within(await screen.findByRole("dialog", { name: "Agregar activo" }))
  expect(screen.queryByRole("region", { name: /^Inversiones/ })).toBeNull()
  fireEvent.click(await dialog.findByText("Apple Inc."))
  fireEvent.change(await dialog.findByLabelText("Cantidad"), { target: { value: "2" } })
  fireEvent.change(dialog.getByLabelText(/^Precio/), { target: { value: "100" } })
  fireEvent.click(dialog.getByRole("button", { name: /^(Comprar|Guardar|Agregar)/ }))
  await section()
  // El Activo se guarda antes que la compra: las dos tienen que llegar.
  await waitFor(() => expect(db.operations).toHaveLength(1))
  expect(db.assets).toHaveLength(1)
})

test("sin Operaciones lo dice y lleva a Inversiones, aunque se sigan Activos", async () => {
  db.assets = [asset({ id: "c", name: "Costco" })]
  open()
  const region = within(await section())
  expect(region.getByText("Sin inversiones.")).toBeInTheDocument()
  expect(region.getByRole("link", { name: "Agregar" })).toHaveAttribute("href", "/investments")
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
const breakdown = async () => within(await section()).getByRole("group", { name: "Desglose" })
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
  expect(value(total, "Valor").parentElement).toHaveTextContent("$660,00COP$2.442.000")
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
const inPesos = () => setStored("bita-currency", "cop")

test("en USD el desglose no habla del dólar y suma la ganancia", async () => {
  fourLines()
  open()

  const lines = await breakdown()
  expect(lines.textContent).toBe("Sin vender+$60,00Vendido+$200,00Dividendos+$20,00")
  expect(value(await summary(), "Ganancia")).toHaveTextContent("+$280,00")
})

test("en USD las líneas suman la ganancia que se ve, aunque cada una se redondee", async () => {
  // Sin vender 0,004 × 3 acciones de fracción: redondeadas por separado faltaría un centavo.
  db.assets = [priced({ id: "a", name: "Apple", price: 110.0004 })]
  db.operations = [
    buy("a", 10, 100),
    sell("a", 4, 150.001, { day: "2026-02-01" }),
    dividend("a", 20.004, { day: "2026-03-01" }),
  ]
  open()

  const box = await breakdown()
  const amount = (text: string) =>
    Number(
      text
        .replace("−", "-")
        .replace(/[^\d,-]/g, "")
        .replace(",", "."),
    )
  const sum = [...box.querySelectorAll("dd")].reduce((n, dd) => n + amount(dd.textContent!), 0)
  const gain = value(await summary(), "Ganancia").firstChild!.textContent!
  expect(sum).toBeCloseTo(amount(gain), 6)
})

test("en COP las líneas del desglose suman la ganancia total", async () => {
  fourLines()
  open()
  inPesos()

  const box = await breakdown()
  const lines = LINES.map((term) => value(box, term).textContent!)
  expect(lines).toEqual(["+$222.000", "−$180.000", "+$740.000", "+$76.000"])
  const sum = lines.reduce((n, line) => n + pesos(line), 0)
  expect(sum).toBe(pesos(value(await summary(), "Ganancia").firstChild!.textContent!))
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
  inPesos()

  const box = await breakdown()
  const sum = LINES.flatMap((term) => within(box).queryByText(term, { selector: "dt" }) ?? [])
    .map((title) => pesos(title.nextElementSibling!.textContent!))
    .reduce((a, b) => a + b, 0)
  expect(sum).toBe(pesos(value(await summary(), "Ganancia").firstChild!.textContent!))
})

test("una línea en cero no aparece", async () => {
  // Comprado a la TRM de hoy: ni dólar, ni ventas, ni dividendos.
  db.assets = [priced({ id: "a", name: "Apple", price: 110 })]
  db.operations = [buy("a", 10, 100, { rate: 3700 })]
  trm.rate = () => 3700
  open()
  inPesos()

  const box = await breakdown()
  expect(value(box, "Activo sin vender")).toHaveTextContent("+$370.000")
  for (const term of ["Dólar sin vender", "Vendido", "Dividendos"])
    expect(within(box).queryByText(term)).not.toBeInTheDocument()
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
  const lines = await breakdown()
  const screenTotal = within(screen.getByRole("region", { name: "Todo" }))
  // La fila de la pantalla es "USD COP"; en la sección el desglose es en la principal.
  const cells = (name: string) =>
    within(screenTotal.getByRole("row", { name: new RegExp(`^${name}`) }))
      .getAllByRole("cell")
      .map((cell) => cell.textContent)
  const gain = value(today, "Ganancia")

  expect(cells("Ganancia")).toEqual([
    gain.firstChild!.textContent,
    gain.nextElementSibling!.textContent,
  ])
  expect("Valor" + cells("Valor").join("")).toBe(value(today, "Valor").parentElement!.textContent!)
  expect(cells("Vendido")[0]).toBe(value(lines, "Vendido").textContent)
  expect(cells("Dividendos")[0]).toBe(value(lines, "Dividendos").textContent)
})

test("un Activo que no costó nada muestra la ganancia sin porcentaje", async () => {
  db.assets = [priced({ id: "a", symbol: "AAPL", name: "Apple", price: 110 })]
  db.operations = [buy("a", 1, 0)]
  open()

  expect((await rows()).map((row) => row.textContent)).toEqual(["Apple100%$110,00+$110,00"])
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

const names = async () =>
  (await rows()).map((row) => row.querySelector("[title]")!.getAttribute("title"))

// Diez Activos, una unidad de cada uno a $10: valen de 100 (A) a 10 (J).
function tenAssets() {
  db.assets = [..."ABCDEFGHIJ"].map((name, i) =>
    priced({ id: name, symbol: name, name, price: 100 - i * 10 }),
  )
  db.operations = db.assets.map((a) => buy(a.id, 1, 10))
  trm.rate = () => 4000
}

// El ancho que mide la lista y el gráfico: jsdom no tiene layout.
function measure(width: number) {
  const original = globalThis.ResizeObserver
  globalThis.ResizeObserver = class {
    constructor(private notify: ResizeObserverCallback) {}
    observe() {
      this.notify([{ contentRect: { width, height: 200 } } as ResizeObserverEntry], this)
    }
    unobserve() {}
    disconnect() {}
  }
  onTestFinished(() => void (globalThis.ResizeObserver = original))
}

test("la lista son dos filas de Activos, de mayor a menor valor, y el resto en '+N más'", async () => {
  tenAssets()
  open()

  expect(await names()).toEqual([..."ABCDEFGH"])
  expect((await rows())[0].textContent).toBe("A18,2%$100,00+900%+$90,00")
  expect(screen.getByRole("link", { name: "+2 más" })).toHaveAttribute("href", "/investments")
})

test("en angosto son dos columnas: cuatro Activos", async () => {
  measure(340)
  tenAssets()
  open()

  expect(await names()).toEqual([..."ABCD"])
  expect(screen.getByRole("link", { name: "+6 más" })).toBeInTheDocument()
})

test("ordenar cambia cuáles entran; Recuperar pone primero el más cercano a su costo", async () => {
  // A gana; B debe subir 100% y C 25% para recuperar lo que costaron.
  db.assets = [
    priced({ id: "A", symbol: "A", name: "A", price: 30 }),
    priced({ id: "B", symbol: "B", name: "B", price: 50 }),
    priced({ id: "C", symbol: "C", name: "C", price: 8 }),
  ]
  db.operations = [buy("A", 1, 10), buy("B", 1, 100), buy("C", 1, 10)]
  open()

  const region = within(await section())
  expect(await names()).toEqual(["B", "A", "C"])
  fireEvent.click(region.getByRole("button", { name: "Ganancia" }))
  expect(await names()).toEqual(["A", "C", "B"])
  fireEvent.click(region.getByRole("button", { name: "Recuperar" }))
  expect(await names()).toEqual(["C", "B", "A"])
  const [c, b, a] = await rows()
  expect(c).toHaveTextContent("sube +25%")
  expect(b).toHaveTextContent("sube +100%")
  expect(a).not.toHaveTextContent("sube")
})

const picked = async () => within(await section()).getByRole("radio", { checked: true }).textContent

test("cada visita abre la vista siguiente, aunque se haya elegido a mano", async () => {
  fourLines()
  localStorage.removeItem("octa:investments-today-view")
  // renderApp borra localStorage, que entre visitas reales se conserva.
  const visit = async () => {
    const next = localStorage.getItem("octa:investments-today-view")
    cleanup()
    open()
    if (next) localStorage.setItem("octa:investments-today-view", next)
    return picked()
  }

  expect(await visit()).toBe("Lista")
  expect(await visit()).toBe("Dispersión")
  expect(await visit()).toBe("Mapa")
  expect(await visit()).toBe("Lista")
  fireEvent.click(within(await section()).getByRole("radio", { name: "Dispersión" }))
  expect(await visit()).toBe("Mapa")
})

test("la dispersión pone cada Activo como un link a su detalle", async () => {
  measure(700)
  tenAssets()
  open()

  fireEvent.click(within(await section()).getByRole("radio", { name: "Dispersión" }))

  const links = (await rows()).map((row) => within(row).getByRole("link"))
  expect(links.map((link) => link.getAttribute("href"))).toEqual(
    [..."ABCDEFGHIJ"].map((id) => `/investments/${id}`),
  )
})

test("el mapa da un tile a los 9 Activos más grandes si sobra más de uno", async () => {
  measure(700)
  tenAssets()
  db.assets.push(priced({ id: "K", symbol: "K", name: "K", price: 5 }))
  db.operations.push(buy("K", 1, 10))
  open()

  fireEvent.click(within(await section()).getByRole("radio", { name: "Mapa" }))

  expect((await rows()).map((row) => within(row).getByRole("link").getAttribute("href"))).toEqual(
    [..."ABCDEFGHI"].map((id) => `/investments/${id}`),
  )
  expect(screen.getByRole("link", { name: /^\+2/ })).toHaveAttribute("href", "/investments")
})

test("en Hoy las flechas y Enter sobre los controles de la sección no son de Repaso", async () => {
  fourLines()
  renderApp(
    <main>
      <Review />
    </main>,
  )
  const region = within(await section())
  const controls = [
    region.getByRole("radio", { name: "Lista" }),
    region.getByRole("button", { name: "Valor" }),
  ]

  // Los atajos de Repaso escuchan en document: ahí no tiene que llegar nada.
  const heard = vi.fn()
  document.addEventListener("keydown", heard)
  onTestFinished(() => document.removeEventListener("keydown", heard))
  for (const control of controls) {
    act(() => control.focus())
    for (const key of ["Enter", "ArrowLeft", "ArrowRight"])
      fireEvent.keyDown(control, { key, code: key })
  }
  expect(heard).not.toHaveBeenCalled()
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

test("sin precios lista cantidad y costo promedio en dos filas, sin totales ni ceros", async () => {
  const held = [..."ABCDEFGHIJ"]
  db.assets = held.map((name) => asset({ id: name, symbol: name, name }))
  // Cada uno cuesta menos que el anterior.
  db.operations = held.flatMap((name, i) => [buy(name, 2, 100 - i), buy(name, 2, 200 - i)])
  open()

  const region = await section()
  const texts = (await rows()).map((row) => row.textContent)
  expect(texts).toHaveLength(9)
  expect(texts[0]).toBe("A4 a $150,00")
  expect(texts.at(-1)).toBe("+2 más")
  expect(within(region).queryByRole("group", { name: "Total" })).not.toBeInTheDocument()
  expect(within(region).queryByRole("radio")).not.toBeInTheDocument()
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
  expect(button).toHaveTextContent(shown(timeText(AT)))
  fireEvent.click(button)
  await waitFor(() => expect(button).toHaveTextContent(shown(timeText(LATER))))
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
  expect(button.textContent).toBe(`Actualizar precios${timeText(at)}`)
  expect(button.textContent).not.toContain(shortDay(at))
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
  expect(button.textContent).toBe(`Actualizar precios${timeText(at)}`)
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
  expect(value(total, "Valor").parentElement).toHaveTextContent("COP$2.442.000")
  expect((await rows()).map((row) => row.textContent)).toEqual(["Apple100%$660,00+28%+$280,00"])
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
  // Ocho Activos: dos filas de cuatro.
  expect(loading(<InvestmentsToday />)!.querySelectorAll("li")).toHaveLength(8)
  cleanup()
  // Y en el skeleton de todo Hoy.
  expect(loading(<Review />)).not.toBeNull()
  cleanup()
  // Quien no tiene Inversiones no ve su hueco.
  localStorage.removeItem("octa:sample")
  expect(loading(<InvestmentsToday />)).toBeNull()
  pending.mockRestore()
})

test("en Hoy va después de Metas y antes de Notebooks", async () => {
  fourLines()
  db.habits = [habit()]
  db.goals = [goal()]
  db.notebooks = [notebook({ id: "c1" })]
  const row = { user_id: "u", deleted_at: null, created_at: "2026-01-01T00:00:00Z" }
  db.saved = [{ ...row, id: "s", text: "Una charla", image: null, seen_at: null }]
  db.due = [
    {
      ...row,
      id: "d",
      name: "Netflix",
      day: "2030-01-01",
      cycle: "month",
      amount: 20,
      currency: "USD",
      remind_days: null,
    },
  ]
  renderApp(<Review />)

  await section()
  const headings = screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)
  const at = (name: string) => headings.findIndex((text) => text!.startsWith(name))
  expect(at("Ver luego")).toBe(at("Hábitos") + 1)
  expect(at("Suscripciones y fechas")).toBe(at("Ver luego") + 1)
  expect(at("Metas")).toBe(at("Suscripciones y fechas") + 1)
  expect(at("Inversiones")).toBe(at("Metas") + 1)
  expect(at("Notebooks")).toBe(at("Inversiones") + 1)
})

test("Enter sobre un link de la sección es del link, no del atajo de Repaso", async () => {
  fourLines()
  db.notebooks = [notebook({ id: "c1" })]
  db.notes = [note({ notebook_id: "c1" })] as unknown as Snapshot["notes"]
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
      `Actualizar precios${timeText(AT)}Todos` +
      "Valor$660,00COP$2.442.000" +
      "Ganancia+$280,00+28%+COP$858.000" +
      "ListaDispersiónMapa" +
      "ValorGananciaRecuperar" +
      "Apple100%$660,00+28%+$280,00" +
      "Sin vender+$60,00Vendido+$200,00Dividendos+$20,00",
  )
})
