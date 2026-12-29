import { act, fireEvent, screen, waitFor, within } from "@testing-library/react"
import { Route, Routes } from "react-router-dom"
import { store } from "@/core/store"
import { importTool } from "@/investments/import"
import { Investments } from "@/investments/investments"
import { asset, buy, db, sell } from "@/test/investments"
import { renderApp } from "@/test/harness"
import { stubTrm, trm } from "@/test/trm"

vi.mock("@/core/store", async () => {
  const { fakeStore } = await import("@/test/investments")
  return { store: fakeStore() }
})

stubTrm()

// Las TRM de los días que se piden; ningún otro tiene una publicada.
const TRM: Record<string, number> = { "2025-02-11": 4118, "2025-02-12": 4101.5 }

beforeEach(() => {
  trm.rate = (day) => TRM[day]
  db.assets = []
  db.operations = []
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

test("sin Activos se ve el estado vacío", async () => {
  open()

  expect(await screen.findByRole("heading", { name: "Traé tus inversiones" })).toBeInTheDocument()
})

test("lista cada Activo con cantidad y costo promedio; sin precio la ganancia queda vacía", async () => {
  db.assets = [asset({ id: "a", name: "Apple" })]
  db.operations = [buy("a", 10, 100), buy("a", 10, 200)]
  open()

  const apple = within(await list()).getByRole("button", { name: /Apple/ })
  expect(apple).toHaveTextContent("20 a US$150,00")
  // Ni valor ni ganancia: sólo lo que se sabe sin precio, y nada en cero.
  expect(apple.textContent).toBe("Apple20 a US$150,00")

  const detail = screen.getByRole("region", { name: "Todo" })
  expect(within(detail).getByRole("row", { name: /Costo/ })).toHaveTextContent("US$3.000,00")
  expect(within(detail).getByRole("row", { name: /Valor/ }).textContent).toBe("Valor")
  expect(within(detail).getByRole("row", { name: /Ganancia/ }).textContent).toBe("Ganancia")
})

test("lo que no se tiene se distingue: lo vendido y lo que nunca se compró", async () => {
  db.assets = [
    asset({ id: "i", name: "Intel", symbol: "INTC" }),
    asset({ id: "c", name: "Costco", symbol: "COST" }),
  ]
  db.operations = [buy("i", 2, 20), sell("i", 2, 45, { day: "2026-02-01" })]
  open()

  const nav = await list()
  // Lo vendido conoce su ganancia sin precio: US$50 a 4.000.
  expect(within(nav).getByRole("button", { name: /Intel/ })).toHaveTextContent(
    "IntelVendido+$200.000+US$50,00",
  )
  const watched = within(nav).getByRole("region", { name: "Sin comprar" })
  expect(within(watched).getByRole("button", { name: "Costco" })).toBeInTheDocument()
})

test("la fila y el detalle de un Activo muestran las mismas cifras", async () => {
  db.assets = [asset({ id: "a", name: "Apple" }), asset({ id: "i", name: "Intel", symbol: "INTC" })]
  db.operations = [
    buy("a", 10, 100),
    sell("a", 4, 150, { day: "2026-02-01" }),
    buy("i", 2, 20),
    sell("i", 2, 45, { day: "2026-02-01" }),
  ]
  open()

  const nav = await list()
  const row = (name: RegExp) => within(nav).getByRole("button", { name })
  fireEvent.click(row(/Apple/))
  const apple = await screen.findByRole("region", { name: "Apple" })
  expect(row(/Apple/)).toHaveTextContent("6 a US$100,00")
  expect(within(apple).getByText("6 a US$100,00")).toBeInTheDocument()

  fireEvent.click(row(/Intel/))
  const intel = await screen.findByRole("region", { name: "Intel" })
  const gain = within(intel).getByRole("row", { name: /Ganancia/ })
  for (const figure of ["+$200.000", "+US$50,00"]) {
    expect(row(/Intel/)).toHaveTextContent(figure)
    expect(gain).toHaveTextContent(figure)
  }
})

const type = (input: HTMLElement, value: string) => fireEvent.change(input, { target: { value } })

async function addAsset(symbol: string, name: string, kind?: "Crypto") {
  fireEvent.click(await screen.findByRole("button", { name: "Agregar activo" }))
  const dialog = screen.getByRole("dialog", { name: "Agregar activo" })
  if (kind) fireEvent.click(within(dialog).getByRole("radio", { name: kind }))
  type(within(dialog).getByRole("textbox", { name: "Símbolo" }), symbol)
  type(within(dialog).getByRole("textbox", { name: "Nombre" }), name)
  fireEvent.click(within(dialog).getByRole("button", { name: "Agregar" }))
}

test("se puede agregar un Activo sin haberlo comprado, y queda abierto", async () => {
  open()
  await addAsset(" msft ", "Microsoft")

  await screen.findByRole("region", { name: "Microsoft" })
  const watched = within(await list()).getByRole("region", { name: "Sin comprar" })
  expect(within(watched).getByRole("button", { name: "Microsoft" })).toBeInTheDocument()
  expect(db.assets).toMatchObject([{ symbol: "MSFT", name: "Microsoft", kind: "stock" }])
  expect(db.operations).toEqual([])
  // Nada comprado: no hay cuentas que mostrar, ni siquiera en cero.
  expect(screen.queryByRole("table")).not.toBeInTheDocument()
})

test("una crypto sin nombre se llama como su símbolo", async () => {
  open()
  await addAsset("btc", "", "Crypto")

  await screen.findByRole("region", { name: "BTC" })
  expect(db.assets).toMatchObject([{ symbol: "BTC", name: "BTC", kind: "crypto" }])
})

test("agregar un Activo que ya está lo abre en vez de duplicarlo", async () => {
  db.assets = [asset({ id: "a", name: "Apple" })]
  open()
  await list()
  await addAsset("aapl", "Otra Apple")

  await screen.findByRole("region", { name: "Apple" })
  expect(db.assets).toHaveLength(1)
})

test("N abre Agregar activo", async () => {
  open()
  await screen.findByRole("button", { name: "Agregar activo" })
  fireEvent.keyDown(document.body, { key: "n", code: "KeyN" })
  expect(await screen.findByRole("dialog", { name: "Agregar activo" })).toBeInTheDocument()
})

test("O abre el alta de Operación del Activo abierto", async () => {
  db.assets = [asset({ id: "a", name: "Apple" })]
  open("/investments/a")
  await screen.findByRole("button", { name: "Operación" })
  fireEvent.keyDown(document.body, { key: "o", code: "KeyO" })
  expect(await screen.findByRole("form", { name: "Operación" })).toBeInTheDocument()
})

async function newOperation() {
  fireEvent.click(await screen.findByRole("button", { name: "Operación" }))
  return within(screen.getByRole("form", { name: "Operación" }))
}
const field = (form: ReturnType<typeof within>, name: string) => form.getByLabelText(name)
const save = (form: ReturnType<typeof within>) =>
  fireEvent.click(form.getByRole("button", { name: "Guardar" }))

test("una Operación nueva trae como Tasa de compra la TRM de su día, y guarda la razón", async () => {
  db.assets = [asset({ id: "a", name: "Apple" })]
  open("/investments/a")

  const form = await newOperation()
  type(field(form, "Cantidad"), "8")
  type(field(form, "Precio"), "227.4")
  type(field(form, "Comisión"), "1")
  type(field(form, "Fecha"), "2025-02-11")
  await waitFor(() => expect(field(form, "COP por dólar")).toHaveValue(4118))
  type(field(form, "Fecha"), "2025-02-12")
  await waitFor(() => expect(field(form, "COP por dólar")).toHaveValue(4101.5))
  type(field(form, "Razón"), "  Bajó tras resultados  ")
  save(form)

  await waitFor(() => expect(screen.queryByRole("form")).not.toBeInTheDocument())
  expect(db.operations).toMatchObject([
    {
      asset_id: "a",
      type: "buy",
      day: "2025-02-12",
      quantity: 8,
      price: 227.4,
      amount: null,
      fee: 1,
      currency: "USD",
      rate: 4101.5,
      reason: "Bajó tras resultados",
    },
  ])
  // 8 × 227,40 + 1 de comisión.
  const row = screen.getByRole("button", { name: /Compra/ })
  expect(row).toHaveTextContent("8 × US$227,40")
  expect(row).toHaveTextContent("US$1.820,20")
  expect(row).toHaveTextContent("12 feb. 2025 · Bajó tras resultados")
  expect(row).toHaveTextContent("a $4.101,5")
})

test("la Tasa de compra escrita a mano manda sobre la TRM", async () => {
  db.assets = [asset({ id: "a", name: "Apple" })]
  open("/investments/a")

  const form = await newOperation()
  type(field(form, "COP por dólar"), "3999")
  type(field(form, "Fecha"), "2025-02-11")
  type(field(form, "Cantidad"), "1")
  type(field(form, "Precio"), "10")
  save(form)

  await waitFor(() => expect(db.operations).toMatchObject([{ rate: 3999, reason: null, fee: 0 }]))
})

test("un dividendo guarda un monto, sin cantidad ni precio", async () => {
  db.assets = [asset({ id: "a", name: "Apple" })]
  open("/investments/a")

  const form = await newOperation()
  fireEvent.click(form.getByRole("radio", { name: "Dividendo" }))
  expect(form.queryByLabelText("Cantidad")).not.toBeInTheDocument()
  type(field(form, "Monto"), "3.12")
  type(field(form, "Fecha"), "2025-02-11")
  await waitFor(() => expect(field(form, "COP por dólar")).toHaveValue(4118))
  save(form)

  await waitFor(() =>
    expect(db.operations).toMatchObject([
      { type: "dividend", amount: 3.12, quantity: null, price: null, rate: 4118 },
    ]),
  )
})

// La DB exige amount > 0; un precio 0 sí existe (acciones regaladas).
test("un dividendo de cero no pasa el formulario, una compra a precio cero sí", async () => {
  db.assets = [asset({ id: "a", name: "Apple" })]
  open("/investments/a")

  const form = await newOperation()
  const passes = (name: string) => (field(form, name) as HTMLInputElement).checkValidity()
  type(field(form, "Precio"), "0")
  expect(passes("Precio")).toBe(true)
  fireEvent.click(form.getByRole("radio", { name: "Dividendo" }))
  expect(passes("Monto")).toBe(false)
  type(field(form, "Monto"), "0.01")
  expect(passes("Monto")).toBe(true)
})

test("sin TRM publicada la Tasa de compra queda vacía y no se puede guardar sin ella", async () => {
  db.assets = [asset({ id: "a", name: "Apple" })]
  open("/investments/a")

  const form = await newOperation()
  type(field(form, "Fecha"), "2024-01-01")
  type(field(form, "Cantidad"), "1")
  type(field(form, "Precio"), "10")
  expect(field(form, "COP por dólar")).toHaveValue(null)
  expect(field(form, "COP por dólar")).toBeRequired()
  expect((field(form, "COP por dólar").closest("form") as HTMLFormElement).checkValidity()).toBe(
    false,
  )
})

// Un `store.save` que no responde hasta que el test lo hace fallar.
function pendingSave() {
  let fail = () => {}
  const spy = vi
    .spyOn(store, "save")
    .mockImplementationOnce(
      () => new Promise((_, reject) => (fail = () => reject(new Error("sin red")))),
    )
  onTestFinished(() => spy.mockRestore())
  return () => act(async () => fail())
}

test("una Operación se ve antes de que el server responda, y si falla se retira", async () => {
  db.assets = [asset({ id: "a", name: "Apple" })]
  open("/investments/a")

  const form = await newOperation()
  type(field(form, "Cantidad"), "1")
  type(field(form, "Precio"), "10")
  type(field(form, "COP por dólar"), "4000")
  const fail = pendingSave()
  save(form)
  expect(await screen.findByRole("button", { name: /Compra/ })).toBeInTheDocument()

  await fail()
  await waitFor(() =>
    expect(screen.queryByRole("button", { name: /Compra/ })).not.toBeInTheDocument(),
  )
  // El formulario sigue ahí para reintentar.
  expect(field(form, "Cantidad")).toHaveValue(1)
})

test("un Activo se ve antes de que el server responda, y si falla se retira", async () => {
  open()
  const fail = pendingSave()
  await addAsset("msft", "Microsoft")
  const microsoft = { name: "Microsoft", hidden: true }
  expect(await screen.findByRole("button", microsoft)).toBeInTheDocument()

  await fail()
  await waitFor(() => expect(screen.queryByRole("button", microsoft)).not.toBeInTheDocument())
  expect(screen.getByRole("dialog", { name: "Agregar activo" })).toBeInTheDocument()
})

async function editOperation(name: RegExp) {
  fireEvent.click(await screen.findByRole("button", { name }))
  return within(screen.getByRole("form", { name: "Operación" }))
}

test("editar una Operación cambia la Tasa de compra y la razón, sin duplicarla", async () => {
  db.assets = [asset({ id: "a", name: "Apple" })]
  db.operations = [buy("a", 8, 227.4, { id: "o1", day: "2025-02-11", rate: 4000, reason: "x" })]
  open("/investments/a")

  const form = await editOperation(/Compra/)
  expect(field(form, "COP por dólar")).toHaveValue(4000)
  // La tasa guardada está congelada: cambiar la fecha no la reemplaza por la TRM de ese día.
  type(field(form, "Fecha"), "2025-02-12")
  expect(field(form, "COP por dólar")).toHaveValue(4000)
  type(field(form, "COP por dólar"), "4050")
  type(field(form, "Razón"), "Cayó por los aranceles")
  save(form)

  await waitFor(() => expect(screen.queryByRole("form")).not.toBeInTheDocument())
  expect(db.operations).toMatchObject([
    { id: "o1", day: "2025-02-12", quantity: 8, rate: 4050, reason: "Cayó por los aranceles" },
  ])
  expect(screen.getByRole("button", { name: /Compra/ })).toHaveTextContent("Cayó por los aranceles")
})

test("pasar una compra a dividendo deja sólo el monto", async () => {
  db.assets = [asset({ id: "a", name: "Apple" })]
  db.operations = [buy("a", 8, 227.4, { id: "o1" })]
  open("/investments/a")

  const form = await editOperation(/Compra/)
  fireEvent.click(form.getByRole("radio", { name: "Dividendo" }))
  type(field(form, "Monto"), "5")
  save(form)

  await waitFor(() =>
    expect(db.operations).toMatchObject([
      { id: "o1", type: "dividend", amount: 5, quantity: null, price: null },
    ]),
  )
})

test("Esc cierra el formulario sin guardar", async () => {
  db.assets = [asset({ id: "a", name: "Apple" })]
  db.operations = [buy("a", 8, 227.4, { id: "o1" })]
  open("/investments/a")

  const form = await editOperation(/Compra/)
  type(field(form, "Cantidad"), "99")
  fireEvent.keyDown(field(form, "Cantidad"), { key: "Escape", code: "Escape" })

  expect(screen.queryByRole("form")).not.toBeInTheDocument()
  expect(db.operations).toMatchObject([{ quantity: 8 }])
  // El Activo sigue abierto.
  expect(screen.getByRole("region", { name: "Apple" })).toBeInTheDocument()
})

test("borrar una Operación pide confirmación y es un borrado lógico", async () => {
  db.assets = [asset({ id: "a", name: "Apple" })]
  db.operations = [buy("a", 8, 227.4, { id: "o1", day: "2025-02-11" })]
  open("/investments/a")

  const form = await editOperation(/Compra/)
  fireEvent.click(form.getByRole("button", { name: "Borrar operación" }))
  const confirm = within(screen.getByRole("alertdialog"))
  expect(db.operations[0].deleted_at).toBeNull()
  fireEvent.click(confirm.getByRole("button", { name: "Borrar" }))

  await waitFor(() => expect(db.operations[0].deleted_at).not.toBeNull())
  await waitFor(() =>
    expect(screen.queryByRole("button", { name: /Compra/ })).not.toBeInTheDocument(),
  )
  // Sin Operaciones, Apple pasa a "Sin comprar".
  const watched = within(await list()).getByRole("region", { name: "Sin comprar" })
  expect(within(watched).getByRole("button", { name: "Apple" })).toBeInTheDocument()
})

test("un historial incompleto no muestra cifras y queda nombrado fuera del total", async () => {
  db.assets = [
    asset({ id: "a", name: "Apple" }),
    asset({ id: "g", name: "Alphabet", symbol: "GOOGL" }),
  ]
  db.operations = [buy("a", 1, 100), buy("g", 1, 100), sell("g", 3, 200, { day: "2026-02-01" })]
  open()

  const nav = await list()
  expect(within(nav).getByRole("button", { name: /Alphabet/ }).textContent).toBe(
    "AlphabetHistorial incompleto",
  )
  const todo = screen.getByRole("region", { name: "Todo" })
  expect(todo).toHaveTextContent("sin Alphabet")
  expect(within(todo).getByRole("row", { name: /Costo/ })).toHaveTextContent("US$100,00")

  fireEvent.click(within(nav).getByRole("button", { name: /Alphabet/ }))
  const detail = await screen.findByRole("region", { name: "Alphabet" })
  expect(within(detail).getByRole("alert")).toHaveTextContent("Historial incompleto")
  expect(within(detail).queryByRole("table")).not.toBeInTheDocument()
  // Las Operaciones siguen ahí para corregirlas.
  expect(screen.getByRole("button", { name: /Venta/ })).toBeInTheDocument()
})

test("lo que el total no incluye se dice una sola vez", async () => {
  db.assets = [
    asset({ id: "i", name: "Intel", symbol: "INTC" }),
    asset({ id: "g", name: "Alphabet", symbol: "GOOGL" }),
  ]
  db.operations = [buy("i", 2, 20), sell("i", 2, 45, { day: "2026-02-01" }), sell("g", 1, 200)]
  open()

  const nav = await list()
  // Lista y "Todo" a la vista a la vez.
  expect(screen.getByRole("region", { name: "Todo" })).toBeInTheDocument()
  expect(screen.getAllByText("sin Alphabet")).toHaveLength(1)

  // Con otro Activo abierto el total de la lista sigue a la vista, y lo dice.
  fireEvent.click(within(nav).getByRole("button", { name: /Intel/ }))
  await screen.findByRole("region", { name: "Intel" })
  expect(screen.getAllByText("sin Alphabet")).toHaveLength(1)
})

test("Todo junta las Operaciones de todos los Activos con su símbolo, y Esc vuelve ahí", async () => {
  db.assets = [asset({ id: "a", name: "Apple" }), asset({ id: "k", name: "KO", symbol: "KO" })]
  db.operations = [buy("a", 1, 100), buy("k", 2, 50, { day: "2026-03-01" })]
  open()

  await list()
  const rows = () => screen.getAllByRole("button", { name: /Compra/ }).map((r) => r.textContent)
  expect(rows()).toMatchObject([
    expect.stringContaining("KOCompra"),
    expect.stringContaining("AAPLCompra"),
  ])
  expect(screen.queryByRole("button", { name: "Operación" })).not.toBeInTheDocument()

  fireEvent.click(within(await list()).getByRole("button", { name: /Apple/ }))
  await screen.findByRole("region", { name: "Apple" })
  expect(rows()).toHaveLength(1)

  fireEvent.keyDown(document.body, { key: "Escape", code: "Escape" })
  await screen.findByRole("region", { name: "Todo" })
})

describe("en mobile", () => {
  const width = window.innerWidth
  beforeEach(() => {
    window.innerWidth = 390
  })
  afterEach(() => {
    window.innerWidth = width
  })

  test("la lista y el detalle van por separado", async () => {
    db.assets = [asset({ id: "a", name: "Apple" })]
    db.operations = [buy("a", 1, 100)]
    open()

    const nav = await list()
    expect(screen.queryByRole("region", { name: "Todo" })).not.toBeInTheDocument()

    fireEvent.click(within(nav).getByRole("button", { name: /Apple/ }))
    await screen.findByRole("region", { name: "Apple" })
    expect(screen.queryByRole("navigation", { name: "Activos" })).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole("button", { name: "Portafolio" }))
    fireEvent.click(within(await list()).getByRole("button", { name: /^Todo/ }))
    await screen.findByRole("region", { name: "Todo" })
  })
})

test("si el detalle no cabe junto a la lista van por separado, sin perder lo escrito", async () => {
  // jsdom no mide: se le avisa a la pantalla qué ancho tiene, como al abrir el panel del Agente.
  let resize = (_width: number) => {}
  const original = globalThis.ResizeObserver
  globalThis.ResizeObserver = class {
    constructor(private notify: ResizeObserverCallback) {}
    observe(el: Element) {
      if (!el.querySelector("h1")) return
      resize = (width) =>
        act(() => this.notify([{ contentRect: { width } } as ResizeObserverEntry], this))
    }
    unobserve() {}
    disconnect() {}
  }
  onTestFinished(() => void (globalThis.ResizeObserver = original))
  db.assets = [asset({ id: "a", name: "Apple" })]
  db.operations = [buy("a", 1, 100)]
  open("/investments/a")

  fireEvent.click(await screen.findByRole("button", { name: "Operación" }))
  fireEvent.change(screen.getByLabelText("Cantidad"), { target: { value: "3" } })

  resize(600)
  expect(screen.queryByRole("navigation", { name: "Activos" })).not.toBeInTheDocument()
  expect(screen.getByRole("button", { name: "Portafolio" })).toBeInTheDocument()
  expect(screen.getByLabelText("Cantidad")).toHaveValue(3)

  resize(900)
  await list()
  expect(screen.queryByRole("button", { name: "Portafolio" })).not.toBeInTheDocument()
  expect(screen.getByLabelText("Cantidad")).toHaveValue(3)
})

const CRYPTO_HINT = "Solo la moneda: BTC, no BTCUSDT."

// Lo que la Importación guarda para un símbolo de broker.
async function imported(instrument: "stock" | "crypto", symbol: string) {
  let saved: { kind: "stock" | "crypto"; symbol: string }[] = []
  await importTool.run(
    {
      broker: "xtb",
      operations: [
        {
          instrument,
          symbol,
          type: "buy",
          day: "2025-02-11",
          quantity: 1,
          price: 1,
          currency: "USD",
        },
      ],
    },
    {
      rateOn: async () => 4000,
      save: async (batch) => {
        saved = batch
        return []
      },
    },
  )
  return { kind: saved[0].kind, symbol: saved[0].symbol }
}

test.each([
  { instrument: "stock", typed: "aapl", broker: "AAPL.US" },
  { instrument: "stock", typed: " AAPL.us ", broker: "AAPL.US" },
  { instrument: "stock", typed: "brk.b", broker: "BRK.B.US" },
  // La clase con guion es la misma acción, venga del formulario o del archivo.
  { instrument: "stock", typed: "BRK-B", broker: "BRK.B.US" },
  { instrument: "stock", typed: "brk.b", broker: "BRK-B.US" },
  { instrument: "crypto", typed: "btc", broker: "BTC" },
] as const)(
  "el alta manual de \x27$typed\x27 guarda el mismo Activo que importar $broker",
  async ({ instrument, typed, broker }) => {
    open()
    await addAsset(typed, "", instrument === "crypto" ? "Crypto" : undefined)

    await waitFor(() => expect(db.assets).toHaveLength(1))
    const { kind, symbol } = db.assets[0]
    expect({ kind, symbol }).toEqual(await imported(instrument, broker))
  },
)

test("escribir un Activo importado con su sufijo .US lo abre en vez de duplicarlo", async () => {
  db.assets = [asset({ id: "a", ...(await imported("stock", "AAPL.US")), name: "Apple" })]
  open()
  await list()
  await addAsset("AAPL.US", "")

  await screen.findByRole("region", { name: "Apple" })
  expect(db.assets).toHaveLength(1)
})

test.each([
  { typed: "BTCUSDT", broker: "BTCUSDT", kind: "Crypto", message: CRYPTO_HINT },
  { typed: "BTC/USD", broker: "BTC/USD", kind: "Crypto", message: CRYPTO_HINT },
  // Un par partiría en dos un Activo que ya es BTC o ETH.
  { typed: "BTCUSD", broker: "BTCUSD", kind: "Crypto", message: CRYPTO_HINT },
  { typed: "ETHBTC", broker: "ETHBTC", kind: "Crypto", message: CRYPTO_HINT },
  { typed: "BTCBUSD", broker: "BTCBUSD", kind: "Crypto", message: CRYPTO_HINT },
  { typed: "AAPL US", broker: "AAPL US.US", kind: undefined, message: "Símbolo no válido." },
  // Otros mercados, escritos como los trae el archivo del broker.
  { typed: "CSPX.UK", broker: "CSPX.UK", kind: undefined, message: "Símbolo no válido." },
  { typed: "SAP.DE", broker: "SAP.DE", kind: undefined, message: "Símbolo no válido." },
  { typed: "AAPL.MX", broker: "AAPL.MX", kind: undefined, message: "Símbolo no válido." },
] as const)(
  "un símbolo que la Importación rechaza no se puede agregar a mano: $typed",
  async ({ typed, broker, kind, message }) => {
    open()
    await addAsset(typed, "", kind)

    expect(await screen.findByRole("alert")).toHaveTextContent(message)
    expect(db.assets).toEqual([])
    await expect(imported(kind ? "crypto" : "stock", broker)).rejects.toThrow()
  },
)

// Monedas cuyo nombre termina como un par.
test.each(["WBTC", "STETH", "TUSD", "BUSD", "PYUSD"])(
  "%s es una moneda, no un par",
  async (coin) => {
    expect(await imported("crypto", coin)).toEqual({ kind: "crypto", symbol: coin })
  },
)
