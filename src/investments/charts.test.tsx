import { screen, within } from "@testing-library/react"
import { Route, Routes } from "react-router-dom"
import { todayKey } from "@/core/lib/day"
import { Investments } from "@/investments/investments"
import { asset, buy, company, db, sell } from "@/test/investments"
import { renderApp } from "@/test/harness"
import { stubTrm, trm } from "@/test/trm"

vi.mock("@/core/store", async () => {
  const { fakeStore } = await import("@/test/investments")
  return { store: fakeStore() }
})

stubTrm()

beforeEach(() => {
  trm.rate = () => 4000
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

const detail = (name: string) => screen.findByRole("region", { name })

test("Todo dibuja el costo y el valor de la tabla", async () => {
  db.assets = [asset({ id: "a", price: 150 })]
  db.operations = [buy("a", 10, 100), sell("a", 4, 120, { day: "2026-02-01" })]
  open()

  const chart = await screen.findByRole("img", { name: /valor/ })
  expect(chart).toHaveAccessibleName(/hoy \$600,00, valor \$900,00/)
  const todo = within(await detail("Todo"))
  expect(todo.getByRole("row", { name: /^Costo/ })).toHaveTextContent("$600,00")
  expect(todo.getByRole("row", { name: /^Valor/ })).toHaveTextContent("$900,00")
})

test("sin precio el gráfico no inventa un valor", async () => {
  db.assets = [asset({ id: "a" })]
  db.operations = [buy("a", 10, 100)]
  open()
  expect(await screen.findByRole("img", { name: /^Costo desde/ })).not.toHaveAccessibleName(/valor/)
})

test("con todo comprado hoy no hay recorrido que dibujar", async () => {
  db.assets = [asset({ id: "a", price: 150 })]
  db.operations = [buy("a", 10, 100, { day: todayKey() })]
  open()
  await detail("Todo")
  expect(screen.queryByRole("img", { name: /^Costo desde/ })).not.toBeInTheDocument()
})

test("un Activo compara sus operaciones con el precio y su costo promedio", async () => {
  db.assets = [asset({ id: "a", price: 150 })]
  db.operations = [buy("a", 10, 100), buy("a", 10, 200)]
  open("/investments/a")

  const apple = within(await detail("Apple"))
  expect(apple.getByRole("img", { name: /^Precio de cada/ })).toHaveAccessibleName(
    /Precio: \$150,00, Promedio: \$150,00/,
  )
  expect(apple.getByText("Compra")).toBeInTheDocument()
  expect(apple.queryByText("Venta")).not.toBeInTheDocument()
})

test("los resultados por acción son ganancias y caja libre por año", async () => {
  db.assets = [asset({ id: "a", price: 50, company: company([1, 2, 3, 4, 5]) })]
  open("/investments/a")
  const own = within(await screen.findByRole("region", { name: "Por acción" }))
  expect(own.getByRole("row", { name: /2025/ })).toHaveTextContent("2025$5,00$5,00")
})

test("los resultados por acción de un banco son sólo ganancias", async () => {
  db.assets = [asset({ id: "b", price: 50, company: company([1, 2, 3, 4, 5], undefined, "6021") })]
  open("/investments/b")
  const own = within(await screen.findByRole("region", { name: "Por acción" }))
  expect(own.getByRole("row", { name: /2025/ })).toHaveTextContent("2025$5,00")
  expect(own.queryByText("Caja libre")).not.toBeInTheDocument()
})
