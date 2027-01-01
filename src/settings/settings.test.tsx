import { act, fireEvent, screen } from "@testing-library/react"
import { renderApp } from "@/test/harness"
import { Settings } from "@/settings/settings"

beforeEach(() => {
  delete document.documentElement.dataset.radius
})

describe("Settings", () => {
  it("la vista previa de Apariencia usa los mismos controles que la card de Repaso", () => {
    renderApp(<Settings onClose={() => {}} />)

    expect(screen.getByRole("button", { name: "Siguiente" })).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Anterior" })).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Marcar leída" })).not.toBeInTheDocument()
  })

  it("navega a Proveedores al hacer click en 'Ir a Proveedores' desde Modelo sin Proveedores", () => {
    renderApp(<Settings onClose={() => {}} />)

    const modelTab = screen.getByRole("tab", { name: "Modelo y aprobaciones" })
    fireEvent.mouseDown(modelTab, { button: 0 })
    expect(modelTab).toHaveAttribute("aria-selected", "true")

    fireEvent.click(screen.getByRole("button", { name: "Ir a Proveedores" }))

    const providersTab = screen.getByRole("tab", { name: "Proveedores" })
    expect(providersTab).toHaveAttribute("aria-selected", "true")
    expect(screen.getByRole("heading", { name: "Proveedores" })).toBeVisible()
  })

  it("persiste el radio de borde y sincroniza entre pestañas vía useLocalStorage", () => {
    renderApp(<Settings onClose={() => {}} />)

    const smoothBtn = screen.getByRole("button", { name: "Smooth" })
    const curvedBtn = screen.getByRole("button", { name: "Curved" })
    const sharpBtn = screen.getByRole("button", { name: "Sharp" })

    expect(smoothBtn).toHaveAttribute("aria-pressed", "true")

    fireEvent.click(curvedBtn)
    expect(curvedBtn).toHaveAttribute("aria-pressed", "true")
    expect(localStorage.getItem("bita-radius")).toBe("curved")
    expect(document.documentElement.dataset.radius).toBe("curved")

    // Simula cambio desde otra pestaña
    act(() => {
      localStorage.setItem("bita-radius", "sharp")
      window.dispatchEvent(new StorageEvent("storage", { key: "bita-radius", newValue: "sharp" }))
    })
    expect(sharpBtn).toHaveAttribute("aria-pressed", "true")
    expect(document.documentElement.dataset.radius).toBe("sharp")

    // Simula localStorage.clear() en otra pestaña: vuelve al default "smooth"
    act(() => {
      localStorage.removeItem("bita-radius")
      window.dispatchEvent(new StorageEvent("storage", { key: null, newValue: null }))
    })
    expect(smoothBtn).toHaveAttribute("aria-pressed", "true")
    expect(document.documentElement.dataset.radius).toBe("smooth")
  })
})
