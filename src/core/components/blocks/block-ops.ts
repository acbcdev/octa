import { Fragment, Node } from "@tiptap/pm/model"
import type { NodeType } from "@tiptap/pm/model"
import { TextSelection } from "@tiptap/pm/state"
import type { EditorView } from "@tiptap/pm/view"
import type { Editor } from "@tiptap/react"
import { toast } from "sonner"
import { docToMarkdown } from "@/core/lib/tiptap-markdown"
import {
  allBlocks,
  currentBlock,
  isLive,
  topmostBlocks,
  type BlockTarget,
} from "@/core/components/blocks/block-tree"

export { isLive }

// Snapshot FLIP por EditorView: lo capturan el `drop` nativo y `moveBlock` antes del dispatch;
// el plugin BlockFlip dentro de BlockInteraction lo consume en `view.update()`.
const flipSnapshots = new WeakMap<EditorView, Map<Element, number>>()

export function captureFlip(view: EditorView) {
  if (typeof Element.prototype.animate !== "function") return
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return
  flipSnapshots.set(
    view,
    new Map(Array.from(view.dom.children, (el) => [el, el.getBoundingClientRect().top])),
  )
}

export function takeFlipSnapshot(view: EditorView): Map<Element, number> | null {
  const snap = flipSnapshots.get(view) ?? null
  if (snap) flipSnapshots.delete(view)
  return snap
}

// Pos donde el padre acepta el nodo. Si no lo acepta y estamos en su borde, prueba un nivel
// arriba: "antes del primer ítem" de una lista = "antes de la lista" para un párrafo.
function fit(doc: Node, pos: number, type: NodeType): number | null {
  for (;;) {
    const $p = doc.resolve(pos)
    if ($p.parent.canReplaceWith($p.index(), $p.index(), type)) return pos
    if (!$p.depth) return null
    if (pos === $p.start()) pos = $p.before()
    else if (pos === $p.end()) pos = $p.after()
    else return null
  }
}

export type DropSlot = { pos: number; dom: HTMLElement; after: boolean }

// Huecos donde puede caer `b`: antes de cada bloque y después del último de cada contenedor.
// Nunca dentro de sí mismo.
export function dropSlots(e: Editor, b: BlockTarget): DropSlot[] {
  const { doc } = e.state
  const end = b.pos + b.node.nodeSize
  return allBlocks(doc).flatMap(({ node, pos }) => {
    const dom = e.view.nodeDOM(pos)
    if ((pos > b.pos && pos < end) || !(dom instanceof HTMLElement)) return []
    const $p = doc.resolve(pos)
    const edges = [{ at: pos, after: false }]
    if ($p.index() === $p.parent.childCount - 1)
      edges.push({ at: pos + node.nodeSize, after: true })
    return edges.flatMap(({ at, after }) => {
      const to = fit(doc, at, b.node.type)
      return to === null ? [] : [{ pos: to, dom, after }]
    })
  })
}

// Long-press: el cursor entra al bloque tocado para que las acciones operen sobre él.
export function selectBlockAt(e: Editor, x: number, y: number) {
  const hit = e.view.posAtCoords({ left: x, top: y })
  if (!hit) return false
  e.chain().setTextSelection(hit.pos).run()
  return !!currentBlock(e)
}

// Saca el bloque `b` y lo inserta en `to` (pos del doc ANTES de mover; dentro de `b` o pegado a
// él es no-op). Captura FLIP antes de mutar el DOM y deja el cursor en el bloque movido.
export function moveBlock(e: Editor, b: BlockTarget, to: number) {
  const end = b.pos + b.node.nodeSize
  if (to >= b.pos && to <= end) return
  captureFlip(e.view)
  const tr = e.state.tr.delete(b.pos, end)
  const pos = tr.mapping.map(to)
  tr.insert(pos, b.node)
  e.view.dispatch(tr.setSelection(TextSelection.near(tr.doc.resolve(pos + 1))))
  e.view.focus()
}

// Borra uno o varios bloques (contiguos o no) en orden inverso en una sola transacción.
export function removeBlocks(view: EditorView, targets: BlockTarget[], focus = true) {
  const { doc } = view.state
  if (!targets.length || targets.some((t) => !isLive(doc, t))) return false
  const blocks = topmostBlocks(targets)
  const tr = view.state.tr
  for (let i = blocks.length - 1; i >= 0; i--) {
    const b = blocks[i]
    tr.delete(b.pos, b.pos + b.node.nodeSize)
  }
  const pos = Math.min(blocks[0].pos, tr.doc.content.size)
  tr.setSelection(TextSelection.near(tr.doc.resolve(pos)))
  view.dispatch(tr.scrollIntoView())
  if (focus) view.focus()
  return true
}

// Duplica uno o varios bloques (contiguos o no) en una sola transacción.
// Tramos contiguos dentro del mismo padre se clonan juntos debajo del tramo (Dos+Tres → Dos+Tres+Dos+Tres);
// bloques no contiguos se clonan debajo de cada uno en orden inverso (Uno, Tres → Uno+Uno, Dos, Tres+Tres).
export function duplicateBlocks(view: EditorView, targets: BlockTarget[]) {
  const { doc, schema } = view.state
  if (!targets.length || targets.some((t) => !isLive(doc, t))) return false
  const blocks = topmostBlocks(targets)
  const runs: BlockTarget[][] = []
  for (const b of blocks) {
    const lastRun = runs[runs.length - 1]
    const prev = lastRun?.[lastRun.length - 1]
    if (
      prev &&
      prev.pos + prev.node.nodeSize === b.pos &&
      doc.resolve(prev.pos).parent === doc.resolve(b.pos).parent
    ) {
      lastRun.push(b)
    } else {
      runs.push([b])
    }
  }
  const tr = view.state.tr
  for (let i = runs.length - 1; i >= 0; i--) {
    const run = runs[i]
    const last = run[run.length - 1]
    const clones = run.map((b) => Node.fromJSON(schema, b.node.toJSON()))
    tr.insert(last.pos + last.node.nodeSize, Fragment.from(clones))
  }
  view.dispatch(tr)
  return true
}

// Copiar como Markdown uno o varios bloques. Ítem suelto: se envuelve en su lista padre (con sus
// attrs) para que salga con su marcador (`- `, `1. `, `- [ ] `) — un listItem pelado no serializa.
export async function copyBlocks(editor: Editor, targets: BlockTarget[]) {
  const { doc } = editor.state
  if (!targets.length || targets.some((t) => !isLive(doc, t))) return
  const blocks = topmostBlocks(targets)
  const content = blocks.map((b) => {
    const parent = doc.resolve(b.pos).parent
    return b.node.type.name.endsWith("Item")
      ? { type: parent.type.name, attrs: parent.attrs, content: [b.node.toJSON()] }
      : b.node.toJSON()
  })
  await navigator.clipboard.writeText(docToMarkdown({ type: "doc", content }))
  toast.success(blocks.length > 1 ? "Bloques copiados" : "Bloque copiado")
}

// "+": párrafo vacío debajo, con el cursor adentro. El caller touch encadena el "/" (Menú slash).
export function insertBelow(e: Editor, t: BlockTarget) {
  if (!isLive(e.state.doc, t)) return false
  return e
    .chain()
    .insertContentAt(t.pos + t.node.nodeSize, { type: "paragraph" })
    .focus()
    .run()
}

export function blockPreview(e: Editor) {
  const t = currentBlock(e)?.node.textContent.trim()
  return t ? (t.length > 40 ? `${t.slice(0, 40)}…` : t) : "Bloque vacío"
}
