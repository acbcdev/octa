import { screen } from "@testing-library/react"
import { store } from "@/core/store"
import { Shell } from "@/shell/shell"
import { renderApp } from "@/test/harness"

test("a failed first load offers a retry instead of an endless skeleton", async () => {
  vi.spyOn(store, "snapshot").mockRejectedValue(new Error("500"))
  renderApp(<Shell user={{ email: "user@octa.dev" }} />)
  expect(await screen.findByRole("button", { name: "Reintentar" })).toBeInTheDocument()
})
