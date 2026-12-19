import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import { NodeRangeSelection } from "@tiptap/extension-node-range"
import { TextSelection } from "@tiptap/pm/state"
import type { EditorView } from "@tiptap/pm/view"
import { StreamedMock } from "@/agent/streamed-mock"
import { Editor } from "@/core/components/editor"
import { Dialog, DialogContent, DialogTitle } from "@/core/ui/dialog"
import type { TiptapDoc } from "@/core/types/database"

vi.mock("@/core/agent/provider", async (orig) => ({
  ...(await orig<object>()),
  createModel: async () =>
    new StreamedMock({
      doGenerate: async () => ({
        content: [{ type: "text", text: "mundo nuevo" }],
        finishReason: { unified: "stop", raw: "stop" },
        usage: {
          inputTokens: { total: 1, noCache: 1, cacheRead: 0, cacheWrite: 0 },
          outputTokens: { total: 1, text: 1, reasoning: 0 },
        },
        warnings: [],
      }),
    }),
}))

beforeEach(() =>
  localStorage.setItem(
    "bita-agent-provider",
    JSON.stringify({
      providers: [
        {
          id: "p",
          kind: "anthropic",
          name: "A",
          apiKey: "k",
          models: [{ id: "m", visible: true }],
        },
      ],
      active: { providerId: "p", modelId: "m" },
    }),
  ),
)
afterEach(() => localStorage.clear())

const docWithImage = {
  type: "doc",
  content: [
    { type: "paragraph", content: [{ type: "text", text: "hola mundo" }] },
    { type: "image", attrs: { src: "https://example.com/pic.png", alt: "Foto" } },
  ],
} as unknown as TiptapDoc

const multiParaDoc = {
  type: "doc",
  content: [
    { type: "paragraph", content: [{ type: "text", text: "Uno" }] },
    { type: "paragraph", content: [{ type: "text", text: "Dos" }] },
  ],
} as TiptapDoc

const press = (el: Element) => {
  fireEvent.mouseDown(el)
  fireEvent.click(el)
}

async function triggerAiPreview(view: EditorView, from: number, to: number) {
  view.focus()
  view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, 1)))
  view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, from, to)))
  press(await screen.findByRole("button", { name: "Habilidades", hidden: true }))
  press(await screen.findByRole("button", { name: "Mejora la redacción", hidden: true }))
  await screen.findByRole("button", { name: /Descartar/, hidden: true })
}

test("precedencia Escape: Lightbox gana sobre ai-edit; el siguiente Esc descarta ai-edit", async () => {
  const { container } = render(<Editor content={docWithImage} />)
  const pm = await waitFor(() => container.querySelector<HTMLElement>(".ProseMirror")!)
  pm.focus()
  const view = (pm as HTMLElement & { editor: { view: EditorView } }).editor.view

  await triggerAiPreview(view, 6, 11) // "mundo"

  // Abrir Lightbox mientras la barra de ai-edit sigue activa
  const img = container.querySelector<HTMLImageElement>(".ProseMirror img[src]")!
  fireEvent.click(img)
  await waitFor(() =>
    expect(document.querySelector('[data-slot="lightbox-content"]')).toBeInTheDocument(),
  )

  // Con foco en body, Esc debe cerrar el Lightbox y NO interceptarse para descartar ai-edit
  ;(document.activeElement as HTMLElement | null)?.blur?.()
  fireEvent.keyDown(window, { key: "Escape" })

  await waitFor(() =>
    expect(document.querySelector('[data-slot="lightbox-content"]')).not.toBeInTheDocument(),
  )
  expect(screen.getByRole("button", { name: /Descartar/ })).toBeInTheDocument()

  // El siguiente Esc sí descarta ai-edit
  fireEvent.keyDown(window, { key: "Escape" })
  await waitFor(() => expect(screen.queryByRole("button", { name: /Descartar/ })).toBeNull())
})

test("precedencia Escape: ai-edit dentro de un Dialog se descarta sin cerrar el Dialog; Enter acepta", async () => {
  const onOpenChange = vi.fn()
  render(
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent aria-describedby={undefined}>
        <DialogTitle>t</DialogTitle>
        <Editor content={docWithImage} />
      </DialogContent>
    </Dialog>,
  )
  const pm = await waitFor(() => document.querySelector<HTMLElement>(".ProseMirror")!)
  const view = (pm as HTMLElement & { editor: { view: EditorView } }).editor.view

  await triggerAiPreview(view, 6, 11)

  // Esc descarta ai-edit sin cerrar el Dialog
  fireEvent.keyDown(pm, { key: "Escape" })
  await waitFor(() =>
    expect(screen.queryByRole("button", { name: /Descartar/, hidden: true })).toBeNull(),
  )
  expect(onOpenChange).not.toHaveBeenCalled()

  // Volver a abrir preview y aceptar con Enter (sigue funcionando en ai-edit.tsx)
  await triggerAiPreview(view, 6, 11)
  fireEvent.keyDown(pm, { key: "Enter" })
  await waitFor(() => expect(view.state.doc.child(0).textContent).toBe("hola mundo nuevo"))
})

test("precedencia Escape: popover abierto cede Esc al popover sin colapsar Selección de bloque ni desenfocar", async () => {
  const { container } = render(<Editor content={multiParaDoc} />)
  const pm = await waitFor(() => container.querySelector<HTMLElement>(".ProseMirror")!)
  const view = (pm as HTMLElement & { editor: { view: EditorView } }).editor.view
  view.focus()
  view.dispatch(view.state.tr.setSelection(NodeRangeSelection.create(view.state.doc, 0, 10)))

  const popover = document.createElement("div")
  popover.setAttribute("data-slot", "popover-content")
  document.body.appendChild(popover)
  try {
    fireEvent.keyDown(pm, { key: "Escape" })
    expect(view.state.selection).toBeInstanceOf(NodeRangeSelection)
    expect(view.hasFocus()).toBe(true)
  } finally {
    popover.remove()
  }

  // Sin popover: 1er Esc colapsa Selección de bloque manteniendo foco; 2do Esc saca foco
  fireEvent.keyDown(pm, { key: "Escape" })
  expect(view.state.selection).toBeInstanceOf(TextSelection)
  expect(view.hasFocus()).toBe(true)

  fireEvent.keyDown(pm, { key: "Escape" })
  expect(view.hasFocus()).toBe(false)
})

test("precedencia Escape: Menú slash cierra manteniendo foco y el siguiente Esc desenfoca", async () => {
  const { container } = render(
    <Editor content={{ type: "doc", content: [{ type: "paragraph" }] } as TiptapDoc} />,
  )
  const pm = await waitFor(() => container.querySelector<HTMLElement>(".ProseMirror")!)
  pm.focus()
  const view = (pm as HTMLElement & { editor: { view: EditorView } }).editor.view

  view.dispatch(view.state.tr.insertText("/"))
  await waitFor(() =>
    expect(document.body.querySelector("[data-testid=slash-menu]")).not.toBeNull(),
  )

  fireEvent.keyDown(pm, { key: "Escape" })
  await waitFor(() => expect(document.body.querySelector("[data-testid=slash-menu]")).toBeNull())
  expect(document.activeElement).toBe(pm)

  fireEvent.keyDown(pm, { key: "Escape" })
  expect(document.activeElement).not.toBe(pm)
})
