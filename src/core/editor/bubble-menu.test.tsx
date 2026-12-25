import { fireEvent, render, waitFor } from "@testing-library/react"
import { NodeRangeSelection } from "@tiptap/extension-node-range"
import { TextSelection } from "@tiptap/pm/state"
import type { EditorView } from "@tiptap/pm/view"
import type { Editor as TiptapEditor } from "@tiptap/react"
import { Editor } from "@/core/editor/editor"
import { PALETTE } from "@/core/editor/format-palette"
import type { TiptapDoc } from "@/core/types/database"

// Contrato de teclado y bubble de formato (.scratch/editor-notion-ux/spec.md, historias 3 y 4;
// ADR 0019): mod+B es del sidebar (el editor lo suelta), bold = mod+Shift+B, mod+\ limpia todas
// las marks (incluidas color y highlight). Bubble: fila de 7 con isActive por control y
// paleta fija de 8 — ficha activa quita.

const doc = (text = "hola mundo") =>
  ({
    type: "doc",
    content: [{ type: "paragraph", content: [{ type: "text", text }] }],
  }) as TiptapDoc

async function setup(initial?: string) {
  const { container } = render(<Editor content={doc(initial)} />)
  const pm = await waitFor(() => container.querySelector<HTMLElement>(".ProseMirror")!)
  pm.focus()
  const view = (pm as HTMLElement & { editor: { view: EditorView } }).editor.view
  const editor = (pm as HTMLElement & { editor: TiptapEditor }).editor
  return { container, pm, view, editor }
}

// Click con la secuencia real del browser: mousedown (que el componente previene para no
// robar la selección/foco) + click. fireEvent.click solo, en jsdom, saca el foco del editor.
function press(el: Element) {
  fireEvent.mouseDown(el)
  fireEvent.click(el)
}

// Selecciona todo el texto del primer párrafo (jsdom no soporta el path de drag-select de PM).
function selectText(view: EditorView) {
  const end = view.state.doc.content.firstChild!.content.size
  view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, 1, end + 1)))
}

// Colores de la paleta por posición (fuera de paleta → ✕ o "Quitar", el escape hatch).
const ROJO = PALETTE[7].text
const ROJO_BG = PALETTE[7].bg
const AZUL = PALETTE[5].text

// ── Historia 3: teclado (ADR 0019) ────────────────────────────────────────────

test("mod+b NO togglea bold — la tecla es del sidebar (ADR 0019)", async () => {
  const { pm, view, editor } = await setup()
  selectText(view)
  fireEvent.keyDown(pm, { key: "b", ctrlKey: true })
  expect(editor.isActive("bold")).toBe(false)
})

test("mod+shift+b togglea bold", async () => {
  const { pm, view, editor } = await setup()
  selectText(view)
  fireEvent.keyDown(pm, { key: "B", keyCode: 66, ctrlKey: true, shiftKey: true })
  expect(editor.isActive("bold")).toBe(true)
  fireEvent.keyDown(pm, { key: "B", keyCode: 66, ctrlKey: true, shiftKey: true })
  expect(editor.isActive("bold")).toBe(false)
})

test("mod+alt+b NO togglea bold — la tecla es del índice del notebook", async () => {
  const { pm, view, editor } = await setup()
  selectText(view)
  fireEvent.keyDown(pm, { key: "b", ctrlKey: true, altKey: true })
  expect(editor.isActive("bold")).toBe(false)
})

test("mod+\\ limpia todas las marks, incluidas color y highlight", async () => {
  const { pm, view, editor } = await setup()
  selectText(view)
  editor.commands.setColor(ROJO)
  editor.commands.setHighlight({ color: ROJO_BG })
  editor.commands.toggleBold()
  expect(editor.isActive("bold")).toBe(true)
  expect(editor.isActive("textStyle", { color: ROJO })).toBe(true)
  expect(editor.isActive("highlight", { color: ROJO_BG })).toBe(true)

  fireEvent.keyDown(pm, { key: "\\", ctrlKey: true })
  expect(editor.isActive("bold")).toBe(false)
  expect(editor.isActive("textStyle", { color: ROJO })).toBe(false)
  expect(editor.isActive("highlight", { color: ROJO_BG })).toBe(false)
})

// ── Historia 4: bubble de formato ──────────────────────────────────────

const BUBBLE = "[data-testid=bubble-menu]"
const item = (bubble: Element, label: string) => bubble.querySelector(`[aria-label="${label}"]`)!

// El bubble aparece tras el updateDelay del plugin (~350ms): esperar el montaje real.
function waitForBubble() {
  return waitFor(() => {
    const b = document.body.querySelector(BUBBLE)
    if (!b) throw new Error("bubble no montado")
    return b
  })
}

async function openPalette(kind: "color" | "highlight") {
  const label = kind === "color" ? "Color de letra" : "Resaltado"
  press(item(document.body, label))
  return waitFor(() => {
    const grid = document.body.querySelector(`[data-testid=palette-${kind}-0]`)
    if (!grid) throw new Error("popover no montado")
    return grid.parentElement!
  })
}

// Estado activo por control vía editor.isActive: aplicando las marks, los toggles correspondientes
// del bubble quedan data-state=on. El mark code es excluyente (default de Tiptap): se prueba aparte.
test("isActive por control: B, I, S, code, A y H reflejan las marks activas", async () => {
  const { view, editor } = await setup()
  selectText(view)
  editor.commands.toggleBold()
  editor.commands.toggleItalic()
  editor.commands.toggleStrike()
  editor.commands.setColor(ROJO)
  editor.commands.setHighlight({ color: ROJO_BG })
  const bubble = await waitForBubble()
  await waitFor(() => {
    expect(item(bubble, "Bold")).toHaveAttribute("data-state", "on")
    expect(item(bubble, "Itálica")).toHaveAttribute("data-state", "on")
    expect(item(bubble, "Tachado")).toHaveAttribute("data-state", "on")
  })
  // Mini-preview: los botones de A y H muestran un dot con el color activo (paleta bicolor).
  const aDot = item(bubble, "Color de letra").querySelector("[data-testid=color-dot]")
  expect(aDot?.getAttribute("style")).toContain(ROJO)
  const hDot = item(bubble, "Resaltado").querySelector("[data-testid=color-dot]")
  expect(hDot?.getAttribute("style")).toContain(ROJO_BG)

  // Code es excluyente: solo, con sus toggles hermanos en off.
  editor.commands.unsetAllMarks()
  editor.commands.toggleCode()
  await waitFor(() => {
    expect(item(bubble, "Código inline")).toHaveAttribute("data-state", "on")
    expect(item(bubble, "Bold")).toHaveAttribute("data-state", "off")
  })
})

test("paleta fija: 8 fichas en cada popover, ficha activa quita, Quitar quita", async () => {
  const { view, editor } = await setup()
  selectText(view)
  const bubble = await waitForBubble()

  // Color: 8 fichas; aplicar rojo activa el mark.
  const colors = await openPalette("color")
  expect(colors.querySelectorAll("[data-testid^=palette-color]")).toHaveLength(8)
  press(document.body.querySelector("[data-testid=palette-color-7]")!)
  expect(editor.isActive("textStyle", { color: ROJO })).toBe(true)

  // Reabrir: la ficha activa quedó marcada; clickarla de nuevo quita el color.
  await openPalette("color")
  expect(document.body.querySelector("[data-testid=palette-color-7]")).toHaveAttribute(
    "data-active",
  )
  press(document.body.querySelector("[data-testid=palette-color-7]")!)
  expect(editor.isActive("textStyle", { color: ROJO })).toBe(false)

  // Highlight: 8 fichas y Quitar desactiva el mark.
  editor.commands.setHighlight({ color: ROJO_BG })
  const highlights = await openPalette("highlight")
  expect(highlights.querySelectorAll("[data-testid^=palette-highlight]")).toHaveLength(8)
  press(document.body.querySelector("[data-testid=clear-highlight]")!)
  expect(editor.isActive("highlight", { color: ROJO_BG })).toBe(false)

  // ✕ limpia todo, también las marks que el bubble acabó de aplicar.
  editor.commands.toggleBold()
  editor.commands.setColor(AZUL)
  press(item(bubble, "Limpiar formato"))
  expect(editor.isActive("bold")).toBe(false)
  expect(editor.isActive("textStyle", { color: AZUL })).toBe(false)
})

// Toggle inline por click del bubble: B aplica bold sin robar la selección (mousedown
// preventDefault), y el estado del toggle se refleja en el DOM.
test("click en B del bubble togglea bold", async () => {
  const { view, editor } = await setup()
  selectText(view)
  const bubble = await waitForBubble()
  press(item(bubble, "Bold"))
  expect(editor.isActive("bold")).toBe(true)
  press(item(bubble, "Bold"))
  expect(editor.isActive("bold")).toBe(false)
})

// Fila de bloque (mockup 07): label = tipo actual; el popover convierte el bloque.
test("fila de bloque: label del tipo actual y conversión desde el popover", async () => {
  const { view, editor } = await setup()
  selectText(view)
  const bubble = await waitForBubble()
  expect(item(bubble, "Convertir bloque").textContent).toContain("Texto normal")

  // El editor marca el tipo actual con un check en el menú.
  press(item(bubble, "Convertir bloque"))
  await waitFor(() =>
    expect(document.body.querySelector("[data-testid=turn-item-1]")).not.toBeNull(),
  )
  press(document.body.querySelector("[data-testid=turn-item-2]")!) // Encabezado 2
  expect(editor.isActive("heading", { level: 2 })).toBe(true)

  // El label sigue al bloque; el ítem activo queda marcado con data-active.
  await waitFor(() =>
    expect(item(bubble, "Convertir bloque").textContent).toContain("Encabezado 2"),
  )
  press(item(bubble, "Convertir bloque"))
  await waitFor(() =>
    expect(document.body.querySelector("[data-testid=turn-item-2]")).toHaveAttribute("data-active"),
  )
})

// Esc con un popover de color abierto: cierra SOLO el popover (capture), el foco queda en el
// editor y la selección no vacía sigue en pie.
test("Esc con popover abierto cierra el popover y no saca el foco del editor", async () => {
  const { pm, view, editor } = await setup()
  selectText(view)
  await waitForBubble()
  await openPalette("color")
  fireEvent.keyDown(document.body, { key: "Escape", bubbles: true })
  await waitFor(() =>
    expect(document.body.querySelector("[data-testid=palette-color-0]")).toBeNull(),
  )
  expect(pm.contains(document.activeElement)).toBe(true)
  expect(view.state.selection.empty).toBe(false)
  expect(editor.isActive("bold")).toBe(false)
})

// Contrato v3 (gutters de selección): con node-range de bloques activo el bubble de
// TEXTO nunca aparece (pasado el updateDelay del plugin, ~350ms).
test("node-range de bloques: el bubble de texto NUNCA aparece", async () => {
  const { view } = await setup(undefined)
  const d = view.state.doc
  view.dispatch(view.state.tr.setSelection(NodeRangeSelection.create(d, 0, d.content.size)))
  expect(view.state.selection.empty).toBe(false)
  // Más que el updateDelay del plugin: si el bubble fuera a aparecer, ya habría aparecido.
  await new Promise((r) => setTimeout(r, 450))
  expect(document.body.querySelector(BUBBLE)).toBeNull()
})
