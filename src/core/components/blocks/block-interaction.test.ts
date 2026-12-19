import { fireEvent } from "@testing-library/react"
import { Editor } from "@tiptap/react"
import StarterKit from "@tiptap/starter-kit"
import { Details, DetailsContent, DetailsSummary } from "@tiptap/extension-details"
import { Table, TableCell, TableHeader, TableRow } from "@tiptap/extension-table"
import { NodeRangeSelection } from "@tiptap/extension-node-range"
import { TextSelection } from "@tiptap/pm/state"
import { BlockInteraction, collapseBlockSelection, isBlockDragging } from "@/core/components/blocks"
import { allBlocks, blockAround } from "@/core/components/blocks/block-tree"
import { dropSlots, insertBelow, isLive, moveBlock } from "@/core/components/blocks/block-ops"
import { addBlockSelection, setBlockDim } from "@/core/components/blocks/block-interaction"

const para = (text: string) => ({
  type: "paragraph",
  content: [{ type: "text", text }],
})

const editors: Editor[] = []
afterEach(() => editors.splice(0).forEach((e) => e.destroy()))

function make(content: object[]) {
  const e = new Editor({
    extensions: [
      StarterKit,
      Details,
      DetailsSummary,
      DetailsContent,
      Table,
      TableRow,
      TableHeader,
      TableCell,
      BlockInteraction,
    ],
    content: { type: "doc", content },
  })
  editors.push(e)
  return e
}

const texts = (e: Editor) => e.state.doc.children.map((n) => n.textContent)
const order = (e: Editor) => e.getText({ blockSeparator: "" })
const block = (e: Editor, text: string) =>
  allBlocks(e.state.doc).find((b) => b.node.textContent === text)!

test("selección no contigua pinta halos sincrónicamente y collapseBlockSelection la limpia", () => {
  const e = make(["Uno", "Dos", "Tres"].map(para))
  addBlockSelection(e, block(e, "Uno"))
  addBlockSelection(e, block(e, "Tres"))

  // Sin queueMicrotask: los halos ya están en el DOM en la misma transacción.
  expect(e.view.dom.querySelectorAll(".ProseMirror-selectednoderange").length).toBe(2)

  expect(collapseBlockSelection(e.view)).toBe(true)
  expect(e.state.selection).toBeInstanceOf(TextSelection)
  expect(e.view.dom.querySelectorAll(".ProseMirror-selectednoderange").length).toBe(0)
  expect(collapseBlockSelection(e.view)).toBe(false)
})

test("Backspace y Delete borran conjuntos no contiguos en orden de doc", () => {
  const e = make(["Uno", "Dos", "Tres", "Cuatro"].map(para))
  addBlockSelection(e, block(e, "Cuatro"))
  addBlockSelection(e, block(e, "Dos"))
  fireEvent.keyDown(e.view.dom, { key: "Backspace" })
  expect(texts(e)).toEqual(["Uno", "Tres"])
  expect(e.view.dom.querySelectorAll(".ProseMirror-selectednoderange").length).toBe(0)

  const e2 = make(["Uno", "Dos", "Tres"].map(para))
  addBlockSelection(e2, block(e2, "Uno"))
  addBlockSelection(e2, block(e2, "Tres"))
  fireEvent.keyDown(e2.view.dom, { key: "Delete" })
  expect(texts(e2)).toEqual(["Dos"])
})

test("⌘D duplica bloques contiguos en bloque y no contiguos cada uno debajo del suyo", () => {
  const e = make(["Uno", "Dos", "Tres"].map(para))
  // Contiguo: Dos + Tres (pos 5..16)
  e.view.dispatch(e.state.tr.setSelection(NodeRangeSelection.create(e.state.doc, 5, 16)))
  fireEvent.keyDown(e.view.dom, { key: "d", ctrlKey: true })
  expect(texts(e)).toEqual(["Uno", "Dos", "Tres", "Dos", "Tres"])

  // No contiguo: Uno + Tres
  const e2 = make(["Uno", "Dos", "Tres"].map(para))
  addBlockSelection(e2, block(e2, "Uno"))
  addBlockSelection(e2, block(e2, "Tres"))
  fireEvent.keyDown(e2.view.dom, { key: "d", ctrlKey: true })
  expect(texts(e2)).toEqual(["Uno", "Uno", "Dos", "Tres", "Tres"])
})

test("Cmd+C y Cmd+X copian y cortan bloques no contiguos en orden de doc", () => {
  const e = make(["Uno", "Dos", "Tres"].map(para))
  addBlockSelection(e, block(e, "Tres"))
  addBlockSelection(e, block(e, "Uno"))

  const data = new Map<string, string>()
  const clipboardData = {
    setData: (t: string, v: string) => data.set(t, v),
    getData: (t: string) => data.get(t) ?? "",
    clearData: () => data.clear(),
  }

  fireEvent.copy(e.view.dom, { clipboardData })
  expect(data.get("text/html")).toMatch(/<p[^>]*>Uno<\/p><p[^>]*>Tres<\/p>/)
  expect(texts(e)).toEqual(["Uno", "Dos", "Tres"])

  fireEvent.cut(e.view.dom, { clipboardData })
  expect(data.get("text/html")).toMatch(/<p[^>]*>Uno<\/p><p[^>]*>Tres<\/p>/)
  expect(texts(e)).toEqual(["Dos"])
})

test("isBlockDragging refleja el estado de hold-drag dim y pinta opacidad", () => {
  const e = make(["Uno", "Dos"].map(para))
  expect(isBlockDragging(e.state)).toBe(false)

  const b = block(e, "Uno")
  setBlockDim(e.view, b.pos)
  expect(isBlockDragging(e.state)).toBe(true)
  expect((e.view.nodeDOM(b.pos) as HTMLElement).style.opacity).toBe("0.25")

  setBlockDim(e.view, null)
  expect(isBlockDragging(e.state)).toBe(false)
  expect((e.view.nodeDOM(b.pos) as HTMLElement).style.opacity).toBe("")
})

test("dropSlots y moveBlock respetan sub-bloques, tablas opacas y disparan FLIP", () => {
  const cell = (text: string) => ({ type: "tableCell", content: [para(text)] })
  const e = make([
    para("A"),
    {
      type: "table",
      content: [{ type: "tableRow", content: [cell("x"), cell("y")] }],
    },
    para("B"),
  ])
  // La tabla es un bloque opaco: sus celdas/párrafos no aparecen en allBlocks ni blockAround.
  expect(allBlocks(e.state.doc).map((b) => b.node.type.name)).toEqual([
    "paragraph",
    "table",
    "paragraph",
  ])
  let xPos = 0
  e.state.doc.descendants((n, p) => void (n.isText && n.text === "x" && (xPos = p)))
  expect(blockAround(e.state.doc.resolve(xPos + 1))?.node.type.name).toBe("table")

  // FLIP anima moveBlock cuando Element.prototype.animate está disponible.
  const animate = vi.fn()
  const origAnimate = Element.prototype.animate
  Element.prototype.animate = animate
  const origMatch = window.matchMedia
  window.matchMedia = vi.fn().mockReturnValue({ matches: false })
  try {
    const pA = e.view.nodeDOM(block(e, "A").pos) as HTMLElement
    const pB = e.view.nodeDOM(block(e, "B").pos) as HTMLElement
    vi.spyOn(pA, "getBoundingClientRect").mockReturnValueOnce({ top: 0 } as DOMRect)
    vi.spyOn(pB, "getBoundingClientRect").mockReturnValueOnce({ top: 80 } as DOMRect)
    vi.spyOn(pA, "getBoundingClientRect").mockReturnValue({ top: 80 } as DOMRect)
    vi.spyOn(pB, "getBoundingClientRect").mockReturnValue({ top: 0 } as DOMRect)

    moveBlock(e, block(e, "A"), e.state.doc.content.size)
    expect(order(e)).toBe("xyBA")
    expect(animate).toHaveBeenCalled()
  } finally {
    Element.prototype.animate = origAnimate
    window.matchMedia = origMatch
  }
})

test("dropSlots, insertBelow y isLive en listas y desplegables", () => {
  const e = make([
    {
      type: "details",
      content: [
        { type: "detailsSummary", content: [{ type: "text", text: "T" }] },
        { type: "detailsContent", content: [para("a"), para("b")] },
      ],
    },
    {
      type: "bulletList",
      content: ["x", "y"].map((t) => ({ type: "listItem", content: [para(t)] })),
    },
    para("Z"),
  ])
  const slots = dropSlots(e, block(e, "Z")).map((s) => s.pos)
  expect(slots).toContain(e.state.doc.child(0).nodeSize)
  expect(slots).not.toContain(block(e, "y").pos)

  // moveBlock entra y sale de Desplegable, reordena ítems de lista e ignora no-ops
  moveBlock(e, block(e, "b"), e.state.doc.content.size)
  expect(order(e)).toBe("TaxyZb")
  moveBlock(e, block(e, "Z"), block(e, "a").pos)
  expect(order(e)).toBe("TZaxyb")
  moveBlock(e, block(e, "y"), block(e, "x").pos)
  expect(order(e)).toBe("TZayxb")
  moveBlock(e, block(e, "x"), block(e, "x").pos)
  expect(order(e)).toBe("TZayxb")

  const stale = block(e, "b")
  e.commands.insertContentAt(stale.pos + 1, "!")
  expect(isLive(e.state.doc, stale)).toBe(false)
  insertBelow(e, block(e, "x"))
  expect(e.state.selection.$from.parent.type.name).toBe("paragraph")
})
