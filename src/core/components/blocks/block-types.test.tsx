import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { closeHistory } from "@tiptap/pm/history"
import { TextSelection } from "@tiptap/pm/state"
import type { EditorView } from "@tiptap/pm/view"
import { Editor as TiptapEditor } from "@tiptap/react"
import StarterKit from "@tiptap/starter-kit"
import Blockquote from "@tiptap/extension-blockquote"
import { TaskList } from "@tiptap/extension-task-list"
import TaskItem from "@tiptap/extension-task-item"
import { Table, TableCell, TableHeader, TableRow } from "@tiptap/extension-table"
import { BlockMath, InlineMath } from "@tiptap/extension-mathematics"
import { AgentUiContext, noopAgentUi } from "@/agent/agent-ui"
import { Editor } from "@/core/components/editor"
import { Callout } from "@/core/components/callout"
import { Desplegable, setDesplegable } from "@/core/components/desplegable"
import { BLOCK_TYPES, blockLabel, type BlockTypeId } from "@/core/components/blocks"
import type { BlockTarget } from "@/core/components/blocks/block-tree"
import { NODE } from "@/core/lib/tiptap-markdown"
import type { TiptapDoc } from "@/core/types/database"

const para = (text: string) => ({
  type: "paragraph",
  content: text ? [{ type: "text", text }] : undefined,
})

function createEditor(content: object[]) {
  return new TiptapEditor({
    extensions: [
      StarterKit.configure({ blockquote: false }),
      Blockquote.extend({ addInputRules: () => [], addKeyboardShortcuts: () => ({}) }),
      ...Desplegable,
      Callout,
      TaskList,
      TaskItem.configure({ nested: true }),
      Table,
      TableRow,
      TableHeader,
      TableCell,
      InlineMath,
      BlockMath,
    ],
    content: { type: "doc", content },
  })
}

const byId = (id: BlockTypeId) => {
  const found = BLOCK_TYPES.find((b) => b.id === id)
  if (!found) throw new Error(`Missing block type: ${id}`)
  return found
}

const firstTarget = (editor: TiptapEditor): BlockTarget => ({
  node: editor.state.doc.child(0),
  pos: 0,
})

describe("BLOCK_TYPES — registro canónico de tipos de bloque", () => {
  test("expone las 11 etiquetas canónicas en español", () => {
    expect(BLOCK_TYPES.map((b) => [b.id, b.label])).toEqual([
      ["paragraph", "Texto normal"],
      ["heading1", "Encabezado 1"],
      ["heading2", "Encabezado 2"],
      ["heading3", "Encabezado 3"],
      ["bulletList", "Lista con viñetas"],
      ["orderedList", "Lista numerada"],
      ["taskList", "Lista de tareas"],
      ["blockquote", "Cita"],
      ["codeBlock", "Bloque de código"],
      ["details", "Desplegable"],
      ["callout", "Callout"],
    ])
  })

  test("blockLabel deriva etiquetas desde BLOCK_TYPES y cubre bloques no convertibles e ítems de lista", () => {
    const editor = createEditor([
      para("p"),
      { type: "heading", attrs: { level: 1 }, content: [{ type: "text", text: "h1" }] },
      { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "h2" }] },
      { type: "heading", attrs: { level: 3 }, content: [{ type: "text", text: "h3" }] },
      { type: "bulletList", content: [{ type: "listItem", content: [para("ul")] }] },
      { type: "orderedList", content: [{ type: "listItem", content: [para("ol")] }] },
      {
        type: "taskList",
        content: [{ type: "taskItem", attrs: { checked: false }, content: [para("todo")] }],
      },
      { type: "blockquote", content: [para("cita")] },
      { type: "codeBlock", content: [{ type: "text", text: "code" }] },
      {
        type: NODE.details,
        content: [
          { type: NODE.detailsSummary, content: [{ type: "text", text: "t" }] },
          { type: NODE.detailsContent, content: [para("c")] },
        ],
      },
      { type: NODE.callout, attrs: { kind: "note" }, content: [para("nota")] },
      { type: "horizontalRule" },
      { type: NODE.blockMath, attrs: { latex: "x^2" } },
    ])

    try {
      const labels: Array<string | undefined> = []
      editor.state.doc.forEach((node, pos) => {
        if (node.type.name.endsWith("List")) {
          // En el modelo Notion el target es el listItem/taskItem y hereda la etiqueta de su lista.
          const itemPos = pos + 1
          labels.push(blockLabel(editor.state.doc, { node: node.firstChild!, pos: itemPos }))
        } else {
          labels.push(blockLabel(editor.state.doc, { node, pos }))
        }
      })

      expect(labels).toEqual([
        "Texto normal",
        "Encabezado 1",
        "Encabezado 2",
        "Encabezado 3",
        "Lista con viñetas",
        "Lista numerada",
        "Lista de tareas",
        "Cita",
        "Bloque de código",
        "Desplegable",
        "Callout",
        "Divisor",
        "Ecuación en bloque",
      ])
    } finally {
      editor.destroy()
    }
  })

  test("convierte un párrafo a Lista numerada, Desplegable y Callout vía selección y vía target", () => {
    for (const [id, expectedType] of [
      ["orderedList", "orderedList"],
      ["details", NODE.details],
      ["callout", NODE.callout],
    ] as const) {
      // Vía selección actual (BubbleMenu / SlashMenu)
      const edSel = createEditor([para("Hola")])
      try {
        edSel.commands.setTextSelection(2)
        expect(byId(id).apply(edSel)).toBe(true)
        expect(edSel.state.doc.child(0).type.name).toBe(expectedType)
        expect(byId(id).isActive(edSel)).toBe(true)
      } finally {
        edSel.destroy()
      }

      // Vía BlockTarget (Handle de bloque), incluso con el cursor en otro bloque
      const edTarget = createEditor([para("Primero"), para("Segundo")])
      try {
        const secondPos = edTarget.state.doc.child(0).nodeSize
        edTarget.commands.setTextSelection(secondPos + 2)
        const target = firstTarget(edTarget)
        expect(byId(id).can(edTarget, target)).toBe(true)
        expect(byId(id).apply(edTarget, target)).toBe(true)
        expect(edTarget.state.doc.child(0).type.name).toBe(expectedType)
        expect(edTarget.state.doc.child(1).type.name).toBe("paragraph")
      } finally {
        edTarget.destroy()
      }
    }
  })

  test("can(editor, target) evalúa el target real y devuelve false en nodos hoja no convertibles", () => {
    const editor = createEditor([para("Texto"), { type: "horizontalRule" }])
    try {
      // Cursor en el párrafo (donde setHeading sería true), pero target es el divisor.
      editor.commands.setTextSelection(2)
      const hrPos = editor.state.doc.child(0).nodeSize
      const hrTarget: BlockTarget = { node: editor.state.doc.child(1), pos: hrPos }
      expect(byId("heading1").can(editor)).toBe(true)
      expect(byId("heading1").can(editor, hrTarget)).toBe(false)
      expect(byId("callout").can(editor, hrTarget)).toBe(false)
      expect(byId("details").can(editor, hrTarget)).toBe(false)
    } finally {
      editor.destroy()
    }
  })

  test("seguridad de unwrap: Callout y Desplegable nunca se anidan y se desenvuelven al convertir", () => {
    // Callout → Callout desenvuelve (no anida callout dentro de callout)
    const edCallout = createEditor([
      { type: NODE.callout, attrs: { kind: "note" }, content: [para("Aviso")] },
    ])
    try {
      edCallout.commands.setTextSelection(3)
      expect(byId("callout").isActive(edCallout)).toBe(true)
      expect(byId("paragraph").isActive(edCallout)).toBe(false)
      expect(byId("callout").apply(edCallout)).toBe(true)
      expect(edCallout.state.doc.child(0).type.name).toBe("paragraph")
      expect(edCallout.state.doc.child(0).textContent).toBe("Aviso")
    } finally {
      edCallout.destroy()
    }

    // Callout → Encabezado 1 vía target desenvuelve el callout y deja el heading en el root
    const edCalloutToH1 = createEditor([
      { type: NODE.callout, attrs: { kind: "note" }, content: [para("Título")] },
    ])
    try {
      const target = firstTarget(edCalloutToH1)
      expect(byId("heading1").apply(edCalloutToH1, target)).toBe(true)
      expect(edCalloutToH1.state.doc.child(0).type.name).toBe("heading")
      expect(edCalloutToH1.state.doc.child(0).attrs.level).toBe(1)
      expect(edCalloutToH1.state.doc.child(0).textContent).toBe("Título")
    } finally {
      edCalloutToH1.destroy()
    }

    // Desplegable → Desplegable desenvuelve (no anida details dentro de details)
    const edDetails = createEditor([
      {
        type: NODE.details,
        content: [
          { type: NODE.detailsSummary, content: [{ type: "text", text: "Título" }] },
          { type: NODE.detailsContent, content: [para("Cuerpo")] },
        ],
      },
    ])
    try {
      const target = firstTarget(edDetails)
      expect(byId("details").apply(edDetails, target)).toBe(true)
      expect(edDetails.state.doc.child(0).type.name).toBe("paragraph")
      expect(edDetails.state.doc.textContent).toContain("Título")
    } finally {
      edDetails.destroy()
    }

    // setDesplegable devuelve boolean sin depender de DOM montado
    const edHeadless = createEditor([para("Sin DOM")])
    try {
      edHeadless.commands.setTextSelection(2)
      expect(setDesplegable(edHeadless)).toBe(true)
      expect(edHeadless.state.doc.child(0).type.name).toBe(NODE.details)
    } finally {
      edHeadless.destroy()
    }
  })
})

// ── Paridad entre superficies sobre <Editor /> real ───────────────────────────

const CANONICAL_LABELS = [
  "Texto normal",
  "Encabezado 1",
  "Encabezado 2",
  "Encabezado 3",
  "Lista con viñetas",
  "Lista numerada",
  "Lista de tareas",
  "Cita",
  "Bloque de código",
  "Desplegable",
  "Callout",
]

async function mountEditor(content?: object[], touchBlocks = false) {
  cleanup()
  const { container } = render(
    <AgentUiContext.Provider value={noopAgentUi}>
      <Editor
        content={{ type: "doc", content: content ?? [para("Hola mundo")] } as TiptapDoc}
        touchBlocks={touchBlocks}
      />
    </AgentUiContext.Provider>,
  )
  const pm = await waitFor(() => container.querySelector<HTMLElement>(".ProseMirror")!)
  pm.focus()
  const editor = (pm as HTMLElement & { editor: TiptapEditor }).editor
  const view = editor.view
  return { container, pm, editor, view }
}

function press(el: Element) {
  fireEvent.mouseDown(el)
  fireEvent.click(el)
}

async function openBubbleTurnMenu(view: EditorView) {
  const end = view.state.doc.content.firstChild!.content.size
  view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, 1, end + 1)))
  const bubble = await waitFor(() => {
    const b = document.body.querySelector("[data-testid=bubble-menu]")
    if (!b) throw new Error("bubble no montado")
    return b
  })
  press(bubble.querySelector('[aria-label="Convertir bloque"]')!)
  await waitFor(() =>
    expect(document.body.querySelector("[data-testid=turn-item-0]")).not.toBeNull(),
  )
  return [...document.body.querySelectorAll<HTMLButtonElement>("[data-testid^=turn-item-]")]
}

async function openBlockConvertSubmenu(view: EditorView) {
  const p = view.dom.querySelector("p")!
  const pos = view.posAtDOM(p, 0)
  vi.spyOn(view, "posAtCoords").mockReturnValue({ pos: pos + 1, inside: -1 })
  vi.spyOn(p, "getBoundingClientRect").mockReturnValue({
    top: 0,
    bottom: 24,
    left: 0,
    right: 100,
    width: 100,
    height: 24,
  } as DOMRect)
  fireEvent.mouseMove(view.dom, { clientX: 50, clientY: 12 })
  await new Promise((r) => setTimeout(r, 60))
  const handle = screen.getByTestId("block-handle")
  fireEvent.mouseDown(handle)
  fireEvent.keyDown(handle, { key: "Enter" })
  await screen.findByRole("menu")
  fireEvent.click(await screen.findByRole("menuitem", { name: /Convertir a/ }))
  const menus = await screen.findAllByRole("menu")
  const sub = menus[menus.length - 1]
  return [...sub.querySelectorAll<HTMLElement>("[role=menuitem]")]
}

async function openSlashMenu(view: EditorView, query = "") {
  view.dispatch(view.state.tr.insertText(`/${query}`))
  const popup = await waitFor(() => {
    const found = document.body.querySelector("[data-testid=slash-menu]")
    if (!found) throw new Error("slash menu no montado")
    return found
  })
  await new Promise((r) => setTimeout(r, 50))
  return popup
}

describe("Paridad de etiquetas y conversiones entre superficies del Editor", () => {
  beforeAll(() => {
    document.elementFromPoint = () => null
  })

  test("Bubble de formato, Handle de bloque (desktop y touch) y Menú slash proyectan las mismas etiquetas canónicas", async () => {
    // 1. Bubble de formato
    const bubbleSetup = await mountEditor()
    const bubbleItems = await openBubbleTurnMenu(bubbleSetup.view)
    expect(bubbleItems.map((el) => el.textContent?.trim())).toEqual([
      ...CANONICAL_LABELS,
      "Ecuación",
    ])

    // 2. Handle de bloque (desktop)
    const blockSetup = await mountEditor()
    const blockItems = await openBlockConvertSubmenu(blockSetup.view)
    expect(blockItems.map((el) => el.textContent?.trim())).toEqual([
      ...CANONICAL_LABELS,
      "Ecuación",
    ])

    // 3. Handle de bloque (touch BlockBar)
    const w = window.innerWidth
    window.innerWidth = 390
    try {
      const touchSetup = await mountEditor([para("Táctil")], true)
      touchSetup.view.dispatch(
        touchSetup.view.state.tr.setSelection(TextSelection.create(touchSetup.view.state.doc, 2)),
      )
      fireEvent.click(await screen.findByRole("button", { name: "Convertir en…" }))
      for (const label of [...CANONICAL_LABELS, "Ecuación"]) {
        expect(screen.getByRole("button", { name: label })).toBeInTheDocument()
      }
    } finally {
      window.innerWidth = w
    }

    // 4. Menú slash (excluye Texto normal, expande Callout en sus 3 variantes, conserva inserciones)
    const slashSetup = await mountEditor([para("")])
    const popup = await openSlashMenu(slashSetup.view)
    const slashLabels = [...popup.querySelectorAll("[data-slot=command-item]")].map((el) =>
      el.textContent?.trim(),
    )
    expect(slashLabels).toEqual([
      "Encabezado 1",
      "Encabezado 2",
      "Encabezado 3",
      "Lista con viñetas",
      "Lista numerada",
      "Lista de tareas",
      "Cita",
      "Bloque de código",
      "Desplegable",
      "Callout nota",
      "Callout aviso",
      "Callout tip",
      "Ecuación",
      "Divisor",
      "Tabla",
      "Imagen",
    ])
  })

  test.each([
    ["Lista numerada", "orderedList"],
    ["Desplegable", NODE.details],
    ["Callout", NODE.callout],
  ])("Bubble de formato y Handle de bloque convierten a %s", async (label, expectedType) => {
    // Bubble de formato
    const b = await mountEditor([para("Texto")])
    const bItems = await openBubbleTurnMenu(b.view)
    const bTarget = bItems.find((el) => el.textContent?.trim() === label)!
    press(bTarget)
    await waitFor(() => expect(b.editor.state.doc.child(0).type.name).toBe(expectedType))

    // Handle de bloque
    const h = await mountEditor([para("Texto")])
    const hItems = await openBlockConvertSubmenu(h.view)
    const hTarget = hItems.find((el) => el.textContent?.trim() === label)!
    fireEvent.click(hTarget)
    await waitFor(() => expect(h.editor.state.doc.child(0).type.name).toBe(expectedType))
  })

  test("Menú slash convierte a Lista numerada, Desplegable y Callout, y no anida Callout dentro de Callout", async () => {
    // Lista numerada
    const ol = await mountEditor([para("")])
    await openSlashMenu(ol.view, "numerada")
    fireEvent.keyDown(ol.view.dom, { key: "Enter" })
    await waitFor(() => expect(ol.editor.state.doc.child(0).type.name).toBe("orderedList"))

    // Desplegable
    const det = await mountEditor([para("")])
    await openSlashMenu(det.view, "desplegable")
    fireEvent.keyDown(det.view.dom, { key: "Enter" })
    await waitFor(() => expect(det.editor.state.doc.child(0).type.name).toBe(NODE.details))

    // Callout dentro de Callout existente: cambia kind sin anidar
    const co = await mountEditor([
      { type: NODE.callout, attrs: { kind: "note" }, content: [para("")] },
    ])
    co.view.dispatch(co.view.state.tr.setSelection(TextSelection.create(co.view.state.doc, 2)))
    await openSlashMenu(co.view, "aviso")
    fireEvent.keyDown(co.view.dom, { key: "Enter" })
    await waitFor(() => {
      const root = co.editor.state.doc.child(0)
      expect(root.type.name).toBe(NODE.callout)
      expect(root.attrs.kind).toBe("warning")
      // El hijo directo sigue siendo paragraph, no otro callout anidado.
      expect(root.child(0).type.name).toBe("paragraph")
    })
  })

  test("Menú slash ejecuta deleteRange + conversión en una sola transacción (un solo undo revierte todo)", async () => {
    for (const { query, expectedType } of [
      { query: "h1", expectedType: "heading" },
      { query: "aviso", expectedType: NODE.callout },
      { query: "desplegable", expectedType: NODE.details },
    ]) {
      const { editor, view } = await mountEditor([para("Hola ")])
      view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, 6)))
      await openSlashMenu(view, query)
      // Cierra el grupo de historial del tipeo (simula pausa > newGroupDelay al elegir del menú).
      view.dispatch(closeHistory(view.state.tr))

      let docChanges = 0
      const onTx = ({ transaction }: { transaction: { docChanged: boolean } }) => {
        if (transaction.docChanged) docChanges++
      }
      editor.on("transaction", onTx)
      fireEvent.keyDown(view.dom, { key: "Enter" })
      await waitFor(() => expect(editor.state.doc.child(0).type.name).toBe(expectedType))
      editor.off("transaction", onTx)

      expect(docChanges).toBe(1)

      // Un solo undo revierte tanto la conversión como el borrado de `/query`.
      expect(editor.commands.undo()).toBe(true)
      expect(editor.state.doc.child(0).type.name).toBe("paragraph")
      expect(editor.state.doc.child(0).textContent).toBe(`Hola /${query}`)
    }
  })

  test("Menú slash Callout dentro de cita o lista desenvuelve limpiamente en vez de anidar", async () => {
    // Dentro de blockquote
    const bq = await mountEditor([{ type: "blockquote", content: [para("Cita ")] }])
    bq.view.dispatch(bq.view.state.tr.setSelection(TextSelection.create(bq.view.state.doc, 7)))
    await openSlashMenu(bq.view, "aviso")
    fireEvent.keyDown(bq.view.dom, { key: "Enter" })
    await waitFor(() => {
      const root = bq.editor.state.doc.child(0)
      expect(root.type.name).toBe(NODE.callout)
      expect(root.attrs.kind).toBe("warning")
      expect(root.child(0).type.name).toBe("paragraph")
      expect(root.child(0).textContent).toBe("Cita ")
    })

    // Dentro de bulletList
    const ul = await mountEditor([
      { type: "bulletList", content: [{ type: "listItem", content: [para("Ítem ")] }] },
    ])
    ul.view.dispatch(ul.view.state.tr.setSelection(TextSelection.create(ul.view.state.doc, 8)))
    await openSlashMenu(ul.view, "nota")
    fireEvent.keyDown(ul.view.dom, { key: "Enter" })
    await waitFor(() => {
      const root = ul.editor.state.doc.child(0)
      expect(root.type.name).toBe(NODE.callout)
      expect(root.attrs.kind).toBe("note")
      expect(root.child(0).type.name).toBe("paragraph")
      expect(root.child(0).textContent).toBe("Ítem ")
    })
  })

  test("semántica local de Ecuación intacta en Bubble (inlineMath) y Handle de bloque (blockMath)", async () => {
    // Bubble de formato → inlineMath sobre el texto seleccionado
    const b = await mountEditor([para("x^2")])
    const bItems = await openBubbleTurnMenu(b.view)
    press(bItems.find((el) => el.textContent?.trim() === "Ecuación")!)
    await waitFor(() =>
      expect(b.editor.state.doc.child(0).child(0).type.name).toBe(NODE.inlineMath),
    )

    // Handle de bloque → blockMath reemplazando el bloque
    const h = await mountEditor([para("x^2")])
    const hItems = await openBlockConvertSubmenu(h.view)
    fireEvent.click(hItems.find((el) => el.textContent?.trim() === "Ecuación")!)
    await waitFor(() => expect(h.editor.state.doc.child(0).type.name).toBe(NODE.blockMath))
  })
})
