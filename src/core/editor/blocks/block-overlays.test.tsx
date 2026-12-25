import { useEffect, useRef } from "react"
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { Editor, EditorContent, useEditor } from "@tiptap/react"
import StarterKit from "@tiptap/starter-kit"
import { TaskList } from "@tiptap/extension-task-list"
import TaskItem from "@tiptap/extension-task-item"
import { TextSelection } from "@tiptap/pm/state"
import type { EditorView } from "@tiptap/pm/view"
import type { Picked } from "@/core/agent/attachments"
import { AgentUiContext, noopAgentUi } from "@/agent/agent-ui-context"
import type { RunAiEdit } from "@/core/editor/ai-edit"
import { BlockInteraction, BlockOverlays, isBlockDragging } from "@/core/editor/blocks"

beforeAll(() => {
  document.elementFromPoint = () => null
})

const para = (text: string) => ({
  type: "paragraph",
  content: [{ type: "text", text }],
})

function Harness({
  content = [para("Uno"), para("Dos"), para("Tres")],
  touch = false,
  ask = vi.fn(),
  runAi = vi.fn(),
  onReady,
}: {
  content?: object[]
  touch?: boolean
  ask?: (p: Picked) => void
  runAi?: RunAiEdit
  onReady?: (editor: Editor, host: HTMLDivElement) => void
}) {
  const host = useRef<HTMLDivElement>(null)
  const editor = useEditor({
    extensions: [StarterKit, TaskList, TaskItem, BlockInteraction],
    content: { type: "doc", content },
  })
  useEffect(() => {
    if (editor && host.current) onReady?.(editor, host.current)
  }, [editor, onReady])
  return (
    <AgentUiContext.Provider value={{ ...noopAgentUi, ask }}>
      <div ref={host} data-testid="host" className="relative">
        <EditorContent editor={editor} className="tiptap-host" />
        {editor && <BlockOverlays editor={editor} host={host} runAi={runAi} touch={touch} />}
      </div>
    </AgentUiContext.Provider>
  )
}

async function setup(opts: Parameters<typeof Harness>[0] = {}) {
  let ed: Editor | null = null
  const utils = render(
    <Harness
      {...opts}
      onReady={(e) => {
        ed = e
      }}
    />,
  )
  await waitFor(() => expect(ed).not.toBeNull())
  const editor = ed!
  const host = screen.getByTestId("host")
  const view = editor.view
  return { ...utils, editor, view, host }
}

function stackRects(view: EditorView, host: HTMLElement, hostTop = 100, hostLeft = 50) {
  vi.spyOn(host, "getBoundingClientRect").mockReturnValue({
    top: hostTop,
    left: hostLeft,
    right: hostLeft + 300,
    bottom: hostTop + 200,
    width: 300,
    height: 200,
  } as DOMRect)
  vi.spyOn(view.dom, "getBoundingClientRect").mockReturnValue({
    top: hostTop,
    left: hostLeft,
    right: hostLeft + 300,
    bottom: hostTop + 200,
    width: 300,
    height: 200,
  } as DOMRect)
  view.state.doc.forEach((_, offset, i) => {
    const dom = view.nodeDOM(offset) as HTMLElement
    vi.spyOn(dom, "getBoundingClientRect").mockReturnValue({
      top: hostTop + i * 24,
      bottom: hostTop + (i + 1) * 24,
      left: hostLeft,
      right: hostLeft + 200,
      width: 200,
      height: 24,
    } as DOMRect)
  })
}

const texts = (view: EditorView) => view.state.doc.children.map((n) => n.textContent)

// Hover por el gutter izquierdo (mapeo por Y) — sincrónico, sin rAF del plugin.
function hoverGutter(host: HTMLElement, blockIndex: number, hostTop = 100, hostLeft = 50) {
  fireEvent.mouseMove(host, {
    clientX: hostLeft - 20,
    clientY: hostTop + blockIndex * 24 + 12,
  })
}

test("multi-select no contiguo: click dentro conserva el set, Convertir a deshabilitado, Duplicar/Copiar/Eliminar/Preguntar operan sobre todos", async () => {
  const ask = vi.fn()
  const writeText = vi.fn().mockResolvedValue(undefined)
  Object.assign(navigator, { clipboard: { writeText } })

  const { view, host } = await setup({ ask })
  stackRects(view, host)
  const grip = () => screen.getByTestId("block-handle")

  // Mod+click en Uno (0) y Tres (2) → set no contiguo [Uno, Tres]
  hoverGutter(host, 0)
  fireEvent.click(grip(), { metaKey: true })
  hoverGutter(host, 2)
  fireEvent.click(grip(), { metaKey: true })
  expect(view.dom.querySelectorAll(".ProseMirror-selectednoderange").length).toBe(2)

  // Click simple dentro del set (Uno) → conserva los 2 bloques y abre menú
  hoverGutter(host, 0)
  fireEvent.click(grip())
  await screen.findByRole("menu")
  expect(screen.getByText("2 bloques")).toBeInTheDocument()

  // Convertir a deshabilitado con >1 bloque
  expect(screen.getByRole("menuitem", { name: /Convertir a/ })).toHaveAttribute(
    "aria-disabled",
    "true",
  )

  // Copiar copia ambos bloques no contiguos como Markdown
  fireEvent.click(screen.getByRole("menuitem", { name: /^Copiar/ }))
  await waitFor(() => expect(writeText).toHaveBeenCalledWith("Uno\n\nTres"))

  // Reabrir menú dentro del set → Preguntar a la IA envía solo Uno y Tres
  hoverGutter(host, 0)
  fireEvent.click(grip())
  await screen.findByRole("menu")
  fireEvent.click(screen.getByRole("menuitem", { name: /Preguntar a la IA/ }))
  expect(ask).toHaveBeenCalledWith(
    expect.objectContaining({
      label: "2 bloques",
      attachment: expect.objectContaining({ body: "Uno\n\nTres" }),
    }),
  )

  // Reabrir menú → Duplicar duplica ambos bloques no contiguos
  hoverGutter(host, 0)
  fireEvent.click(grip())
  await screen.findByRole("menu")
  fireEvent.click(screen.getByRole("menuitem", { name: /^Duplicar/ }))
  expect(texts(view)).toEqual(["Uno", "Uno", "Dos", "Tres", "Tres"])

  // Seleccionar índices 0 ("Uno") y 3 ("Tres") y Eliminar desde menú
  stackRects(view, host)
  hoverGutter(host, 0)
  fireEvent.click(grip()) // reemplaza con [0]
  fireEvent.keyDown(await screen.findByRole("menu"), { key: "Escape" })
  hoverGutter(host, 3)
  fireEvent.click(grip(), { metaKey: true }) // [0, 3]
  hoverGutter(host, 3)
  fireEvent.click(grip()) // mantiene [0, 3] y abre menú
  await screen.findByRole("menu")
  fireEvent.click(screen.getByRole("menuitem", { name: /^Eliminar/ }))
  expect(texts(view)).toEqual(["Uno", "Dos", "Tres"])
})

test("hold-drag en desktop usa línea absolute relativa al host (ADR 0007) y mueve el bloque", async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true })
  const rafCbs: FrameRequestCallback[] = []
  const rafSpy = vi.spyOn(window, "requestAnimationFrame").mockImplementation((cb) => {
    rafCbs.push(cb)
    return rafCbs.length
  })
  try {
    const { editor, view, host } = await setup()
    stackRects(view, host, 100, 50)
    vi.spyOn(view, "posAtCoords").mockReturnValue({ pos: 1, inside: 0 })

    // Mantener apretado 350ms sobre "Uno" (y=110)
    fireEvent.pointerDown(view.dom, { pointerType: "mouse", button: 0, clientX: 60, clientY: 110 })
    act(() => {
      vi.advanceTimersByTime(360)
    })

    expect(isBlockDragging(editor.state)).toBe(true)
    const line = screen.getByTestId("hold-drop-line")
    expect(line.className).toContain("absolute")
    expect(line.className).not.toContain("fixed")

    // Mover hacia abajo (después de "Tres", y=172) y correr un frame de rAF
    fireEvent.pointerMove(document, { clientX: 60, clientY: 172 })
    act(() => {
      rafCbs.shift()?.(16)
    })
    // Coordenadas relativas al host (hostTop=100, hostLeft=50): left=0px, top=71px (172 - 100 - 1)
    expect(line.style.display).toBe("block")
    expect(line.style.left).toBe("0px")
    expect(line.style.top).toBe("71px")

    // Soltar → mueve "Uno" al final
    fireEvent.pointerUp(document, { clientX: 60, clientY: 172 })
    expect(isBlockDragging(editor.state)).toBe(false)
    expect(texts(view)).toEqual(["Dos", "Tres", "Uno"])
  } finally {
    rafSpy.mockRestore()
    vi.useRealTimers()
  }
})

test("modo touch: sin Marquee, tap en el asa abre sheet y arrastrar el asa mueve el bloque", async () => {
  const { view, host } = await setup({ touch: true })
  stackRects(view, host, 100, 50)
  vi.spyOn(view, "coordsAtPos").mockReturnValue({
    top: 100,
    bottom: 124,
    left: 50,
    right: 60,
  })

  // Marquee no monta en touch
  fireEvent.mouseDown(host, { clientX: 10, clientY: 120 })
  fireEvent.mouseMove(host, { clientX: 100, clientY: 160 })
  expect(screen.queryByTestId("block-marquee")).toBeNull()
  fireEvent.mouseUp(host)

  // Enfocar editor en "Uno" → aparece el asa touch
  act(() => {
    view.dom.focus()
    view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, 2)))
  })
  const handle = await screen.findByRole("button", { name: /Acciones del bloque/ })

  // Tap en el asa → abre BlockSheet
  fireEvent.pointerDown(handle, { clientX: 300, clientY: 112 })
  fireEvent.pointerUp(document, { clientX: 300, clientY: 112 })
  expect(await screen.findByText("Insertar debajo")).toBeInTheDocument()

  // Arrastrar el asa hacia abajo (>8px) → mueve "Uno" al final
  fireEvent.pointerDown(handle, { clientX: 300, clientY: 112 })
  fireEvent.pointerMove(document, { clientX: 300, clientY: 125 })
  fireEvent.pointerMove(document, { clientX: 300, clientY: 172 })
  fireEvent.pointerUp(document, { clientX: 300, clientY: 172 })
  expect(texts(view)).toEqual(["Dos", "Tres", "Uno"])
})

test("montar BlockOverlays con un editor destruido no revienta", () => {
  const editor = new Editor({ extensions: [StarterKit, BlockInteraction] })
  editor.destroy()
  const host = { current: null }
  expect(() =>
    render(
      <AgentUiContext.Provider value={noopAgentUi}>
        <BlockOverlays editor={editor} host={host} runAi={() => {}} touch={false} />
      </AgentUiContext.Provider>,
    ),
  ).not.toThrow()
})
