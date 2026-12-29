import { screen, within } from "@testing-library/react"
import { App } from "@/app"
import { renderApp } from "@/test/harness"

// Sin mock: en tests no hay env de Supabase, así que el Store es el modo local.

beforeAll(() => {
  const meta = document.createElement("meta")
  meta.name = "theme-color"
  document.head.append(meta)
})

test("en modo local Inversiones se ve en el sidebar y avisa que requiere cuenta", async () => {
  renderApp(<App />, {}, { route: "/investments" })

  const link = await screen.findByRole("link", { name: /Inversiones/ })
  expect(within(link).getByText("Requiere cuenta")).toBeInTheDocument()

  const main = await screen.findByRole("main")
  await within(main).findByRole("heading", { name: "Inversiones" }, { timeout: 5000 })
  expect(within(main).getByText("Requiere cuenta")).toBeInTheDocument()
  expect(within(main).queryByRole("button", { name: "Agregar activo" })).not.toBeInTheDocument()
})
