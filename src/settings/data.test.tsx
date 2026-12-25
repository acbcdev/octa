import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import { toast } from "sonner"
import { store } from "@/core/store"
import { ExportPage, StoragePage } from "@/settings/data"
import { note, notebook, renderApp } from "@/test/harness"

vi.mock("sonner", () => ({
  toast: {
    error: vi.fn(),
    success: vi.fn(),
  },
}))

afterEach(() => {
  vi.restoreAllMocks()
  vi.clearAllMocks()
})

describe("ExportPage", () => {
  it("desbloquea el botón, muestra toast y permite reintentar si falla store.note()", async () => {
    const createObjectURL = vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:ok")
    const revokeObjectURL = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {})
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {})

    renderApp(<ExportPage />, {
      notebooks: [notebook({ id: "nb-1", name: "Sistemas" })],
      notes: [
        note({ id: "n-1", notebook_id: "nb-1", title: "Nota 1" }),
        note({ id: "n-2", notebook_id: "nb-1", title: "Nota 2" }),
      ],
    })

    const origNote = store.note.bind(store)
    let shouldFail = true
    vi.spyOn(store, "note").mockImplementation(async (id) => {
      if (shouldFail && id === "n-2") throw new Error("Error de red en nota 2")
      return origNote(id)
    })

    const btn = screen.getByRole("button", { name: "Descargar" })
    fireEvent.click(btn)

    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith(expect.stringContaining("Error de red en nota 2"))
    })
    expect(btn).toBeEnabled()
    expect(btn).toHaveTextContent("Descargar")
    expect(createObjectURL).not.toHaveBeenCalled()
    expect(clickSpy).not.toHaveBeenCalled()

    // Reintento limpio tras el error: ahora sí descarga el JSON completo
    shouldFail = false
    fireEvent.click(btn)

    await waitFor(() => {
      expect(btn).toHaveTextContent("Descargar de nuevo")
    })
    expect(btn).toBeEnabled()
    expect(createObjectURL).toHaveBeenCalledTimes(1)
    expect(clickSpy).toHaveBeenCalledTimes(1)
    // Liberar la URL enseguida puede cortar la descarga: se libera después.
    expect(revokeObjectURL).not.toHaveBeenCalled()
    await waitFor(() => expect(revokeObjectURL).toHaveBeenCalledWith("blob:ok"), { timeout: 2000 })
  })

  it("restaura el estado de reposo y muestra toast si falla store.snapshot()", async () => {
    const createObjectURL = vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:never")
    renderApp(<ExportPage />)

    vi.spyOn(store, "snapshot").mockRejectedValueOnce(new Error("Snapshot caído"))

    const btn = screen.getByRole("button", { name: "Descargar" })
    fireEvent.click(btn)

    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith(expect.stringContaining("Snapshot caído"))
    })
    expect(btn).toBeEnabled()
    expect(btn).toHaveTextContent("Descargar")
    expect(createObjectURL).not.toHaveBeenCalled()
  })
})

describe("StoragePage", () => {
  it("muestra el desglose de uso por categoría y actualiza al borrar chats", () => {
    localStorage.clear()
    localStorage.setItem("agent.chats", JSON.stringify([{ id: "c1", messages: [] }]))

    render(<StoragePage />)

    const chatsRow = screen.getByText("Chats del Agente").closest("div")?.parentElement
    expect(chatsRow).not.toHaveTextContent("0 B")

    fireEvent.click(screen.getByRole("button", { name: "Borrar chats" }))
    fireEvent.click(screen.getByRole("button", { name: "Sí, borrar" }))

    expect(localStorage.getItem("agent.chats")).toBeNull()
    expect(chatsRow).toHaveTextContent("0 B")
  })
})
