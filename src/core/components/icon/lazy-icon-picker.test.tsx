import { screen, waitFor } from "@testing-library/react"
import { IconPicker } from "@/core/components/icon"
import { renderApp } from "@/test/harness"

test("mientras carga muestra el botón ocupado y después queda usable", async () => {
  renderApp(<IconPicker icon="🚀" onChange={vi.fn()} />)

  const loading = screen.getByLabelText("Icono del notebook")
  expect(loading).toHaveAttribute("aria-busy", "true")
  expect(loading).toBeDisabled()
  expect(loading).toHaveTextContent("🚀")

  await waitFor(() => expect(screen.getByLabelText("Icono del notebook")).toBeEnabled())
})
