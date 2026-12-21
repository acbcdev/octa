import { useState } from "react"
import { fireEvent, render, screen } from "@testing-library/react"
import { TooltipProvider } from "@/core/ui/tooltip"
import type { ModelEntry } from "@/core/agent/provider"
import { ProviderModels } from "@/agent/provider-models"

const DAY_S = 24 * 3600

function Harness({
  initial,
  onChange,
}: {
  initial: ModelEntry[]
  onChange?: (next: ModelEntry[]) => void
}) {
  const [models, setModels] = useState(initial)
  return (
    <TooltipProvider>
      <ProviderModels
        models={models}
        onChange={(next) => {
          setModels(next)
          onChange?.(next)
        }}
      />
    </TooltipProvider>
  )
}

function visibleRowIds() {
  return screen
    .getAllByRole("checkbox")
    .filter((el) => el.hasAttribute("data-row"))
    .map((el) => el.closest("label")?.querySelector(".font-mono")?.textContent)
}

describe("ProviderModels", () => {
  it("filtra por texto (case-insensitive y trim), capacidades, fecha reciente y activos (AND) y limpia filtros", () => {
    const nowSec = Math.floor(Date.now() / 1000)
    const models: ModelEntry[] = [
      {
        id: "Alpha-Pro",
        visible: true,
        caps: { tools: true, vision: true },
        info: { created: nowSec - 10 * DAY_S },
      },
      {
        id: "beta",
        visible: false,
        caps: { tools: true },
        info: { created: nowSec - 400 * DAY_S },
      },
      { id: "gamma", visible: true },
      ...Array.from({ length: 6 }, (_, i) => ({
        id: `extra-${i}`,
        visible: false,
      })),
    ]

    render(<Harness initial={models} />)
    expect(visibleRowIds()).toHaveLength(9)

    // Texto: case-insensitive + trim
    const search = screen.getByLabelText("Buscar o agregar modelo")
    fireEvent.change(search, { target: { value: "  ALPHA " } })
    expect(visibleRowIds()).toEqual(["Alpha-Pro"])

    fireEvent.change(search, { target: { value: "" } })

    // Capacidades: tools y vision
    fireEvent.click(screen.getByRole("button", { name: "Solo con herramientas" }))
    expect(visibleRowIds()).toEqual(["Alpha-Pro", "beta"])

    // Combinado (AND) con activos (>8 modelos habilita el botón "N activos")
    fireEvent.click(screen.getByRole("button", { name: /1 activo/ }))
    expect(visibleRowIds()).toEqual(["Alpha-Pro"])

    // Limpiar restaura filtros de capacidad/activos
    fireEvent.click(screen.getByRole("button", { name: "Limpiar" }))
    expect(visibleRowIds()).toHaveLength(9)

    // Reciente: último año; más viejo o sin fecha queda fuera
    fireEvent.click(screen.getByRole("button", { name: "Solo del último año" }))
    expect(visibleRowIds()).toEqual(["Alpha-Pro"])

    // Visión
    fireEvent.click(screen.getByRole("button", { name: "Limpiar" }))
    fireEvent.click(screen.getByRole("button", { name: "Solo con visión" }))
    expect(visibleRowIds()).toEqual(["Alpha-Pro"])
  })

  it("navegación con flechas: ↓ entra a la lista, ↓/↑ recorren filas y ↑ desde la primera vuelve al buscador", () => {
    const models: ModelEntry[] = [
      { id: "m-1", visible: true },
      { id: "m-2", visible: false },
      { id: "m-3", visible: false },
    ]
    render(<Harness initial={models} />)

    const search = screen.getByLabelText("Buscar o agregar modelo")
    const rows = screen
      .getAllByRole("checkbox")
      .filter((el) => el.hasAttribute("data-row")) as HTMLInputElement[]

    search.focus()
    fireEvent.keyDown(search, { key: "ArrowDown" })
    expect(document.activeElement).toBe(rows[0])

    fireEvent.keyDown(rows[0], { key: "ArrowDown" })
    expect(document.activeElement).toBe(rows[1])

    fireEvent.keyDown(rows[1], { key: "ArrowDown" })
    expect(document.activeElement).toBe(rows[2])

    fireEvent.keyDown(rows[2], { key: "ArrowUp" })
    expect(document.activeElement).toBe(rows[1])

    fireEvent.keyDown(rows[1], { key: "ArrowUp" })
    expect(document.activeElement).toBe(rows[0])

    fireEvent.keyDown(rows[0], { key: "ArrowUp" })
    expect(document.activeElement).toBe(search)
  })

  it("selección masiva indeterminada: alterna solo los modelos visibles según el filtro", () => {
    const onChange = vi.fn()
    const models: ModelEntry[] = [
      { id: "claude-a", visible: true },
      { id: "claude-b", visible: false },
      { id: "other-c", visible: false },
    ]
    render(<Harness initial={models} onChange={onChange} />)

    const search = screen.getByLabelText("Buscar o agregar modelo")
    fireEvent.change(search, { target: { value: "claude" } })

    const selectAll = screen.getByLabelText(
      "Seleccionar los modelos que se ven",
    ) as HTMLInputElement
    expect(selectAll.checked).toBe(false)
    expect(selectAll.indeterminate).toBe(true)

    // Seleccionar todos los filtrados (other-c permanece intacto)
    fireEvent.click(selectAll)
    expect(onChange).toHaveBeenLastCalledWith([
      { id: "claude-a", visible: true },
      { id: "claude-b", visible: true },
      { id: "other-c", visible: false },
    ])
    expect(selectAll.checked).toBe(true)
    expect(selectAll.indeterminate).toBe(false)

    // Segundo click deselecciona los filtrados
    fireEvent.click(selectAll)
    expect(onChange).toHaveBeenLastCalledWith([
      { id: "claude-a", visible: false },
      { id: "claude-b", visible: false },
      { id: "other-c", visible: false },
    ])
    expect(selectAll.checked).toBe(false)
    expect(selectAll.indeterminate).toBe(false)
  })

  it("Enter agrega un id personalizado solo cuando no hay coincidencias (shown.length === 0)", () => {
    const onChange = vi.fn()
    const models: ModelEntry[] = [{ id: "gpt-4o", visible: false }]
    render(<Harness initial={models} onChange={onChange} />)

    const search = screen.getByLabelText("Buscar o agregar modelo") as HTMLInputElement

    // Con coincidencias: Enter NO crea un modelo parcial
    fireEvent.change(search, { target: { value: "gpt" } })
    fireEvent.keyDown(search, { key: "Enter" })
    expect(onChange).not.toHaveBeenCalled()

    // Sin coincidencias: Enter crea el id recortado como visible y limpia el buscador
    fireEvent.change(search, { target: { value: "  my-custom-model  " } })
    fireEvent.keyDown(search, { key: "Enter" })
    expect(onChange).toHaveBeenCalledWith([
      { id: "my-custom-model", visible: true },
      { id: "gpt-4o", visible: false },
    ])
    expect(search.value).toBe("")
  })
})
